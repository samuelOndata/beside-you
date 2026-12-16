// The settings card under the notch: the talk key (change or reset) and a few preferences.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Edge } from "../lib/mascot";
import { keycaps, shortcutFromEvent } from "../lib/hotkey";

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

      <Toggle label="Explain / Ask tile on selected text" on={settings.selection_tile} field="selectionTile" />

      <Toggle label="Listen while I hold the key" on={settings.voice_input} field="voiceInput" />
      <Toggle label="Read answers aloud" on={settings.read_aloud} field="readAloud" />
      <p className="sub" style={{ margin: 0 }}>
        Your voice is turned into text on this computer. If nothing is said, you can type instead.
      </p>

      <hr className="divider" />

      <div className="actions">
        <button className="text-link" onClick={onClose}>
          Close
        </button>
        <span className="spacer" style={{ flex: 1 }} />
        <button className="text-link" onClick={() => void invoke("quit")}>
          Quit Halo
        </button>
      </div>
    </section>
  );
}
