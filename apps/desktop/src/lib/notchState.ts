// What the notch is doing, as a pure reducer so it can be tested without a window.
//
// idle → (hold key) pointing → (release) looking → typing → (Enter) thinking → answer
// A spoken question skips typing: looking → thinking, and the backend says what it heard.
// Guiding through a task goes one step at a time: Halo outlines one control, waits for the
// click, looks at the screen again and works out the next step from what it sees then
// ("guideLook", then "guideAsked"). Any other answer plays by itself:
// the voice talks while the whiteboard draws, step after step ("advance"), until finished.
// In the answer, the user moves one step at a time. Esc from anywhere goes back to idle.
// Errors show a message until Esc or the next question.
import type { AnswerMessage, Box, Point, ServerMessage, Step } from "./protocol";
import { piecesOf, type BoardPiece } from "./board";
import { t } from "./i18n";

export type Phase = "idle" | "pointing" | "looking" | "typing" | "thinking" | "answer" | "error";

export type NotchState = {
  phase: Phase;
  connected: boolean;
  image: string | null;
  loop: Point[] | null;
  pointer: Point | null;
  /** Text the user selected in another app and asked about through the tile. */
  selection: string | null;
  /** Ask straight away once the screenshot is in (the tile's Explain button). */
  autoExplain: boolean;
  askId: string | null;
  /** The question as asked (typed, or heard from the recording), for "You asked" and Simpler. */
  asked: string | null;
  /** Language the user spoke, when known, so answers are read in a matching voice. */
  language: string | null;
  /** A quiet note in the typing box, e.g. when nothing was heard. */
  notice: string | null;
  answer: AnswerMessage | null;
  step: number;
  /** An explanation has played to the end (the board stays until closed). */
  finished: boolean;
  /** Bumped by Repeat so the explanation plays again from the start. */
  replay: number;
  showAll: boolean;
  error: string | null;
  /** While guiding: what the user has done so far, sent along when asking for the next step. */
  done: string[];
};

export type Action =
  | { type: "pressed" }
  | { type: "released" }
  | { type: "selected"; text: string; explain: boolean }
  | { type: "loop"; loop: Point[] | null }
  | { type: "captured"; image: string; pointer: Point | null; voiceAskId?: string }
  | { type: "captureFailed"; message: string }
  | { type: "submit"; askId: string; asked: string }
  | { type: "server"; message: ServerMessage }
  | { type: "connected"; connected: boolean }
  | { type: "next" }
  | { type: "guideLook" }
  | { type: "guideAsked"; askId: string; image: string }
  | { type: "advance" }
  | { type: "restart" }
  | { type: "toggleAll" }
  | { type: "escape" };

export const initialState: NotchState = {
  phase: "idle",
  connected: false,
  image: null,
  loop: null,
  pointer: null,
  selection: null,
  autoExplain: false,
  askId: null,
  asked: null,
  language: null,
  notice: null,
  answer: null,
  step: 0,
  finished: false,
  replay: 0,
  showAll: false,
  error: null,
  done: [],
};

export function reduce(state: NotchState, action: Action): NotchState {
  switch (action.type) {
    case "pressed":
      if (state.phase === "pointing") return state; // key repeat
      return { ...initialState, connected: state.connected, phase: "pointing" };
    case "released":
      return state.phase === "pointing" ? { ...state, phase: "looking" } : state;
    case "selected":
      if (isBusy(state.phase) && state.phase !== "answer" && state.phase !== "error") return state;
      return {
        ...initialState,
        connected: state.connected,
        phase: "looking",
        selection: action.text,
        autoExplain: action.explain,
      };
    case "loop":
      return { ...state, loop: action.loop };
    case "captured":
      if (state.phase !== "looking") return state;
      if (action.voiceAskId) {
        return { ...state, image: action.image, pointer: action.pointer, phase: "thinking", askId: action.voiceAskId };
      }
      return { ...state, image: action.image, pointer: action.pointer, phase: "typing" };
    case "captureFailed":
      return { ...state, phase: "error", error: action.message };
    case "submit":
      if ((state.phase !== "typing" && state.phase !== "answer") || !state.image) return state;
      return { ...state, phase: "thinking", askId: action.askId, asked: action.asked, notice: null, done: [] };
    case "server": {
      const m = action.message;
      if (!("id" in m) || m.id !== state.askId) return state; // stale reply
      if (m.type === "heard") {
        if (!m.text.trim()) {
          return { ...state, phase: "typing", askId: null, notice: t("I didn't catch that. Type your question instead.") };
        }
        return { ...state, asked: m.text, language: m.language ?? null };
      }
      // The screenshot is kept (in memory) until the answer is closed, for "Simpler".
      if (m.type === "answer") {
        // Guiding shows one step; the next is worked out after the click, from a new screenshot.
        const answer = m.mode === "guide" ? { ...m, steps: m.steps.slice(0, 1) } : m;
        return { ...state, phase: "answer", answer, step: 0, showAll: false, finished: false };
      }
      if (m.type === "error") return { ...state, phase: "error", error: m.message, image: null };
      return state;
    }
    case "connected":
      if (!action.connected && state.phase === "thinking") {
        return { ...state, connected: false, phase: "error", error: t("Lost the connection to the backend.") };
      }
      return { ...state, connected: action.connected };
    case "next": {
      if (state.phase !== "answer" || !state.answer) return state;
      if (state.step + 1 >= state.answer.steps.length) return { ...initialState, connected: state.connected };
      return { ...state, step: state.step + 1 };
    }
    case "guideLook": {
      // The step on screen is done: note it and look again. Enough steps, and it stops.
      const step = currentStep(state);
      if (!isGuide(state) || !step?.target) return state;
      const done = [...state.done, step.say];
      if (done.length >= MAX_GUIDE_STEPS) return { ...initialState, connected: state.connected };
      return { ...state, phase: "thinking", askId: null, done };
    }
    case "guideAsked":
      return state.phase === "thinking" && !state.askId ? { ...state, askId: action.askId, image: action.image } : state;
    case "advance": {
      if (state.phase !== "answer" || !state.answer || state.finished) return state;
      if (state.step + 1 >= state.answer.steps.length) return { ...state, finished: true };
      return { ...state, step: state.step + 1 };
    }
    case "restart":
      return state.phase === "answer" ? { ...state, step: 0, finished: false, replay: state.replay + 1 } : state;
    case "toggleAll":
      return state.phase === "answer" ? { ...state, showAll: !state.showAll } : state;
    case "escape":
      return { ...initialState, connected: state.connected };
  }
}

/** The few words the collapsed notch shows for each phase. */
export function statusText(state: NotchState, voice = true): string {
  switch (state.phase) {
    case "idle":
      return state.connected ? t("to ask") : t("Starting up…");
    case "pointing":
      return voice ? t("Speak, or circle something, then let go") : t("Circle something, then let go");
    case "looking":
      return t("Looking");
    case "typing":
      if (state.selection) return t("Ask about the text you selected");
      return state.loop ? t("Ask about what you circled") : t("What would you like to know?");
    case "thinking":
      return state.done.length ? t("Looking at your screen again") : t("Thinking");
    case "answer":
      return t("Done");
    case "error":
      return t("Something went wrong");
  }
}

/** The step on screen right now, if any. */
export function currentStep(state: NotchState): Step | null {
  if (state.phase !== "answer" || !state.answer) return null;
  return state.answer.steps[state.step] ?? null;
}

/** True while answering by guiding through a task, one step at a time. */
export function isGuide(state: NotchState): boolean {
  return state.phase === "answer" && state.answer?.mode === "guide";
}

/** True while an explanation plays: voice and whiteboard, no step cards. */
export function isLesson(state: NotchState): boolean {
  return state.phase === "answer" && !!state.answer && state.answer.mode !== "guide";
}

/** The control to outline in green on the real screen: only when guiding. */
export function currentBox(state: NotchState): Box | null {
  if (!isGuide(state)) return null;
  const step = currentStep(state);
  return step?.target ?? step?.highlight ?? null;
}

/** The quiet second line under a step. */
export function helperText(state: NotchState): string | null {
  const step = currentStep(state);
  if (!step || !state.answer) return null;
  if (step.target) return t("I've outlined it in green. Click it, and I'll look at your screen again.");
  if (step.highlight) return t("Look at number {n} on your screen.", { n: state.step + 1 });
  if (state.answer.mode === "whiteboard") return t("I'm drawing it on the board.");
  return null;
}

/** A numbered mark on the real screen. */
export type Mark = { n: number; box: Box; current: boolean };

/**
 * The numbered outlines to draw. Explaining shows every highlight at once, numbered, with the
 * current one stronger; guiding shows only the next control to click.
 */
export function marks(state: NotchState): Mark[] {
  const box = currentBox(state);
  return box ? [{ n: state.done.length + state.step + 1, box, current: true }] : [];
}

/** The whiteboard so far: every piece drawn up to the current step, its title and sentence. */
export type Board = { pieces: BoardPiece[]; step: number; title: string; caption: string; replay: number };

export function board(state: NotchState): Board | null {
  if (!isLesson(state) || !state.answer) return null;
  const steps = state.answer.steps;
  return {
    pieces: piecesOf(steps).filter((p) => p.step <= state.step),
    step: state.step,
    title: state.answer.title ?? "",
    caption: steps[state.step]?.say ?? "",
    replay: state.replay,
  };
}

/** Guiding stops after this many steps, in case it goes round in circles. */
export const MAX_GUIDE_STEPS = 15;

/** True while guiding and the step on screen waits for a click on the green outline. */
export function waitsForClick(state: NotchState): boolean {
  return isGuide(state) && !!currentStep(state)?.target;
}

/** How long a step stays up when answers are not read aloud. */
export function readingTime(text: string): number {
  return Math.max(2500, text.length * 60);
}

/** The follow-up question behind the Simpler button. */
export function simplerQuestion(asked: string): string {
  return `Explain that again more simply, in fewer and shorter steps, for a beginner: ${asked}`;
}

export function isLastStep(state: NotchState): boolean {
  return !!state.answer && state.step + 1 >= state.answer.steps.length;
}

/** Phases where Esc belongs to us. */
export function isBusy(phase: Phase): boolean {
  return phase !== "idle";
}

/** The question sent to the model: the user's words, plus the selected text when there is some. */
export function composeQuestion(state: NotchState, typed: string): string {
  const q = typed.trim();
  if (!state.selection) return q;
  const quoted = `"${state.selection}"`;
  return q ? `About this text I selected: ${quoted}\n\n${q}` : `Explain this text I selected, simply: ${quoted}`;
}
