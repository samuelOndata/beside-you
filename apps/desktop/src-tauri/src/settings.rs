//! The small settings file: talk key, where the notch sits, and a few preferences. Saved as
//! JSON in the app's config folder. API keys never go here (they belong in the OS keychain).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};

/// Ctrl+Space on Windows and Linux, Option+Space on macOS. Some input-method switchers and
/// code editors also use it, which is why the key can be changed.
#[cfg(target_os = "macos")]
pub const DEFAULT_HOTKEY: &str = "Alt+Space";
#[cfg(not(target_os = "macos"))]
pub const DEFAULT_HOTKEY: &str = "Ctrl+Space";

/// Where the notch can sit. On the middle of the left or right edge it stands upright.
pub const CORNERS: &[&str] =
    &["top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-right"];

/// True for the spots where the bar is vertical.
pub fn is_upright(corner: &str) -> bool {
    corner.starts_with("middle-")
}
/// The edges the bar can be tucked away behind.
pub const EDGES: &[&str] = &["left", "right", "top", "bottom"];
pub const DEFAULT_CORNER: &str = "top-center";

/// Who answers: the free model on this computer, or a cloud one with the user's own key.
pub const LOCAL_PROVIDER: &str = "ollama";
pub const CLOUD_PROVIDERS: &[&str] = &["claude", "openai", "gemini"];

/// The languages Halo speaks: its own words, its answers, listening and its voice.
pub const LANGUAGES: &[&str] = &["en", "fr"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub hotkey: String,
    pub notch_corner: String,
    /// The screen edge Halo peeks in from while the bar is tucked away, or empty.
    pub tucked: String,
    /// How far along that edge, 0 to 1000.
    pub tucked_at: u32,
    pub tip_seen: bool,
    pub read_aloud: bool,
    /// Show the small Explain / Ask tile when text is selected in another app.
    pub selection_tile: bool,
    /// Listen while the talk key is held, so questions can be spoken.
    pub voice_input: bool,
    /// The first-run welcome has been seen (or skipped).
    pub welcome_seen: bool,
    /// "ollama" (local, free) or one of CLOUD_PROVIDERS. Its key lives in the OS keychain.
    pub ai_provider: String,
    /// A model name per cloud provider, when the user wants one other than the default.
    pub ai_models: BTreeMap<String, String>,
    /// One of LANGUAGES.
    pub language: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            hotkey: DEFAULT_HOTKEY.to_string(),
            notch_corner: DEFAULT_CORNER.to_string(),
            tucked: String::new(),
            tucked_at: 500,
            tip_seen: false,
            read_aloud: true,
            selection_tile: true,
            voice_input: true,
            welcome_seen: false,
            ai_provider: LOCAL_PROVIDER.to_string(),
            ai_models: BTreeMap::new(),
            language: "en".to_string(),
        }
    }
}

pub fn is_provider(name: &str) -> bool {
    name == LOCAL_PROVIDER || CLOUD_PROVIDERS.contains(&name)
}

/// A talk key must be held with a modifier (Ctrl, Alt, Shift, Win/Cmd), or be a function key,
/// so it never swallows ordinary typing. Esc is reserved for stopping.
pub fn validate_hotkey(key: &str) -> Result<Shortcut, String> {
    let shortcut: Shortcut = key.parse().map_err(|_| format!("{key} is not a key combination"))?;
    if shortcut.key == Code::Escape {
        return Err("Esc is used to stop, so it can't be the talk key".into());
    }
    let is_function_key = matches!(
        shortcut.key,
        Code::F1 | Code::F2 | Code::F3 | Code::F4 | Code::F5 | Code::F6 | Code::F7 | Code::F8
            | Code::F9 | Code::F10 | Code::F11 | Code::F12
    );
    if shortcut.mods == Modifiers::empty() && !is_function_key {
        return Err("Hold Ctrl, Alt, Shift or the Windows key together with it".into());
    }
    Ok(shortcut)
}

impl Settings {
    /// Read the settings file. A missing, unreadable or invalid value falls back to defaults.
    pub fn load(path: &Path) -> Self {
        let mut settings: Settings = std::fs::read_to_string(path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        if validate_hotkey(&settings.hotkey).is_err() {
            settings.hotkey = DEFAULT_HOTKEY.to_string();
        }
        if !CORNERS.contains(&settings.notch_corner.as_str()) {
            settings.notch_corner = DEFAULT_CORNER.to_string();
        }
        if !EDGES.contains(&settings.tucked.as_str()) {
            settings.tucked = String::new();
        }
        if !is_provider(&settings.ai_provider) {
            settings.ai_provider = LOCAL_PROVIDER.to_string();
        }
        if !LANGUAGES.contains(&settings.language.as_str()) {
            settings.language = "en".to_string();
        }
        settings.ai_models.retain(|name, model| CLOUD_PROVIDERS.contains(&name.as_str()) && !model.trim().is_empty());
        settings
    }

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::write(path, serde_json::to_string_pretty(self).expect("settings serialise"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_file(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("halo-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.join("settings.json")
    }

    #[test]
    fn missing_file_gives_defaults() {
        let settings = Settings::load(&temp_file("missing"));
        assert_eq!(settings, Settings::default());
        assert_eq!(settings.notch_corner, "top-center");
        assert!(settings.read_aloud && !settings.tip_seen && settings.selection_tile && settings.voice_input);
        assert!(!settings.welcome_seen);
        assert_eq!(settings.ai_provider, LOCAL_PROVIDER, "free and local unless the user picks otherwise");
    }

    #[test]
    fn save_then_load_round_trips() {
        let path = temp_file("roundtrip");
        let settings = Settings {
            hotkey: "Ctrl+Shift+K".into(),
            notch_corner: "bottom-right".into(),
            tucked: "left".into(),
            tucked_at: 250,
            tip_seen: true,
            read_aloud: false,
            selection_tile: false,
            voice_input: false,
            welcome_seen: true,
            ai_provider: "gemini".into(),
            ai_models: BTreeMap::from([("gemini".to_string(), "gemini-pro".to_string())]),
            language: "fr".into(),
        };
        settings.save(&path).unwrap();
        assert_eq!(Settings::load(&path), settings);
    }

    #[test]
    fn bad_values_fall_back_to_defaults() {
        let path = temp_file("bad");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, r#"{"hotkey": "Q", "notch_corner": "middle", "tucked": "inside", "tip_seen": true, "ai_provider": "skynet", "language": "klingon", "ai_models": {"skynet": "x", "claude": " "}}"#).unwrap();
        let settings = Settings::load(&path);
        assert_eq!(settings.hotkey, DEFAULT_HOTKEY);
        assert_eq!(settings.notch_corner, DEFAULT_CORNER);
        assert_eq!(settings.tucked, "");
        assert_eq!(settings.ai_provider, LOCAL_PROVIDER);
        assert_eq!(settings.language, "en");
        assert!(settings.ai_models.is_empty());
        assert!(settings.tip_seen, "valid fields are kept");
    }

    #[test]
    fn hotkey_rules() {
        assert!(validate_hotkey(DEFAULT_HOTKEY).is_ok());
        assert!(validate_hotkey("Ctrl+Shift+Space").is_ok());
        assert!(validate_hotkey("Alt+KeyA").is_ok());
        assert!(validate_hotkey("F8").is_ok());
        assert!(validate_hotkey("A").is_err(), "a plain letter would block typing");
        assert!(validate_hotkey("Escape").is_err());
        assert!(validate_hotkey("Ctrl+Nonsense").is_err());
    }
}
