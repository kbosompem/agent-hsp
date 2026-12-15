use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::Serialize;
use serde_json::json;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters, WhisperState};

use crate::segmenter::{rms_of, Job, SegConfig, Segmenter};

pub const TARGET_SR: usize = 16000;
const MAX_RING: usize = 60 * TARGET_SR;

pub struct ListenState {
    pub running: Arc<AtomicBool>,
    pub generation: Arc<AtomicUsize>,
    pub pcm: Arc<Mutex<Vec<f32>>>,
    pub total: Arc<AtomicU64>,
    pub level: Arc<Mutex<f32>>,
    pub floor: Arc<Mutex<f32>>,
    pub ctx: Arc<Mutex<Option<WhisperContext>>>,
    pub ctx_model: Arc<Mutex<String>>,
}

impl ListenState {
    pub fn new() -> ListenState {
        ListenState {
            running: Arc::new(AtomicBool::new(false)),
            generation: Arc::new(AtomicUsize::new(0)),
            pcm: Arc::new(Mutex::new(Vec::new())),
            total: Arc::new(AtomicU64::new(0)),
            level: Arc::new(Mutex::new(0.0)),
            floor: Arc::new(Mutex::new(0.002)),
            ctx: Arc::new(Mutex::new(None)),
            ctx_model: Arc::new(Mutex::new(String::new())),
        }
    }
}

pub fn model_file(app: &AppHandle, model: &str) -> std::path::PathBuf {
    let dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::path::PathBuf::from("."))
        .join("models");
    let _ = std::fs::create_dir_all(&dir);
    dir.join(format!("ggml-{}.bin", model))
}

pub fn download_model(app: AppHandle, model: String) {
    if model == crate::deepgram::MODEL {
        // Nothing to download; it only needs the API key.
        let msg = if crate::deepgram::load_key(&app).is_some() { "deepgram" } else { "deepgram (add the API key)" };
        let _ = app.emit("model-ready", msg);
        return;
    }
    #[cfg(feature = "nemotron")]
    if crate::nemotron::is_nemotron(&model) {
        std::thread::spawn(move || {
            let models = model_file(&app, &model).parent().map(|p| p.to_path_buf()).unwrap_or_default();
            match crate::nemotron::download(&app, &model, &models) {
                Ok(_) => {
                    let _ = app.emit("model-ready", &model);
                }
                Err(e) => {
                    crate::log::error(&format!("Nemotron download failed: {}", e));
                    let _ = app.emit("model-progress", json!({ "status": "error", "error": format!("download failed: {}", e) }));
                }
            }
        });
        return;
    }
    #[cfg(not(feature = "nemotron"))]
    if model.starts_with("nemotron") {
        crate::log::error("Nemotron chosen, but this build does not include it");
        let _ = app.emit("model-progress", json!({ "status": "error", "error": "This build does not include the Nemotron engine. Choose a Whisper model." }));
        return;
    }
    std::thread::spawn(move || {
        let path = model_file(&app, &model);
        if path.exists() {
            let _ = app.emit("model-ready", &model);
            return;
        }
        let url = format!(
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-{}.bin",
            model
        );
        let _ = app.emit(
            "model-progress",
            json!({ "status": "downloading", "model": model }),
        );
        match ureq::get(&url).call() {
            Ok(resp) => {
                let total = resp
                    .header("content-length")
                    .and_then(|v| v.parse::<usize>().ok())
                    .unwrap_or(0);
                let mut reader = resp.into_reader();
                let tmp = path.with_extension("part");
                let file = std::fs::File::create(&tmp);
                if file.is_err() {
                    let _ = app.emit(
                        "model-progress",
                        json!({ "status": "error", "error": "cannot write model file" }),
                    );
                    return;
                }
                let mut file = file.unwrap();
                let mut buf = [0u8; 65536];
                let mut done = 0usize;
                let mut failed = false;
                loop {
                    match reader.read(&mut buf) {
                        Ok(0) => break,
                        Ok(n) => {
                            if file.write_all(&buf[..n]).is_err() {
                                failed = true;
                                break;
                            }
                            done += n;
                            if total > 0 && done % (4 * 1024 * 1024) < n {
                                let _ = app.emit(
                                    "model-progress",
                                    json!({ "status": "progress", "loaded": done, "total": total }),
                                );
                            }
                        }
                        Err(_) => {
                            failed = true;
                            break;
                        }
                    }
                }
                if failed || std::fs::rename(&tmp, &path).is_err() {
                    crate::log::error(&format!("whisper model {} download failed", model));
                    let _ = app.emit(
                        "model-progress",
                        json!({ "status": "error", "error": "download failed" }),
                    );
                } else {
                    let _ = app.emit("model-ready", &model);
                }
            }
            Err(e) => {
                crate::log::error(&format!("whisper model {} download failed: {}", model, e));
                let _ = app.emit(
                    "model-progress",
                    json!({ "status": "error", "error": e.to_string() }),
                );
            }
        }
    });
}

/// Linear resampling to 16 kHz that carries its position from one audio
/// callback to the next. Resampling each callback on its own dropped the
/// fraction of a sample left over every time: 0.4% of the audio at 48 kHz
/// with 512-frame callbacks, so a 78-minute recording came out 18 s short
/// and its transcript times fell behind the clock (2026-11-01).
struct Resampler {
    /// Input samples per output sample.
    step: f64,
    /// Where the next output sample falls, counted from the last input
    /// sample of the previous callback.
    pos: f64,
    last: Option<f32>,
}

impl Resampler {
    fn new(sr: usize) -> Self {
        Resampler { step: sr as f64 / TARGET_SR as f64, pos: 0.0, last: None }
    }

    fn push(&mut self, data: &[f32]) -> Vec<f32> {
        if self.step == 1.0 {
            return data.to_vec();
        }
        if data.is_empty() {
            return Vec::new();
        }
        // The previous callback's last sample, then this one's.
        let at = |i: usize| -> f32 {
            match self.last {
                Some(l) if i == 0 => l,
                Some(_) => data[i - 1],
                None => data[i],
            }
        };
        let len = data.len() + self.last.is_some() as usize;
        let mut out = Vec::with_capacity((data.len() as f64 / self.step) as usize + 1);
        while self.pos + 1.0 < len as f64 {
            let i0 = self.pos as usize;
            let f = (self.pos - i0 as f64) as f32;
            out.push(at(i0) * (1.0 - f) + at(i0 + 1) * f);
            self.pos += self.step;
        }
        self.pos -= (len - 1) as f64;
        self.last = data.last().copied();
        out
    }
}

/// Transcribe 16 kHz mono samples. `partial` trades a little accuracy for
/// speed: the encoder only looks at as much audio as was passed in.
pub fn run_whisper(state: &mut WhisperState, samples: &[f32], partial: bool) -> (String, usize) {
    run_whisper_opts(state, samples, partial, PARTIAL_AUDIO_CTX)
}

pub fn run_whisper_opts(
    state: &mut WhisperState,
    samples: &[f32],
    partial: bool,
    audio_ctx: bool,
) -> (String, usize) {
    run_whisper_checked(state, samples, partial, audio_ctx).unwrap_or((String::new(), 0))
}

/// Test hook for the lag warning: AGENTHSP_STT_FAULT=fail makes every whisper
/// call fail; AGENTHSP_STT_FAULT=slow:<ms> adds that much time to each call.
fn injected_fault() -> Result<(), String> {
    match std::env::var("AGENTHSP_STT_FAULT") {
        Ok(v) if v == "fail" => Err("test fault".to_string()),
        Ok(v) => {
            if let Some(ms) = v.strip_prefix("slow:").and_then(|n| n.parse::<u64>().ok()) {
                std::thread::sleep(std::time::Duration::from_millis(ms));
            }
            Ok(())
        }
        Err(_) => Ok(()),
    }
}

/// Like `run_whisper_opts`, but reports a failed whisper call instead of
/// returning empty text.
pub fn run_whisper_checked(
    state: &mut WhisperState,
    samples: &[f32],
    partial: bool,
    audio_ctx: bool,
) -> Result<(String, usize), String> {
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(Some("en"));
    params.set_translate(false);
    params.set_no_context(true);
    params.set_suppress_blank(true);
    params.set_print_progress(false);
    params.set_print_special(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    params.set_initial_prompt(BIBLE_VOCAB_PROMPT);
    if partial {
        params.set_single_segment(true);
        params.set_no_timestamps(true);
        // Speech runs at about 4 tokens a second. A cap well above that stops
        // a repetition loop from stalling partials for seconds at a time.
        let secs = samples.len() as f32 / TARGET_SR as f32;
        params.set_max_tokens((secs * 8.0) as i32 + 16);
        if audio_ctx {
            // 1500 encoder frames cover 30 s; size the window to the audio plus margin.
            let secs = samples.len() as f32 / TARGET_SR as f32;
            // Rounded to 64 frames: Metal kernels assert on unaligned row sizes.
            let frames = ((secs * 50.0) as i32 + 128 + 63) / 64 * 64;
            params.set_audio_ctx(frames.min(1500));
        }
    }
    let t0 = std::time::Instant::now();
    injected_fault()?;
    if let Err(e) = state.full(params, samples) {
        return Err(format!("speech model error: {}", e));
    }
    let ms = t0.elapsed().as_millis() as usize;
    let n = state.full_n_segments().unwrap_or(0);
    let text: Vec<String> = (0..n)
        .filter_map(|i| state.full_get_segment_text(i).ok())
        .map(|s| s.to_string())
        .collect();
    let text = text.join(" ").trim().to_string();
    if is_prompt_echo(&text) {
        return Ok((String::new(), ms));
    }
    Ok((text, ms))
}

pub const PARTIAL_AUDIO_CTX: bool = true;

const BIBLE_VOCAB_PROMPT: &str = "Bible reading. Genesis, Exodus, Leviticus, Numbers, Deuteronomy, Joshua, Judges, Ruth, Samuel, Kings, Chronicles, Ezra, Nehemiah, Esther, Job, Psalms, Proverbs, Ecclesiastes, Isaiah, Jeremiah, Lamentations, Ezekiel, Daniel, Hosea, Joel, Amos, Obadiah, Jonah, Micah, Nahum, Habakkuk, Zephaniah, Haggai, Zechariah, Malachi, Matthew, Mark, Luke, John, Acts, Romans, Corinthians, Galatians, Ephesians, Philippians, Colossians, Thessalonians, Timothy, Titus, Philemon, Hebrews, James, Peter, Jude, Revelation.";

/// Whisper repeats its prompt back during music or silence. A transcript
/// that is just a run of prompt words (book names) is dropped.
fn is_prompt_echo(text: &str) -> bool {
    let norm = |s: &str| -> Vec<String> {
        s.to_lowercase()
            .split(|c: char| !c.is_ascii_alphanumeric())
            .filter(|w| !w.is_empty())
            .map(|w| w.to_string())
            .collect()
    };
    let prompt: std::collections::HashSet<String> = norm(BIBLE_VOCAB_PROMPT).into_iter().collect();
    // "[BLANK_AUDIO]" and similar tags are not speech
    let stripped: String = text.split('[').map(|p| p.split_once(']').map_or(p, |(_, r)| r)).collect();
    let words = norm(&stripped);
    words.len() >= 3 && words.iter().all(|w| prompt.contains(w))
}

/// Interleaved multi-channel audio to mono. Mixer feeds often carry the
/// pastor's mic on one channel and near-silence on the rest, so only
/// channels within 20 dB of the loudest are averaged; a plain average
/// would bury the voice.
pub fn downmix(data: &[f32], channels: usize) -> Vec<f32> {
    if channels <= 1 {
        return data.to_vec();
    }
    let frames = data.len() / channels;
    let mut energy = vec![0f32; channels];
    for f in 0..frames {
        for c in 0..channels {
            let x = data[f * channels + c];
            energy[c] += x * x;
        }
    }
    let loudest = energy.iter().cloned().fold(0f32, f32::max);
    let active: Vec<usize> = (0..channels)
        .filter(|&c| loudest == 0.0 || energy[c] >= loudest * 0.01)
        .collect();
    let n = active.len() as f32;
    (0..frames)
        .map(|f| active.iter().map(|&c| data[f * channels + c]).sum::<f32>() / n)
        .collect()
}

/// No samples from the input for this long means it is gone (unplugged, or
/// the USB connection dropped). On 2026-10-25 the C-Media USB input vanished
/// at 12:52 and the console said "Listening" over silence for 46 minutes.
const INPUT_LOST_MS: u64 = 3000;
/// Audio is checked against the clock over windows this long; outside these
/// bounds the operator is warned (a stream left running doubles the audio).
const RATE_WINDOW_MS: u64 = 30_000;
const RATE_HIGH: f64 = 1.1;
const RATE_LOW: f64 = 0.85;

/// A capture stream that really stops when dropped. cpal 0.15's macOS stream
/// keeps a clone of itself in its disconnect listener, so dropping it never
/// stops the audio unit: every Stop then Listen, and every reconnect, left the
/// old stream feeding the buffer and the recording. 2026-12-13: Listen at
/// 12:28 and again at 12:31 wrote every block twice, 56 minutes became 112,
/// and the speech model heard stuttering audio all service. `live` turns the
/// callback into a no-op even if the audio unit keeps calling it.
struct Capture {
    stream: cpal::Stream,
    live: Arc<AtomicBool>,
    /// 16 kHz samples this stream has delivered.
    samples: Arc<AtomicU64>,
}

impl Drop for Capture {
    fn drop(&mut self) {
        self.live.store(false, Ordering::SeqCst);
        let _ = self.stream.pause();
    }
}

/// Samples per second of clock over a window, against TARGET_SR: 1.0 is right.
fn rate_ratio(samples: u64, ms: u64) -> f64 {
    if ms == 0 {
        return 1.0;
    }
    samples as f64 / (ms as f64 / 1000.0 * TARGET_SR as f64)
}

fn find_input(host: &cpal::Host, name: Option<&str>) -> Option<cpal::Device> {
    match name {
        Some(n) if !n.is_empty() => host
            .input_devices()
            .ok()
            .and_then(|mut ds| ds.find(|d| d.name().map(|dn| dn == n).unwrap_or(false))),
        _ => host.default_input_device(),
    }
}

/// Start capturing from `device` into the shared buffer and the session
/// recording. `heard` turns true at the first non-zero sample; `last_data`
/// is the time of the latest samples, in ms since `t0`.
fn open_input(
    device: &cpal::Device,
    shared: &Arc<ListenState>,
    heard: &Arc<AtomicBool>,
    last_data: &Arc<AtomicU64>,
    t0: std::time::Instant,
) -> Result<Capture, String> {
    let cfg = device.default_input_config().map_err(|e| format!("Config error: {}", e))?;
    let sr = cfg.sample_rate().0 as usize;
    let channels = cfg.channels() as usize;
    let pcm = shared.pcm.clone();
    let level = shared.level.clone();
    let total = shared.total.clone();
    let heard = heard.clone();
    let last_data = last_data.clone();
    let live = Arc::new(AtomicBool::new(true));
    let samples = Arc::new(AtomicU64::new(0));
    let (live_cb, samples_cb) = (live.clone(), samples.clone());
    let mut resampler = Resampler::new(sr);
    let mut push = move |data: &[f32]| {
        if !live_cb.load(Ordering::Relaxed) {
            return;
        }
        last_data.store(t0.elapsed().as_millis() as u64, Ordering::Relaxed);
        if !heard.load(Ordering::Relaxed) && data.iter().any(|x| *x != 0.0) {
            heard.store(true, Ordering::Relaxed);
        }
        let mono = downmix(data, channels);
        let chunk = resampler.push(&mono);
        let rms = rms_of(&chunk);
        *level.lock().unwrap() = rms;
        {
            // Count under the lock so readers see buffer and total agree.
            let mut buf = pcm.lock().unwrap();
            buf.extend_from_slice(&chunk);
            if buf.len() > MAX_RING {
                let cut = buf.len() - MAX_RING;
                buf.drain(0..cut);
            }
            total.fetch_add(chunk.len() as u64, Ordering::SeqCst);
        }
        samples_cb.fetch_add(chunk.len() as u64, Ordering::Relaxed);
        crate::session::audio(&chunk);
    };
    // A lost device is noticed by its silence (INPUT_LOST_MS), which also
    // covers drivers that stop without reporting an error.
    let err_fn = |_e| {};
    let stream = match cfg.sample_format() {
        cpal::SampleFormat::F32 => device.build_input_stream(&cfg.clone().into(), move |d: &[f32], _| push(d), err_fn, None),
        cpal::SampleFormat::I16 => device.build_input_stream(
            &cfg.clone().into(),
            move |d: &[i16], _| {
                let f: Vec<f32> = d.iter().map(|x| *x as f32 / 32768.0).collect();
                push(&f);
            },
            err_fn,
            None,
        ),
        cpal::SampleFormat::U16 => device.build_input_stream(
            &cfg.clone().into(),
            move |d: &[u16], _| {
                let f: Vec<f32> = d.iter().map(|x| (*x as f32 - 32768.0) / 32768.0).collect();
                push(&f);
            },
            err_fn,
            None,
        ),
        _ => return Err("Unsupported sample format.".into()),
    }
    .map_err(|e| format!("Capture error: {}", e))?;
    let cap = Capture { stream, live, samples };
    cap.stream.play().map_err(|_| "Could not start capture.".to_string())?;
    Ok(cap)
}

fn spawn_capture(
    app: AppHandle,
    device_name: Option<String>,
    shared: Arc<ListenState>,
    gen: usize,
) {
    std::thread::spawn(move || {
        let host = cpal::default_host();
        let Some(device) = find_input(&host, device_name.as_deref()) else {
            let _ = app.emit("listen-status", "No input device found.");
            return;
        };
        let name = device.name().unwrap_or_else(|_| "input".into());
        // macOS hands an app without microphone permission pure digital
        // silence, with no error. Track whether any non-zero sample arrives.
        let heard = Arc::new(AtomicBool::new(false));
        let t0 = std::time::Instant::now();
        let last_data = Arc::new(AtomicU64::new(0));
        let mut stream = match open_input(&device, &shared, &heard, &last_data, t0) {
            Ok(s) => Some(s),
            Err(e) => {
                let _ = app.emit("listen-status", e);
                return;
            }
        };
        let _ = app.emit("listen-status", format!("Capturing from {}", name));
        let mut warned = false;
        let mut last_try = std::time::Instant::now();
        // Where the current rate window started: (ms since t0, samples then).
        let mut window: Option<(u64, u64)> = None;
        let mut rate_warned = false;
        loop {
            if !shared.running.load(Ordering::SeqCst) || shared.generation.load(Ordering::SeqCst) != gen {
                break;
            }
            let now_ms = t0.elapsed().as_millis() as u64;
            // Only windows with sound arriving throughout count.
            match (&stream, window) {
                (Some(s), _) if now_ms.saturating_sub(last_data.load(Ordering::Relaxed)) > 1000 => {
                    window = Some((now_ms, s.samples.load(Ordering::Relaxed)))
                }
                (Some(s), None) => window = Some((now_ms, s.samples.load(Ordering::Relaxed))),
                (Some(s), Some((w0, n0))) if now_ms - w0 >= RATE_WINDOW_MS => {
                    let n = s.samples.load(Ordering::Relaxed);
                    let ratio = rate_ratio(n - n0, now_ms - w0);
                    if !rate_warned && (ratio > RATE_HIGH || ratio < RATE_LOW) {
                        rate_warned = true;
                        let msg = format!(
                            "Sound from {} is arriving at {:.2}× real time, so the recording and the transcript are wrong. Press Stop, then Listen.",
                            name, ratio
                        );
                        crate::log::error(&msg);
                        let _ = app.emit("audio-rate", ratio);
                        let _ = app.emit("listen-status", msg);
                    }
                    window = Some((now_ms, n));
                }
                (None, _) => window = None,
                _ => {}
            }
            if !warned && now_ms >= 3000 && !heard.load(Ordering::Relaxed) && stream.is_some() {
                warned = true;
                let _ = app.emit(
                    "listen-status",
                    format!(
                        "No sound from {}. Allow Agent HSP in System Settings > Privacy & Security > Microphone, then press Listen again.",
                        name
                    ),
                );
            }
            if stream.is_some() && now_ms.saturating_sub(last_data.load(Ordering::Relaxed)) >= INPUT_LOST_MS {
                stream = None;
                let _ = app.emit("input-lost", &name);
                let _ = app.emit(
                    "listen-status",
                    format!("No sound is arriving from {}: check its cable or power. Listening carries on as soon as it is back.", name),
                );
            }
            // Gone: look for it again every second, by name (the same USB
            // device comes back as a new device).
            if stream.is_none() && last_try.elapsed().as_millis() >= 1000 {
                last_try = std::time::Instant::now();
                let wanted = device_name.as_deref().filter(|n| !n.is_empty()).unwrap_or(&name);
                if let Some(d) = find_input(&host, Some(wanted)) {
                    last_data.store(t0.elapsed().as_millis() as u64, Ordering::Relaxed);
                    if let Ok(s) = open_input(&d, &shared, &heard, &last_data, t0) {
                        stream = Some(s);
                        let _ = app.emit("input-restored", &name);
                        let _ = app.emit("listen-status", format!("Capturing from {} again.", name));
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
    });
}

#[derive(Serialize, Clone)]
struct TranscriptEvent {
    text: String,
    ms: usize,
    seg: u64,
}

#[derive(Clone, serde::Serialize)]
struct SttHealth {
    lag_s: f32,
    ms: usize,
    error: Option<String>,
}

fn spawn_segmenter(app: AppHandle, shared: Arc<ListenState>, gen: usize, cfg: SegConfig) {
    std::thread::spawn(move || {
        // One whisper state per listening session; creating it per call costs
        // an allocation of the model's working buffers every time.
        let mut wstate = {
            let guard = shared.ctx.lock().unwrap();
            match guard.as_ref().map(|c| c.create_state()) {
                Some(Ok(s)) => s,
                _ => {
                    let _ = app.emit("listen-status", "Could not start the speech model.");
                    return;
                }
            }
        };
        let mut seg = Segmenter::new(cfg, *shared.floor.lock().unwrap());
        let mut last_level_emit = std::time::Instant::now();
        let mut last_alive_emit = std::time::Instant::now();
        loop {
            if !shared.running.load(Ordering::SeqCst)
                || shared.generation.load(Ordering::SeqCst) != gen
            {
                break;
            }
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                std::thread::sleep(std::time::Duration::from_millis(100));
                let (tail_rms, total_abs) = {
                    let buf = shared.pcm.lock().unwrap();
                    if buf.len() < TARGET_SR {
                        return;
                    }
                    (
                        rms_of(&buf[buf.len() - TARGET_SR / 2..]),
                        shared.total.load(Ordering::SeqCst),
                    )
                };
                if last_alive_emit.elapsed().as_millis() >= 1000 {
                    last_alive_emit = std::time::Instant::now();
                    let _ = app.emit("stt-alive", ());
                }
                if last_level_emit.elapsed().as_millis() > 300 {
                    last_level_emit = std::time::Instant::now();
                    let _ = app.emit("level", tail_rms);
                }
                let job = seg.step(tail_rms, total_abs);
                *shared.floor.lock().unwrap() = seg.floor;
                let (start, end, s, partial) = match job {
                    Some(Job::Partial { start, end, seg }) => (start, end, seg, true),
                    Some(Job::Final { start, end, seg }) => (start, end, seg, false),
                    None => return,
                };
                let samples = {
                    let buf = shared.pcm.lock().unwrap();
                    let total = shared.total.load(Ordering::SeqCst);
                    slice_abs(&buf, total, start, end)
                };
                let res = run_whisper_checked(&mut wstate, &samples, partial, PARTIAL_AUDIO_CTX);
                // The user may have pressed Stop while whisper was running.
                if !shared.running.load(Ordering::SeqCst)
                    || shared.generation.load(Ordering::SeqCst) != gen
                {
                    return;
                }
                // How far the audio just transcribed trails live audio, so the
                // console can warn the operator (issue 2).
                let lag_s = shared.total.load(Ordering::SeqCst).saturating_sub(end) as f32 / TARGET_SR as f32;
                let (text, ms) = match res {
                    Ok(r) => {
                        let _ = app.emit("stt-health", SttHealth { lag_s, ms: r.1, error: None });
                        r
                    }
                    Err(e) => {
                        crate::log::error(&format!("whisper failed on samples {}..{}: {}", start, end, e));
                        let _ = app.emit("stt-health", SttHealth { lag_s, ms: 0, error: Some(e) });
                        return;
                    }
                };
                // Finals are sent even when empty so the console clears its live line.
                if partial && text.is_empty() {
                    return;
                }
                if !partial && !text.is_empty() {
                    crate::session::transcript(end, &text);
                }
                let ev = if partial { "transcript-partial" } else { "transcript" };
                let _ = app.emit(ev, TranscriptEvent { text, ms, seg: s });
            }));
            if result.is_err() {
                let _ = app.emit(
                    "listen-status",
                    "Recovered from an internal audio error; still listening.",
                );
            }
        }
    });
}

/// Copy absolute sample range [start, end) out of a ring buffer whose last
/// sample is at absolute position `total`.
pub fn slice_abs(buf: &[f32], total: u64, start: u64, end: u64) -> Vec<f32> {
    let ring_start = total.saturating_sub(buf.len() as u64);
    let s = start.max(ring_start).saturating_sub(ring_start) as usize;
    let e = end.min(total).saturating_sub(ring_start) as usize;
    if s >= e || e > buf.len() {
        return Vec::new();
    }
    buf[s..e].to_vec()
}

#[cfg(test)]
mod tests {
    use super::{downmix, is_prompt_echo, rate_ratio, Resampler, RATE_HIGH, RATE_LOW};

    #[test]
    fn resampling_keeps_time_across_callbacks() {
        // 10 minutes of 48 kHz audio in 512-frame callbacks.
        let mut r = Resampler::new(48000);
        let chunk = vec![0.1f32; 512];
        let mut out = 0usize;
        let calls = 48000 * 600 / 512;
        for _ in 0..calls {
            out += r.push(&chunk).len();
        }
        let expect = calls * 512 / 3;
        assert!((out as i64 - expect as i64).abs() <= 1, "{} vs {}", out, expect);
    }

    #[test]
    fn resampling_is_continuous_across_callbacks() {
        // A ramp split into odd-sized callbacks must come out as one ramp.
        let input: Vec<f32> = (0..4410).map(|i| i as f32).collect();
        let mut r = Resampler::new(44100);
        let mut out = Vec::new();
        for c in input.chunks(441) {
            out.extend(r.push(c));
        }
        for w in out.windows(2) {
            assert!((w[1] - w[0] - 44100.0 / 16000.0).abs() < 1e-2, "{:?}", w);
        }
    }

    #[test]
    fn rate_check_flags_doubled_audio() {
        assert!((rate_ratio(16000 * 30, 30_000) - 1.0).abs() < 1e-9);
        assert!(rate_ratio(16000 * 60, 30_000) > RATE_HIGH);
        assert!(rate_ratio(16000 * 20, 30_000) < RATE_LOW);
        assert_eq!(rate_ratio(5, 0), 1.0);
    }

    #[test]
    fn downmix_keeps_a_one_sided_mixer_feed() {
        // Left channel carries the voice, right is silent.
        let data = [0.5, 0.0, -0.5, 0.0, 0.25, 0.0];
        assert_eq!(downmix(&data, 2), vec![0.5, -0.5, 0.25]);
    }

    #[test]
    fn downmix_averages_balanced_stereo() {
        let data = [0.4, 0.2, -0.4, -0.2];
        let m = downmix(&data, 2);
        assert!((m[0] - 0.3).abs() < 1e-6 && (m[1] + 0.3).abs() < 1e-6);
    }

    #[test]
    fn prompt_echo_is_dropped() {
        assert!(is_prompt_echo("Bible reading. Genesis, Exodus, Leviticus"));
        assert!(!is_prompt_echo("Turn to Genesis chapter 1"));
        assert!(!is_prompt_echo("Amen"));
        assert!(is_prompt_echo("Genesis, Exodus, Leviticus.  [BLANK_AUDIO]"));
    }
}

#[tauri::command]
pub fn list_audio_inputs() -> Vec<String> {
    let host = cpal::default_host();
    host.input_devices()
        .map(|ds| ds.filter_map(|d| d.name().ok()).collect())
        .unwrap_or_default()
}

/// Which speech engines this build has, so the console offers only those.
#[tauri::command]
pub fn speech_engines() -> serde_json::Value {
    json!({ "nemotron": cfg!(feature = "nemotron") })
}

#[tauri::command]
pub fn ensure_model(app: AppHandle, model: String) {
    download_model(app, model);
}

#[tauri::command]
pub fn start_listening(
    app: AppHandle,
    state: tauri::State<'_, ListenState>,
    device: Option<String>,
    model: String,
    session_name: Option<String>,
    continue_session: Option<String>,
) -> Result<String, String> {
    let session = SessionReq { name: session_name.unwrap_or_else(|| "session".into()), continue_dir: continue_session };
    if state.running.load(Ordering::SeqCst) {
        return Ok("already".to_string());
    }
    if model == crate::deepgram::MODEL {
        return start_deepgram(app, state, device, session);
    }
    #[cfg(feature = "nemotron")]
    if crate::nemotron::is_nemotron(&model) {
        return start_nemotron(app, state, device, model, session);
    }
    #[cfg(not(feature = "nemotron"))]
    if model.starts_with("nemotron") {
        return Err("This build does not include the Nemotron engine. Choose a Whisper model.".to_string());
    }
    let mpath = model_file(&app, &model);
    if !mpath.exists() {
        return Err("Model not downloaded yet. Click Load model first.".to_string());
    }
    {
        let mut guard = state.ctx.lock().unwrap();
        let same = *state.ctx_model.lock().unwrap() == model;
        if guard.is_none() || !same {
            let ctx = WhisperContext::new_with_params(
                mpath.to_str().ok_or("bad model path")?,
                WhisperContextParameters::default(),
            )
            .map_err(|e| e.to_string())?;
            *guard = Some(ctx);
            *state.ctx_model.lock().unwrap() = model.clone();
        }
    }
    state.pcm.lock().unwrap().clear();
    state.running.store(true, Ordering::SeqCst);
    let gen = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let shared = Arc::new(ListenState {
        running: state.running.clone(),
        generation: state.generation.clone(),
        pcm: state.pcm.clone(),
        total: state.total.clone(),
        level: state.level.clone(),
        floor: state.floor.clone(),
        ctx: state.ctx.clone(),
        ctx_model: state.ctx_model.clone(),
    });
    begin_session(&app, state.total.load(Ordering::SeqCst), &session);
    spawn_capture(app.clone(), device, shared.clone(), gen);
    spawn_segmenter(app, shared, gen, SegConfig::streaming());
    Ok("started".to_string())
}

/// Listen with Deepgram's live service (needs internet and an API key).
fn start_deepgram(app: AppHandle, state: tauri::State<'_, ListenState>, device: Option<String>, session: SessionReq) -> Result<String, String> {
    let key = crate::deepgram::load_key(&app).ok_or("Add your Deepgram API key in Settings first.")?;
    state.pcm.lock().unwrap().clear();
    state.running.store(true, Ordering::SeqCst);
    let gen = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let shared = Arc::new(ListenState {
        running: state.running.clone(),
        generation: state.generation.clone(),
        pcm: state.pcm.clone(),
        total: state.total.clone(),
        level: state.level.clone(),
        floor: state.floor.clone(),
        ctx: state.ctx.clone(),
        ctx_model: state.ctx_model.clone(),
    });
    begin_session(&app, state.total.load(Ordering::SeqCst), &session);
    spawn_capture(app.clone(), device, shared.clone(), gen);
    crate::deepgram::spawn(app, shared, gen, key);
    Ok("started".to_string())
}

/// Listen with the Nemotron streaming model instead of whisper. The recognizer
/// is cached across Listen presses (loading takes a second or two).
#[cfg(feature = "nemotron")]
fn start_nemotron(
    app: AppHandle,
    state: tauri::State<'_, ListenState>,
    device: Option<String>,
    model: String,
    session: SessionReq,
) -> Result<String, String> {
    let models = model_file(&app, &model).parent().map(|p| p.to_path_buf()).unwrap_or_default();
    let dir = models.join(crate::nemotron::model_dir_name(&model).unwrap_or_default());
    if !crate::nemotron::model_ready(&dir) {
        return Err("Model not downloaded yet. Click Load model first.".to_string());
    }
    let rec = {
        let mut cache = NEMOTRON.lock().unwrap();
        match cache.as_ref() {
            Some((m, r)) if *m == model => r.clone(),
            _ => {
                // Logged before and after: if the native library crashes the
                // app, the last line of the log says where.
                crate::log::info(&format!("Loading Nemotron from {}", dir.display()));
                let r = crate::nemotron::create_recognizer(&dir).map_err(|e| {
                    crate::log::error(&format!("Nemotron load failed: {}", e));
                    e
                })?;
                crate::log::info("Nemotron loaded");
                let r = std::sync::Arc::new(r);
                *cache = Some((model.clone(), r.clone()));
                r
            }
        }
    };
    state.pcm.lock().unwrap().clear();
    state.running.store(true, Ordering::SeqCst);
    let gen = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let shared = Arc::new(ListenState {
        running: state.running.clone(),
        generation: state.generation.clone(),
        pcm: state.pcm.clone(),
        total: state.total.clone(),
        level: state.level.clone(),
        floor: state.floor.clone(),
        ctx: state.ctx.clone(),
        ctx_model: state.ctx_model.clone(),
    });
    begin_session(&app, state.total.load(Ordering::SeqCst), &session);
    spawn_capture(app.clone(), device, shared.clone(), gen);
    crate::nemotron::spawn(app, shared, gen, rec);
    Ok("started".to_string())
}

#[cfg(feature = "nemotron")]
static NEMOTRON: Mutex<Option<(String, std::sync::Arc<sherpa_onnx::OnlineRecognizer>)>> = Mutex::new(None);

/// Which session folder a Listen records into (see session.rs).
pub struct SessionReq {
    /// Folder name for a new session, from the console's local time.
    pub name: String,
    /// An existing session folder to continue.
    pub continue_dir: Option<String>,
}

fn sessions_root(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("sessions"))
}

fn begin_session(app: &AppHandle, total: u64, req: &SessionReq) {
    let Some(root) = sessions_root(app) else { return };
    let _ = std::fs::create_dir_all(&root);
    let cont = req.continue_dir.as_ref().map(std::path::PathBuf::from);
    match crate::session::start(&root, &req.name, total, cont.as_deref()) {
        Ok(dir) => {
            let _ = app.emit("session-dir", dir.to_string_lossy().to_string());
        }
        Err(e) => {
            let _ = app.emit("listen-status", format!("Listening, but could not record the session: {}", e));
        }
    }
}

/// Stop listening and finish the session: audio.wav, transcript.txt and the
/// console's summary.md. Returns the session folder.
#[tauri::command]
pub fn stop_listening(state: tauri::State<'_, ListenState>, summary: Option<String>) -> Option<String> {
    state.running.store(false, Ordering::SeqCst);
    state.generation.fetch_add(1, Ordering::SeqCst);
    crate::session::stop(summary).map(|d| d.to_string_lossy().to_string())
}

#[derive(Serialize)]
pub struct LastSession {
    dir: String,
    name: String,
    /// Seconds since it last changed.
    age_s: u64,
    /// Seconds of audio recorded.
    audio_s: f64,
}

/// The most recent session, so Listen can offer to continue it.
#[tauri::command]
pub fn last_session(app: AppHandle) -> Option<LastSession> {
    let (p, name, age_s, audio_s) = crate::session::latest(&sessions_root(&app)?)?;
    Some(LastSession { dir: p.to_string_lossy().to_string(), name, age_s, audio_s })
}

/// Show a session folder in Finder / Explorer.
#[tauri::command]
pub fn open_session_folder(app: AppHandle, dir: Option<String>) -> Result<(), String> {
    let root = sessions_root(&app).ok_or("no app data folder")?;
    let _ = std::fs::create_dir_all(&root);
    let target = match dir {
        Some(d) => crate::session::session_child(&root, std::path::Path::new(&d)).ok_or("not a session folder")?,
        None => root,
    };
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(&target).spawn();
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("explorer").arg(&target).spawn();
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let r = std::process::Command::new("xdg-open").arg(&target).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}
