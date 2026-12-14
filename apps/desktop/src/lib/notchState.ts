// What the notch is doing, as a pure reducer so it can be tested without a window.
//
// idle → (hold key) pointing → (release) looking → typing → (Enter) thinking → answer
// In the answer, the user moves one step at a time. Esc from anywhere goes back to idle.
// Errors show a message until Esc or the next question.
import type { AnswerMessage, Box, Point, ServerMessage, Step } from "./protocol";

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
  answer: AnswerMessage | null;
  step: number;
  showAll: boolean;
  error: string | null;
};

export type Action =
  | { type: "pressed" }
  | { type: "released" }
  | { type: "selected"; text: string; explain: boolean }
  | { type: "loop"; loop: Point[] | null }
  | { type: "captured"; image: string; pointer: Point | null }
  | { type: "captureFailed"; message: string }
  | { type: "submit"; askId: string }
  | { type: "server"; message: ServerMessage }
  | { type: "connected"; connected: boolean }
  | { type: "next" }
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
  answer: null,
  step: 0,
  showAll: false,
  error: null,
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
      return { ...state, image: action.image, pointer: action.pointer, phase: "typing" };
    case "captureFailed":
      return { ...state, phase: "error", error: action.message };
    case "submit":
      if (state.phase !== "typing" || !state.image) return state;
      return { ...state, phase: "thinking", askId: action.askId };
    case "server": {
      const m = action.message;
      if (!("id" in m) || m.id !== state.askId) return state; // stale reply
      if (m.type === "answer") return { ...state, phase: "answer", answer: m, step: 0, showAll: false, image: null };
      if (m.type === "error") return { ...state, phase: "error", error: m.message, image: null };
      return state;
    }
    case "connected":
      if (!action.connected && state.phase === "thinking") {
        return { ...state, connected: false, phase: "error", error: "Lost the connection to the backend." };
      }
      return { ...state, connected: action.connected };
    case "next": {
      if (state.phase !== "answer" || !state.answer) return state;
      if (state.step + 1 >= state.answer.steps.length) return { ...initialState, connected: state.connected };
      return { ...state, step: state.step + 1 };
    }
    case "toggleAll":
      return state.phase === "answer" ? { ...state, showAll: !state.showAll } : state;
    case "escape":
      return { ...initialState, connected: state.connected };
  }
}

/** The few words the collapsed notch shows for each phase. */
export function statusText(state: NotchState): string {
  switch (state.phase) {
    case "idle":
      return state.connected ? "to ask" : "Starting up…";
    case "pointing":
      return "Circle something, then let go";
    case "looking":
      return "Looking";
    case "typing":
      if (state.selection) return "Ask about the text you selected";
      return state.loop ? "Ask about what you circled" : "What would you like to know?";
    case "thinking":
      return "Thinking";
    case "answer":
      return "Done";
    case "error":
      return "Something went wrong";
  }
}

/** The step on screen right now, if any. */
export function currentStep(state: NotchState): Step | null {
  if (state.phase !== "answer" || !state.answer) return null;
  return state.answer.steps[state.step] ?? null;
}

/** The part of the real screen to outline in green for the current step. */
export function currentBox(state: NotchState): Box | null {
  const step = currentStep(state);
  return step?.target ?? step?.highlight ?? null;
}

/** The quiet second line under a step. */
export function helperText(state: NotchState): string | null {
  const step = currentStep(state);
  if (!step || !state.answer) return null;
  if (step.target) return "I've outlined it in green. Click it when you're ready.";
  if (step.highlight) return "I've outlined it in green on your screen.";
  return null;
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
