import { useState } from "react";

// TODO(M1): send an `ask` message with the captured region via lib/backend.ts.
export function AskPanel({ onAnswer }: { onAnswer: (text: string) => void }) {
  const [question, setQuestion] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onAnswer(`(not wired up yet) You asked: ${question}`);
      }}
    >
      <input
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="What would you like to understand?"
        aria-label="Your question"
      />
      <button type="submit">Ask</button>
    </form>
  );
}
