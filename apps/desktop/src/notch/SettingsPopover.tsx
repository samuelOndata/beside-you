// The settings card under the notch: the talk key (change or reset) and a few preferences.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { keycaps, shortcutFromEvent } from "../lib/hotkey";

export type SettingsView = {
  hotkey: string;
  default_hotkey: string;
  notch_corner: string;
  tip_seen: boolean;
  read_aloud: boolean;
  selection_tile: boolean;
};

type Props = {
  settings: SettingsView;
  onChange: (s: SettingsView) => void;
  error: string | null;
  onError: (e: string | null) => void;
  onClose: () => void;
};

/** Ready-made keys to click, for when typing a new combination is awkward. */
export const SUGGESTED_KEYS = ["Ctrl+Shift+Space", "Ctrl+Alt+Space", "F8", "F9"];

export function SettingsPopover({ settings, onChange, error, onError, onClose }: Props) {
  const [recording, setRecording] = useState(false);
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

  return (
    <section className="card popover" aria-label="Settings">
      <div>
        <h2>Talk key</h2>
        <p className="sub">Hold it, ask, then let go.</p>
      </div>

      {recording ? (
        <span className="recording">Press the new keys together… (Esc to cancel)</span>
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
          {recording ? "Cancel" : "Change key"}
        </button>
        {settings.hotkey !== settings.default_hotkey && (
          <button className="text-link" onClick={() => void setHotkey(settings.default_hotkey)}>
            Reset
          </button>
        )}
      </div>
      {!recording && (
        <div className="suggested">
          <span className="sub">Or pick one:</span>
          {SUGGESTED_KEYS.filter((k) => k !== settings.hotkey).map((k) => (
            <button key={k} className="key-choice" onClick={() => void setHotkey(k)} title={`Use ${k}`}>
              {keycaps(k).join(" + ")}
            </button>
          ))}
        </div>
      )}
      {saved && !error && <p className="saved-text">Saved. Hold {keycaps(settings.hotkey).join(" + ")} to ask.</p>}
      {error && <p className="error-text">{error}</p>}

      <hr className="divider" />

      <div className="row">
        <span>Explain / Ask tile on selected text</span>
        <span className="spacer" />
        <button
          className="toggle"
          role="switch"
          aria-checked={settings.selection_tile}
          aria-label="Explain / Ask tile on selected text"
          onClick={() =>
            void invoke<SettingsView>("set_preferences", { selectionTile: !settings.selection_tile })
              .then(onChange)
              .catch((e) => onError(String(e)))
          }
        />
      </div>

      <div className="row disabled" title="Voice questions are coming soon">
        <span>Type instead of speaking</span>
        <span className="spacer" />
        <button className="toggle" role="switch" aria-checked="true" disabled />
      </div>
      <div className="row disabled" title="Spoken answers are coming soon">
        <span>Read answers aloud</span>
        <span className="spacer" />
        <button className="toggle" role="switch" aria-checked={settings.read_aloud} disabled />
      </div>
      <p className="sub" style={{ margin: 0 }}>
        Voice is coming soon. For now, you type your question.
      </p>

      <hr className="divider" />

      <div className="actions">
        <button className="text-link" onClick={onClose}>
          Close
        </button>
        <span className="spacer" style={{ flex: 1 }} />
        <button className="text-link" onClick={() => void invoke("quit")}>
          Quit Beside You
        </button>
      </div>
    </section>
  );
}
