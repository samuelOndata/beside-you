// TypeScript mirror of /protocol/messages.schema.json (version 0.5.0).

export type Box = { x: number; y: number; w: number; h: number };
export type Point = [number, number];
export type Mode = "explain" | "whiteboard" | "guide";

export type Shape = {
  kind: "box" | "circle" | "arrow" | "line" | "label" | "formula" | "icon" | "step";
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  to_x?: number | null;
  to_y?: number | null;
  text?: string;
  color?: "green" | "blue" | "orange" | "red" | "purple" | "grey" | null;
  fill?: boolean;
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
};
export type CancelMessage = { type: "cancel"; id: string };
export type ClientMessage = AskMessage | CancelMessage | { type: "ping" };

export type AnswerMessage = { type: "answer"; id: string; mode: Mode; steps: Step[]; title?: string };
export type HeardMessage = { type: "heard"; id: string; text: string; language?: string | null };
export type ServerMessage =
  | HeardMessage
  | { type: "state"; id: string; state: "thinking" }
  | AnswerMessage
  | { type: "cancelled"; id: string }
  | { type: "error"; id: string; message: string }
  | { type: "pong" };
