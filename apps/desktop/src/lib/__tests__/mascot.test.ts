import { describe, expect, it } from "vitest";
import { EDGE_TURN, followsTarget, isTucked, moodFor, pupilOffset, turnLook } from "../mascot";
import { initialState, type NotchState } from "../notchState";

const at = (phase: NotchState["phase"], connected = true): NotchState => ({ ...initialState, phase, connected });

describe("Halo's mood", () => {
  it("matches what the notch is doing", () => {
    expect(moodFor(at("idle", false))).toBe("sleepy");
    expect(moodFor(at("idle"))).toBe("idle");
    expect(moodFor(at("pointing"))).toBe("listening");
    expect(moodFor(at("looking"))).toBe("looking");
    expect(moodFor(at("thinking"))).toBe("thinking");
    expect(moodFor(at("answer"))).toBe("showing");
    expect(moodFor({ ...at("answer"), finished: true })).toBe("idle");
    expect(moodFor(at("error"))).toBe("oops");
  });

  it("winks hello while the first-time tip shows, and short reactions win", () => {
    expect(moodFor(at("idle"), null, true)).toBe("wink");
    expect(moodFor(at("idle"), "done", true)).toBe("done");
    expect(moodFor(at("thinking"), "hiding")).toBe("hiding");
  });

  it("only follows a point when it makes sense", () => {
    expect(followsTarget("listening")).toBe(true);
    expect(followsTarget("showing")).toBe(true);
    expect(followsTarget("thinking")).toBe(false);
    expect(followsTarget("sleepy")).toBe(false);
  });
});

describe("where its eyes point", () => {
  it("moves the pupil towards the target, at most part of the eye", () => {
    const [dx, dy] = pupilOffset([0, 0], [1000, 0], 10);
    expect(dx).toBeCloseTo(4.5);
    expect(dy).toBeCloseTo(0);
    const [ux, uy] = pupilOffset([0, 0], [0, -1000], 10);
    expect(ux).toBeCloseTo(0);
    expect(uy).toBeCloseTo(-4.5);
  });

  it("moves less for close targets and not at all for the eye itself", () => {
    expect(pupilOffset([0, 0], [30, 0], 10)[0]).toBeCloseTo(0.9);
    expect(pupilOffset([5, 5], [5, 5], 10)).toEqual([0, 0]);
  });
});

describe("tucked away behind a screen edge", () => {
  it("only while nothing is going on", () => {
    expect(isTucked("left", "idle", false)).toBe(true);
    expect(isTucked("", "idle", false)).toBe(false);
    expect(isTucked("left", "pointing", false)).toBe(false);
    expect(isTucked("left", "answer", false)).toBe(false);
    expect(isTucked("left", "idle", true)).toBe(false);
  });

  it("still looks the right way when its head is turned", () => {
    // On the left edge its head points right, so something to the right is straight above its face.
    const [x, y] = turnLook([1, 0], EDGE_TURN.left);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(-1);
    const [, up] = turnLook([0, 1], EDGE_TURN.top);
    expect(up).toBeCloseTo(-1);
  });
});
