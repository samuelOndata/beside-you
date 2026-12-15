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

/**
 * When each piece of a step starts drawing: spread over most of the sentence, so the sketch
 * grows while the voice talks instead of appearing all at once.
 */
export function pieceDelays(count: number, sentence: string): number[] {
  if (count <= 0) return [];
  const span = speakingTime(sentence) * 0.75;
  const gap = count > 1 ? Math.min(1400, span / count) : 0;
  return Array.from({ length: count }, (_, i) => Math.round(150 + i * gap));
}
