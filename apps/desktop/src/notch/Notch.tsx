// The small dark box at the top of the screen. It says what the app is doing in a few words,
// takes a typed question, and walks through the answer one step at a time. It can be dragged
// to another spot, where it snaps and stays.
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { BackendClient } from "../lib/backend";
import type { Box, Point, ProviderMessage, ServerMessage } from "../lib/protocol";
import { providerMessage } from "../lib/providers";
import {
  currentBox,
  currentStep,
  helperText,
  initialState,
  isBusy,
  isLastStep,
  isGuide,
  waitsForClick,
  reduce,
  statusText,
  composeQuestion,
  marks,
  board,
  simplerQuestion,
  isLesson,
  readingTime,
  type Board,
  type Mark,
  type NotchState,
} from "../lib/notchState";
import { keycaps } from "../lib/hotkey";
import { AlertIcon, CheckIcon, EyeIcon, GearIcon, NotesIcon, GripIcon, LoopIcon, ThinkingDots } from "./icons";
import { SettingsPopover, type SettingsView } from "./SettingsPopover";
import { Welcome } from "./Welcome";
import { NotesPanel } from "./NotesPanel";
import { addNote, noteFrom, type Note } from "../lib/notes";
import { Mascot } from "./Mascot";
import { isTucked, moodFor, type Flash } from "../lib/mascot";
import { pauseSpeaking, prepareSpeech, resumeSpeaking, setNaturalVoice, speak, stopSpeaking } from "../lib/speech";
import { getLanguage, setLanguage, t } from "../lib/i18n";

type Capture = { image: string; pointer: Point | null };

/** What the overlay should draw, sent whenever it changes. */
export type OverlayView = {
  phase: NotchState["phase"];
  loop: Point[] | null;
  box: Box | null;
  marks: Mark[];
  board: Board | null;
};

const DEFAULT_SETTINGS: SettingsView = {
  hotkey: "Ctrl+Space",
  default_hotkey: "Ctrl+Space",
  notch_corner: "top-center",
  tucked: "",
  tip_seen: true,
  read_aloud: true,
  selection_tile: true,
  voice_input: true,
  welcome_seen: true,
  ai_provider: "ollama",
  ai_models: {},
  language: "en",
};

export function Notch() {
  const [state, dispatch] = useReducer(reduce, initialState);
  const [settings, setSettings] = useState<SettingsView>(DEFAULT_SETTINGS);
  setLanguage(settings.language); // before anything below renders its words
  const [showSettings, setShowSettings] = useState(false);
  // Running notes for this sitting: one per answer, in memory only.
  const [notes, setNotes] = useState<Note[]>([]);
  const [showNotes, setShowNotes] = useState(false);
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
  // Where Halo looks, in physical screen pixels: the mouse, or the green outline during an
  // answer. `origin` is where this window sits, so it can tell where its own eyes are.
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

  // Backend connection. On every (re)connect the backend is told who answers, with the key.
  // Sentences in Halo's natural voice come back as `speech`.
  const providerReply = useRef<((reply: ProviderMessage | null) => void) | null>(null);
  useEffect(() => {
    const waiting = new Map<string, (audio: string | null) => void>();
    const c = new BackendClient(
      (message: ServerMessage) => {
        if (message.type === "speech") {
          waiting.get(message.id)?.(message.audio);
          waiting.delete(message.id);
        } else if (message.type === "provider") {
          providerReply.current?.(message);
          providerReply.current = null;
        } else dispatch({ type: "server", message });
      },
      (connected) => {
        dispatch({ type: "connected", connected });
        if (connected) void providerMessage().then((m) => c.send(m));
      },
    );
    client.current = c;
    setNaturalVoice(
      (text, language) =>
        new Promise((resolve) => {
          const id = crypto.randomUUID();
          if (!c.send({ type: "speak", id, text, language })) return resolve(null);
          waiting.set(id, resolve);
        }),
    );
    return () => {
      setNaturalVoice(null);
      c.close();
    };
  }, []);

  /** Send the chosen provider to the backend; with `check`, also try its key. Null if offline. */
  async function applyProvider(check: boolean): Promise<ProviderMessage | null> {
    const message = await providerMessage(check);
    providerReply.current?.(null);
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        providerReply.current = null;
        resolve(null);
      }, 30_000);
      providerReply.current = (reply) => {
        window.clearTimeout(timer);
        resolve(reply);
      };
      if (!client.current?.send(message)) {
        window.clearTimeout(timer);
        providerReply.current = null;
        resolve(null);
      }
    });
  }

  function finishWelcome() {
    void invoke<SettingsView>("set_preferences", { welcomeSeen: true, tipSeen: true })
      .then(setSettings)
      .catch(() => setSettings((s) => ({ ...s, welcome_seen: true, tip_seen: true })));
  }

  // Settings, the talk key, the circle and Esc, from the Rust side and the overlay.
  useEffect(() => {
    void invoke<SettingsView>("get_settings").then(setSettings).catch(() => {});
    const unlisten = [
      listen<{ state: string }>("hotkey", ({ payload }) => {
        if (payload.state === "pressed") {
          stopSpeaking();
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
      listen<string>("mic-error", ({ payload }) => console.warn("microphone:", payload)),
      listen<{ text: string; explain: boolean }>("selection", ({ payload }) => {
        stopSpeaking();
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

  // Take the one screenshot when the key is released, and pick up what was said meanwhile.
  // A spoken question goes straight to the backend; otherwise the user types.
  useEffect(() => {
    if (state.phase !== "looking") return;
    const fromTile = !!stateRef.current.selection;
    Promise.all([
      invoke<Capture>("capture_screen"),
      fromTile ? Promise.resolve(null) : invoke<string | null>("take_recording").catch(() => null),
    ])
      .then(([{ image, pointer }, audio]) => {
        const current = stateRef.current;
        let voiceAskId: string | undefined;
        if (audio && current.connected) {
          const id = crypto.randomUUID();
          const sent = client.current?.send({
            type: "ask",
      language: getLanguage(),
            id,
            question: "",
            image,
            audio,
            loop: current.loop,
            pointer: current.loop ? null : pointer,
          });
          if (sent) voiceAskId = id;
        }
        dispatch({ type: "captured", image, pointer, voiceAskId });
      })
      .catch((e) => dispatch({ type: "captureFailed", message: String(e) }));
  }, [state.phase]);

  // Get every sentence of a new answer ready in the natural voice while the first is said.
  useEffect(() => {
    if (state.phase === "answer" && state.answer && settings.read_aloud) {
      prepareSpeech(state.answer.steps.map((s) => s.say), getLanguage());
    }
  }, [state.answer?.id, settings.read_aloud]);

  // Guiding: read each step aloud as it comes up; the user moves on with Next.
  const step0 = currentStep(state);
  const lesson = isLesson(state);
  useEffect(() => {
    if (state.phase !== "answer" || lesson || !step0 || !settings.read_aloud) return;
    speak(step0.say, getLanguage());
  }, [state.phase, state.answer?.id, state.step, settings.read_aloud]);
  useEffect(() => {
    if (state.phase !== "answer") stopSpeaking();
  }, [state.phase]);

  // Explaining: the voice says each step while the board draws it, then moves on by itself.
  // Without reading aloud, each step stays up for about the time it takes to read it.
  const [paused, setPaused] = useState(false);
  const playToken = useRef(0);
  const stepTimer = useRef<number | undefined>(undefined);
  const timerLeft = useRef(0);
  const timerStarted = useRef(0);
  function startStepTimer(ms: number, token: number) {
    window.clearTimeout(stepTimer.current);
    timerLeft.current = ms;
    timerStarted.current = performance.now();
    stepTimer.current = window.setTimeout(() => {
      if (token === playToken.current) dispatch({ type: "advance" });
    }, ms);
  }
  useEffect(() => {
    setPaused(false);
    if (!lesson || state.finished || !step0) return;
    const token = ++playToken.current;
    if (settings.read_aloud) {
      // A short breath between sentences, while the next shapes start drawing.
      speak(step0.say, getLanguage(), () => {
        if (token === playToken.current) startStepTimer(450, token);
      });
    } else {
      startStepTimer(readingTime(step0.say), token);
    }
    return () => window.clearTimeout(stepTimer.current);
  }, [lesson, state.answer?.id, state.step, state.finished, state.replay, settings.read_aloud]);
  useEffect(() => {
    if (lesson && state.finished) flashMood("done", 1600);
  }, [lesson, state.finished]);

  function togglePause() {
    if (!paused) {
      if (settings.read_aloud) pauseSpeaking();
      window.clearTimeout(stepTimer.current);
      timerLeft.current = Math.max(0, timerLeft.current - (performance.now() - timerStarted.current));
    } else {
      if (settings.read_aloud) resumeSpeaking();
      if (timerLeft.current > 0) startStepTimer(timerLeft.current, playToken.current);
    }
    setPaused((p) => !p);
  }

  function replay() {
    stopSpeaking();
    playToken.current++;
    dispatch({ type: "restart" });
  }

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
    const view: OverlayView = { phase: state.phase, loop: state.loop, box, marks: marks(state), board: board(state) };
    void emit("overlay-view", view);
    if (state.phase === "idle" && !dragging.current) void invoke("hide_overlay").catch(() => {});
  }, [state.phase, state.loop, state.answer?.id, state.step, state.replay, box?.x, box?.y, box?.w, box?.h]);

  // Dragged off the screen, the bar is put away and only Halo peeks in from that edge. A
  // question brings the bar back until it is over; clicking Halo brings it back for good.
  useEffect(() => {
    if (state.phase === "answer" && state.answer) setNotes((n) => addNote(n, noteFrom(state.answer!, state.asked), state.done.length > 0));
  }, [state.phase, state.answer?.id]);

  const tucked = isTucked(settings.tucked, state.phase, showSettings || showNotes);
  const tuckedRef = useRef(tucked);
  tuckedRef.current = tucked;

  // Keep the window the size of its content, in its spot.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const fit = () => {
      if (dragging.current) return;
      const { width, height } = el.getBoundingClientRect();
      void invoke("fit_notch", { width: Math.ceil(width), height: Math.ceil(height), tucked: tuckedRef.current }).catch(() => {});
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    return () => observer.disconnect();
  }, [tucked, settings.tucked]);

  function untuck() {
    void invoke<SettingsView>("notch_untuck")
      .then(setSettings)
      .catch(() => setSettings((s) => ({ ...s, tucked: "" })));
  }

  function cancelInFlight() {
    const current = stateRef.current;
    if (current.askId && current.phase === "thinking") {
      client.current?.send({ type: "cancel", id: current.askId });
    }
  }

  // A short reaction from Halo (a happy hop when finished, ducking down on Esc).
  function flashMood(f: Exclude<Flash, null>, ms: number) {
    window.clearTimeout(flashTimer.current);
    setFlash(f);
    flashTimer.current = window.setTimeout(() => setFlash(null), ms);
  }

  function next() {
    const current = stateRef.current;
    if (waitsForClick(current)) return lookAgain();
    if (current.answer && current.step + 1 >= current.answer.steps.length) flashMood("done", 1600);
    dispatch({ type: "next" });
  }

  // Guiding: once the user clicked the outlined control (or pressed "I did it"), give the app a
  // moment to react, take a new screenshot and ask for the one next step from what it shows.
  const looking = useRef(false);
  function lookAgain() {
    const current = stateRef.current;
    if (looking.current || !waitsForClick(current) || !current.asked) return;
    looking.current = true;
    const question = current.asked;
    stopSpeaking();
    dispatch({ type: "guideLook" });
    const done = [...current.done, currentStep(current)?.say ?? ""];
    window.setTimeout(() => {
      if (stateRef.current.phase !== "thinking" || stateRef.current.askId) {
        looking.current = false;
        return;
      }
      invoke<Capture>("capture_screen")
        .then(({ image }) => {
          const live = stateRef.current;
          if (live.phase !== "thinking" || live.askId) return;
          const askId = crypto.randomUUID();
          const sent = client.current?.send({ type: "ask", id: askId, question, image, done });
          if (sent) dispatch({ type: "guideAsked", askId, image });
          else dispatch({ type: "captureFailed", message: t("Lost the connection to the backend.") });
        })
        .catch((e) => dispatch({ type: "captureFailed", message: String(e) }))
        .finally(() => (looking.current = false));
    }, 900);
  }

  // Wait for the click on the green outline, then look again. A click on this bar itself
  // (such as "Say it again") is not the step, so it keeps waiting.
  useEffect(() => {
    if (!waitsForClick(state)) return;
    let live = true;
    const win = getCurrentWindow();
    const wait = (): void =>
      void invoke<[number, number] | null>("wait_for_click")
        .then(async (at) => {
          if (!at || !live) return;
          const [p, s] = await Promise.all([win.outerPosition(), win.outerSize()]);
          const onBar = at[0] >= p.x && at[0] <= p.x + s.width && at[1] >= p.y && at[1] <= p.y + s.height;
          if (onBar) wait();
          else if (live) lookAgain();
        })
        .catch(() => {});
    wait();
    return () => {
      live = false;
      void invoke("stop_waiting_for_click").catch(() => {});
    };
  }, [state.phase, state.answer?.id]);

  function stop() {
    if (stateRef.current.phase !== "idle") flashMood("hiding", 700);
    stopSpeaking();
    void invoke("discard_recording").catch(() => {});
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
      language: getLanguage(),
      id: askId,
      question: q,
      image: current.image,
      loop: current.loop,
      pointer: current.loop ? null : current.pointer,
    });
    if (sent) dispatch({ type: "submit", askId, asked: text.trim() || q });
  }

  // Ask the same thing again, more simply, about the same screenshot.
  function simpler() {
    const current = stateRef.current;
    if (current.phase !== "answer" || !current.image || !current.asked) return;
    stopSpeaking();
    const askId = crypto.randomUUID();
    const sent = client.current?.send({
      type: "ask",
      language: getLanguage(),
      id: askId,
      question: simplerQuestion(composeQuestion(current, current.asked)),
      image: current.image,
      loop: current.loop,
      pointer: current.loop ? null : current.pointer,
    });
    if (sent) dispatch({ type: "submit", askId, asked: current.asked });
  }

  // Drag by the grip. The OS moves the window; once it is let go we snap it to a spot, or tuck
  // it away when it was dragged off the screen.
  async function startDrag(e: React.MouseEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging.current = true;
    const win = getCurrentWindow();
    let timer: number | undefined;
    let stopMoved: (() => void) | undefined;
    const finish = async () => {
      window.clearTimeout(timer);
      let tuckedAway = false;
      try {
        const placed = await invoke<SettingsView | null>("notch_drag_end");
        if (!placed) return settleSoon(150); // still holding the mouse
        tuckedAway = placed.tucked !== "";
        setSettings(placed);
      } catch {
        // Keep the spot it had.
      }
      {
        stopMoved?.();
        dragging.current = false;
        if (stateRef.current.phase === "idle") void invoke("hide_overlay").catch(() => {});
        // Tucking away or coming back changes the size, which fits the window by itself.
        const r = root.current?.getBoundingClientRect();
        if (r && !tuckedAway) void invoke("fit_notch", { width: Math.ceil(r.width), height: Math.ceil(r.height), tucked: tuckedRef.current }).catch(() => {});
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
  const welcome = state.phase === "idle" && !settings.welcome_seen && !showSettings;
  const greeting = (welcome || (state.connected && !settings.tip_seen)) && !showSettings;
  const mood = moodFor(state, flash, greeting);
  const mascotTarget = mood === "showing" ? lookTarget : mood === "listening" || mood === "idle" ? pointer : null;
  const step = currentStep(state);
  // A lesson keeps the notch small: the whiteboard and the voice do the explaining.
  const expanded =
    (state.phase === "answer" && !lesson) || state.phase === "error" || (state.phase === "typing" && !state.loop);

  if (tucked && settings.tucked) {
    return (
      <div ref={root} className="notch-root tucked" data-edge={settings.tucked}>
        <button className="peek" title={t("Bring the bar back")} aria-label={t("Bring the bar back")} onClick={untuck}>
          <Mascot mood={mood} target={mascotTarget} origin={origin} edge={settings.tucked} />
        </button>
      </div>
    );
  }

  return (
    <div ref={root} className="notch-root" data-corner={settings.notch_corner}>
      <div className="perch">
        <div className="mascot-seat">
          <Mascot mood={mood} target={mascotTarget} origin={origin} />
        </div>
      {expanded ? (
        <section className="card box" aria-live="polite">
          {state.phase === "answer" && state.answer && step && (
            <>
              <div className="box-head">
                <span>
                  {waitsForClick(state)
                    ? t("Step {n}", { n: state.done.length + 1 })
                    : state.done.length
                      ? t("All done")
                      : t("Step {n} of {total}", { n: state.step + 1, total: state.answer.steps.length })}
                </span>
                {!isGuide(state) && (
                  <span className="progress">
                    {state.answer.steps.map((_, i) => (
                      <i key={i} className={i <= state.step ? "on" : ""} />
                    ))}
                  </span>
                )}
                <span className="spacer" />
                <EscChip onClick={stop} />
              </div>
              {state.step === 0 && !state.done.length && state.asked && (
                <p className="you-asked">{t("You asked: “{q}”", { q: state.asked })}</p>
              )}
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
                  {waitsForClick(state) ? t("I did it →") : isLastStep(state) ? t("Done") : t("Next step →")}
                </button>
                {state.answer.steps.length > 1 && (
                  <button className="text-link" onClick={() => dispatch({ type: "toggleAll" })}>
                    {state.showAll ? t("Hide steps") : t("Show all")}
                  </button>
                )}
                <span className="spacer" style={{ flex: 1 }} />
                {settings.read_aloud && (
                  <button className="text-link" title={t("Say it again")} onClick={() => speak(step.say, getLanguage())}>
                    {t("Repeat")}
                  </button>
                )}
                {state.asked && state.image && (
                  <button className="text-link" title={t("Explain it more simply")} onClick={simpler}>
                    {t("Simpler")}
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
                  placeholder={state.selection ? t("What would you like to know about it?") : t("Ask about your screen…")}
                  aria-label={t("Your question")}
                />
                <button className="primary" type="submit" disabled={!question.trim() || !state.connected}>
                  {t("Ask")}
                </button>
              </form>
              {state.notice && <p className="helper notice">{state.notice}</p>}
              {state.selection ? (
                <p className="helper quote">“{state.selection.length > 160 ? `${state.selection.slice(0, 160)}…` : state.selection}”</p>
              ) : (
                <p className="helper">{t("I'll use where your pointer was as a hint for \"this\".")}</p>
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
                  {t("Close")}
                </button>
              </div>
            </>
          )}
        </section>
      ) : (
        <div className={`card pill${lesson ? " lesson" : ""}`}>
          <button className="grip" title={t("Drag to move, or off the screen to tuck away")} aria-label={t("Drag to move")} onMouseDown={startDrag}>
            <GripIcon />
          </button>
          <PillState state={state} hotkey={settings.hotkey} voice={settings.voice_input} />
          {lesson && (
            <span className="pill-actions">
              {state.finished ? (
                <button className="text-link" onClick={replay} title={t("Play the explanation again")}>
                  {t("Replay")}
                </button>
              ) : (
                <button className="text-link" onClick={togglePause} title={paused ? t("Go on") : t("Pause")}>
                  {paused ? t("Resume") : t("Pause")}
                </button>
              )}
              {state.asked && state.image && (
                <button className="text-link" onClick={simpler} title={t("Explain it more simply")}>
                  {t("Simpler")}
                </button>
              )}
            </span>
          )}
          {!busy && notes.length > 0 && (
            <button
              className="icon-btn"
              title={t("Notes")}
              aria-label={t("Notes")}
              onClick={() => {
                setShowSettings(false);
                setShowNotes((s) => !s);
              }}
            >
              <NotesIcon />
            </button>
          )}
          {busy ? (
            <EscChip onClick={stop} />
          ) : (
            <button
              className="icon-btn"
              title={t("Settings")}
              aria-label={t("Settings")}
              onClick={() => {
                setShowNotes(false);
                setShowSettings((s) => !s);
              }}
            >
              <GearIcon />
            </button>
          )}
        </div>
      )}
      </div>

      {state.phase === "idle" && !state.connected && !welcome && (
        <div className="card tip">
          <p>
            {t("Waiting for the backend to start.")}
            {settings.ai_provider === "ollama" ? ` ${t("Make sure Ollama is running.")}` : ""}
          </p>
        </div>
      )}

      {welcome && (
        <Welcome settings={settings} onChange={setSettings} applyProvider={applyProvider} onDone={finishWelcome} />
      )}

      {state.phase === "idle" && state.connected && settings.welcome_seen && !settings.tip_seen && !showSettings && (
        <div className="card tip">
          <span className="state-icon red">
            <LoopIcon />
          </span>
          <p>{t("Want to ask about one exact thing? While you hold the keys, draw a quick loop around it.")}</p>
          <button
            className="text-link"
            onClick={() =>
              void invoke<SettingsView>("set_preferences", { tipSeen: true })
                .then(setSettings)
                .catch(() => setSettings((s) => ({ ...s, tip_seen: true })))
            }
          >
            {t("Got it")}
          </button>
        </div>
      )}

      {showNotes && !busy && !showSettings && notes.length > 0 && (
        <NotesPanel
          notes={notes}
          onClear={() => {
            setNotes([]);
            setShowNotes(false);
          }}
          onClose={() => setShowNotes(false)}
        />
      )}

      {showSettings && !busy && (
        <SettingsPopover
          settings={settings}
          onChange={setSettings}
          error={keyError}
          onError={setKeyError}
          onClose={() => setShowSettings(false)}
          applyProvider={applyProvider}
        />
      )}
    </div>
  );
}

function EscChip({ onClick }: { onClick: () => void }) {
  return (
    <button className="esc-chip" title={t("Stop")} onClick={onClick}>
      Esc
    </button>
  );
}

function PillState({ state, hotkey, voice }: { state: NotchState; hotkey: string; voice: boolean }) {
  const label = <span className="label">{statusText(state, voice)}</span>;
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
          <span className="label">{t("Hold")}</span>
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
      if (state.phase === "answer" && state.answer && state.answer.mode !== "guide") {
        // What is being explained, and under it the sentence being said right now.
        const said = state.answer.steps[state.step]?.say ?? "";
        const title = state.answer.title || t("Explaining");
        return (
          <>
            <span className="state-icon accent">{state.finished ? <CheckIcon /> : <span className="speaking-dot" />}</span>
            <span className="lesson-text">
              <span className="label">{title}</span>
              <span className="said" title={said}>
                {said}
              </span>
            </span>
          </>
        );
      }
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
