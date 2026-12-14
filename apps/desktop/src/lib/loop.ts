// The user's circle: a list of mouse points turned into fractions of the screen.
import type { Point } from "./protocol";

/** Shorter drags than this (in pixels) are treated as a stray click, not a circle. */
export const MIN_LOOP_LENGTH = 40;
/** Points closer than this to the previous one are dropped. */
export const MIN_STEP = 3;
/** Never send more points than this. */
export const MAX_POINTS = 200;

export function pathLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return total;
}

/** Add a point unless it is too close to the last one. Returns a new array. */
export function addPoint(points: Point[], p: Point): Point[] {
  const last = points[points.length - 1];
  if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < MIN_STEP) return points;
  return [...points, p];
}

/** Pixel points → fractions of the screen, thinned to at most MAX_POINTS. Null if not a real loop. */
export function toFractions(points: Point[], width: number, height: number): Point[] | null {
  if (points.length < 3 || pathLength(points) < MIN_LOOP_LENGTH || width <= 0 || height <= 0) return null;
  const stride = Math.ceil(points.length / MAX_POINTS);
  const kept = points.filter((_, i) => i % stride === 0);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return kept.map(([x, y]) => [
    Math.round(clamp(x / width) * 10000) / 10000,
    Math.round(clamp(y / height) * 10000) / 10000,
  ]);
}

/** SVG path for drawing the loop as it is dragged. */
export function svgPath(points: Point[]): string {
  if (points.length === 0) return "";
  return points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
}

/** Bounding box of a loop given in fractions: [left, top, right, bottom]. */
export function bounds(loop: Point[]): [number, number, number, number] {
  const xs = loop.map((p) => p[0]);
  const ys = loop.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
