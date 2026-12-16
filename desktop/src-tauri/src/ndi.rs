//! NDI® output: the projector picture as network video for vMix, OBS,
//! ProPresenter and other switchers on the church network. NDI® is a
//! registered trademark of Vizrt NDI AB (https://ndi.video).
//!
//! Two sources: "Output", the slide as the room sees it, and "Lower third",
//! verse and lyric text over a transparent background for keying over a
//! camera. The console draws each slide at 1920x1080 when it changes and
//! sends it here (`ndi_frame`); each source's thread sends the latest picture
//! 30 times a second. A picture or video background is decoded here with
//! ffmpeg and laid under the slide, so a motion background moves on the
//! stream without the console sending every frame.
//!
//! The NDI runtime is not shipped with the app: it is loaded from the NDI
//! Tools or NDI Runtime install (or a copy in the app's `ndi` folder).

use grafton_ndi::{BorrowedVideoFrame, FrameRate, Ndi, PixelFormat, RuntimeOptions, Sender, SenderOptions};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Read;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Manager, State};

pub const W: usize = 1920;
pub const H: usize = 1080;
const FRAME_BYTES: usize = W * H * 4;
const FPS: u32 = 30;
/// Where to get the runtime when none is found.
pub const RUNTIME_URL_MAC: &str = "http://ndi.link/NDIRedistV6Apple";
pub const RUNTIME_URL_WIN: &str = "http://ndi.link/NDIRedistV6";

#[derive(Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Target {
    Full,
    Lower,
}

impl Target {
    fn suffix(self) -> &'static str {
        match self {
            Target::Full => "Output",
            Target::Lower => "Lower third",
        }
    }
}

/// What goes under the drawn slide.
#[derive(Clone, PartialEq, Debug)]
enum BgKey {
    None,
    Still(PathBuf),
    Video(PathBuf),
}

/// The latest picture of one source: the drawn slide (straight-alpha RGBA)
/// and its background.
struct Picture {
    fg: Arc<Vec<u8>>,
    bg: Bg,
    key: BgKey,
}

enum Bg {
    None,
    Still(Arc<Vec<u8>>),
    Video(VideoFeed),
}

/// A looping background video decoded by ffmpeg at 1920x1080, 30 fps.
struct VideoFeed {
    latest: Arc<Mutex<Option<Arc<Vec<u8>>>>>,
    child: Arc<Mutex<Option<Child>>>,
    stop: Arc<AtomicBool>,
}

impl Drop for VideoFeed {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(mut c) = self.child.lock().unwrap().take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}

const SCALE: &str = "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080";

fn ffmpeg_cmd(ff: &PathBuf) -> Command {
    let mut c = Command::new(ff);
    c.args(["-hide_banner", "-loglevel", "error", "-nostdin"]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

fn decode_still(ff: &PathBuf, path: &PathBuf) -> Option<Vec<u8>> {
    let out = ffmpeg_cmd(ff)
        .arg("-i")
        .arg(path)
        .args(["-vf", SCALE, "-frames:v", "1", "-pix_fmt", "rgba", "-f", "rawvideo", "-"])
        .stderr(Stdio::null())
        .output()
        .ok()?;
    (out.stdout.len() == FRAME_BYTES).then_some(out.stdout)
}

fn start_video(ff: &PathBuf, path: &PathBuf) -> Option<VideoFeed> {
    let mut child = ffmpeg_cmd(ff)
        .args(["-stream_loop", "-1", "-re", "-i"])
        .arg(path)
        .args(["-an", "-vf", &format!("{},fps={}", SCALE, FPS), "-pix_fmt", "rgba", "-f", "rawvideo", "-"])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdout = child.stdout.take()?;
    let feed = VideoFeed { latest: Arc::new(Mutex::new(None)), child: Arc::new(Mutex::new(Some(child))), stop: Arc::new(AtomicBool::new(false)) };
    let (latest, stop) = (feed.latest.clone(), feed.stop.clone());
    std::thread::spawn(move || {
        let mut buf = vec![0u8; FRAME_BYTES];
        while !stop.load(Ordering::Relaxed) {
            if stdout.read_exact(&mut buf).is_err() {
                break;
            }
            *latest.lock().unwrap() = Some(Arc::new(buf.clone()));
        }
    });
    Some(feed)
}

/// `fg` over `bg`, both RGBA, into `out` (opaque).
fn blend(fg: &[u8], bg: &[u8], out: &mut [u8]) {
    for ((o, f), b) in out.chunks_exact_mut(4).zip(fg.chunks_exact(4)).zip(bg.chunks_exact(4)) {
        let a = f[3] as u32;
        let na = 255 - a;
        o[0] = ((f[0] as u32 * a + b[0] as u32 * na + 127) / 255) as u8;
        o[1] = ((f[1] as u32 * a + b[1] as u32 * na + 127) / 255) as u8;
        o[2] = ((f[2] as u32 * a + b[2] as u32 * na + 127) / 255) as u8;
        o[3] = 255;
    }
}

struct Output {
    picture: Arc<Mutex<Picture>>,
    stop: Arc<AtomicBool>,
    connections: Arc<AtomicU32>,
    error: Arc<Mutex<Option<String>>>,
    name: String,
}

impl Drop for Output {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

#[derive(Default)]
pub struct NdiState {
    ndi: Mutex<Option<Ndi>>,
    outputs: Mutex<HashMap<Target, Output>>,
    load_error: Mutex<Option<String>>,
}

/// The runtime: the normal search (next to the app, NDI_RUNTIME_DIR_V6 as the
/// Windows runtime sets it), then the app's `ndi` folder and the places the
/// NDI installers put it.
fn load_runtime(app: &AppHandle) -> Result<Ndi, String> {
    if let Ok(n) = Ndi::new() {
        return Ok(n);
    }
    let lib = if cfg!(target_os = "windows") { "Processing.NDI.Lib.x64.dll" } else { "libndi.dylib" };
    let mut candidates: Vec<PathBuf> = vec![];
    if let Ok(d) = app.path().app_data_dir() {
        candidates.push(d.join("ndi").join(lib));
    }
    if cfg!(target_os = "macos") {
        candidates.push(PathBuf::from("/usr/local/lib/libndi.dylib"));
        candidates.push(PathBuf::from("/Library/NDI SDK for Apple/lib/macOS/libndi.dylib"));
    } else if cfg!(target_os = "windows") {
        candidates.push(PathBuf::from(r"C:\Program Files\NDI\NDI 6 Runtime\v6").join(lib));
        candidates.push(PathBuf::from(r"C:\Program Files\NDI\NDI 6 Tools\Runtime").join(lib));
    }
    for c in candidates.iter().filter(|c| c.is_file()) {
        if let Ok(n) = Ndi::with_options(&RuntimeOptions::default().library_path(c)) {
            return Ok(n);
        }
    }
    let url = if cfg!(target_os = "windows") { RUNTIME_URL_WIN } else { RUNTIME_URL_MAC };
    Err(format!("The NDI runtime is not installed on this computer. Install it from {} (or NDI Tools from ndi.video/tools), then turn NDI on again.", url))
}

fn spawn_output(ndi: Ndi, target: Target, name: String) -> Output {
    let picture = Arc::new(Mutex::new(Picture { fg: Arc::new(vec![0u8; FRAME_BYTES]), bg: Bg::None, key: BgKey::None }));
    let stop = Arc::new(AtomicBool::new(false));
    let connections = Arc::new(AtomicU32::new(0));
    let error = Arc::new(Mutex::new(None));
    let (p, s, c, e, n) = (picture.clone(), stop.clone(), connections.clone(), error.clone(), name.clone());
    std::thread::spawn(move || {
        let sender = match Sender::new(&ndi, &SenderOptions::new(n.clone())) {
            Ok(x) => x,
            Err(err) => {
                *e.lock().unwrap() = Some(format!("Could not start the NDI source “{}”: {}", n, err));
                return;
            }
        };
        let rate = FrameRate::new(FPS, 1).expect("30 fps");
        // The full output is opaque; the lower third keeps its alpha for keying.
        let fmt = if target == Target::Lower { PixelFormat::Rgba } else { PixelFormat::Rgbx };
        let mut out = vec![0u8; FRAME_BYTES];
        let mut tick = 0u32;
        while !s.load(Ordering::Relaxed) {
            {
                let pic = p.lock().unwrap();
                match &pic.bg {
                    Bg::None => out.copy_from_slice(&pic.fg),
                    Bg::Still(bg) => blend(&pic.fg, bg, &mut out),
                    Bg::Video(v) => match v.latest.lock().unwrap().clone() {
                        Some(frame) => blend(&pic.fg, &frame, &mut out),
                        None => blend(&pic.fg, &vec![0u8; FRAME_BYTES], &mut out),
                    },
                }
            }
            let frame = match BorrowedVideoFrame::builder(&out, W as u32, H as u32, fmt).frame_rate(rate).build() {
                Ok(f) => f,
                Err(err) => {
                    *e.lock().unwrap() = Some(err.to_string());
                    return;
                }
            };
            // Clocked: returns at the frame rate.
            if let Err(err) = sender.send_video(&frame) {
                *e.lock().unwrap() = Some(err.to_string());
                std::thread::sleep(Duration::from_millis(1000 / FPS as u64));
            }
            tick = tick.wrapping_add(1);
            if tick % FPS == 0 {
                c.store(sender.connection_count().unwrap_or(0), Ordering::Relaxed);
            }
        }
    });
    Output { picture, stop, connections, error, name }
}

#[derive(Serialize)]
pub struct OutputStatus {
    target: Target,
    name: String,
    connections: u32,
    error: Option<String>,
}

#[derive(Serialize)]
pub struct NdiStatus {
    /// The runtime loaded (or was never asked for).
    available: bool,
    error: Option<String>,
    /// Picture and video backgrounds can be laid under the slide here.
    ffmpeg: bool,
    outputs: Vec<OutputStatus>,
}

fn status(app: &AppHandle, st: &NdiState) -> NdiStatus {
    let outputs = st
        .outputs
        .lock()
        .unwrap()
        .iter()
        .map(|(t, o)| OutputStatus { target: *t, name: o.name.clone(), connections: o.connections.load(Ordering::Relaxed), error: o.error.lock().unwrap().clone() })
        .collect();
    let error = st.load_error.lock().unwrap().clone();
    NdiStatus { available: error.is_none(), error, ffmpeg: crate::media::ffmpeg(app).is_some(), outputs }
}

#[tauri::command]
pub fn ndi_status(app: AppHandle, state: State<'_, NdiState>) -> NdiStatus {
    status(&app, &state)
}

/// Turn the two sources on or off. `name` is the computer's part of the
/// source names ("Agent HSP" gives "Agent HSP (Output)" on the network).
#[tauri::command]
pub fn ndi_configure(app: AppHandle, state: State<'_, NdiState>, full: bool, lower: bool, name: String) -> NdiStatus {
    let want: Vec<Target> = [(Target::Full, full), (Target::Lower, lower)].into_iter().filter(|(_, on)| *on).map(|(t, _)| t).collect();
    let base = if name.trim().is_empty() { "Agent HSP".to_string() } else { name.trim().to_string() };
    {
        let mut outs = state.outputs.lock().unwrap();
        outs.retain(|t, o| want.contains(t) && o.name == format!("{} {}", base, t.suffix()));
    }
    if !want.is_empty() {
        let mut ndi = state.ndi.lock().unwrap();
        if ndi.is_none() {
            match load_runtime(&app) {
                Ok(n) => {
                    crate::log::info("NDI runtime loaded");
                    *ndi = Some(n);
                    *state.load_error.lock().unwrap() = None;
                }
                Err(e) => {
                    crate::log::error(&format!("NDI: {}", e));
                    *state.load_error.lock().unwrap() = Some(e);
                }
            }
        }
        if let Some(n) = ndi.as_ref() {
            let mut outs = state.outputs.lock().unwrap();
            for t in want {
                outs.entry(t).or_insert_with(|| spawn_output(n.clone(), t, format!("{} {}", base, t.suffix())));
            }
        }
    }
    status(&app, &state)
}

/// A file path from an asset URL (`asset://localhost/<path>` on macOS,
/// `http://asset.localhost/<path>` on Windows) or a plain path.
pub fn asset_path(url: &str) -> Option<PathBuf> {
    let rest = ["asset://localhost/", "http://asset.localhost/", "https://asset.localhost/"]
        .iter()
        .find_map(|p| url.strip_prefix(p))
        .map(percent_decode);
    let p = match rest {
        Some(r) => PathBuf::from(r),
        None if url.starts_with('/') || url.get(1..3) == Some(":\\") => PathBuf::from(url),
        None => return None,
    };
    p.is_file().then_some(p)
}

pub(crate) fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The console's drawing of the current slide for one source: raw RGBA,
/// 1920x1080, with headers `x-target` ("full" or "lower"), `x-bg-kind`
/// ("none", "image" or "video") and `x-bg` (the background's asset URL).
#[tauri::command]
pub fn ndi_frame(app: AppHandle, state: State<'_, NdiState>, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else {
        return Err("expected raw RGBA".into());
    };
    if body.len() != FRAME_BYTES {
        return Err(format!("expected {} bytes, got {}", FRAME_BYTES, body.len()));
    }
    let h = request.headers();
    let header = |k: &str| h.get(k).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let target = if header("x-target") == "lower" { Target::Lower } else { Target::Full };
    let key = match (header("x-bg-kind").as_str(), asset_path(&percent_decode(&header("x-bg")))) {
        ("image", Some(p)) => BgKey::Still(p),
        ("video", Some(p)) => BgKey::Video(p),
        _ => BgKey::None,
    };
    let outs = state.outputs.lock().unwrap();
    let Some(o) = outs.get(&target) else { return Ok(()) };
    let fg = Arc::new(body.clone());
    let same_bg = o.picture.lock().unwrap().key == key;
    if same_bg {
        o.picture.lock().unwrap().fg = fg;
        return Ok(());
    }
    // A new background: decode it before swapping, so the old one shows until then.
    let ff = crate::media::ffmpeg(&app);
    let bg = match (&key, ff.as_ref()) {
        (BgKey::Still(p), Some(ff)) => decode_still(ff, p).map(|v| Bg::Still(Arc::new(v))).unwrap_or(Bg::None),
        (BgKey::Video(p), Some(ff)) => start_video(ff, p).map(Bg::Video).unwrap_or(Bg::None),
        _ => Bg::None,
    };
    let mut pic = o.picture.lock().unwrap();
    pic.fg = fg;
    pic.bg = bg;
    pic.key = key;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blend_lays_the_slide_over_the_background() {
        let fg = [255u8, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 128];
        let bg = [0u8, 255, 0, 255, 0, 255, 0, 255, 200, 200, 200, 255];
        let mut out = [0u8; 12];
        blend(&fg, &bg, &mut out);
        assert_eq!(&out[0..4], &[255, 0, 0, 255]); // opaque slide wins
        assert_eq!(&out[4..8], &[0, 255, 0, 255]); // transparent shows the background
        assert_eq!(&out[8..12], &[100, 100, 228, 255]); // half and half
    }

    /// Pictures and videos decode to full frames (needs ffmpeg; skipped without it).
    #[test]
    fn backgrounds_decode_with_ffmpeg() {
        let Some(ff) = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"].iter().map(PathBuf::from).find(|p| p.is_file()) else {
            return;
        };
        let dir = std::env::temp_dir().join(format!("hsp-ndi-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (png, mp4) = (dir.join("red.png"), dir.join("clip.mp4"));
        let make = |args: &[&str], out: &PathBuf| {
            let ok = Command::new(&ff).args(["-y", "-loglevel", "error"]).args(args).arg(out).status().unwrap().success();
            assert!(ok);
        };
        make(&["-f", "lavfi", "-i", "color=red:s=320x200", "-frames:v", "1"], &png);
        make(&["-f", "lavfi", "-i", "color=blue:s=640x360:d=2", "-pix_fmt", "yuv420p"], &mp4);
        let still = decode_still(&ff, &png).expect("still");
        assert_eq!(still.len(), FRAME_BYTES);
        assert!(still[0] > 200 && still[1] < 40 && still[3] == 255, "{:?}", &still[0..4]);
        let feed = start_video(&ff, &mp4).expect("video");
        let t0 = std::time::Instant::now();
        while feed.latest.lock().unwrap().is_none() && t0.elapsed() < Duration::from_secs(5) {
            std::thread::sleep(Duration::from_millis(50));
        }
        let f = feed.latest.lock().unwrap().clone().expect("a video frame");
        assert!(f[2] > 200 && f[0] < 40, "{:?}", &f[0..4]);
        drop(feed);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn asset_urls_become_paths() {
        let me = std::env::current_exe().unwrap();
        let enc = me.to_string_lossy().replace(' ', "%20").replace('/', "%2F");
        assert_eq!(asset_path(&format!("asset://localhost/{}", enc)), Some(me.clone()));
        assert_eq!(asset_path(&me.to_string_lossy()), Some(me));
        assert_eq!(asset_path("https://images.pexels.com/x.jpg"), None);
        assert_eq!(asset_path("data:image/png;base64,AAAA"), None);
    }
}
