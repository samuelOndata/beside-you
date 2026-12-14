import { describe, expect, it } from "vitest";
import { board, initialState, marks, reduce, simplerQuestion, type Action, type NotchState } from "../notchState";
import { pickVoice } from "../speech";
import type { AnswerMessage } from "../protocol";

const run = (actions: Action[], from: NotchState = { ...initialState, connected: true }) => actions.reduce(reduce, from);
const box = (x: number) => ({ x, y: 0.1, w: 0.1, h: 0.1 });

function answered(answer: Omit<AnswerMessage, "type" | "id">): NotchState {
  return run([
    { type: "pressed" },
    { type: "released" },
    { type: "captured", image: "PNG", pointer: null, voiceAskId: "v1" },
    { type: "server", message: { type: "heard", id: "v1", text: "what is this", language: "fr" } },
    { type: "server", message: { type: "answer", id: "v1", ...answer } },
  ]);
}

describe("spoken questions", () => {
  it("go straight to thinking and remember what was heard", () => {
    const s = run([{ type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG", pointer: null, voiceAskId: "v1" }]);
    expect(s.phase).toBe("thinking");
    const heard = reduce(s, { type: "server", message: { type: "heard", id: "v1", text: "c'est quoi ?", language: "fr" } });
    expect(heard.asked).toBe("c'est quoi ?");
    expect(heard.language).toBe("fr");
  });

  it("fall back to typing when nothing was heard", () => {
    const s = run([{ type: "pressed" }, { type: "released" }, { type: "captured", image: "PNG", pointer: null, voiceAskId: "v1" }]);
    const silent = reduce(s, { type: "server", message: { type: "heard", id: "v1", text: "  " } });
    expect(silent.phase).toBe("typing");
    expect(silent.notice).toMatch(/didn't catch/);
    expect(silent.image).toBe("PNG");
  });

  it("keep the screenshot through the answer for Simpler", () => {
    const s = answered({ mode: "explain", steps: [{ say: "a" }] });
    expect(s.image).toBe("PNG");
    const again = reduce(s, { type: "submit", askId: "v2", asked: "what is this" });
    expect(again.phase).toBe("thinking");
    expect(simplerQuestion("what is this")).toMatch(/more simply.*what is this/);
  });
});

describe("numbered marks", () => {
  const steps = [{ say: "one", highlight: box(0.1) }, { say: "two" }, { say: "three", highlight: box(0.5) }];

  it("show every highlight when explaining, the current one first-class", () => {
    const s = answered({ mode: "explain", steps });
    expect(marks(s)).toEqual([
      { n: 1, box: box(0.1), current: true },
      { n: 3, box: box(0.5), current: false },
    ]);
    expect(marks(run([{ type: "next" }, { type: "next" }], s)).map((m) => m.current)).toEqual([false, true]);
  });

  it("show only the next control when guiding", () => {
    const s = answered({ mode: "guide", steps: [{ say: "a", target: box(0.2) }, { say: "b", target: box(0.6) }] });
    expect(marks(run([{ type: "next" }], s))).toEqual([{ n: 2, box: box(0.6), current: true }]);
  });
});

describe("whiteboard", () => {
  it("builds up step by step", () => {
    const s = answered({
      mode: "whiteboard",
      steps: [
        { say: "a", draw: [{ kind: "box", x: 10, y: 10, w: 20, h: 10, text: "P" }] },
        { say: "b", draw: [{ kind: "arrow", x: 30, y: 15, to_x: 60, to_y: 15 }] },
      ],
    });
    expect(board(s)?.layers).toHaveLength(1);
    const next = run([{ type: "next" }], s);
    expect(board(next)?.layers.map((l) => l[0].kind)).toEqual(["box", "arrow"]);
    expect(board(answered({ mode: "explain", steps: [{ say: "x" }] }))).toBeNull();
  });
});

describe("voice choice", () => {
  const v = (name: string, lang: string, localService = true, def = false) =>
    ({ name, lang, localService, default: def, voiceURI: name }) as SpeechSynthesisVoice;

  it("prefers a voice on this machine in the spoken language", () => {
    const voices = [v("Aria Online", "fr-FR", false), v("Zira", "en-US", true, true), v("Hortense", "fr-FR")];
    expect(pickVoice(voices, "fr")?.name).toBe("Hortense");
    expect(pickVoice(voices, "de")?.name).toBe("Zira");
    expect(pickVoice([], "en")).toBeNull();
  });
});
