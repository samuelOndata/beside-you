import { describe, expect, it } from "vitest";
import { composeQuestion, initialState, reduce, statusText, type NotchState } from "../notchState";

const idle: NotchState = { ...initialState, connected: true };

describe("asking about selected text", () => {
  it("Explain starts looking with the text kept", () => {
    const s = reduce(idle, { type: "selected", text: "photosynthesis", explain: true });
    expect(s.phase).toBe("looking");
    expect(s.selection).toBe("photosynthesis");
    expect(s.autoExplain).toBe(true);
    const typing = reduce(s, { type: "captured", image: "PNG", pointer: null });
    expect(statusText(typing)).toMatch(/selected/);
  });

  it("builds the question from the selection", () => {
    const s = { ...idle, selection: "E = mc²" };
    expect(composeQuestion(s, "")).toBe('Explain this text I selected, simply: "E = mc²"');
    expect(composeQuestion(s, " why squared? ")).toBe('About this text I selected: "E = mc²"\n\nwhy squared?');
    expect(composeQuestion(idle, " hi ")).toBe("hi");
    expect(composeQuestion(idle, "  ")).toBe("");
  });

  it("does not interrupt a question in progress", () => {
    const thinking = { ...idle, phase: "thinking" as const, askId: "x" };
    expect(reduce(thinking, { type: "selected", text: "x y", explain: true })).toBe(thinking);
  });
});
