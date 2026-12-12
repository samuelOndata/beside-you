import { useState } from "react";
import { AskPanel } from "./components/AskPanel";
import { NotesPanel } from "./components/NotesPanel";

export default function App() {
  const [answer, setAnswer] = useState("");
  const [notes] = useState<string[]>([]);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 16 }}>
      <h1>Beside You</h1>
      <p>Press the capture hotkey, select a region, then ask.</p>
      <AskPanel onAnswer={setAnswer} />
      {answer && <p>{answer}</p>}
      <NotesPanel notes={notes} />
    </main>
  );
}
