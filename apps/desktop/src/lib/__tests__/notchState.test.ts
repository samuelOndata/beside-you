import { describe, expect, it } from "vitest";
import { initialState, isBusy, reduce, statusText, type Action, type NotchState } from "../notchState";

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
    expect(statusText(s, "F8")).toMatch(/Circle/);
    s = run([{ type: "released" }, { type: "loop", loop: [[0.1, 0.1], [0.2, 0.2], [0.1, 0.2]] }], s);
    expect(s.phase).toBe("looking");
    s = run([{ type: "captured", image: "PNG" }], s);
    expect(s.phase).toBe("typing");
    s = run([{ type: "submit", askId: "a1" }], s);
    expect(s.phase).toBe("thinking");
    s = run([{ type: "server", message: { type: "state", id: "a1", state: "thinking" } }], s);
    expect(s.phase).toBe("thinking");
    s = run([{ type: "server", message: answer }], s);
    expect(s.phase).toBe("answer");
    expect(s.answer?.steps[0].say).toMatch(/newsletter/);
    expect(s.image).toBeNull(); // the screenshot is dropped once answered
    expect(s.loop).not.toBeNull();
  });

  it("ignores key repeat while holding", () => {
    const s = run([{ type: "pressed" }, { type: "loop", loop: [[0, 0], [1, 1], [0, 1]] }, { type: "pressed" }]);
    expect(s.loop).not.toBeNull();
  });

  it("ignores replies to an older question", () => {
    const s = run([
      { type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG" }, { type: "submit", askId: "new" },
      { type: "server", message: answer },
    ]);
    expect(s.phase).toBe("thinking");
  });

  it("will not send without a screenshot", () => {
    expect(run([{ type: "submit", askId: "x" }]).phase).toBe("idle");
  });

  it("Esc goes back to idle from anywhere and keeps the connection state", () => {
    const s = run([{ type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG" }, { type: "escape" }]);
    expect(s).toEqual({ ...initialState, connected: true });
    expect(isBusy(s.phase)).toBe(false);
  });

  it("shows errors in plain words", () => {
    const s = run([
      { type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG" }, { type: "submit", askId: "e" },
      { type: "server", message: { type: "error", id: "e", message: "I can't reach Ollama." } },
    ]);
    expect(s.phase).toBe("error");
    expect(s.error).toMatch(/Ollama/);
  });

  it("losing the backend mid-answer is an error, not a hang", () => {
    const s = run([
      { type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG" }, { type: "submit", askId: "e" },
      { type: "connected", connected: false },
    ]);
    expect(s.phase).toBe("error");
  });

  it("says when it is still starting", () => {
    expect(statusText(initialState, "F8")).toBe("Starting up…");
    expect(statusText({ ...initialState, connected: true }, "F8")).toBe("Hold F8 to ask");
  });
});
