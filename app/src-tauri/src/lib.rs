mod actions;
mod capture;
mod clipboard;
mod clipboard_history;
mod commands;
mod drop;
mod engine;
mod eyes_fx;
mod fullscreen;
mod gaze;
mod hint;
mod hotkeys;
mod menu;
mod platform;
mod recall;
mod scheduler;
mod secrets;
mod settings;
mod tasks;
mod update;
mod visuals;
mod voice;
mod window;

use tauri::{Manager, RunEvent, WindowEvent};

pub fn run() {
    #[cfg(target_os = "linux")]
    platform::force_x11_backend();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(hotkeys::handle)
                .build(),
        )
        .register_uri_scheme_protocol(visuals::SCHEME, |ctx, request| {
            match ctx.app_handle().path().data_dir() {
                Ok(dir) => visuals::serve(&dir.join("winku"), &request),
                Err(_) => visuals::serve(std::path::Path::new(""), &request),
            }
        })
        .setup(|app| {
            let data_dir = app.path().data_dir()?.join("winku");
            // Jobs load before the engine is ready; their notices wait for its `ready`.
            app.manage(scheduler::Scheduler::open(data_dir.clone()));
            app.manage(settings::Store::open(data_dir));
            app.manage(window::WindowState::default());
            app.manage(hotkeys::HotkeyState::default());
            app.manage(engine::Engine::new());
            app.manage(actions::Actions::default());
            app.manage(capture::NowState::default());
            app.manage(voice::Voice::default());
            app.manage(recall::Recall::default());
            app.manage(update::Updates::default());

            #[cfg(target_os = "macos")]
            {
                // No Dock icon or app menu (the bundle's Info.plist says so too; this covers
                // `tauri dev`), and the eyes follow the user to every Space.
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                if let Some(main) = app.get_webview_window(window::MAIN) {
                    let _ = main.set_visible_on_all_workspaces(true);
                    platform::join_fullscreen_spaces(&main);
                }
                platform::request_accessibility();
            }
            let handle = app.handle();
            let current = app.state::<settings::Store>().get();
            hotkeys::register_all(handle, &current);
            #[cfg(windows)]
            if let Some(main) = app.get_webview_window(window::MAIN) {
                if let Ok(hwnd) = main.hwnd() {
                    platform::plain_frame(platform::WindowHandle(hwnd.0 as isize));
                }
            }
            window::place_pill(handle)?;
            window::set_mode(handle, window::Mode::Pill)?;
            engine::Engine::start(handle)?;
            scheduler::start(handle);
            commands::apply_launch_at_login(handle, current.launch_at_login);
            fullscreen::start(handle);
            hint::start(handle);
            eyes_fx::start(handle);
            platform::watch_clipboard();
            update::start(handle);
            Ok(())
        })
        .on_menu_event(menu::on_menu_event)
        .on_window_event(|window, event| {
            if window.label() == window::SETTINGS
                && matches!(
                    event,
                    WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
                )
            {
                voice::mic_test_stop(window.app_handle());
            }
            if window.label() == window::MAIN {
                match event {
                    WindowEvent::Moved(_) => window::on_moved(window.app_handle()),
                    WindowEvent::DragDrop(drag) => drop::on_drag_drop(window.app_handle(), drag),
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::engine_send,
            commands::engine_call,
            commands::engine_respond,
            commands::search_test,
            commands::settings_get,
            commands::settings_set,
            commands::eyes_awake,
            commands::settings_reset,
            commands::pill_reset_position,
            commands::secret_set,
            commands::secret_clear,
            commands::secret_present,
            commands::now_line,
            commands::screenshot,
            commands::window_mode,
            commands::window_shape,
            commands::window_layout,
            commands::window_drag,
            commands::open_window,
            commands::context_menu,
            commands::hotkeys_status,
            commands::hotkeys_altgr,
            commands::open_external,
            commands::open_visual,
            commands::open_data_path,
            commands::speak,
            commands::stop_speaking,
            commands::voice_os_voices,
            commands::audio_devices,
            commands::mic_test_start,
            commands::mic_test_stop,
            commands::voice_models,
            commands::voice_model_download,
            commands::voice_model_remove,
            commands::memory_model_status,
            commands::memory_model_download,
            commands::memory_model_remove,
            commands::update_status,
            commands::update_check,
            commands::update_restart,
            commands::tasks_list,
            commands::task_cancel,
            commands::draft_state,
            commands::gaze_follow,
        ])
        .build(tauri::generate_context!())
        .expect("failed to build Winku")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                scheduler::shutdown(app);
                if let Some(engine) = app.try_state::<engine::Engine>() {
                    engine.shutdown();
                }
            }
        });
}
