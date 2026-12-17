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

/** SVG path for the loop as it is dragged: a smooth line through the middle of each step, so
 * the shaking of a hand on a mouse does not show. */
export function svgPath(points: Point[]): string {
  if (points.length === 0) return "";
  const f = (v: number) => v.toFixed(1);
  if (points.length < 3) return points.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join(" ");
  let d = `M${f(points[0][0])},${f(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += ` Q${f(x)},${f(y)} ${f((x + nx) / 2)},${f((y + ny) / 2)}`;
  }
  const [lx, ly] = points[points.length - 1];
  return `${d} L${f(lx)},${f(ly)}`;
}

/** Once the mouse is let go, the scribble becomes a clean oval around what it enclosed. */
export function ringAround(points: Point[], room = 8): { cx: number; cy: number; rx: number; ry: number } | null {
  if (points.length < 3) return null;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [l, t, r, b] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return { cx: (l + r) / 2, cy: (t + b) / 2, rx: (r - l) / 2 + room, ry: (b - t) / 2 + room };
}

/** Bounding box of a loop given in fractions: [left, top, right, bottom]. */
export function bounds(loop: Point[]): [number, number, number, number] {
  const xs = loop.map((p) => p[0]);
  const ys = loop.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
