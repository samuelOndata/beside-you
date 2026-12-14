// TypeScript mirror of /protocol/messages.schema.json (version 0.3.0).

export type Box = { x: number; y: number; w: number; h: number };
export type Point = [number, number];
export type Mode = "explain" | "whiteboard" | "guide";

export type Shape = {
  kind: "box" | "circle" | "arrow" | "line" | "label" | "formula";
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  to_x?: number | null;
  to_y?: number | null;
  text?: string;
};

export type Step = { say: string; highlight?: Box; target?: Box; draw?: Shape[] };

export type AskMessage = {
  type: "ask";
  id: string;
  question: string;
  image: string;
  loop?: Point[] | null;
  pointer?: Point | null;
};
export type CancelMessage = { type: "cancel"; id: string };
export type ClientMessage = AskMessage | CancelMessage | { type: "ping" };

export type AnswerMessage = { type: "answer"; id: string; mode: Mode; steps: Step[] };
export type ServerMessage =
  | { type: "state"; id: string; state: "thinking" }
  | AnswerMessage
  | { type: "cancelled"; id: string }
  | { type: "error"; id: string; message: string }
  | { type: "pong" };
