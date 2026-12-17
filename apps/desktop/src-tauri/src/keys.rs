//! Bring your own AI key. Halo answers with the free model on this computer unless the user
//! adds a Claude, OpenAI or Gemini key and picks that provider. Keys live only in the OS
//! keychain (Windows Credential Manager, macOS Keychain, the Secret Service on Linux); the
//! settings file only says which provider is chosen. The notch reads the key when it connects
//! and hands it to the local backend, which keeps it in memory.

use crate::settings::{is_provider, Settings, CLOUD_PROVIDERS, LOCAL_PROVIDER};
use crate::{save, AppState, SettingsView};
use serde::Serialize;
use std::collections::BTreeMap;
use tauri::State;

const SERVICE: &str = "app.halo.desktop";

fn entry(provider: &str) -> Result<keyring::Entry, String> {
    if !CLOUD_PROVIDERS.contains(&provider) {
        return Err(format!("{provider} doesn't take a key"));
    }
    keyring::Entry::new(SERVICE, provider).map_err(|e| format!("The keychain isn't available: {e}"))
}

fn read_key(provider: &str) -> Option<String> {
    entry(provider).ok()?.get_password().ok().filter(|k| !k.trim().is_empty())
}

/// What the backend needs to answer: which provider, its key and an optional model.
#[derive(Debug, PartialEq, Serialize)]
pub(crate) struct ProviderConfig {
    name: String,
    key: Option<String>,
    model: Option<String>,
}

/// The chosen provider, or the local one when its key has gone missing.
fn choose(settings: &Settings, key_for: impl Fn(&str) -> Option<String>) -> ProviderConfig {
    let name = settings.ai_provider.as_str();
    if name != LOCAL_PROVIDER {
        if let Some(key) = key_for(name) {
            return ProviderConfig {
                name: name.to_string(),
                key: Some(key),
                model: settings.ai_models.get(name).cloned(),
            };
        }
    }
    ProviderConfig { name: LOCAL_PROVIDER.to_string(), key: None, model: None }
}

/// Which cloud providers have a key saved. Never the keys themselves.
#[tauri::command]
pub(crate) fn api_keys() -> BTreeMap<String, bool> {
    CLOUD_PROVIDERS.iter().map(|p| (p.to_string(), read_key(p).is_some())).collect()
}

/// Save a key in the keychain, or remove it when `key` is empty. Removing the key of the
/// provider in use goes back to the local model.
#[tauri::command]
pub(crate) fn set_api_key(
    state: State<AppState>,
    provider: String,
    key: String,
) -> Result<BTreeMap<String, bool>, String> {
    let entry = entry(&provider)?;
    let key = key.trim();
    if key.is_empty() {
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => {}
            Err(e) => return Err(format!("Couldn't remove the key: {e}")),
        }
        let mut settings = state.settings.lock().unwrap();
        if settings.ai_provider == provider {
            settings.ai_provider = LOCAL_PROVIDER.to_string();
            save(&state, &settings)?;
        }
    } else {
        if key.len() > 400 || key.chars().any(char::is_whitespace) {
            return Err("That doesn't look like an API key. Paste just the key.".into());
        }
        entry.set_password(key).map_err(|e| format!("Couldn't save the key: {e}"))?;
    }
    Ok(api_keys())
}

/// Pick who answers, and optionally the model (empty for the provider's default).
#[tauri::command]
pub(crate) fn set_provider(
    state: State<AppState>,
    provider: String,
    model: Option<String>,
) -> Result<SettingsView, String> {
    if !is_provider(&provider) {
        return Err(format!("Unknown provider {provider}"));
    }
    if provider != LOCAL_PROVIDER && read_key(&provider).is_none() {
        return Err("Add a key for it first.".into());
    }
    let mut settings = state.settings.lock().unwrap();
    if let Some(model) = model {
        let model = model.trim();
        if model.len() > 100 {
            return Err("That model name is too long".into());
        }
        if model.is_empty() {
            settings.ai_models.remove(&provider);
        } else if provider != LOCAL_PROVIDER {
            settings.ai_models.insert(provider.clone(), model.to_string());
        }
    }
    settings.ai_provider = provider;
    save(&state, &settings)?;
    Ok(SettingsView::of(&settings))
}

/// For the notch only: the provider with its key, to pass on to the local backend.
#[tauri::command]
pub(crate) fn provider_config(state: State<AppState>) -> ProviderConfig {
    choose(&state.settings.lock().unwrap(), read_key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_by_default() {
        let config = choose(&Settings::default(), |_| Some("k".into()));
        assert_eq!(config, ProviderConfig { name: "ollama".into(), key: None, model: None });
    }

    #[test]
    fn cloud_provider_with_its_key_and_model() {
        let mut settings = Settings { ai_provider: "claude".into(), ..Settings::default() };
        settings.ai_models.insert("claude".into(), "claude-haiku".into());
        settings.ai_models.insert("openai".into(), "other".into());
        let config = choose(&settings, |p| (p == "claude").then(|| "sk-1".to_string()));
        assert_eq!(
            config,
            ProviderConfig { name: "claude".into(), key: Some("sk-1".into()), model: Some("claude-haiku".into()) }
        );
    }

    #[test]
    fn missing_key_falls_back_to_local() {
        let settings = Settings { ai_provider: "gemini".into(), ..Settings::default() };
        assert_eq!(choose(&settings, |_| None).name, "ollama");
    }

    #[test]
    fn only_cloud_providers_take_keys() {
        assert!(entry("ollama").is_err());
        assert!(entry("skynet").is_err());
    }
}
