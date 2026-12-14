// The small bar at the top centre of the screen. It says what the app is doing in a few
// words, takes a typed question, and shows the answer.
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { BackendClient } from "../lib/backend";
import type { Point, ServerMessage } from "../lib/protocol";
import { initialState, isBusy, reduce, statusText } from "../lib/notchState";

type SettingsView = { hotkey: string; choices: string[] };

const MODE_LABEL = { explain: "Explain", whiteboard: "Whiteboard", guide: "Guide" } as const;

export function Notch() {
  const [state, dispatch] = useReducer(reduce, initialState);
  const [settings, setSettings] = useState<SettingsView>({ hotkey: "Ctrl+Shift+Space", choices: [] });
  const [showSettings, setShowSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const client = useRef<BackendClient | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Backend connection.
  useEffect(() => {
    const c = new BackendClient(
      (message: ServerMessage) => dispatch({ type: "server", message }),
      (connected) => dispatch({ type: "connected", connected }),
    );
    client.current = c;
    return () => c.close();
  }, []);

  // Settings, hotkey, loop and Esc events from the Rust side and the overlay.
  useEffect(() => {
    void invoke<SettingsView>("get_settings").then(setSettings);
    const unlisten = [
      listen<{ state: string }>("hotkey", ({ payload }) => {
        if (payload.state === "pressed") {
          const current = stateRef.current;
          if (current.askId && current.phase === "thinking") {
            client.current?.send({ type: "cancel", id: current.askId });
          }
          setQuestion("");
          setShowSettings(false);
          dispatch({ type: "pressed" });
        } else {
          dispatch({ type: "released" });
        }
      }),
      listen<{ loop: Point[] | null }>("loop", ({ payload }) => dispatch({ type: "loop", loop: payload.loop })),
      listen("escape", () => stop()),
      listen<string>("hotkey-error", ({ payload }) => setSettingsError(payload)),
    ];
    return () => unlisten.forEach((p) => void p.then((off) => off()));
  }, []);

  // Take the one screenshot when the key is released.
  useEffect(() => {
    if (state.phase !== "looking") return;
    invoke<string>("capture_screen")
      .then((image) => dispatch({ type: "captured", image }))
      .catch((e) => dispatch({ type: "captureFailed", message: String(e) }));
  }, [state.phase]);

  // Focus the text box when it is time to type.
  useEffect(() => {
    if (state.phase === "typing") {
      void getCurrentWindow().setFocus().then(() => input.current?.focus());
    }
  }, [state.phase]);

  // Esc belongs to us only while something is going on.
  useEffect(() => {
    void invoke("set_escape", { active: isBusy(state.phase) }).catch(() => {});
  }, [state.phase]);

  // Keep the window the size of its content.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const fit = () => {
      const { width, height } = el.getBoundingClientRect();
      void invoke("fit_notch", { width: Math.ceil(width), height: Math.ceil(height) + 2 }).catch(() => {});
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    return () => observer.disconnect();
  }, []);

  function stop() {
    const current = stateRef.current;
    if (current.askId && current.phase === "thinking") {
      client.current?.send({ type: "cancel", id: current.askId });
    }
    void invoke("hide_overlay").catch(() => {});
    void emit("overlay-clear");
    setQuestion("");
    dispatch({ type: "escape" });
  }

  function submit() {
    const text = question.trim();
    if (!text || !state.image) return;
    const askId = crypto.randomUUID();
    const sent = client.current?.send({ type: "ask", id: askId, question: text, image: state.image, loop: state.loop });
    if (sent) dispatch({ type: "submit", askId });
  }

  async function chooseHotkey(hotkey: string) {
    try {
      setSettings(await invoke<SettingsView>("set_hotkey", { hotkey }));
      setSettingsError(null);
    } catch (e) {
      setSettingsError(String(e));
    }
  }

  const busy = isBusy(state.phase);
  return (
    <div ref={root} className="notch" onKeyDown={(e) => e.key === "Escape" && stop()}>
      <div className="notch-row">
        <span className={`dot ${state.phase}`} />
        <span className="status">{statusText(state, settings.hotkey)}</span>
        {state.loop && busy && <span className="chip">circled</span>}
        {state.answer && state.phase === "answer" && <span className="chip">{MODE_LABEL[state.answer.mode]}</span>}
        <span className="spacer" />
        {!busy && (
          <button className="icon" title="Settings" onClick={() => setShowSettings((s) => !s)}>
            ⚙
          </button>
        )}
        {busy && (
          <button className="icon" title="Stop (Esc)" onClick={stop}>
            ✕
          </button>
        )}
      </div>

      {state.phase === "typing" && (
        <form
          className="ask"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            ref={input}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="What would you like to understand?"
            aria-label="Your question"
          />
          <button type="submit" disabled={!question.trim() || !state.connected}>
            Ask
          </button>
        </form>
      )}

      {state.phase === "answer" && state.answer && (
        <ol className="answer">
          {state.answer.steps.map((step, i) => (
            <li key={i}>{step.say}</li>
          ))}
        </ol>
      )}

      {state.phase === "error" && <p className="error">{state.error}</p>}

      {state.phase === "idle" && !state.connected && (
        <p className="hint">Waiting for the backend to start. Make sure Ollama is running.</p>
      )}

      {showSettings && !busy && (
        <div className="settings">
          <label>
            Hold-to-talk key{" "}
            <select value={settings.hotkey} onChange={(e) => void chooseHotkey(e.target.value)}>
              {settings.choices.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <p className="hint">If Ctrl+Space switches your keyboard language, pick another key.</p>
          <button className="link" onClick={() => void invoke("quit")}>
            Quit Beside You
          </button>
        </div>
      )}
      {settingsError && <p className="error">{settingsError}</p>}
    </div>
  );
}
