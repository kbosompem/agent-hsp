// How fast this computer is, for light mode (src/lib/light.ts).

use serde::Serialize;

#[derive(Serialize)]
pub struct Machine {
    threads: usize,
    memory_gb: f64,
    /// Light mode turns itself on.
    slow: bool,
}

/// Four threads or fewer (two-core laptops, Intel N-series), or 8 GB of
/// memory or less. Apple silicon is fast enough with 8 GB.
fn slow(threads: usize, memory_gb: f64, apple_silicon: bool) -> bool {
    !apple_silicon && (threads <= 4 || memory_gb < 8.5)
}

#[tauri::command]
pub fn machine() -> Machine {
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
    let mut sys = sysinfo::System::new();
    sys.refresh_memory();
    let memory_gb = sys.total_memory() as f64 / (1u64 << 30) as f64;
    Machine { threads, memory_gb, slow: slow(threads, memory_gb, cfg!(all(target_os = "macos", target_arch = "aarch64"))) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slow_computers() {
        assert!(slow(4, 16.0, false)); // two cores, four threads
        assert!(slow(8, 7.9, false)); // 8 GB less what the graphics take
        assert!(!slow(8, 15.8, false));
        assert!(!slow(8, 8.0, true)); // M1 Air
    }

    #[test]
    fn reads_this_computer() {
        let m = machine();
        assert!(m.threads >= 1 && m.memory_gb > 0.5);
    }
}
