// The running notes, under the bar: one short entry per answer, newest first, to copy or save
// as Markdown. Kept calm: titles with their points, nothing else.
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { t } from "../lib/i18n";
import { noteTime, notesFileName, notesToMarkdown, type Note } from "../lib/notes";

type Props = {
  notes: Note[];
  onClear: () => void;
  onClose: () => void;
};

export function NotesPanel({ notes, onClear, onClose }: Props) {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(notesToMarkdown(notes));
      setStatus({ ok: true, text: t("Copied as Markdown.") });
    } catch {
      setStatus({ ok: false, text: t("Couldn't copy. Try Save instead.") });
    }
  }

  async function save() {
    try {
      const path = await invoke<string>("save_notes", { markdown: notesToMarkdown(notes), name: notesFileName() });
      setStatus({ ok: true, text: t("Saved to {path}", { path }) });
    } catch (e) {
      setStatus({ ok: false, text: String(e) });
    }
  }

  return (
    <section className="card popover notes" aria-label={t("Notes")}>
      <div className="row">
        <div>
          <h2>{t("Notes")}</h2>
          <p className="sub">{t("What we went through today. Gone when Halo quits, unless you save them.")}</p>
        </div>
      </div>

      <ol className="note-list">
        {[...notes].reverse().map((note) => (
          <li key={note.id} className="note">
            <div className="note-head">
              <span className="note-title">{note.title}</span>
              <span className="note-time">{noteTime(note.at)}</span>
            </div>
            <ul className={note.mode === "guide" ? "note-points numbered" : "note-points"}>
              {note.points.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      {status && <p className={status.ok ? "saved-text selectable" : "error-text"}>{status.text}</p>}

      <div className="actions">
        <button className="primary" onClick={() => void save()}>
          {t("Save as Markdown")}
        </button>
        <button className="text-link" onClick={() => void copy()}>
          {t("Copy")}
        </button>
        <span className="spacer" style={{ flex: 1 }} />
        {confirmClear ? (
          <>
            <button className="text-link danger" onClick={onClear}>
              {t("Clear all")}
            </button>
            <button className="text-link" onClick={() => setConfirmClear(false)}>
              {t("Keep")}
            </button>
          </>
        ) : (
          <>
            <button className="text-link" onClick={() => setConfirmClear(true)}>
              {t("Clear")}
            </button>
            <button className="text-link" onClick={onClose}>
              {t("Close")}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
