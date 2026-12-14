//! The small settings file: which hold-to-talk key to use. Saved as JSON in the app's
//! config folder. API keys never go here (they belong in the OS keychain).

use serde::{Deserialize, Serialize};
use std::path::Path;

/// Keys offered in the notch. Ctrl+Space is offered but not the default, because on many
/// Windows setups it switches the keyboard language.
pub const HOTKEY_CHOICES: &[&str] = &[
    "Ctrl+Shift+Space",
    "Alt+Shift+Space",
    "Ctrl+Alt+Space",
    "Ctrl+Space",
    "F8",
];

pub const DEFAULT_HOTKEY: &str = "Ctrl+Shift+Space";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub hotkey: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self { hotkey: DEFAULT_HOTKEY.to_string() }
    }
}

impl Settings {
    /// Read the settings file. A missing, unreadable or unknown value falls back to defaults.
    pub fn load(path: &Path) -> Self {
        let mut settings: Settings = std::fs::read_to_string(path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        if !HOTKEY_CHOICES.contains(&settings.hotkey.as_str()) {
            settings.hotkey = DEFAULT_HOTKEY.to_string();
        }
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
        let dir = std::env::temp_dir().join(format!("beside-you-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.join("settings.json")
    }

    #[test]
    fn missing_file_gives_defaults() {
        assert_eq!(Settings::load(&temp_file("missing")), Settings::default());
    }

    #[test]
    fn save_then_load_round_trips() {
        let path = temp_file("roundtrip");
        let settings = Settings { hotkey: "F8".into() };
        settings.save(&path).unwrap();
        assert_eq!(Settings::load(&path), settings);
    }

    #[test]
    fn unknown_hotkey_falls_back_to_default() {
        let path = temp_file("unknown");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, r#"{"hotkey": "Ctrl+Q"}"#).unwrap();
        assert_eq!(Settings::load(&path).hotkey, DEFAULT_HOTKEY);
    }

    #[test]
    fn every_choice_parses_as_a_shortcut() {
        use tauri_plugin_global_shortcut::Shortcut;
        for choice in HOTKEY_CHOICES {
            assert!(choice.parse::<Shortcut>().is_ok(), "{choice} should parse");
        }
    }
}
