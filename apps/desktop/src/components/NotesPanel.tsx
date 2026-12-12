export function NotesPanel({ notes }: { notes: string[] }) {
  return (
    <section aria-label="Notes">
      <h2>Notes</h2>
      {notes.length === 0 ? <p>Notes will appear here as you learn.</p> : notes.map((n, i) => <p key={i}>{n}</p>)}
    </section>
  );
}
