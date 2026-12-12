// Prevents an extra console window on Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// Capture a screen region and return it as base64 PNG.
/// TODO(M1): implement with a capture crate; triggered by the global hotkey.
#[tauri::command]
fn capture_region(x: i32, y: i32, width: u32, height: u32) -> Result<String, String> {
    let _ = (x, y, width, height);
    Err("capture not implemented yet".into())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![capture_region])
        .run(tauri::generate_context!())
        .expect("error while running Beside You");
}
