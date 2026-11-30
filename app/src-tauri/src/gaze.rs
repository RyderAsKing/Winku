//! The eyes follow the pointer (SPEC §4). While the UI asks for it (`gaze_follow`, only while
//! the eyes are awake and at rest or listening), a thread reads the pointer about 25 times a
//! second and, when it has moved, sends `ui` `{ kind: "gaze", x, y }`: logical px from the main
//! window's top-left. Otherwise the thread is parked, so asleep or busy eyes cost nothing.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::thread::Thread;
use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

const EVERY: Duration = Duration::from_millis(40);

static ON: AtomicBool = AtomicBool::new(false);
static POLLER: OnceLock<Thread> = OnceLock::new();

/// Start (true) or stop (false) reporting the pointer.
pub fn follow(app: &AppHandle, on: bool) {
    ON.store(on, Ordering::SeqCst);
    let poller = POLLER.get_or_init(|| {
        let app = app.clone();
        std::thread::Builder::new()
            .name("gaze".into())
            .spawn(move || run(&app))
            .expect("failed to start the gaze thread")
            .thread()
            .clone()
    });
    if on {
        poller.unpark();
    }
}

/// The pointer relative to the window, in logical px. The platform reports physical px, except
/// macOS, which reports points; the window position is always physical.
fn relative(cursor: (i32, i32), window: (i32, i32), scale: f64) -> (f64, f64) {
    let scale = if scale > 0.0 { scale } else { 1.0 };
    if cfg!(target_os = "macos") {
        (
            f64::from(cursor.0) - f64::from(window.0) / scale,
            f64::from(cursor.1) - f64::from(window.1) / scale,
        )
    } else {
        (
            f64::from(cursor.0 - window.0) / scale,
            f64::from(cursor.1 - window.1) / scale,
        )
    }
}

fn run(app: &AppHandle) {
    let mut last = None;
    loop {
        if !ON.load(Ordering::SeqCst) {
            last = None;
            std::thread::park();
            continue;
        }
        let cursor = crate::platform::cursor_position();
        if cursor.is_some() && cursor != last {
            last = cursor;
            if let (Some(cursor), Some(window)) =
                (cursor, app.get_webview_window(crate::window::MAIN))
            {
                if let (Ok(true), Ok(pos), Ok(scale)) = (
                    window.is_visible(),
                    window.inner_position(),
                    window.scale_factor(),
                ) {
                    let (x, y) = relative(cursor, (pos.x, pos.y), scale);
                    let _ = app.emit_to(
                        crate::window::MAIN,
                        "ui",
                        &json!({ "kind": "gaze", "x": x.round(), "y": y.round() }),
                    );
                }
            }
        }
        std::thread::sleep(EVERY);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relative_to_the_window_in_logical_px() {
        let (x, y) = relative((300, 200), (100, 100), 2.0);
        if cfg!(target_os = "macos") {
            assert_eq!((x, y), (250.0, 150.0));
        } else {
            assert_eq!((x, y), (100.0, 50.0));
        }
        assert_eq!(relative((10, 10), (0, 0), 0.0), (10.0, 10.0));
    }
}
