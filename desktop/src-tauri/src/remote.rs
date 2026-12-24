//! Phone view: a web page on the church network that shows what is on the
//! projector, for an operator or pastor watching from a phone. Watch-only.
//!
//! The console draws the live slide as a JPEG each time it changes and sends
//! it here (`remote_frame`), with a little JSON about it (reference,
//! listening, hold). Phones load `/`, which shows `/frame.jpg` and asks
//! `/wait?v=N`; that answer comes back as soon as the picture changes (or
//! after 10 s), so a change reaches the phone in well under a second without
//! the phone polling hard.

use serde::Serialize;
use std::io::Cursor;
use std::net::{IpAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::State;
use tiny_http::{Header, Response, Server};

const PORTS: std::ops::RangeInclusive<u16> = 4747..=4757;
/// Shorter than the page's own limit (14 s in remote.html).
const WAIT: Duration = Duration::from_secs(10);
const PAGE: &str = include_str!("remote.html");

#[derive(Default)]
struct Latest {
    version: u64,
    jpeg: Arc<Vec<u8>>,
    info: String,
}

struct Running {
    server: Arc<Server>,
    port: u16,
    stop: Arc<AtomicBool>,
    /// The server stopped by itself: tiny_http gives up for good after one
    /// failed accept.
    dead: Arc<AtomicBool>,
}

impl Drop for Running {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        self.server.unblock();
    }
}

#[derive(Default)]
pub struct RemoteState {
    latest: Arc<(Mutex<Latest>, Condvar)>,
    running: Mutex<Option<Running>>,
    /// When a phone last asked for anything, as ms since `epoch`.
    seen_ms: Arc<AtomicU64>,
    epoch: Mutex<Option<Instant>>,
}

#[derive(Serialize)]
pub struct RemoteStatus {
    running: bool,
    /// The address to open on a phone, e.g. http://192.168.1.20:4747
    url: Option<String>,
    error: Option<String>,
    /// A phone asked for something in the last 30 seconds.
    watching: bool,
}

/// This computer's address on the local network: the interface that would
/// carry traffic out (no packet is sent).
fn lan_ip() -> Option<IpAddr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("192.168.0.1:9").or_else(|_| s.connect("10.0.0.1:9")).ok()?;
    s.local_addr().ok().map(|a| a.ip()).filter(|ip| !ip.is_loopback() && !ip.is_unspecified())
}

/// The next picture's number: a clock time, so numbers from before the app
/// restarted never match new ones and a phone left open sees the change.
fn next_version(last: u64) -> u64 {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    now.max(last + 1)
}

fn header(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("ascii header")
}

fn serve(server: Arc<Server>, stop: Arc<AtomicBool>, latest: Arc<(Mutex<Latest>, Condvar)>, seen: Arc<AtomicU64>, epoch: Instant) {
    for req in server.incoming_requests() {
        if stop.load(Ordering::Relaxed) {
            break;
        }
        seen.store(epoch.elapsed().as_millis() as u64, Ordering::Relaxed);
        let latest = latest.clone();
        // Each request on its own thread: /wait holds its connection open.
        std::thread::spawn(move || {
            let url = req.url().to_string();
            let path = url.split('?').next().unwrap_or("/");
            let no_cache = header("Cache-Control", "no-store");
            let result = match path {
                "/" | "/index.html" => req.respond(Response::from_string(PAGE).with_header(header("Content-Type", "text/html; charset=utf-8")).with_header(no_cache)),
                "/frame.jpg" => {
                    let jpeg = latest.0.lock().unwrap().jpeg.clone();
                    if jpeg.is_empty() {
                        req.respond(Response::empty(204))
                    } else {
                        req.respond(Response::new(200.into(), vec![header("Content-Type", "image/jpeg"), no_cache], Cursor::new(jpeg.to_vec()), Some(jpeg.len()), None))
                    }
                }
                "/wait" => {
                    let since: u64 = url.split("v=").nth(1).and_then(|v| v.split('&').next()).and_then(|v| v.parse().ok()).unwrap_or(0);
                    let (lock, cv) = &*latest;
                    let mut g = lock.lock().unwrap();
                    let deadline = Instant::now() + WAIT;
                    while g.version == since && Instant::now() < deadline {
                        let left = deadline.saturating_duration_since(Instant::now());
                        g = cv.wait_timeout(g, left).unwrap().0;
                    }
                    let body = format!("{{\"v\":{},\"info\":{}}}", g.version, if g.info.is_empty() { "null" } else { &g.info });
                    drop(g);
                    req.respond(Response::from_string(body).with_header(header("Content-Type", "application/json")).with_header(no_cache))
                }
                _ => req.respond(Response::from_string("Not found").with_status_code(404)),
            };
            let _ = result;
        });
    }
}

fn status(st: &RemoteState) -> RemoteStatus {
    let run = st.running.lock().unwrap();
    let run = run.as_ref().filter(|r| !r.dead.load(Ordering::SeqCst));
    let watching = st.epoch.lock().unwrap().map_or(false, |e| {
        let seen = st.seen_ms.load(Ordering::Relaxed);
        seen > 0 && (e.elapsed().as_millis() as u64).saturating_sub(seen) < 30_000
    });
    match run {
        Some(r) => RemoteStatus {
            running: true,
            url: Some(format!("http://{}:{}", lan_ip().map(|i| i.to_string()).unwrap_or_else(|| "localhost".into()), r.port)),
            error: None,
            watching,
        },
        None => RemoteStatus { running: false, url: None, error: None, watching: false },
    }
}

#[tauri::command]
pub fn remote_status(state: State<'_, RemoteState>) -> RemoteStatus {
    status(&state)
}

/// Start or stop the phone view.
#[tauri::command]
pub fn remote_configure(state: State<'_, RemoteState>, enabled: bool) -> RemoteStatus {
    let mut run = state.running.lock().unwrap();
    if !enabled {
        *run = None;
        drop(run);
        return status(&state);
    }
    if run.as_ref().is_some_and(|r| r.dead.load(Ordering::SeqCst)) {
        crate::log::write("ERROR", "Phone view server stopped; starting it again");
        *run = None;
    }
    if run.is_none() {
        let epoch = *state.epoch.lock().unwrap().get_or_insert_with(Instant::now);
        let mut last_err = String::new();
        for port in PORTS {
            match Server::http(("0.0.0.0", port)) {
                Ok(s) => {
                    let server = Arc::new(s);
                    let stop = Arc::new(AtomicBool::new(false));
                    let (sv, sp, lt, seen) = (server.clone(), stop.clone(), state.latest.clone(), state.seen_ms.clone());
                    let dead = Arc::new(AtomicBool::new(false));
                    let over = dead.clone();
                    std::thread::spawn(move || {
                        serve(sv, sp, lt, seen, epoch);
                        over.store(true, Ordering::SeqCst);
                    });
                    crate::log::info(&format!("Phone view on port {}", port));
                    *run = Some(Running { server, port, stop, dead });
                    break;
                }
                Err(e) => last_err = e.to_string(),
            }
        }
        if run.is_none() {
            drop(run);
            let mut s = status(&state);
            s.error = Some(format!("Could not open a port for the phone view ({}).", last_err));
            return s;
        }
    }
    drop(run);
    status(&state)
}

/// The live slide as a JPEG (raw body) and, in header `x-info`, URL-encoded
/// JSON about it for the page.
#[tauri::command]
pub fn remote_frame(state: State<'_, RemoteState>, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else {
        return Err("expected a JPEG".into());
    };
    let info = request.headers().get("x-info").and_then(|v| v.to_str().ok()).map(crate::ndi::percent_decode).unwrap_or_default();
    // Only JSON the console made goes into the page's answer.
    let info = if serde_json::from_str::<serde_json::Value>(&info).is_ok() { info } else { String::new() };
    let (lock, cv) = &*state.latest;
    let mut g = lock.lock().unwrap();
    g.version = next_version(g.version);
    g.jpeg = Arc::new(body.clone());
    g.info = info;
    cv.notify_all();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn a_phone_sees_the_page_the_change_and_the_picture() {
        let server = Arc::new(Server::http("127.0.0.1:0").unwrap());
        let port = server.server_addr().to_ip().unwrap().port();
        let latest: Arc<(Mutex<Latest>, Condvar)> = Arc::default();
        let stop = Arc::new(AtomicBool::new(false));
        let (sv, sp, lt) = (server.clone(), stop.clone(), latest.clone());
        std::thread::spawn(move || serve(sv, sp, lt, Arc::new(AtomicU64::new(0)), Instant::now()));
        let base = format!("http://127.0.0.1:{}", port);
        let page = ureq::get(&base).call().unwrap().into_string().unwrap();
        assert!(page.contains("Agent HSP · Live"));
        assert_eq!(ureq::get(&format!("{}/frame.jpg", base)).call().unwrap().status(), 204);
        // A phone waiting at version 0 is answered when a picture arrives.
        let b2 = base.clone();
        let waiter = std::thread::spawn(move || ureq::get(&format!("{}/wait?v=0", b2)).call().unwrap().into_string().unwrap());
        std::thread::sleep(Duration::from_millis(200));
        {
            let (lock, cv) = &*latest;
            let mut g = lock.lock().unwrap();
            g.version = 1;
            g.jpeg = Arc::new(vec![0xff, 0xd8, 0xff, 0xd9]);
            g.info = r#"{"label":"John 3:16"}"#.into();
            cv.notify_all();
        }
        let got = waiter.join().unwrap();
        assert!(got.contains("\"v\":1") && got.contains("John 3:16"), "{}", got);
        let mut jpeg = vec![];
        ureq::get(&format!("{}/frame.jpg", base)).call().unwrap().into_reader().read_to_end(&mut jpeg).unwrap();
        assert_eq!(jpeg, vec![0xff, 0xd8, 0xff, 0xd9]);
        // A phone left open across an app restart holds a number this run
        // never gave out: it is answered at once, not after the wait.
        let t = Instant::now();
        let again = ureq::get(&format!("{}/wait?v=999", base)).call().unwrap().into_string().unwrap();
        assert!(again.contains("\"v\":1") && t.elapsed() < Duration::from_secs(2), "{}", again);
        stop.store(true, Ordering::SeqCst);
        server.unblock();
    }

    #[test]
    fn picture_numbers_always_grow_and_do_not_restart() {
        let a = next_version(0);
        assert!(a > 1_000_000);
        assert!(next_version(a) > a);
        assert_eq!(next_version(u64::MAX - 1), u64::MAX);
    }
}
