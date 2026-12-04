//! Lively eyes, shell side (SPEC §4): the text caret of the app you type in, sent to the eyes as
//! a `caret` event in logical px from the main window's top-left. (The pointer is `gaze.rs`.)
//!
//! One thread, asleep on a condvar unless there is something to read. It reads the caret a few
//! times a second, and only for `TYPING_MS` after a key press that `hint` saw through Raw Input.
//! Events go out only when the position moved by `MIN_MOVE` or more. Nothing runs while the
//! eyes are hidden or asleep (the UI says so through `eyes_awake`), or a fullscreen app has
//! focus. The one other job: while the eyes sleep, the cursor is read every 250 ms and a single
//! `pointer-near` event wakes them when it comes within `WAKE_DISTANCE_PX` of the pill. No UI
//! Automation anywhere (ARCHITECTURE "Chromium cost").

use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU64, Ordering};
use std::sync::{Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use crate::settings::Settings;

/// Smallest move, in logical px, that is worth an event.
const MIN_MOVE: f64 = 6.0;
/// The caret is read only this long after the last key press.
const TYPING_MS: u64 = 3000;
const CARET_EVERY: Duration = Duration::from_millis(250);

/// While the eyes sleep, the cursor is read this often and nothing else.
const SLEEP_POLL: Duration = Duration::from_millis(250);

/// How near the pointer wakes sleeping eyes, in logical px (no setting: it reacts to the mouse).
pub const WAKE_DISTANCE_PX: f64 = 48.0;

/// Wake distance in logical px while waking for a near pointer is live (the eyes shown), else -1.
static WAKE_DISTANCE: AtomicI32 = AtomicI32::new(-1);
/// `pointer-near` was sent for this sleep; cleared when the eyes are awake again.
static NEAR_SENT: AtomicBool = AtomicBool::new(false);
static CARET_ON: AtomicBool = AtomicBool::new(false);
static AWAKE: AtomicBool = AtomicBool::new(true);
static LAST_KEY: AtomicU64 = AtomicU64::new(0);
static START: OnceLock<Instant> = OnceLock::new();
static GATE: (Mutex<()>, Condvar) = (Mutex::new(()), Condvar::new());

fn now_ms() -> u64 {
    START.get_or_init(Instant::now).elapsed().as_millis() as u64 + 1
}

/// Whether the caret glance is live for these settings: the eyes shown, on Windows.
pub fn caret_for(settings: &Settings) -> bool {
    !settings.eyes.hidden && cfg!(windows)
}

/// The wake distance (logical px) while sleeping eyes should wake for a near pointer: whenever
/// the eyes are shown.
pub fn wake_for(settings: &Settings) -> Option<f64> {
    (!settings.eyes.hidden).then_some(WAKE_DISTANCE_PX)
}

/// Applies the settings; called at start and whenever they change.
pub fn apply(settings: &Settings) {
    CARET_ON.store(caret_for(settings), Ordering::SeqCst);
    WAKE_DISTANCE.store(
        wake_for(settings).map_or(-1, |d| d.round() as i32),
        Ordering::SeqCst,
    );
    wake();
}

/// The UI says whether the eyes are awake (not asleep, motion allowed).
pub fn set_awake(awake: bool) {
    if awake {
        NEAR_SENT.store(false, Ordering::SeqCst);
    }
    if AWAKE.swap(awake, Ordering::SeqCst) != awake {
        wake();
    }
}

/// A key went down somewhere (from the Raw Input watcher): the caret is worth a look for a while.
pub fn key_pressed() {
    if !CARET_ON.load(Ordering::Relaxed) {
        return;
    }
    LAST_KEY.store(now_ms(), Ordering::Relaxed);
    wake();
}

/// Re-evaluates what to do (fullscreen changed, settings changed, a key came).
pub fn wake() {
    let _guard = GATE.0.lock().unwrap_or_else(|e| e.into_inner());
    GATE.1.notify_all();
}

fn wait(timeout: Option<Duration>) {
    let guard = GATE.0.lock().unwrap_or_else(|e| e.into_inner());
    match timeout {
        Some(t) => drop(
            GATE.1
                .wait_timeout(guard, t)
                .unwrap_or_else(|e| e.into_inner()),
        ),
        None => drop(GATE.1.wait(guard).unwrap_or_else(|e| e.into_inner())),
    }
}

/// A screen position (physical px) in logical px from the window's top-left corner.
pub fn to_logical(point: (i32, i32), origin: (i32, i32), scale: f64) -> (f64, f64) {
    let s = if scale > 0.0 { scale } else { 1.0 };
    (
        f64::from(point.0 - origin.0) / s,
        f64::from(point.1 - origin.1) / s,
    )
}

/// True when `now` is the first position or has moved at least `MIN_MOVE` from the last one sent.
pub fn moved_enough(last: Option<(f64, f64)>, now: (f64, f64)) -> bool {
    match last {
        None => true,
        Some(l) => (now.0 - l.0).hypot(now.1 - l.1) >= MIN_MOVE,
    }
}

fn typing_recent() -> bool {
    let last = LAST_KEY.load(Ordering::Relaxed);
    last != 0 && now_ms().saturating_sub(last) < TYPING_MS
}

pub fn start(app: &AppHandle) {
    if START.set(Instant::now()).is_err() {
        return;
    }
    apply(&app.state::<crate::settings::Store>().get());
    let app = app.clone();
    std::thread::spawn(move || run(&app));
}

fn emit(app: &AppHandle, event: &str, at: (f64, f64)) {
    let _ = app.emit_to(
        crate::window::MAIN,
        event,
        &json!({ "x": at.0.round(), "y": at.1.round() }),
    );
}

/// Tells the UI the pointer is near the pill: wake the eyes.
fn emit_near(app: &AppHandle) {
    let _ = app.emit_to(crate::window::MAIN, "pointer-near", ());
}

/// Whether a sleeping-eyes check should ask where the pill is: only when the cursor moved since
/// the last check (`pill_near` lists the monitors, a round trip to the main thread).
fn near_check_due(last: Option<(i32, i32)>, now: (i32, i32)) -> bool {
    last != Some(now)
}

fn run(app: &AppHandle) {
    let mut last_caret: Option<(f64, f64)> = None;
    let mut last_cursor: Option<(i32, i32)> = None;
    loop {
        let awake = AWAKE.load(Ordering::SeqCst);
        let wake_distance = WAKE_DISTANCE.load(Ordering::SeqCst);
        if !awake && wake_distance >= 0 && !crate::fullscreen::active() {
            // Asleep: read the cursor slowly, nothing else, until it comes near once.
            last_caret = None;
            if NEAR_SENT.load(Ordering::SeqCst) {
                wait(None);
                continue;
            }
            if let Some(p) = crate::platform::cursor_position() {
                let due = near_check_due(last_cursor, p);
                last_cursor = Some(p);
                if due && crate::window::pill_near(app, p, f64::from(wake_distance)) {
                    NEAR_SENT.store(true, Ordering::SeqCst);
                    emit_near(app);
                    continue;
                }
            }
            wait(Some(SLEEP_POLL));
            continue;
        }
        last_cursor = None;
        let live = CARET_ON.load(Ordering::SeqCst) && awake && !crate::fullscreen::active();
        if !live || !typing_recent() {
            last_caret = None;
            wait(None);
            continue;
        }
        let Some(window) = app.get_webview_window(crate::window::MAIN) else {
            wait(Some(Duration::from_secs(1)));
            continue;
        };
        let origin = window.outer_position().ok().map(|p| (p.x, p.y));
        let scale = window.scale_factor().unwrap_or(1.0);
        if let (Some(origin), Some(p)) = (origin, crate::platform::caret_position()) {
            let at = to_logical(p, origin, scale);
            if moved_enough(last_caret, at) {
                last_caret = Some(at);
                emit(app, "caret", at);
            }
        }
        wait(Some(CARET_EVERY));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_physical_to_logical_from_the_window_corner() {
        assert_eq!(to_logical((1100, 500), (1000, 400), 2.0), (50.0, 50.0));
        assert_eq!(to_logical((90, 10), (100, 20), 1.0), (-10.0, -10.0));
        assert_eq!(to_logical((10, 10), (0, 0), 0.0), (10.0, 10.0));
    }

    #[test]
    fn only_meaningful_moves_are_sent() {
        assert!(moved_enough(None, (0.0, 0.0)));
        assert!(!moved_enough(Some((10.0, 10.0)), (13.0, 12.0)));
        assert!(moved_enough(Some((10.0, 10.0)), (16.0, 10.0)));
    }

    #[test]
    fn a_still_cursor_is_not_checked_again() {
        assert!(near_check_due(None, (5, 5)));
        assert!(!near_check_due(Some((5, 5)), (5, 5)));
        assert!(near_check_due(Some((5, 5)), (6, 5)));
    }

    #[test]
    fn waking_by_proximity_is_on_unless_hidden() {
        let mut s = Settings::default();
        assert_eq!(wake_for(&s), Some(WAKE_DISTANCE_PX));
        s.eyes.hidden = true;
        assert_eq!(wake_for(&s), None, "hidden");
    }

    #[test]
    fn caret_glance_follows_the_settings() {
        let mut s = Settings::default();
        assert_eq!(caret_for(&s), cfg!(windows));
        s.eyes.hidden = true;
        assert!(!caret_for(&s));
    }
}
