import { describe, expect, it } from "vitest";
import {
  currentBox,
  helperText,
  initialState,
  isBusy,
  MAX_GUIDE_STEPS,
  reduce,
  waitsForClick,
  statusText,
  type Action,
  type NotchState,
} from "../notchState";

const run = (actions: Action[], start: NotchState = { ...initialState, connected: true }) =>
  actions.reduce(reduce, start);

const answer = {
  type: "answer" as const,
  id: "a1",
  mode: "explain" as const,
  steps: [{ say: "That spike is the newsletter.", highlight: { x: 0.5, y: 0.1, w: 0.1, h: 0.4 } }],
};

describe("notch flow", () => {
  it("goes hold → release → type → think → answer", () => {
    let s = run([{ type: "pressed" }]);
    expect(s.phase).toBe("pointing");
    expect(statusText(s)).toMatch(/circle/);
    s = run([{ type: "released" }, { type: "loop", loop: [[0.1, 0.1], [0.2, 0.2], [0.1, 0.2]] }], s);
    expect(s.phase).toBe("looking");
    s = run([{ type: "captured", image: "PNG", pointer: null }], s);
    expect(s.phase).toBe("typing");
    s = run([{ type: "submit", askId: "a1", asked: "q" }], s);
    expect(s.phase).toBe("thinking");
    s = run([{ type: "server", message: { type: "state", id: "a1", state: "thinking" } }], s);
    expect(s.phase).toBe("thinking");
    s = run([{ type: "server", message: answer }], s);
    expect(s.phase).toBe("answer");
    expect(s.answer?.steps[0].say).toMatch(/newsletter/);
    expect(s.image).toBe("PNG"); // kept in memory for "Simpler" while the answer is open
    expect(reduce(s, { type: "escape" }).image).toBeNull(); // and dropped when it closes
    expect(s.loop).not.toBeNull();
  });

  it("ignores key repeat while holding", () => {
    const s = run([{ type: "pressed" }, { type: "loop", loop: [[0, 0], [1, 1], [0, 1]] }, { type: "pressed" }]);
    expect(s.loop).not.toBeNull();
  });

  it("ignores replies to an older question", () => {
    const s = run([
      { type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG", pointer: null }, { type: "submit", askId: "new", asked: "q" },
      { type: "server", message: answer },
    ]);
    expect(s.phase).toBe("thinking");
  });

  it("will not send without a screenshot", () => {
    expect(run([{ type: "submit", askId: "x", asked: "q" }]).phase).toBe("idle");
  });

  it("Esc goes back to idle from anywhere and keeps the connection state", () => {
    const s = run([{ type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG", pointer: null }, { type: "escape" }]);
    expect(s).toEqual({ ...initialState, connected: true });
    expect(isBusy(s.phase)).toBe(false);
  });

  it("shows errors in plain words", () => {
    const s = run([
      { type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG", pointer: null }, { type: "submit", askId: "e", asked: "q" },
      { type: "server", message: { type: "error", id: "e", message: "I can't reach Ollama." } },
    ]);
    expect(s.phase).toBe("error");
    expect(s.error).toMatch(/Ollama/);
  });

  it("losing the backend mid-answer is an error, not a hang", () => {
    const s = run([
      { type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG", pointer: null }, { type: "submit", askId: "e", asked: "q" },
      { type: "connected", connected: false },
    ]);
    expect(s.phase).toBe("error");
  });

  it("says when it is still starting", () => {
    expect(statusText(initialState)).toBe("Starting up…");
    expect(statusText({ ...initialState, connected: true })).toBe("to ask");
  });

  it("keeps the pointer position from the screenshot", () => {
    const s = run([{ type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG", pointer: [0.3, 0.6] }]);
    expect(s.pointer).toEqual([0.3, 0.6]);
    expect(statusText(s)).toMatch(/know/);
  });
});

describe("one step at a time", () => {
  const guide = {
    type: "answer" as const,
    id: "g",
    mode: "guide" as const,
    steps: [
      { say: "Open the Insert tab.", target: { x: 0.1, y: 0.05, w: 0.05, h: 0.03 } },
      { say: "Pick Table.", highlight: { x: 0.2, y: 0.1, w: 0.05, h: 0.03 } },
      { say: "Choose 3 columns." },
    ],
  };
  const answered = () =>
    run([
      { type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG", pointer: null },
      { type: "submit", askId: "g", asked: "q" }, { type: "server", message: guide },
    ]);

  it("starts on step 1 and outlines its target", () => {
    const s = answered();
    expect(s.step).toBe(0);
    expect(currentBox(s)).toEqual(guide.steps[0].target);
    expect(helperText(s)).toMatch(/Click it/);
  });

  it("shows one step, waits for the click, then asks again from a new screenshot", () => {
    let s = answered();
    expect(s.answer?.steps).toHaveLength(1); // the rest is worked out after each click
    expect(waitsForClick(s)).toBe(true);
    s = run([{ type: "guideLook" }], s);
    expect(s.phase).toBe("thinking");
    expect(s.done).toEqual(["Open the Insert tab."]);
    expect(statusText(s)).toMatch(/screen again/);
    expect(currentBox(s)).toBeNull(); // the outline is gone before the new screenshot
    s = run([{ type: "guideAsked", askId: "g2", image: "PNG2" }], s);
    expect(s.askId).toBe("g2");
    const nextStep = { ...guide, id: "g2", steps: [{ say: "Pick Table.", target: { x: 0.2, y: 0.1, w: 0.05, h: 0.03 } }] };
    s = run([{ type: "server", message: nextStep }], s);
    expect(s.phase).toBe("answer");
    expect(s.answer?.steps[0].say).toBe("Pick Table.");
    const finished = { ...guide, id: "g3", steps: [{ say: "All done!" }] };
    s = run([{ type: "guideLook" }, { type: "guideAsked", askId: "g3", image: "P3" }, { type: "server", message: finished }], s);
    expect(s.done).toHaveLength(2);
    expect(waitsForClick(s)).toBe(false);
    expect(run([{ type: "next" }], s).phase).toBe("idle");
  });

  it("stops after too many steps", () => {
    const s = { ...answered(), done: Array(MAX_GUIDE_STEPS - 1).fill("x") };
    expect(run([{ type: "guideLook" }], s).phase).toBe("idle");
  });

  it("a new question starts the list of done steps again", () => {
    const s = run([{ type: "guideLook" }], answered());
    expect(run([{ type: "submit", askId: "z", asked: "q" }], { ...s, phase: "typing", image: "P" }).done).toEqual([]);
  });

  it("Show all steps toggles the list", () => {
    const s = run([{ type: "toggleAll" }], answered());
    expect(s.showAll).toBe(true);
    expect(run([{ type: "toggleAll" }], s).showAll).toBe(false);
  });

  it("nothing is outlined outside an answer", () => {
    expect(currentBox({ ...initialState, connected: true })).toBeNull();
    expect(run([{ type: "next" }]).phase).toBe("idle");
  });
});
