// Running notes: as Halo explains or guides, it jots down what was learned, so the user can look
// back over this sitting and keep it as Markdown. They live in memory only and are gone when
// Halo quits, unless the user saves them.
import { t } from "./i18n";
import type { AnswerMessage, Mode, Shape } from "./protocol";

export type Note = {
  /** The answer's id, so the same answer is never noted twice. */
  id: string;
  /** Every answer folded into this note (a guide gets one answer per click). */
  seen: string[];
  at: Date;
  mode: Mode;
  /** A few words: the lesson's title, or else the question. */
  title: string;
  asked: string | null;
  /** What Halo said, one point per step. */
  points: string[];
  /** The words written on the whiteboard, for a lesson. */
  board: string[];
};

/** At most this many notes are kept; the oldest go first. */
export const MAX_NOTES = 50;

const BOARD_KINDS = new Set<Shape["kind"]>(["label", "box", "step", "formula", "circle"]);

/** Shorten long questions for a title. */
function shorten(text: string, max = 60): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
}

/** The note for one answer: what was asked, what was said, and the words on the board. */
export function noteFrom(answer: AnswerMessage, asked: string | null, at = new Date()): Note {
  const points = answer.steps.map((s) => s.say.trim()).filter(Boolean);
  const board: string[] = [];
  for (const step of answer.steps) {
    for (const shape of step.draw ?? []) {
      const text = shape.text?.replace(/\s+/g, " ").trim();
      if (text && BOARD_KINDS.has(shape.kind) && !board.includes(text) && text !== answer.title) board.push(text);
    }
  }
  const title = answer.title?.trim() || (asked ? shorten(asked) : points[0] ? shorten(points[0]) : t("Note"));
  return { id: answer.id, seen: [answer.id], at, mode: answer.mode, title, asked: asked?.trim() || null, points, board };
}

/**
 * Add a note unless it is already there, keeping the newest MAX_NOTES. `continues` means it is
 * the next step of the guide noted last, so its steps join that note instead.
 */
export function addNote(notes: Note[], note: Note, continues = false): Note[] {
  if (!note.points.length || notes.some((n) => n.seen.includes(note.id))) return notes;
  const last = notes.at(-1);
  if (continues && last?.mode === "guide" && note.mode === "guide") {
    const points = [...last.points, ...note.points.filter((p) => !last.points.includes(p))];
    return [...notes.slice(0, -1), { ...last, points, seen: [...last.seen, note.id] }];
  }
  return [...notes, note].slice(-MAX_NOTES);
}

const clock = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const day = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const noteTime = clock;

/** Everything noted, as one Markdown document. */
export function notesToMarkdown(notes: Note[], at = new Date()): string {
  const lines = [`# ${t("Notes from Halo")}`, "", `_${day(at)}_`, ""];
  for (const note of notes) {
    lines.push(`## ${note.title}`, "");
    const meta = [clock(note.at), note.mode === "guide" ? t("Guided steps") : t("Explanation")];
    lines.push(`_${meta.join(" · ")}_`, "");
    if (note.asked && note.asked !== note.title) lines.push(`> ${note.asked.replace(/\n+/g, " ")}`, "");
    if (note.mode === "guide") note.points.forEach((p, i) => lines.push(`${i + 1}. ${p}`));
    else note.points.forEach((p) => lines.push(`- ${p}`));
    lines.push("");
    if (note.board.length) lines.push(`**${t("On the board")}:** ${note.board.join(" · ")}`, "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

/** A file name for saving: halo-notes-2026-12-17-2041.md */
export function notesFileName(at = new Date()): string {
  return `halo-notes-${day(at)}-${clock(at).replace(":", "")}.md`;
}
