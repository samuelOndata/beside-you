// Prevents an extra console window on Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Halo desktop shell: the notch, the transparent overlay for circling and highlights,
//! the talk key and the one screenshot. It never clicks or types into other apps: the overlay
//! only draws, and it lets clicks through except while the key is held or a question is typed
//! under a circle.

mod capture;
mod keys;
mod layout;
mod notes;
mod selection;
mod settings;
mod voice;
mod sidecar;

use layout::Rect;
use serde::Serialize;
use settings::{validate_hotkey, Settings, DEFAULT_HOTKEY};
use std::path::PathBuf;
use std::process::Child;
use std::sync::Mutex;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, RunEvent,
    State, WebviewWindow,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

#[derive(Default)]
struct Inner {
    hotkey: Option<Shortcut>,
    holding: bool,
    escape_on: bool,
    /// The monitor the user was looking at when they pressed the key.
    monitor: Option<Rect>,
    /// Where the mouse pointer was when they let go, in physical pixels.
    pointer: Option<(f64, f64)>,
    /// Text the user selected in another app, while the Explain / Ask tile is offered.
    selected: Option<(String, (f64, f64))>,
    /// Where the mouse was while the bar was being dragged, up to the moment it was let go.
    drag_mouse: Option<(f64, f64)>,
}

struct AppState {
    settings_path: PathBuf,
    settings: Mutex<Settings>,
    inner: Mutex<Inner>,
    backend: Mutex<Option<Child>>,
    recorder: Mutex<voice::Recorder>,
}

#[derive(Clone, Serialize)]
struct HotkeyEvent {
    state: &'static str, // "pressed" | "released"
}

#[derive(Serialize)]
struct SettingsView {
    hotkey: String,
    default_hotkey: &'static str,
    notch_corner: String,
    tucked: String,
    tip_seen: bool,
    read_aloud: bool,
    selection_tile: bool,
    voice_input: bool,
    welcome_seen: bool,
    ai_provider: String,
    ai_models: std::collections::BTreeMap<String, String>,
    language: String,
}

impl SettingsView {
    fn of(s: &Settings) -> Self {
        Self {
            hotkey: s.hotkey.clone(),
            default_hotkey: DEFAULT_HOTKEY,
            notch_corner: s.notch_corner.clone(),
            tucked: s.tucked.clone(),
            tip_seen: s.tip_seen,
            read_aloud: s.read_aloud,
            selection_tile: s.selection_tile,
            voice_input: s.voice_input,
            welcome_seen: s.welcome_seen,
            ai_provider: s.ai_provider.clone(),
            ai_models: s.ai_models.clone(),
            language: s.language.clone(),
        }
    }
}

#[derive(Serialize)]
struct Capture {
    image: String,
    /// Mouse pointer as fractions (0 to 1) of the screenshot, if it was on that screen.
    pointer: Option<(f64, f64)>,
}

#[derive(Clone, Copy, PartialEq, Serialize)]
struct Cursor {
    /// Mouse pointer in physical screen pixels.
    x: f64,
    y: f64,
}

/// Tell the notch where the mouse is, about 25 times a second and only when it moved, so
/// Halo's eyes can follow it anywhere on the screen. Reading the pointer position does not
/// touch other apps.
fn stream_cursor(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last: Option<Cursor> = None;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(40));
            let Ok(p) = app.cursor_position() else { continue };
            let now = Cursor { x: p.x.round(), y: p.y.round() };
            if last != Some(now) {
                last = Some(now);
                let _ = app.emit_to("notch", "cursor", now);
            }
        }
    });
}

#[derive(Clone, Serialize)]
struct SnapSpots {
    /// Spots in the overlay's logical pixels: x, y, w, h.
    spots: Vec<(f64, f64, f64, f64)>,
}

fn window(app: &AppHandle, label: &str) -> Result<WebviewWindow, String> {
    app.get_webview_window(label).ok_or_else(|| format!("window {label} missing"))
}

fn rect_of(monitor: &Monitor) -> Rect {
    let (p, s) = (monitor.position(), monitor.size());
    Rect { x: p.x, y: p.y, w: s.width as i32, h: s.height as i32 }
}

fn monitor_under_cursor(app: &AppHandle) -> Result<Monitor, String> {
    let cursor = app.cursor_position().map_err(|e| e.to_string())?;
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    monitors
        .iter()
        .find(|m| {
            let r = rect_of(m);
            cursor.x >= r.x as f64
                && cursor.y >= r.y as f64
                && cursor.x < (r.x + r.w) as f64
                && cursor.y < (r.y + r.h) as f64
        })
        .or(monitors.first())
        .cloned()
        .ok_or_else(|| "no monitor found".into())
}

/// Cover a monitor with the overlay. `interactive` makes it catch the mouse.
fn cover(app: &AppHandle, rect: Rect, interactive: bool) -> Result<(), String> {
    let overlay = window(app, "overlay")?;
    overlay.set_position(PhysicalPosition::new(rect.x, rect.y)).map_err(|e| e.to_string())?;
    overlay.set_size(PhysicalSize::new(rect.w as u32, rect.h as u32)).map_err(|e| e.to_string())?;
    overlay.set_ignore_cursor_events(!interactive).map_err(|e| e.to_string())?;
    overlay.show().map_err(|e| e.to_string())?;
    if let Ok(notch) = window(app, "notch") {
        let _ = notch.set_always_on_top(true); // keep the notch above the overlay
    }
    Ok(())
}

fn start_holding(app: &AppHandle) -> Result<(), String> {
    let rect = rect_of(&monitor_under_cursor(app)?);
    cover(app, rect, true)?;
    let state = app.state::<AppState>();
    let mut inner = state.inner.lock().unwrap();
    inner.monitor = Some(rect);
    inner.pointer = None;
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
            if state.settings.lock().unwrap().voice_input {
                if let Err(e) = state.recorder.lock().unwrap().start() {
                    eprintln!("could not start listening: {e}");
                    let _ = app.emit_to("notch", "mic-error", e);
                }
            }
            let _ = app.emit("hotkey", HotkeyEvent { state: "pressed" });
        }
    } else {
        {
            let mut inner = state.inner.lock().unwrap();
            inner.holding = false;
            inner.pointer = app.cursor_position().ok().map(|p| (p.x, p.y));
        }
        if let Ok(overlay) = window(app, "overlay") {
            let _ = overlay.set_ignore_cursor_events(true);
        }
        let _ = app.emit("hotkey", HotkeyEvent { state: "released" });
    }
}

fn register_hotkey(app: &AppHandle, key: &str) -> Result<(), String> {
    let shortcut = validate_hotkey(key)?;
    let state = app.state::<AppState>();
    let old = state.inner.lock().unwrap().hotkey.take();
    if let Some(old) = old {
        let _ = app.global_shortcut().unregister(old);
    }
    app.global_shortcut()
        .register(shortcut)
        .map_err(|_| format!("{key} is already used by another app. Try another key."))?;
    state.inner.lock().unwrap().hotkey = Some(shortcut);
    Ok(())
}

fn save(state: &AppState, settings: &Settings) -> Result<(), String> {
    settings.save(&state.settings_path).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> SettingsView {
    SettingsView::of(&state.settings.lock().unwrap())
}

#[tauri::command]
fn set_hotkey(app: AppHandle, state: State<AppState>, hotkey: String) -> Result<SettingsView, String> {
    let previous = state.settings.lock().unwrap().hotkey.clone();
    if let Err(e) = register_hotkey(&app, &hotkey) {
        let _ = register_hotkey(&app, &previous); // put the old key back
        return Err(e);
    }
    let mut settings = state.settings.lock().unwrap();
    settings.hotkey = hotkey;
    save(&state, &settings)?;
    Ok(SettingsView::of(&settings))
}

#[tauri::command]
fn set_preferences(
    state: State<AppState>,
    tip_seen: Option<bool>,
    read_aloud: Option<bool>,
    selection_tile: Option<bool>,
    voice_input: Option<bool>,
    welcome_seen: Option<bool>,
    language: Option<String>,
) -> Result<SettingsView, String> {
    let mut settings = state.settings.lock().unwrap();
    if let Some(v) = tip_seen {
        settings.tip_seen = v;
    }
    if let Some(v) = read_aloud {
        settings.read_aloud = v;
    }
    if let Some(v) = selection_tile {
        settings.selection_tile = v;
    }
    if let Some(v) = voice_input {
        settings.voice_input = v;
    }
    if let Some(v) = welcome_seen {
        settings.welcome_seen = v;
    }
    if let Some(v) = language {
        if !settings::LANGUAGES.contains(&v.as_str()) {
            return Err(format!("Halo doesn't speak {v} yet"));
        }
        settings.language = v;
    }
    save(&state, &settings)?;
    Ok(SettingsView::of(&settings))
}

/// What was said while the key was held, as a base64 WAV, or nothing for a silent tap.
#[tauri::command]
async fn take_recording(state: State<'_, AppState>) -> Result<Option<String>, String> {
    let wav = state.recorder.lock().unwrap().finish();
    Ok(wav.map(|bytes| capture::to_base64(&bytes)))
}

/// Drop a recording that will not be used (Esc).
#[tauri::command]
fn discard_recording(state: State<AppState>) {
    state.recorder.lock().unwrap().discard();
}

/// Take the one screenshot of the monitor the user was looking at. Base64 PNG, memory only.
#[tauri::command]
async fn capture_screen(state: State<'_, AppState>) -> Result<Capture, String> {
    let (monitor, pointer) = {
        let inner = state.inner.lock().unwrap();
        (inner.monitor.ok_or("no screen chosen yet")?, inner.pointer)
    };
    let pointer = pointer.and_then(|(px, py)| {
        let fx = (px - monitor.x as f64) / monitor.w as f64;
        let fy = (py - monitor.y as f64) / monitor.h as f64;
        ((0.0..=1.0).contains(&fx) && (0.0..=1.0).contains(&fy)).then_some((fx, fy))
    });
    let image = tauri::async_runtime::spawn_blocking(move || {
        let image = capture::capture_monitor_at(monitor.x + monitor.w / 2, monitor.y + monitor.h / 2)?;
        let png = capture::encode_png(image, capture::MAX_SIDE)?;
        Ok::<_, String>(capture::to_base64(&png))
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(Capture { image, pointer })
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

/// Let the overlay take the mouse and keyboard, for the "Ask about this…" box under a circle.
#[tauri::command]
fn overlay_interactive(app: AppHandle, active: bool) -> Result<(), String> {
    let overlay = window(&app, "overlay")?;
    overlay.set_ignore_cursor_events(!active).map_err(|e| e.to_string())?;
    if active {
        overlay.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn notch_monitor(notch: &WebviewWindow) -> Result<Monitor, String> {
    notch
        .current_monitor()
        .ok()
        .flatten()
        .or(notch.primary_monitor().ok().flatten())
        .ok_or_else(|| "no monitor".into())
}

/// Resize the notch to fit its content, in its chosen spot, or at the screen edge when only
/// Halo is peeking in.
#[tauri::command]
fn fit_notch(app: AppHandle, state: State<AppState>, width: f64, height: f64, tucked: bool) -> Result<(), String> {
    let notch = window(&app, "notch")?;
    let monitor = notch_monitor(&notch)?;
    let scale = monitor.scale_factor();
    notch.set_size(LogicalSize::new(width, height)).map_err(|e| e.to_string())?;
    let settings = state.settings.lock().unwrap().clone();
    let (w, h) = ((width * scale) as i32, (height * scale) as i32);
    let (x, y) = if tucked && !settings.tucked.is_empty() {
        let area = monitor.work_area();
        let area = Rect {
            x: area.position.x,
            y: area.position.y,
            w: area.size.width as i32,
            h: area.size.height as i32,
        };
        layout::place_tucked(&settings.tucked, settings.tucked_at, area, w, h)
    } else {
        layout::place(&settings.notch_corner, rect_of(&monitor), w, h, scale)
    };
    notch.set_position(PhysicalPosition::new(x, y)).map_err(|e| e.to_string())
}

/// The user started dragging the notch: show the five spots it can snap to.
#[tauri::command]
fn notch_drag_start(app: AppHandle) -> Result<(), String> {
    let notch = window(&app, "notch")?;
    let monitor = notch_monitor(&notch)?;
    let (scale, rect) = (monitor.scale_factor(), rect_of(&monitor));
    let size = notch.outer_size().map_err(|e| e.to_string())?;
    // An upright bar is about as tall as the flat one is wide, and 60 px wide with its margin.
    let (flat_w, flat_h) = (size.width.max(size.height) as i32, size.height.min(size.width) as i32);
    let upright = ((60.0 * scale) as i32, ((flat_w as f64).min(320.0 * scale)) as i32);
    let spots = settings::CORNERS
        .iter()
        .map(|c| {
            let (w, h) = if settings::is_upright(c) { upright } else { (flat_w, flat_h) };
            let (x, y) = layout::place(c, rect, w, h, scale);
            ((x - rect.x) as f64 / scale, (y - rect.y) as f64 / scale, w as f64 / scale, h as f64 / scale)
        })
        .collect();
    cover(&app, rect, false)?;
    let _ = app.emit("snap-spots", SnapSpots { spots });
    follow_drag(app);
    Ok(())
}

/// True while the left mouse button is held. Only known on Windows.
fn mouse_held() -> bool {
    #[cfg(windows)]
    return selection::platform::left_button_down();
    #[cfg(not(windows))]
    false
}

/// Bumped to stop a `wait_for_click` that is no longer wanted.
static CLICK_WAIT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// While guiding: wait until the user clicks anywhere (pressed and let go), so the next step
/// can be worked out from what the screen shows after that click. Gives where the mouse was
/// let go, in physical pixels, or nothing when called off. It only reads whether the button
/// is down; the click itself goes to the app as usual.
#[tauri::command]
async fn wait_for_click(app: AppHandle) -> Option<(f64, f64)> {
    use std::sync::atomic::Ordering;
    let token = CLICK_WAIT.fetch_add(1, Ordering::SeqCst) + 1;
    tauri::async_runtime::spawn_blocking(move || {
        let wanted = || CLICK_WAIT.load(Ordering::SeqCst) == token;
        let wait_for = |down: bool| {
            while mouse_held() != down {
                if !wanted() {
                    return false;
                }
                std::thread::sleep(std::time::Duration::from_millis(15));
            }
            true
        };
        // A button already held (such as the click that asked) does not count.
        if wait_for(false) && wait_for(true) && wait_for(false) && wanted() {
            app.cursor_position().ok().map(|p| (p.x, p.y))
        } else {
            None
        }
    })
    .await
    .unwrap_or(None)
}

#[tauri::command]
fn stop_waiting_for_click() {
    CLICK_WAIT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
}

/// Remember where the mouse is for as long as the bar is dragged. Windows pushes a bar that is
/// let go above the screen back down, so its own position does not tell that it left.
fn follow_drag(app: AppHandle) {
    let note = move |app: &AppHandle| {
        let at = app.cursor_position().ok().map(|p| (p.x, p.y));
        app.state::<AppState>().inner.lock().unwrap().drag_mouse = at;
    };
    note(&app);
    std::thread::spawn(move || {
        while mouse_held() {
            note(&app);
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
    });
}

/// The user let go of the notch: tuck it away if it was dragged off the screen, otherwise snap
/// it to the nearest spot. Either way it is remembered. Gives nothing while still dragging.
#[tauri::command]
fn notch_drag_end(app: AppHandle, state: State<AppState>) -> Result<Option<SettingsView>, String> {
    if mouse_held() {
        return Ok(None);
    }
    let notch = window(&app, "notch")?;
    let monitor = notch_monitor(&notch)?;
    let pos = notch.outer_position().map_err(|e| e.to_string())?;
    let size = notch.outer_size().map_err(|e| e.to_string())?;
    let dropped = Rect { x: pos.x, y: pos.y, w: size.width as i32, h: size.height as i32 };
    let _ = app.emit("snap-spots", SnapSpots { spots: vec![] });
    let mouse = {
        let followed = state.inner.lock().unwrap().drag_mouse.take();
        let now = app.cursor_position().ok().map(|p| (p.x, p.y));
        if cfg!(windows) { followed } else { now }
    };
    let here = rect_of(&monitor);
    let others: Vec<Rect> = app
        .available_monitors()
        .map_err(|e| e.to_string())?
        .iter()
        .map(rect_of)
        .filter(|r| *r != here)
        .collect();
    let tucked = mouse.and_then(|m| layout::tuck_edge(m, dropped, here, &others, monitor.scale_factor()));
    if let Some((edge, along)) = tucked {
        let mut settings = state.settings.lock().unwrap();
        settings.tucked = edge.to_string();
        settings.tucked_at = along;
        settings.notch_corner = layout::corner_near(edge, along).to_string();
        save(&state, &settings)?;
        return Ok(Some(SettingsView::of(&settings)));
    }
    let corner = layout::nearest_corner(dropped, here, monitor.scale_factor());
    let view = {
        let mut settings = state.settings.lock().unwrap();
        settings.notch_corner = corner.to_string();
        save(&state, &settings)?;
        SettingsView::of(&settings)
    };
    let (x, y) = layout::place(corner, rect_of(&monitor), dropped.w, dropped.h, monitor.scale_factor());
    notch.set_position(PhysicalPosition::new(x, y)).map_err(|e| e.to_string())?;
    Ok(Some(view))
}

/// The user clicked Halo peeking in: bring the bar back to its spot.
#[tauri::command]
fn notch_untuck(state: State<AppState>) -> Result<SettingsView, String> {
    let mut settings = state.settings.lock().unwrap();
    settings.tucked = String::new();
    save(&state, &settings)?;
    Ok(SettingsView::of(&settings))
}

#[derive(Clone, Serialize)]
struct SelectionEvent {
    text: String,
    explain: bool,
}

/// The user picked Explain or Ask on the tile: hand the selected text to the notch, which
/// takes the screenshot and asks.
#[tauri::command]
fn tile_choose(app: AppHandle, state: State<AppState>, explain: bool) -> Result<(), String> {
    hide_tile_window(&app);
    let (text, at) = state.inner.lock().unwrap().selected.take().ok_or("nothing selected")?;
    let monitor = monitor_at(&app, at)?;
    cover(&app, rect_of(&monitor), false)?;
    {
        let mut inner = state.inner.lock().unwrap();
        inner.monitor = Some(rect_of(&monitor));
        inner.pointer = Some(at);
    }
    app.emit_to("notch", "selection", SelectionEvent { text, explain }).map_err(|e| e.to_string())
}

#[tauri::command]
fn hide_tile(app: AppHandle, state: State<AppState>) {
    state.inner.lock().unwrap().selected = None;
    hide_tile_window(&app);
}

fn hide_tile_window(app: &AppHandle) {
    if let Ok(tile) = window(app, "tile") {
        let _ = tile.hide();
    }
}

fn monitor_at(app: &AppHandle, (x, y): (f64, f64)) -> Result<Monitor, String> {
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    monitors
        .iter()
        .find(|m| {
            let r = rect_of(m);
            x >= r.x as f64 && y >= r.y as f64 && x < (r.x + r.w) as f64 && y < (r.y + r.h) as f64
        })
        .or(monitors.first())
        .cloned()
        .ok_or_else(|| "no monitor found".into())
}

/// Place the tile just under where the selection ended, kept on that screen.
fn show_tile(app: &AppHandle, at: (f64, f64), chars: usize) -> Result<(), String> {
    let tile = window(app, "tile")?;
    let monitor = monitor_at(app, at)?;
    let (r, scale) = (rect_of(&monitor), monitor.scale_factor());
    let size = tile.outer_size().map_err(|e| e.to_string())?;
    let (w, h) = (size.width as i32, size.height as i32);
    let mut x = at.0 as i32 - w / 2;
    let mut y = at.1 as i32 + (18.0 * scale) as i32;
    x = x.clamp(r.x + 4, r.x + r.w - w - 4);
    if y + h > r.y + r.h {
        y = at.1 as i32 - h - (18.0 * scale) as i32;
    }
    tile.set_position(PhysicalPosition::new(x, y)).map_err(|e| e.to_string())?;
    tile.show().map_err(|e| e.to_string())?;
    let _ = tile.set_always_on_top(true);
    let _ = app.emit_to("tile", "tile-show", chars);
    Ok(())
}

/// Watch for text selections in other apps and offer the tile. Windows only for now.
#[cfg(windows)]
fn watch_selection(app: AppHandle) {
    use selection::{platform, tidy, Detector, Gesture};
    std::thread::spawn(move || {
        let Some(reader) = platform::Reader::new() else {
            eprintln!("selection tile: accessibility API unavailable");
            return;
        };
        let started = std::time::Instant::now();
        let mut detector = Detector::default();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(25));
            let Ok(p) = app.cursor_position() else { continue };
            let now = started.elapsed().as_millis() as u64;
            let Some(gesture) = detector.feed(platform::left_button_down(), p.x, p.y, now) else { continue };
            let state = app.state::<AppState>();
            match gesture {
                Gesture::Press(x, y) => {
                    // A click anywhere but on the tile puts it away.
                    let on_tile = window(&app, "tile").ok().filter(|t| t.is_visible().unwrap_or(false)).is_some_and(|t| {
                        let (Ok(pos), Ok(size)) = (t.outer_position(), t.outer_size()) else { return false };
                        x >= pos.x as f64 && y >= pos.y as f64
                            && x < (pos.x + size.width as i32) as f64 && y < (pos.y + size.height as i32) as f64
                    });
                    if !on_tile {
                        state.inner.lock().unwrap().selected = None;
                        hide_tile_window(&app);
                    }
                }
                Gesture::MaybeSelected(x, y) => {
                    let enabled = state.settings.lock().unwrap().selection_tile;
                    let busy = state.inner.lock().unwrap().escape_on;
                    if !enabled || busy || platform::foreground_is_ours() {
                        continue;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(120)); // let the app update
                    let Some(text) = reader.selected_text().and_then(|t| tidy(&t, 2000)) else { continue };
                    let chars = text.chars().count();
                    state.inner.lock().unwrap().selected = Some((text, (x, y)));
                    let handle = app.clone();
                    let _ = app.run_on_main_thread(move || {
                        if let Err(e) = show_tile(&handle, (x, y), chars) {
                            eprintln!("selection tile: {e}");
                        }
                    });
                }
            }
        }
    });
}

#[cfg(not(windows))]
fn watch_selection(_app: AppHandle) {}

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
    let env_cmd = std::env::var("HALO_BACKEND_CMD").ok();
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
                recorder: Mutex::new(voice::Recorder::default()),
            });

            let exe_dir = std::env::current_exe()?.parent().map(PathBuf::from).unwrap_or_default();
            start_backend(&app.state::<AppState>(), exe_dir);

            let handle = app.handle().clone();
            if let Err(e) = register_hotkey(&handle, &hotkey) {
                eprintln!("hotkey: {e}");
                let _ = handle.emit("hotkey-error", e);
            }
            window(&handle, "overlay")?.set_ignore_cursor_events(true)?;
            fit_notch(handle.clone(), handle.state::<AppState>(), 260.0, 44.0, false)?;
            window(&handle, "notch")?.show()?;
            stream_cursor(handle.clone());
            watch_selection(handle.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            set_hotkey,
            set_preferences,
            capture_screen,
            take_recording,
            discard_recording,
            set_escape,
            hide_overlay,
            overlay_interactive,
            fit_notch,
            notch_drag_start,
            notch_drag_end,
            notch_untuck,
            tile_choose,
            hide_tile,
            backend_up,
            wait_for_click,
            stop_waiting_for_click,
            keys::api_keys,
            keys::set_api_key,
            keys::set_provider,
            keys::provider_config,
            notes::save_notes,
            quit
        ])
        .build(tauri::generate_context!())
        .expect("error while building Halo");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            if let Some(mut child) = app.state::<AppState>().backend.lock().unwrap().take() {
                let _ = child.kill();
            }
        }
    });
}
