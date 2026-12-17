import { describe, expect, it } from "vitest";
import { board, initialState, isLesson, marks, readingTime, reduce, simplerQuestion, type Action, type NotchState } from "../notchState";
import { pickVoice, sentences } from "../speech";
import { penSlots, penTime, piecesOf, speakingTime } from "../board";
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

describe("explanations play as a lesson", () => {
  const steps = [
    { say: "one", highlight: box(0.1), draw: [{ kind: "box" as const, x: 10, y: 10, w: 20, h: 10, text: "P" }] },
    { say: "two", draw: [{ kind: "arrow" as const, x: 30, y: 15, to_x: 60, to_y: 15 }] },
  ];

  it("draw on the board step by step, with no outlines on the screen", () => {
    const s = answered({ mode: "explain", steps });
    expect(isLesson(s)).toBe(true);
    expect(marks(s)).toEqual([]);
    expect(board(s)).toMatchObject({ step: 0, caption: "one" });
    expect(board(s)?.pieces.map((p) => p.shape.kind)).toEqual(["box"]);
    const next = run([{ type: "advance" }], s);
    expect(board(next)?.pieces.map((p) => [p.step, p.shape.kind])).toEqual([
      [0, "box"],
      [1, "arrow"],
    ]);
  });

  it("stop at the end and keep the board, and Replay starts again", () => {
    const end = run([{ type: "advance" }, { type: "advance" }], answered({ mode: "explain", steps }));
    expect(end.finished).toBe(true);
    expect(end.phase).toBe("answer");
    expect(board(end)?.pieces).toHaveLength(2);
    const again = reduce(end, { type: "restart" });
    expect([again.step, again.finished, again.replay]).toEqual([0, false, 1]);
  });

  it("treat older whiteboard answers the same way", () => {
    expect(isLesson(answered({ mode: "whiteboard", steps }))).toBe(true);
  });

  it("give silent readers time to read each step", () => {
    expect(readingTime("short")).toBe(2500);
    expect(readingTime("x".repeat(100))).toBe(6000);
  });
});

describe("guiding through a task", () => {
  it("rings only the next control, one step at a time, with no board", () => {
    const s = answered({ mode: "guide", steps: [{ say: "a", target: box(0.2) }, { say: "b", target: box(0.6) }] });
    expect(isLesson(s)).toBe(false);
    expect(board(s)).toBeNull();
    expect(marks(s)).toEqual([{ n: 1, box: box(0.2), current: true }]);
    const looked = run([{ type: "guideLook" }, { type: "guideAsked", askId: "b", image: "P" }], s);
    const second = run([{ type: "server", message: { type: "answer", id: "b", mode: "guide", steps: [{ say: "b", target: box(0.6) }] } }], looked);
    expect(marks(second)).toEqual([{ n: 2, box: box(0.6), current: true }]);
  });
});

describe("speaking in sentences", () => {
  it("splits on full stops, questions and exclamations, and keeps the last bit", () => {
    expect(sentences("Ever noticed leaves? They eat light! That's it. And more")).toEqual([
      "Ever noticed leaves?", "They eat light!", "That's it.", "And more",
    ]);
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

describe("the sketch grows while the voice talks", () => {
  const shapes = [{ kind: "box" as const }, { kind: "label" as const, text: "Sea water" }, { kind: "arrow" as const }];

  it("draws one piece after the other without a break", () => {
    const slots = penSlots(shapes, "x".repeat(80));
    expect(slots).toHaveLength(3);
    slots.slice(1).forEach((s, i) => {
      const gap = s.start - (slots[i].start + slots[i].length);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(80);
    });
    expect(penSlots([], "a")).toEqual([]);
  });

  it("takes longer to write longer words, and hurries to finish with a short sentence", () => {
    expect(penTime({ kind: "label", text: "Evaporation" })).toBeGreaterThan(penTime({ kind: "label", text: "Sea" }));
    const many = Array.from({ length: 12 }, () => ({ kind: "label" as const, text: "Evaporation" }));
    const last = penSlots(many, "Short.").at(-1)!;
    expect(last.start + last.length).toBeLessThan(speakingTime("Short.") + 120);
  });

  it("gives every piece a stable id and seed so the wobble never changes", () => {
    const steps = [{ draw: [{ kind: "box" as const }, { kind: "arrow" as const }] }, { draw: [{ kind: "label" as const }] }];
    const a = piecesOf(steps);
    expect(a.map((p) => p.id)).toEqual(["0-0", "0-1", "1-0"]);
    expect(piecesOf(steps).map((p) => p.seed)).toEqual(a.map((p) => p.seed));
  });
});
