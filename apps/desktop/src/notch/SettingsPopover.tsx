// The settings card under the notch: the talk key (change or reset) and a few preferences.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Edge } from "../lib/mascot";
import { keycaps, shortcutFromEvent } from "../lib/hotkey";
import type { ProviderMessage } from "../lib/protocol";
import { providerInfo, type ProviderName } from "../lib/providers";
import { LanguageChoice } from "./LanguageChoice";
import { ProviderSettings } from "./ProviderSettings";
import { t } from "../lib/i18n";

export type SettingsView = {
  hotkey: string;
  default_hotkey: string;
  notch_corner: string;
  /** Screen edge Halo peeks in from while the bar is tucked away, or "". */
  tucked: Edge | "";
  tip_seen: boolean;
  read_aloud: boolean;
  selection_tile: boolean;
  voice_input: boolean;
  welcome_seen: boolean;
  /** Who answers: "ollama" (local, free) or a cloud provider with the user's key. */
  ai_provider: ProviderName;
  /** A model name per cloud provider, when not the default. */
  ai_models: Partial<Record<ProviderName, string>>;
  /** "en" or "fr": Halo's words, its answers, listening and its voice. */
  language: string;
};

type Props = {
  settings: SettingsView;
  onChange: (s: SettingsView) => void;
  error: string | null;
  onError: (e: string | null) => void;
  onClose: () => void;
  applyProvider: (check: boolean) => Promise<ProviderMessage | null>;
};

/** Ready-made keys to click, for when typing a new combination is awkward. */
export const SUGGESTED_KEYS = ["Ctrl+Shift+Space", "Ctrl+Alt+Space", "F8", "F9"];

export function SettingsPopover({ settings, onChange, error, onError, onClose, applyProvider }: Props) {
  const [recording, setRecording] = useState(false);
  const [showProviders, setShowProviders] = useState(false);
  const [saved, setSaved] = useState(false);

  async function setHotkey(hotkey: string) {
    setSaved(false);
    try {
      onChange(await invoke<SettingsView>("set_hotkey", { hotkey }));
      onError(null);
      setSaved(true);
    } catch (e) {
      onError(String(e));
    }
  }

  // While recording, the next key combination pressed becomes the talk key.
  useEffect(() => {
    if (!recording) return;
    setSaved(false);
    // Take the keys at the window level, so no button reacts to Space or Enter.
    (document.activeElement as HTMLElement | null)?.blur();
    void getCurrentWindow().setFocus();
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") {
        setRecording(false);
        return;
      }
      const shortcut = shortcutFromEvent(e);
      if (!shortcut) return; // still holding only Ctrl/Alt/Shift
      setRecording(false);
      void setHotkey(shortcut);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording]);

  function Toggle({ label, on, field }: { label: string; on: boolean; field: string }) {
    return (
      <div className="row">
        <span>{label}</span>
        <span className="spacer" />
        <button
          className="toggle"
          role="switch"
          aria-checked={on}
          aria-label={label}
          onClick={() =>
            void invoke<SettingsView>("set_preferences", { [field]: !on })
              .then(onChange)
              .catch((e) => onError(String(e)))
          }
        />
      </div>
    );
  }

  return (
    <section className="card popover" aria-label={t("Settings")}>
      <div>
        <h2>{t("Talk key")}</h2>
        <p className="sub">{t("Hold it, ask, then let go.")}</p>
      </div>

      {recording ? (
        <span className="recording">{t("Press the new keys together… (Esc to cancel)")}</span>
      ) : (
        <span className="keycaps large">
          {keycaps(settings.hotkey).map((k) => (
            <kbd key={k} className="keycap">
              {k}
            </kbd>
          ))}
        </span>
      )}

      <div className="actions">
        <button className="primary" onClick={() => setRecording((r) => !r)}>
          {recording ? t("Cancel") : t("Change key")}
        </button>
        {settings.hotkey !== settings.default_hotkey && (
          <button className="text-link" onClick={() => void setHotkey(settings.default_hotkey)}>
            {t("Reset")}
          </button>
        )}
      </div>
      {!recording && (
        <div className="suggested">
          <span className="sub">{t("Or pick one:")}</span>
          {SUGGESTED_KEYS.filter((k) => k !== settings.hotkey).map((k) => (
            <button key={k} className="key-choice" onClick={() => void setHotkey(k)} title={t("Use {key}", { key: k })}>
              {keycaps(k).join(" + ")}
            </button>
          ))}
        </div>
      )}
      {saved && !error && <p className="saved-text">{t("Saved. Hold {keys} to ask.", { keys: keycaps(settings.hotkey).join(" + ") })}</p>}
      {error && <p className="error-text">{error}</p>}

      <hr className="divider" />

      <Toggle label={t("Explain / Ask tile on selected text")} on={settings.selection_tile} field="selectionTile" />

      <Toggle label={t("Listen while I hold the key")} on={settings.voice_input} field="voiceInput" />
      <Toggle label={t("Read answers aloud")} on={settings.read_aloud} field="readAloud" />
      <p className="sub" style={{ margin: 0 }}>
        {t("Your voice is turned into text on this computer. If nothing is said, you can type instead.")}
      </p>

      <hr className="divider" />

      <div className="row">
        <span>{t("Language")}</span>
        <span className="spacer" />
        <LanguageChoice settings={settings} onChange={onChange} />
      </div>

      {showProviders ? (
        <div>
          <div className="row">
            <h2>{t("Answers")}</h2>
            <span className="spacer" />
            <button className="text-link" onClick={() => setShowProviders(false)}>
              {t("Done")}
            </button>
          </div>
          <ProviderSettings settings={settings} onChange={onChange} applyProvider={applyProvider} />
        </div>
      ) : (
        <div className="row">
          <span>
            {t("Answers from")}{" "}
            <b>{settings.ai_provider === "ollama" ? t("this computer") : providerInfo(settings.ai_provider).label}</b>
          </span>
          <span className="spacer" />
          <button className="text-link" onClick={() => setShowProviders(true)}>
            {t("Change")}
          </button>
        </div>
      )}

      <hr className="divider" />

      <div className="actions">
        <button className="text-link" onClick={onClose}>
          {t("Close")}
        </button>
        <span className="spacer" style={{ flex: 1 }} />
        <button className="text-link" onClick={() => void invoke("quit")}>
          {t("Quit Halo")}
        </button>
      </div>
    </section>
  );
}
