// Prevents an extra console window on Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Beside You desktop shell: the notch bar at the top of the screen, the transparent overlay
//! for circling, the hold-to-talk key and the one screenshot. It never clicks or types into
//! other apps: the overlay only draws, and it lets clicks through except while the key is held.

mod capture;
mod settings;
mod sidecar;

use serde::Serialize;
use settings::{Settings, HOTKEY_CHOICES};
use std::path::PathBuf;
use std::process::Child;
use std::sync::Mutex;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, RunEvent, State,
    WebviewWindow,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

const NOTCH_TOP_MARGIN: i32 = 8;

#[derive(Default)]
struct Inner {
    hotkey: Option<Shortcut>,
    holding: bool,
    escape_on: bool,
    /// A physical point on the monitor the user was looking at when they pressed the key.
    capture_point: (i32, i32),
}

struct AppState {
    settings_path: PathBuf,
    settings: Mutex<Settings>,
    inner: Mutex<Inner>,
    backend: Mutex<Option<Child>>,
}

#[derive(Clone, Serialize)]
struct HotkeyEvent {
    state: &'static str, // "pressed" | "released"
}

#[derive(Serialize)]
struct SettingsView {
    hotkey: String,
    choices: Vec<&'static str>,
}

fn window(app: &AppHandle, label: &str) -> Result<WebviewWindow, String> {
    app.get_webview_window(label).ok_or_else(|| format!("window {label} missing"))
}

/// Put the overlay over the monitor under the mouse and make it catch the mouse for circling.
fn start_holding(app: &AppHandle) -> Result<(), String> {
    let overlay = window(app, "overlay")?;
    let cursor = app.cursor_position().map_err(|e| e.to_string())?;
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let monitor = monitors
        .iter()
        .find(|m| {
            let (p, s) = (m.position(), m.size());
            cursor.x >= p.x as f64
                && cursor.y >= p.y as f64
                && cursor.x < (p.x + s.width as i32) as f64
                && cursor.y < (p.y + s.height as i32) as f64
        })
        .or(monitors.first())
        .ok_or("no monitor found")?;
    let (pos, size) = (*monitor.position(), *monitor.size());
    overlay.set_position(PhysicalPosition::new(pos.x, pos.y)).map_err(|e| e.to_string())?;
    overlay.set_size(PhysicalSize::new(size.width, size.height)).map_err(|e| e.to_string())?;
    overlay.set_ignore_cursor_events(false).map_err(|e| e.to_string())?;
    overlay.show().map_err(|e| e.to_string())?;
    // Keep the notch above the overlay.
    if let Ok(notch) = window(app, "notch") {
        let _ = notch.set_always_on_top(true);
    }
    let state = app.state::<AppState>();
    state.inner.lock().unwrap().capture_point =
        (pos.x + size.width as i32 / 2, pos.y + size.height as i32 / 2);
    Ok(())
}

fn on_shortcut(app: &AppHandle, shortcut: &Shortcut, pressed: bool) {
    if shortcut.key == Code::Escape && shortcut.mods.is_empty() {
        if pressed {
            let _ = app.emit("escape", ());
        }
        return;
    }
    let state = app.state::<AppState>();
    let is_hotkey = state.inner.lock().unwrap().hotkey.as_ref() == Some(shortcut);
    if !is_hotkey {
        return;
    }
    if pressed {
        // Windows repeats the press while the key is held: act on the first one only.
        let first = {
            let mut inner = state.inner.lock().unwrap();
            !std::mem::replace(&mut inner.holding, true)
        };
        if first {
            if let Err(e) = start_holding(app) {
                eprintln!("could not start circling: {e}");
            }
            let _ = app.emit("hotkey", HotkeyEvent { state: "pressed" });
        }
    } else {
        state.inner.lock().unwrap().holding = false;
        if let Ok(overlay) = window(app, "overlay") {
            let _ = overlay.set_ignore_cursor_events(true);
        }
        let _ = app.emit("hotkey", HotkeyEvent { state: "released" });
    }
}

fn register_hotkey(app: &AppHandle, key: &str) -> Result<(), String> {
    let shortcut: Shortcut = key.parse().map_err(|e| format!("{key}: {e}"))?;
    let state = app.state::<AppState>();
    let old = state.inner.lock().unwrap().hotkey.take();
    if let Some(old) = old {
        let _ = app.global_shortcut().unregister(old);
    }
    app.global_shortcut()
        .register(shortcut)
        .map_err(|e| format!("{key} is already used by another app ({e})"))?;
    state.inner.lock().unwrap().hotkey = Some(shortcut);
    Ok(())
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> SettingsView {
    SettingsView { hotkey: state.settings.lock().unwrap().hotkey.clone(), choices: HOTKEY_CHOICES.to_vec() }
}

#[tauri::command]
fn set_hotkey(app: AppHandle, state: State<AppState>, hotkey: String) -> Result<SettingsView, String> {
    if !HOTKEY_CHOICES.contains(&hotkey.as_str()) {
        return Err(format!("{hotkey} is not one of the offered keys"));
    }
    let previous = state.settings.lock().unwrap().hotkey.clone();
    if let Err(e) = register_hotkey(&app, &hotkey) {
        let _ = register_hotkey(&app, &previous); // put the old key back
        return Err(e);
    }
    let mut settings = state.settings.lock().unwrap();
    settings.hotkey = hotkey;
    settings.save(&state.settings_path).map_err(|e| e.to_string())?;
    Ok(SettingsView { hotkey: settings.hotkey.clone(), choices: HOTKEY_CHOICES.to_vec() })
}

/// Take the one screenshot of the monitor the user was looking at. Base64 PNG, memory only.
#[tauri::command]
async fn capture_screen(state: State<'_, AppState>) -> Result<String, String> {
    let (x, y) = state.inner.lock().unwrap().capture_point;
    tauri::async_runtime::spawn_blocking(move || {
        let image = capture::capture_monitor_at(x, y)?;
        let png = capture::encode_png(image, capture::MAX_SIDE)?;
        Ok(capture::to_base64(&png))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Esc is only taken over while the app is doing something, so it keeps working elsewhere.
#[tauri::command]
fn set_escape(app: AppHandle, state: State<AppState>, active: bool) -> Result<(), String> {
    let mut inner = state.inner.lock().unwrap();
    if inner.escape_on == active {
        return Ok(());
    }
    let esc = Shortcut::new(None, Code::Escape);
    if active {
        app.global_shortcut().register(esc).map_err(|e| e.to_string())?;
    } else {
        let _ = app.global_shortcut().unregister(esc);
    }
    inner.escape_on = active;
    Ok(())
}

#[tauri::command]
fn hide_overlay(app: AppHandle) -> Result<(), String> {
    let overlay = window(&app, "overlay")?;
    overlay.set_ignore_cursor_events(true).map_err(|e| e.to_string())?;
    overlay.hide().map_err(|e| e.to_string())
}

/// Resize the notch to fit its content and keep it centred at the top of the main screen.
#[tauri::command]
fn fit_notch(app: AppHandle, width: f64, height: f64) -> Result<(), String> {
    let notch = window(&app, "notch")?;
    let monitor = notch
        .primary_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("no primary monitor")?;
    let scale = monitor.scale_factor();
    notch.set_size(LogicalSize::new(width, height)).map_err(|e| e.to_string())?;
    let w = (width * scale) as i32;
    let x = monitor.position().x + (monitor.size().width as i32 - w) / 2;
    let y = monitor.position().y + (NOTCH_TOP_MARGIN as f64 * scale) as i32;
    notch.set_position(PhysicalPosition::new(x, y)).map_err(|e| e.to_string())
}

#[tauri::command]
fn backend_up() -> bool {
    sidecar::backend_is_up()
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

fn start_backend(state: &AppState, exe_dir: PathBuf) {
    if sidecar::backend_is_up() {
        return; // someone already runs one (Docker, a terminal...)
    }
    let env_cmd = std::env::var("BESIDE_YOU_BACKEND_CMD").ok();
    match sidecar::find_backend(&exe_dir, &sidecar::repo_backend_dir(), env_cmd) {
        Some(launch) => match sidecar::spawn(&launch) {
            Ok(child) => *state.backend.lock().unwrap() = Some(child),
            Err(e) => eprintln!("could not start the backend: {e}"),
        },
        None => eprintln!("no backend found; start it yourself on {}", sidecar::BACKEND_ADDR),
    }
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    on_shortcut(app, shortcut, event.state() == ShortcutState::Pressed)
                })
                .build(),
        )
        .setup(|app| {
            let settings_path = app.path().app_config_dir()?.join("settings.json");
            let settings = Settings::load(&settings_path);
            let hotkey = settings.hotkey.clone();
            app.manage(AppState {
                settings_path,
                settings: Mutex::new(settings),
                inner: Mutex::new(Inner::default()),
                backend: Mutex::new(None),
            });

            let exe_dir = std::env::current_exe()?.parent().map(PathBuf::from).unwrap_or_default();
            start_backend(&app.state::<AppState>(), exe_dir);

            let handle = app.handle().clone();
            if let Err(e) = register_hotkey(&handle, &hotkey) {
                eprintln!("hotkey: {e}");
                let _ = handle.emit("hotkey-error", e);
            }
            window(&handle, "overlay")?.set_ignore_cursor_events(true)?;
            fit_notch(handle.clone(), 460.0, 64.0)?;
            window(&handle, "notch")?.show()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            set_hotkey,
            capture_screen,
            set_escape,
            hide_overlay,
            fit_notch,
            backend_up,
            quit
        ])
        .build(tauri::generate_context!())
        .expect("error while building Beside You");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            if let Some(mut child) = app.state::<AppState>().backend.lock().unwrap().take() {
                let _ = child.kill();
            }
        }
    });
}
