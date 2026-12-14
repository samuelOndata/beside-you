// The transparent layer over the whole screen. While the talk key is held it catches the mouse
// so the user can draw a loop. Afterwards it only draws: the loop, the green outline on the
// real thing to look at or click, and the snap spots while the notch is dragged. Clicks pass
// straight through to the user's apps, except while they type a question under their circle.
import { useEffect, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import type { Point } from "../lib/protocol";
import { addPoint, bounds, svgPath, toFractions } from "../lib/loop";
import type { OverlayView } from "../notch/Notch";

const INPUT_RED = "#E5484D";
const NOTCH_WINDOW_PADDING = 10; // transparent room around the notch box, see styles.css

export function Overlay() {
  const [holding, setHolding] = useState(false);
  const [points, setPoints] = useState<Point[]>([]);
  const [view, setView] = useState<OverlayView>({ phase: "idle", loop: null, box: null });
  const [spots, setSpots] = useState<[number, number, number, number][]>([]);
  const [question, setQuestion] = useState("");
  const drawing = useRef(false);
  const lastSent = useRef(0);
  const pointsRef = useRef<Point[]>([]);
  pointsRef.current = points;

  useEffect(() => {
    const unlisten = [
      listen<{ state: string }>("hotkey", ({ payload }) => {
        if (payload.state === "pressed") {
          setPoints([]);
          setQuestion("");
          setHolding(true);
        } else {
          drawing.current = false;
          setHolding(false);
          const loop = toFractions(pointsRef.current, window.innerWidth, window.innerHeight);
          if (!loop) setPoints([]);
          void emit("loop", { loop });
        }
      }),
      listen<OverlayView>("overlay-view", ({ payload }) => {
        setView(payload);
        if (payload.phase === "idle") setPoints([]);
      }),
      listen<{ spots: [number, number, number, number][] }>("snap-spots", ({ payload }) => setSpots(payload.spots)),
      listen("overlay-clear", () => {
        drawing.current = false;
        setHolding(false);
        setPoints([]);
        setQuestion("");
      }),
    ];
    return () => unlisten.forEach((p) => void p.then((off) => off()));
  }, []);

  // During an answer, Peek looks at the green outline.
  useEffect(() => {
    const b = view.box;
    void emit(
      "look-at",
      b ? { x: window.screenX + (b.x + b.w / 2) * window.innerWidth, y: window.screenY + (b.y + b.h / 2) * window.innerHeight } : null,
    );
  }, [view.box?.x, view.box?.y, view.box?.w, view.box?.h]);

  // With a circle, the question box opens right under it and takes the keyboard.
  const askHere = view.phase === "typing" && !!view.loop;
  useEffect(() => {
    void invoke("overlay_interactive", { active: askHere }).catch(() => {});
  }, [askHere]);

  const W = window.innerWidth;
  const H = window.innerHeight;
  let askPos: { left: number; top: number } | null = null;
  if (askHere && view.loop) {
    const [l, , r, b] = bounds(view.loop);
    const centre = ((l + r) / 2) * W;
    const below = b * H + 12;
    askPos = {
      left: Math.min(Math.max(centre - 180, 12), W - 372),
      top: below + 120 > H ? Math.max(b * H - 140, 12) : below,
    };
  }

  return (
    <div
      className={`overlay${holding ? " holding" : ""}`}
      onMouseDown={(e) => {
        if (!holding) return;
        drawing.current = true;
        setPoints([[e.clientX, e.clientY]]);
      }}
      onMouseMove={(e) => {
        if (drawing.current) setPoints((p) => addPoint(p, [e.clientX, e.clientY]));
        // Let Peek follow the mouse while the key is held (about 30 times a second).
        const now = performance.now();
        if (holding && now - lastSent.current > 33) {
          lastSent.current = now;
          void emit("pointer-move", { x: window.screenX + e.clientX, y: window.screenY + e.clientY });
        }
      }}
      onMouseUp={() => (drawing.current = false)}
    >
      <svg>
        <path
          d={svgPath(points)}
          fill="none"
          stroke={INPUT_RED}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {view.box && (
        <div
          key={`${view.box.x}-${view.box.y}`}
          className="guide-ring"
          style={{
            left: view.box.x * W - 4,
            top: view.box.y * H - 4,
            width: view.box.w * W + 8,
            height: view.box.h * H + 8,
          }}
        />
      )}

      {spots.map(([x, y, w, h], i) => (
        <div
          key={i}
          className="snap-spot"
          style={{
            left: x + NOTCH_WINDOW_PADDING,
            top: y + NOTCH_WINDOW_PADDING,
            width: Math.max(w - 2 * NOTCH_WINDOW_PADDING, 40),
            height: 40,
          }}
        />
      ))}

      {askPos && (
        <form
          className="card ask-under"
          style={askPos}
          onSubmit={(e) => {
            e.preventDefault();
            if (question.trim()) void emit("overlay-question", { question });
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") void emit("escape");
          }}
        >
          <div className="question">
            <input
              autoFocus
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about this…"
              aria-label="Your question about what you circled"
            />
            <button className="primary" type="submit" disabled={!question.trim()}>
              Ask
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
