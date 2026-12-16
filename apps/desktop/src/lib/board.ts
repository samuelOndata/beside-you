// Pure helpers for the whiteboard, kept apart from drawing so they can be tested.
import type { Shape } from "./protocol";

/** The whiteboard is a landscape sheet, 140 units wide and 100 tall (as the backend asks). */
export const BOARD_W = 140;
export const BOARD_H = 100;

/** One piece of the drawing, tagged with the step that draws it. */
export type BoardPiece = { id: string; step: number; shape: Shape; seed: number };

/** Every piece of the lesson, in drawing order. */
export function piecesOf(steps: { draw?: Shape[] }[]): BoardPiece[] {
  return steps.flatMap((s, step) =>
    (s.draw ?? []).map((shape, i) => ({ id: `${step}-${i}`, step, shape, seed: 1 + step * 31 + i * 7 })),
  );
}

/** Roughly how long a sentence takes to say, in ms. */
export function speakingTime(text: string): number {
  return Math.max(1800, text.length * 62);
}

/** How long a pen takes over a piece, in ms: writing goes letter by letter, shapes are quick. */
export function penTime(shape: Shape): number {
  const letters = [...(shape.text ?? "").replace(/\n/g, "")].length;
  const writing = letters * (shape.small ? 42 : 52);
  switch (shape.kind) {
    case "box":
    case "circle":
      return 520 + writing;
    case "arrow":
    case "line":
      return 380 + writing;
    case "icon":
      return 260;
    case "picture":
      return 500;
    case "step":
      return 350;
    default:
      return Math.max(160, writing);
  }
}

export type Slot = { start: number; length: number };

/** The pen lifts for this long between two pieces. */
const LIFT = 60;

/**
 * When each piece of a step is drawn: one after the other without a break, like one hand at
 * work. It hurries when the sentence is short, so the drawing is done when the voice is.
 */
export function penSlots(shapes: Shape[], sentence: string): Slot[] {
  const times = shapes.map(penTime);
  const total = times.reduce((sum, t) => sum + t + LIFT, 0);
  const pace = Math.min(1, (speakingTime(sentence) * 0.95) / Math.max(total, 1));
  let at = 120;
  return times.map((t) => {
    const slot = { start: Math.round(at), length: Math.round(t * pace) };
    at += (t + LIFT) * pace;
    return slot;
  });
}
