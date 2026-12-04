//! The eyes follow the pointer (SPEC §4). While the UI asks for it (`gaze_follow`, only while
//! the eyes are awake and at rest or listening), a thread reads the pointer and sends `ui`
//! `{ kind: "gaze", x, y }` (logical px from the main window's top-left) when it has moved by
//! `MIN_MOVE` or more. It reads 20 times a second while the pointer moves and slows to about 7
//! once it has been still for `SETTLE`. It stops reading under a fullscreen app or while the
//! window is hidden. Otherwise the thread is parked, so asleep or busy eyes cost nothing.
//!
//! Reading the cursor is one cheap OS call. The window's place, scale and visibility are not:
//! each is a round trip to the main thread. So they are read again only when the cursor has
//! moved and the copy is older than `WINDOW_FRESH`, or when it is older than `WINDOW_STALE`
//! (the window can move or hide on its own: a bring, a snap, the hide hotkey). A still pointer
//! costs one cursor read per tick and no main-thread work.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::thread::Thread;
use std::time::{Duration, Instant};

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

/// Read rate while the pointer moves, and once it has been still for `SETTLE`.
const FAST: Duration = Duration::from_millis(50);
const SLOW: Duration = Duration::from_millis(150);
const SETTLE: Duration = Duration::from_secs(2);
/// Smallest move, in logical px, that is worth an event: the eyes' easing covers the rest.
const MIN_MOVE: f64 = 4.0;
/// How old the window's place may be while the pointer moves, and while it is still.
const WINDOW_FRESH: Duration = Duration::from_millis(250);
const WINDOW_STALE: Duration = Duration::from_secs(2);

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

/// True when `now` is the first position or has moved at least `MIN_MOVE` from the last one sent.
fn moved_enough(last: Option<(f64, f64)>, now: (f64, f64)) -> bool {
    match last {
        None => true,
        Some(l) => (now.0 - l.0).hypot(now.1 - l.1) >= MIN_MOVE,
    }
}

/// Whether to read the window's place again: the cursor moved and the copy is a little old, or
/// the copy is old whatever the cursor did. Never read yet means read now.
fn window_due(cursor_moved: bool, age: Option<Duration>) -> bool {
    match age {
        None => true,
        Some(age) => age >= WINDOW_STALE || (cursor_moved && age >= WINDOW_FRESH),
    }
}

/// The main window's top-left (physical px) and scale, or `None` while it is hidden.
type Placement = Option<((i32, i32), f64)>;

fn placement(app: &AppHandle) -> Placement {
    let window = app.get_webview_window(crate::window::MAIN)?;
    match (
        window.is_visible(),
        window.inner_position(),
        window.scale_factor(),
    ) {
        (Ok(true), Ok(pos), Ok(scale)) => Some(((pos.x, pos.y), scale)),
        _ => None,
    }
}

/// How long to wait before the next read, given how long the pointer has been still.
fn next_read(still_for: Duration) -> Duration {
    if still_for < SETTLE {
        FAST
    } else {
        SLOW
    }
}

fn run(app: &AppHandle) {
    let mut last: Option<(f64, f64)> = None;
    let mut last_move = Instant::now();
    let mut last_cursor: Option<(i32, i32)> = None;
    let mut window: Option<(Instant, Placement)> = None;
    loop {
        if !ON.load(Ordering::SeqCst) {
            last = None;
            last_cursor = None;
            window = None;
            std::thread::park();
            continue;
        }
        if crate::fullscreen::active() {
            last = None;
            last_cursor = None;
            std::thread::sleep(SLOW);
            continue;
        }
        if let Some(cursor) = crate::platform::cursor_position() {
            let cursor_moved = last_cursor != Some(cursor);
            last_cursor = Some(cursor);
            if window_due(cursor_moved, window.map(|(at, _)| at.elapsed())) {
                window = Some((Instant::now(), placement(app)));
            }
            if let Some((_, Some((pos, scale)))) = window {
                let at = relative(cursor, pos, scale);
                if moved_enough(last, at) {
                    last = Some(at);
                    last_move = Instant::now();
                    let _ = app.emit_to(
                        crate::window::MAIN,
                        "ui",
                        &json!({ "kind": "gaze", "x": at.0.round(), "y": at.1.round() }),
                    );
                }
            }
        }
        std::thread::sleep(next_read(last_move.elapsed()));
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

    #[test]
    fn only_meaningful_moves_are_sent() {
        assert!(moved_enough(None, (0.0, 0.0)));
        assert!(!moved_enough(Some((10.0, 10.0)), (12.0, 12.0)));
        assert!(moved_enough(Some((10.0, 10.0)), (14.0, 10.0)));
    }

    #[test]
    fn reads_slow_down_once_the_pointer_is_still() {
        assert_eq!(next_read(Duration::ZERO), FAST);
        assert_eq!(next_read(SETTLE - Duration::from_millis(1)), FAST);
        assert_eq!(next_read(SETTLE), SLOW);
        assert!(SLOW > FAST);
    }

    #[test]
    fn the_window_is_read_rarely() {
        assert!(window_due(false, None), "first read");
        assert!(
            !window_due(false, Some(Duration::from_millis(1500))),
            "still pointer, fresh copy"
        );
        assert!(
            window_due(false, Some(WINDOW_STALE)),
            "still pointer, stale copy"
        );
        assert!(
            !window_due(true, Some(Duration::from_millis(100))),
            "moving, just read"
        );
        assert!(window_due(true, Some(WINDOW_FRESH)), "moving, a little old");
    }
}
