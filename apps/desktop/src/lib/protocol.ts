// TypeScript mirror of /protocol/messages.schema.json (version 0.7.0).

export type Box = { x: number; y: number; w: number; h: number };
export type Point = [number, number];
export type Mode = "explain" | "whiteboard" | "guide";

export type Shape = {
  kind: "box" | "circle" | "arrow" | "line" | "label" | "formula" | "icon" | "step" | "picture";
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  to_x?: number | null;
  to_y?: number | null;
  text?: string;
  color?: "green" | "blue" | "orange" | "red" | "purple" | "grey" | null;
  fill?: boolean;
  /** Smaller words. */
  small?: boolean;
  /** x is the middle of the words, not their left end. */
  center?: boolean;
  /** flow: dots run along an arrow; grow: a bar rises. */
  motion?: "flow" | "grow" | null;
  /** data URI of a piece of the user's screen, for a picture. */
  image?: string | null;
};

export type Step = { say: string; highlight?: Box; target?: Box; draw?: Shape[] };

export type AskMessage = {
  type: "ask";
  id: string;
  question: string;
  image: string;
  loop?: Point[] | null;
  pointer?: Point | null;
  /** base64 WAV of a spoken question; `question` may then be empty. */
  audio?: string | null;
  /** While guiding: the steps already done. The answer is then only the next step. */
  done?: string[] | null;
  /** "en" or "fr": the language to listen for and to answer in. */
  language?: string | null;
};
export type CancelMessage = { type: "cancel"; id: string };
export type SpeakMessage = { type: "speak"; id: string; text: string; language?: string | null };
export type ClientMessage = AskMessage | CancelMessage | SpeakMessage | UseProviderMessage | { type: "ping" };
/** Who answers from now on; the key comes from the OS keychain and is kept in memory only. */
export type UseProviderMessage = {
  type: "provider";
  name: "ollama" | "claude" | "openai" | "gemini";
  key?: string | null;
  model?: string | null;
  /** Also try the key once, so settings can say whether it works. */
  check?: boolean;
};
/** The reply to `provider`. When ok is false the previous provider stays in use. */
export type ProviderMessage = { type: "provider"; name: string; ok: boolean; model?: string; message?: string };

export type AnswerMessage = { type: "answer"; id: string; mode: Mode; steps: Step[]; title?: string };
export type HeardMessage = { type: "heard"; id: string; text: string; language?: string | null };
export type ServerMessage =
  | HeardMessage
  | { type: "state"; id: string; state: "thinking" }
  | AnswerMessage
  | { type: "cancelled"; id: string }
  | { type: "speech"; id: string; audio: string | null }
  | { type: "error"; id: string; message: string }
  | ProviderMessage
  | { type: "pong" };
