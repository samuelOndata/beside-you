// Halo, the little helper sitting on the notch: which face it makes, and where it looks.
import type { NotchState } from "./notchState";

export type Mood =
  | "idle"
  | "sleepy"
  | "listening"
  | "looking"
  | "thinking"
  | "showing"
  | "done"
  | "oops"
  | "hiding"
  | "wink";

/** Short-lived reactions the notch adds on top of its phase. */
export type Flash = "done" | "hiding" | null;

export function moodFor(state: NotchState, flash: Flash = null, greeting = false): Mood {
  if (flash) return flash;
  switch (state.phase) {
    case "idle":
      if (!state.connected) return "sleepy";
      return greeting ? "wink" : "idle";
    case "pointing":
      return "listening";
    case "looking":
      return "looking";
    case "typing":
      return "idle";
    case "thinking":
      return "thinking";
    case "answer":
      // Once the lesson is over there is nothing left to say.
      return state.finished ? "idle" : "showing";
    case "error":
      return "oops";
  }
}

/** Moods where its eyes follow a point (the mouse, or the green outline). */
export function followsTarget(mood: Mood): boolean {
  return mood === "listening" || mood === "showing" || mood === "idle";
}

/**
 * How far to move a pupil of radius `r` so it looks from `eye` towards `target`. Far targets
 * push the pupil to the edge; near ones move it less. Both points in the same units.
 */
export function pupilOffset(eye: [number, number], target: [number, number], r: number): [number, number] {
  const dx = target[0] - eye[0];
  const dy = target[1] - eye[1];
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return [0, 0];
  const reach = r * 0.45 * Math.min(1, dist / 150);
  return [(dx / dist) * reach, (dy / dist) * reach];
}
