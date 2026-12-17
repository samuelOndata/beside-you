import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { MAX_NOTES, addNote, noteFrom, notesFileName, notesToMarkdown } from "../notes";
import type { AnswerMessage } from "../protocol";

const at = new Date(2026, 11, 17, 20, 41);

const lesson: AnswerMessage = {
  type: "answer",
  id: "a1",
  mode: "explain",
  title: "Why bread rises",
  steps: [
    { say: "Yeast eats the sugar.", draw: [{ kind: "label", text: "Yeast" }, { kind: "icon", text: "🍞" }] },
    { say: "It makes gas bubbles.", draw: [{ kind: "box", text: "Gas  bubbles" }, { kind: "label", text: "Yeast" }] },
  ],
};

const guide: AnswerMessage = {
  type: "answer",
  id: "g1",
  mode: "guide",
  steps: [{ say: "Click File." }, { say: "Then Save." }],
};

afterEach(() => setLanguage("en"));

describe("running notes", () => {
  it("notes what was said and the words on the board", () => {
    const note = noteFrom(lesson, "why does bread rise?", at);
    expect(note.title).toBe("Why bread rises");
    expect(note.points).toEqual(["Yeast eats the sugar.", "It makes gas bubbles."]);
    expect(note.board).toEqual(["Yeast", "Gas bubbles"]);
  });

  it("names a guide by its question", () => {
    expect(noteFrom(guide, "How do I save this file in Word?", at).title).toBe("How do I save this file in Word?");
  });

  it("never notes the same answer twice and keeps the newest", () => {
    const one = noteFrom(lesson, null, at);
    expect(addNote(addNote([], one), one)).toHaveLength(1);
    let notes = [one];
    for (let i = 0; i < MAX_NOTES + 5; i++) notes = addNote(notes, { ...one, id: `n${i}`, seen: [`n${i}`] });
    expect(notes).toHaveLength(MAX_NOTES);
    expect(notes.at(-1)?.id).toBe(`n${MAX_NOTES + 4}`);
  });

  it("joins the steps of one guide into one note", () => {
    const first = noteFrom(guide, "How do I save?", at);
    const next = noteFrom({ ...guide, id: "g2", steps: [{ say: "Then Save." }, { say: "Pick a folder." }] }, "How do I save?", at);
    const notes = addNote(addNote([], first), next, true);
    expect(notes).toHaveLength(1);
    expect(notes[0].points).toEqual(["Click File.", "Then Save.", "Pick a folder."]);
    expect(addNote(notes, next, true)).toBe(notes);
    expect(addNote(notes, { ...next, id: "g3" })).toHaveLength(2);
  });

  it("writes Markdown", () => {
    const md = notesToMarkdown([noteFrom(lesson, "why does bread rise?", at), noteFrom(guide, "How do I save?", at)], at);
    expect(md).toBe(
      [
        "# Notes from Halo",
        "",
        "_2026-12-17_",
        "",
        "## Why bread rises",
        "",
        "_20:41 · Explanation_",
        "",
        "> why does bread rise?",
        "",
        "- Yeast eats the sugar.",
        "- It makes gas bubbles.",
        "",
        "**On the board:** Yeast · Gas bubbles",
        "",
        "## How do I save?",
        "",
        "_20:41 · Guided steps_",
        "",
        "1. Click File.",
        "2. Then Save.",
        "",
      ].join("\n"),
    );
  });

  it("writes French headings in French", () => {
    setLanguage("fr");
    expect(notesToMarkdown([], at)).toContain("# Notes de Halo");
    expect(notesFileName(at)).toBe("halo-notes-2026-12-17-2041.md");
  });
});
