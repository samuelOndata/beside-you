// What the notch is doing, as a pure reducer so it can be tested without a window.
//
// idle → (hold key) pointing → (release) looking → typing → (Enter) thinking → answer
// Esc from anywhere goes back to idle. Errors show a message until Esc or the next question.
import type { AnswerMessage, Point, ServerMessage } from "./protocol";

export type Phase = "idle" | "pointing" | "looking" | "typing" | "thinking" | "answer" | "error";

export type NotchState = {
  phase: Phase;
  connected: boolean;
  image: string | null;
  loop: Point[] | null;
  askId: string | null;
  answer: AnswerMessage | null;
  error: string | null;
};

export type Action =
  | { type: "pressed" }
  | { type: "released" }
  | { type: "loop"; loop: Point[] | null }
  | { type: "captured"; image: string }
  | { type: "captureFailed"; message: string }
  | { type: "submit"; askId: string }
  | { type: "server"; message: ServerMessage }
  | { type: "connected"; connected: boolean }
  | { type: "escape" };

export const initialState: NotchState = {
  phase: "idle",
  connected: false,
  image: null,
  loop: null,
  askId: null,
  answer: null,
  error: null,
};

export function reduce(state: NotchState, action: Action): NotchState {
  switch (action.type) {
    case "pressed":
      if (state.phase === "pointing") return state; // key repeat
      return { ...initialState, connected: state.connected, phase: "pointing" };
    case "released":
      return state.phase === "pointing" ? { ...state, phase: "looking" } : state;
    case "loop":
      return { ...state, loop: action.loop };
    case "captured":
      return state.phase === "looking" ? { ...state, image: action.image, phase: "typing" } : state;
    case "captureFailed":
      return { ...state, phase: "error", error: action.message };
    case "submit":
      if (state.phase !== "typing" || !state.image) return state;
      return { ...state, phase: "thinking", askId: action.askId };
    case "server": {
      const m = action.message;
      if (!("id" in m) || m.id !== state.askId) return state; // stale reply
      if (m.type === "answer") return { ...state, phase: "answer", answer: m, image: null };
      if (m.type === "error") return { ...state, phase: "error", error: m.message, image: null };
      return state;
    }
    case "connected":
      if (!action.connected && state.phase === "thinking") {
        return { ...state, connected: false, phase: "error", error: "Lost the connection to the backend." };
      }
      return { ...state, connected: action.connected };
    case "escape":
      return { ...initialState, connected: state.connected };
  }
}

/** The few words the notch shows for each phase. */
export function statusText(state: NotchState, hotkey: string): string {
  switch (state.phase) {
    case "idle":
      return state.connected ? `Hold ${hotkey} to ask` : "Starting up…";
    case "pointing":
      return "Circle something if you like, then let go";
    case "looking":
      return "Looking";
    case "typing":
      return "Type your question";
    case "thinking":
      return "Thinking";
    case "answer":
      return "Done";
    case "error":
      return "Something went wrong";
  }
}

/** Phases where Esc belongs to us. */
export function isBusy(phase: Phase): boolean {
  return phase !== "idle";
}
