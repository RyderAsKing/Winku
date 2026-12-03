//! Hides the resting pill while a fullscreen app has focus (docs/ARCHITECTURE.md "Shipping").
//! Windows checks the foreground window on every foreground change (a WinEvent hook) and when
//! Explorer reports a fullscreen app opening or closing (an appbar notification); no polling.
//! On X11 the window manager marks fullscreen windows (`_NET_WM_STATE_FULLSCREEN`), and a thread
//! waits for the active window, or its state, to change. Other platforms never report fullscreen.

// The geometry check is Windows-only; X11 asks the window manager.
#![cfg_attr(not(windows), allow(dead_code))]

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use tauri::{AppHandle, Manager};

static ACTIVE: AtomicBool = AtomicBool::new(false);

/// The last report: a fullscreen app has focus, and on which monitor when known (X11 and macOS
/// don't say).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Seen {
    pub on: bool,
    pub monitor: Option<Bounds>,
}

static SEEN: Mutex<Seen> = Mutex::new(Seen {
    on: false,
    monitor: None,
});

/// Whether the pill should hide for what was seen, per `eyes.hideOnFullscreen`: `"never"`;
/// `"any"` monitor; or `"screen"`, only a fullscreen app on the pill's own monitor (a monitor
/// that isn't known, or a pill not placed yet, counts as the pill's). `pill`: its centre, physical px.
pub fn hides(policy: &str, seen: Seen, pill: Option<(f64, f64)>) -> bool {
    if !seen.on || policy == "never" {
        return false;
    }
    if policy == "any" {
        return true;
    }
    match (seen.monitor, pill) {
        (Some(m), Some((x, y))) => {
            x >= m.left as f64 && x < m.right as f64 && y >= m.top as f64 && y < m.bottom as f64
        }
        _ => true,
    }
}

/// Whether the pill is hiding for a fullscreen app right now (its animations and polling stop too).
pub fn active() -> bool {
    ACTIVE.load(Ordering::SeqCst)
}

/// Screen rectangle as left, top, right, bottom (physical px).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Bounds {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

/// Desktop and shell windows: these cover the monitor but aren't a fullscreen app.
pub fn is_shell_class(class: &str) -> bool {
    matches!(
        class,
        "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
    )
}

/// True when the foreground window covers its whole monitor and isn't the shell or Winku.
pub fn is_fullscreen(class: &str, own: bool, window: Bounds, monitor: Bounds) -> bool {
    !own && !is_shell_class(class)
        && monitor.right > monitor.left
        && monitor.bottom > monitor.top
        && window.left <= monitor.left
        && window.top <= monitor.top
        && window.right >= monitor.right
        && window.bottom >= monitor.bottom
}

/// Records a report from the platform watcher and decides again.
fn seen(app: &AppHandle, now: Seen) {
    *SEEN.lock().unwrap_or_else(|e| e.into_inner()) = now;
    refresh(app);
}

/// Decides again whether the pill hides: after a report, a change of the setting, or the pill
/// moving to another monitor.
pub fn refresh(app: &AppHandle) {
    let now = *SEEN.lock().unwrap_or_else(|e| e.into_inner());
    let policy = app
        .state::<crate::settings::Store>()
        .get()
        .eyes
        .hide_on_fullscreen;
    changed(app, hides(&policy, now, crate::window::pill_centre(app)));
}

/// Records a change and re-applies the pill's visibility on the main thread.
fn changed(app: &AppHandle, fullscreen: bool) {
    if ACTIVE.swap(fullscreen, Ordering::SeqCst) == fullscreen {
        return;
    }
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || crate::window::apply_eyes_visibility(&handle));
}

#[cfg(windows)]
pub fn start(app: &AppHandle) {
    let app = app.clone();
    crate::platform::watch_foreground(Box::new(move |class, own, window, monitor| {
        let on = is_fullscreen(class, own, window, monitor);
        seen(
            &app,
            Seen {
                on,
                monitor: on.then_some(monitor),
            },
        );
    }));
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
pub fn start(app: &AppHandle) {
    let app = app.clone();
    crate::platform::watch_fullscreen(Box::new(move |on| seen(&app, Seen { on, monitor: None })));
}

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
pub fn start(_app: &AppHandle) {}

#[cfg(test)]
mod tests {
    use super::*;

    const MONITOR: Bounds = Bounds {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1080,
    };

    #[test]
    fn by_default_only_a_fullscreen_app_on_the_pills_own_screen_hides_it() {
        let left = Bounds {
            left: -1708,
            top: 384,
            right: 0,
            bottom: 1344,
        };
        let on_main = Seen {
            on: true,
            monitor: Some(MONITOR),
        };
        let pill_on_left = Some((-558.0, 480.0));
        let pill_on_main = Some((1700.0, 900.0));
        assert!(!hides("screen", on_main, pill_on_left));
        assert!(hides("screen", on_main, pill_on_main));
        let on_left = Seen {
            on: true,
            monitor: Some(left),
        };
        assert!(hides("screen", on_left, pill_on_left));
        // Not knowing the monitor or the pill: hide, as before.
        assert!(hides(
            "screen",
            Seen {
                on: true,
                monitor: None
            },
            pill_on_left
        ));
        assert!(hides("screen", on_main, None));
        assert!(hides("any", on_main, pill_on_left));
        assert!(!hides("never", on_main, pill_on_main));
        assert!(!hides("screen", Seen::default(), pill_on_main));
        assert!(!hides("any", Seen::default(), pill_on_main));
    }

    #[test]
    fn covering_the_monitor_is_fullscreen() {
        assert!(is_fullscreen("UnityWndClass", false, MONITOR, MONITOR));
        let bigger = Bounds {
            left: -8,
            top: -8,
            right: 1928,
            bottom: 1088,
        };
        assert!(is_fullscreen("Chrome_WidgetWin_1", false, bigger, MONITOR));
    }

    #[test]
    fn maximized_or_smaller_is_not() {
        let maximized = Bounds {
            bottom: 1040,
            ..MONITOR
        };
        assert!(!is_fullscreen("Notepad", false, maximized, MONITOR));
        let second = Bounds {
            left: 1920,
            right: 3840,
            ..MONITOR
        };
        assert!(!is_fullscreen("Notepad", false, second, MONITOR));
    }

    #[test]
    fn shell_and_own_windows_are_excluded() {
        for class in ["Progman", "WorkerW", "Shell_TrayWnd"] {
            assert!(!is_fullscreen(class, false, MONITOR, MONITOR));
        }
        assert!(!is_fullscreen("Tauri Window", true, MONITOR, MONITOR));
        let empty = Bounds {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        };
        assert!(!is_fullscreen("X", false, empty, empty));
    }
}
