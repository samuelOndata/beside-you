// The small dark box at the top of the screen. It says what the app is doing in a few words,
// takes a typed question, and walks through the answer one step at a time. It can be dragged
// to another spot, where it snaps and stays.
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { BackendClient } from "../lib/backend";
import type { Box, Point, ServerMessage } from "../lib/protocol";
import {
  currentBox,
  currentStep,
  helperText,
  initialState,
  isBusy,
  isLastStep,
  reduce,
  statusText,
  composeQuestion,
  type NotchState,
} from "../lib/notchState";
import { keycaps } from "../lib/hotkey";
import { AlertIcon, CheckIcon, EyeIcon, GearIcon, GripIcon, LoopIcon, ThinkingDots } from "./icons";
import { SettingsPopover, type SettingsView } from "./SettingsPopover";
import { Peek } from "./Peek";
import { moodFor, type Flash } from "../lib/peek";

type Capture = { image: string; pointer: Point | null };

/** What the overlay should draw, sent whenever it changes. */
export type OverlayView = {
  phase: NotchState["phase"];
  loop: Point[] | null;
  box: Box | null;
};

const DEFAULT_SETTINGS: SettingsView = {
  hotkey: "Ctrl+Space",
  default_hotkey: "Ctrl+Space",
  notch_corner: "top-center",
  tip_seen: true,
  read_aloud: true,
  selection_tile: true,
};

export function Notch() {
  const [state, dispatch] = useReducer(reduce, initialState);
  const [settings, setSettings] = useState<SettingsView>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const client = useRef<BackendClient | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const dragging = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [flash, setFlash] = useState<Flash>(null);
  const flashTimer = useRef<number | undefined>(undefined);
  // Where Peek looks, in physical screen pixels: the mouse, or the green outline during an
  // answer. `origin` is where this window sits, so he can tell where his own eyes are.
  const [pointer, setPointer] = useState<[number, number] | null>(null);
  const [lookTarget, setLookTarget] = useState<[number, number] | null>(null);
  const [origin, setOrigin] = useState<[number, number]>([0, 0]);

  useEffect(() => {
    const win = getCurrentWindow();
    const updateOrigin = () =>
      void win
        .outerPosition()
        .then((p) => setOrigin([p.x, p.y]))
        .catch(() => {});
    updateOrigin();
    const unlisten = [
      listen<{ x: number; y: number }>("cursor", ({ payload }) => setPointer([payload.x, payload.y])),
      listen<{ x: number; y: number } | null>("look-at", ({ payload }) => setLookTarget(payload ? [payload.x, payload.y] : null)),
      win.onMoved(({ payload }) => setOrigin([payload.x, payload.y])),
    ];
    return () => unlisten.forEach((p) => void p.then((off) => off()));
  }, []);

  // Backend connection.
  useEffect(() => {
    const c = new BackendClient(
      (message: ServerMessage) => dispatch({ type: "server", message }),
      (connected) => dispatch({ type: "connected", connected }),
    );
    client.current = c;
    return () => c.close();
  }, []);

  // Settings, the talk key, the circle and Esc, from the Rust side and the overlay.
  useEffect(() => {
    void invoke<SettingsView>("get_settings").then(setSettings).catch(() => {});
    const unlisten = [
      listen<{ state: string }>("hotkey", ({ payload }) => {
        if (payload.state === "pressed") {
          cancelInFlight();
          setQuestion("");
          setShowSettings(false);
          dispatch({ type: "pressed" });
        } else {
          dispatch({ type: "released" });
        }
      }),
      listen<{ loop: Point[] | null }>("loop", ({ payload }) => dispatch({ type: "loop", loop: payload.loop })),
      listen<{ question: string }>("overlay-question", ({ payload }) => send(payload.question)),
      listen("escape", () => stop()),
      listen<{ text: string; explain: boolean }>("selection", ({ payload }) => {
        cancelInFlight();
        setQuestion("");
        setShowSettings(false);
        dispatch({ type: "selected", text: payload.text, explain: payload.explain });
      }),
      listen<string>("hotkey-error", ({ payload }) => {
        setKeyError(payload);
        setShowSettings(true);
      }),
    ];
    return () => unlisten.forEach((p) => void p.then((off) => off()));
  }, []);

  // Take the one screenshot when the key is released.
  useEffect(() => {
    if (state.phase !== "looking") return;
    invoke<Capture>("capture_screen")
      .then(({ image, pointer }) => dispatch({ type: "captured", image, pointer }))
      .catch((e) => dispatch({ type: "captureFailed", message: String(e) }));
  }, [state.phase]);

  // Without a circle, the question is typed here; with one, under the circle (overlay).
  useEffect(() => {
    if (state.phase === "typing" && !state.loop) {
      void getCurrentWindow()
        .setFocus()
        .then(() => input.current?.focus());
    }
  }, [state.phase, state.loop]);

  // The tile's Explain button asks straight away once the screenshot is in.
  useEffect(() => {
    if (state.phase === "typing" && state.autoExplain && state.connected) send("");
  }, [state.phase, state.autoExplain, state.connected]);

  // Esc belongs to us only while something is going on.
  useEffect(() => {
    void invoke("set_escape", { active: isBusy(state.phase) }).catch(() => {});
  }, [state.phase]);

  // Tell the overlay what to draw; put it away when there is nothing to show.
  const box = currentBox(state);
  useEffect(() => {
    const view: OverlayView = { phase: state.phase, loop: state.loop, box };
    void emit("overlay-view", view);
    if (state.phase === "idle" && !dragging.current) void invoke("hide_overlay").catch(() => {});
  }, [state.phase, state.loop, box?.x, box?.y, box?.w, box?.h]);

  // Keep the window the size of its content, in its spot.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const fit = () => {
      if (dragging.current) return;
      const { width, height } = el.getBoundingClientRect();
      void invoke("fit_notch", { width: Math.ceil(width), height: Math.ceil(height) }).catch(() => {});
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    return () => observer.disconnect();
  }, []);

  function cancelInFlight() {
    const current = stateRef.current;
    if (current.askId && current.phase === "thinking") {
      client.current?.send({ type: "cancel", id: current.askId });
    }
  }

  // A short reaction from Peek (a happy hop when finished, ducking down on Esc).
  function flashMood(f: Exclude<Flash, null>, ms: number) {
    window.clearTimeout(flashTimer.current);
    setFlash(f);
    flashTimer.current = window.setTimeout(() => setFlash(null), ms);
  }

  function next() {
    const current = stateRef.current;
    if (current.answer && current.step + 1 >= current.answer.steps.length) flashMood("done", 1600);
    dispatch({ type: "next" });
  }

  function stop() {
    if (stateRef.current.phase !== "idle") flashMood("hiding", 700);
    cancelInFlight();
    void emit("overlay-clear");
    setQuestion("");
    dispatch({ type: "escape" });
  }

  function send(text: string) {
    const current = stateRef.current;
    const q = composeQuestion(current, text);
    if (!q || !current.image || current.phase !== "typing") return;
    const askId = crypto.randomUUID();
    const sent = client.current?.send({
      type: "ask",
      id: askId,
      question: q,
      image: current.image,
      loop: current.loop,
      pointer: current.loop ? null : current.pointer,
    });
    if (sent) dispatch({ type: "submit", askId });
  }

  // Drag by the grip. The OS moves the window; when it stops moving we snap it to a spot.
  async function startDrag(e: React.MouseEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging.current = true;
    const win = getCurrentWindow();
    let timer: number | undefined;
    let stopMoved: (() => void) | undefined;
    const finish = async () => {
      stopMoved?.();
      window.clearTimeout(timer);
      try {
        const corner = await invoke<string>("notch_drag_end");
        setSettings((s) => ({ ...s, notch_corner: corner }));
      } finally {
        dragging.current = false;
        if (stateRef.current.phase === "idle") void invoke("hide_overlay").catch(() => {});
        const r = root.current?.getBoundingClientRect();
        if (r) void invoke("fit_notch", { width: Math.ceil(r.width), height: Math.ceil(r.height) }).catch(() => {});
      }
    };
    const settleSoon = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void finish(), ms);
    };
    stopMoved = await win.onMoved(() => settleSoon(350));
    await invoke("notch_drag_start").catch(() => {});
    settleSoon(1500); // in case the window never moves
    await win.startDragging().catch(() => {});
  }

  const busy = isBusy(state.phase);
  const greeting = state.connected && !settings.tip_seen && !showSettings;
  const mood = moodFor(state, flash, greeting);
  const peekTarget = mood === "showing" ? lookTarget : mood === "listening" || mood === "idle" ? pointer : null;
  const step = currentStep(state);
  const expanded = state.phase === "answer" || state.phase === "error" || (state.phase === "typing" && !state.loop);

  return (
    <div ref={root} className="notch-root" data-corner={settings.notch_corner}>
      <div className="perch">
        <div className="peek-seat">
          <Peek mood={mood} target={peekTarget} origin={origin} />
        </div>
      {expanded ? (
        <section className="card box" aria-live="polite">
          {state.phase === "answer" && state.answer && step && (
            <>
              <div className="box-head">
                <span>
                  Step {state.step + 1} of {state.answer.steps.length}
                </span>
                <span className="progress">
                  {state.answer.steps.map((_, i) => (
                    <i key={i} className={i <= state.step ? "on" : ""} />
                  ))}
                </span>
                <span className="spacer" />
                <EscChip onClick={stop} />
              </div>
              <p className="main-line">{step.say}</p>
              {helperText(state) && <p className="helper">{helperText(state)}</p>}
              {state.showAll && (
                <ol className="all-steps">
                  {state.answer.steps.map((s, i) => (
                    <li key={i} className={i === state.step ? "current" : ""}>
                      {s.say}
                    </li>
                  ))}
                </ol>
              )}
              <div className="actions">
                <button className="primary" onClick={next} autoFocus>
                  {isLastStep(state) ? "Done" : "Next step →"}
                </button>
                {state.answer.steps.length > 1 && (
                  <button className="text-link" onClick={() => dispatch({ type: "toggleAll" })}>
                    {state.showAll ? "Hide steps" : "Show all steps"}
                  </button>
                )}
              </div>
            </>
          )}

          {state.phase === "typing" && (
            <>
              <div className="box-head">
                <span>{statusText(state)}</span>
                <span className="spacer" />
                <EscChip onClick={stop} />
              </div>
              <form
                className="question"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(question);
                }}
              >
                <input
                  ref={input}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={state.selection ? "What would you like to know about it?" : "Ask about your screen…"}
                  aria-label="Your question"
                />
                <button className="primary" type="submit" disabled={!question.trim() || !state.connected}>
                  Ask
                </button>
              </form>
              {state.selection ? (
                <p className="helper quote">“{state.selection.length > 160 ? `${state.selection.slice(0, 160)}…` : state.selection}”</p>
              ) : (
                <p className="helper">I'll use where your pointer was as a hint for "this".</p>
              )}
            </>
          )}

          {state.phase === "error" && (
            <>
              <div className="box-head">
                <span className="state-icon red">
                  <AlertIcon />
                </span>
                <span>{statusText(state)}</span>
                <span className="spacer" />
                <EscChip onClick={stop} />
              </div>
              <p className="helper">{state.error}</p>
              <div className="actions">
                <button className="primary" onClick={stop}>
                  Close
                </button>
              </div>
            </>
          )}
        </section>
      ) : (
        <div className="card pill">
          <button className="grip" title="Drag to move" aria-label="Drag to move" onMouseDown={startDrag}>
            <GripIcon />
          </button>
          <PillState state={state} hotkey={settings.hotkey} />
          {busy ? (
            <EscChip onClick={stop} />
          ) : (
            <button
              className="icon-btn"
              title="Settings"
              aria-label="Settings"
              onClick={() => setShowSettings((s) => !s)}
            >
              <GearIcon />
            </button>
          )}
        </div>
      )}
      </div>

      {state.phase === "idle" && !state.connected && (
        <div className="card tip">
          <p>Waiting for the backend to start. Make sure Ollama is running.</p>
        </div>
      )}

      {state.phase === "idle" && state.connected && !settings.tip_seen && !showSettings && (
        <div className="card tip">
          <span className="state-icon red">
            <LoopIcon />
          </span>
          <p>Want to ask about one exact thing? While you hold the keys, draw a quick loop around it.</p>
          <button
            className="text-link"
            onClick={() =>
              void invoke<SettingsView>("set_preferences", { tipSeen: true })
                .then(setSettings)
                .catch(() => setSettings((s) => ({ ...s, tip_seen: true })))
            }
          >
            Got it
          </button>
        </div>
      )}

      {showSettings && !busy && (
        <SettingsPopover
          settings={settings}
          onChange={setSettings}
          error={keyError}
          onError={setKeyError}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

function EscChip({ onClick }: { onClick: () => void }) {
  return (
    <button className="esc-chip" title="Stop" onClick={onClick}>
      Esc
    </button>
  );
}

function PillState({ state, hotkey }: { state: NotchState; hotkey: string }) {
  const label = <span className="label">{statusText(state)}</span>;
  switch (state.phase) {
    case "idle":
      if (!state.connected) {
        return (
          <>
            <span className="state-icon">
              <span className="idle-dot off" />
            </span>
            {label}
          </>
        );
      }
      return (
        <>
          <span className="label">Hold</span>
          <span className="keycaps">
            {keycaps(hotkey).map((k) => (
              <kbd key={k} className="keycap">
                {k}
              </kbd>
            ))}
          </span>
          {label}
        </>
      );
    case "pointing":
      return (
        <>
          <span className="state-icon">
            <span className="rec-dot" />
          </span>
          <span className="state-icon red">
            <LoopIcon />
          </span>
          {label}
        </>
      );
    case "looking":
      return (
        <>
          <span className="state-icon accent">
            <EyeIcon />
          </span>
          {label}
        </>
      );
    case "thinking":
      return (
        <>
          <span className="state-icon">
            <ThinkingDots />
          </span>
          {label}
        </>
      );
    case "typing":
      return (
        <>
          <span className="state-icon red">
            <LoopIcon />
          </span>
          {label}
        </>
      );
    default:
      return (
        <>
          <span className="state-icon accent">
            <CheckIcon />
          </span>
          {label}
        </>
      );
  }
}
