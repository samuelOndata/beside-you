// The transparent layer over the whole screen. While the talk key is held it catches the mouse
// so the user can draw a loop. Afterwards it only draws: the loop, numbered green outlines on
// the real things to look at or click, the whiteboard, and the snap spots while the notch is
// dragged. Clicks pass
// straight through to the user's apps, except while they type a question under their circle.
import { useEffect, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Point } from "../lib/protocol";
import { addPoint, bounds, ringAround, svgPath, toFractions } from "../lib/loop";
import type { OverlayView } from "../notch/Notch";
import { Whiteboard } from "./Whiteboard";
import { t, useLanguage } from "../lib/i18n";

/**
 * Where the whiteboard sits: on the side of the screen away from what the user circled
 * (right by default), as large as fits comfortably, without covering their circle.
 */
function boardRect(W: number, H: number, loop: Point[] | null) {
  // A landscape sheet, 140 by 100.
  const size = Math.round(Math.max(360, Math.min(760, W * 0.46, H * 0.62 * 1.4)));
  const tall = Math.round((size * 100) / 140);
  let onLeft = false;
  if (loop && loop.length) {
    const [l, , r] = bounds(loop);
    onLeft = (l + r) / 2 > 0.5;
  }
  return {
    left: onLeft ? 40 : W - size - 40,
    top: Math.max(24, Math.round((H - tall) / 2)),
    width: size,
  };
}

const INPUT_RED = "#E5484D";
const NOTCH_WINDOW_PADDING = 10; // transparent room around the notch box, see styles.css

export function Overlay() {
  useLanguage();
  const [holding, setHolding] = useState(false);
  const [points, setPoints] = useState<Point[]>([]);
  const [view, setView] = useState<OverlayView>({ phase: "idle", loop: null, box: null, marks: [], board: null });
  const [spots, setSpots] = useState<[number, number, number, number][]>([]);
  const [question, setQuestion] = useState("");
  const drawing = useRef(false);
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

  // During an answer, Halo looks at the green outline, or at the whiteboard.
  const lookBox = view.box
    ? view.box
    : view.board
      ? (() => {
          const r = boardRect(window.innerWidth, window.innerHeight, view.loop);
          return {
            x: r.left / window.innerWidth,
            y: r.top / window.innerHeight,
            w: r.width / window.innerWidth,
            h: (r.width * 100) / 140 / window.innerHeight,
          };
        })()
      : null;
  useEffect(() => {
    const b = lookBox;
    if (!b) {
      void emit("look-at", null);
      return;
    }
    // In physical screen pixels, like the mouse position Halo gets.
    const win = getCurrentWindow();
    void Promise.all([win.outerPosition(), win.innerSize()])
      .then(([pos, size]) =>
        emit("look-at", { x: pos.x + (b.x + b.w / 2) * size.width, y: pos.y + (b.y + b.h / 2) * size.height }),
      )
      .catch(() => {});
  }, [lookBox?.x, lookBox?.y, lookBox?.w, lookBox?.h]);

  // With a circle, the question box opens right under it and takes the keyboard.
  const askHere = view.phase === "typing" && !!view.loop;
  useEffect(() => {
    void invoke("overlay_interactive", { active: askHere }).catch(() => {});
  }, [askHere]);

  const ring = ringAround(points);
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
      }}
      onMouseUp={() => (drawing.current = false)}
    >
      <svg className={view.phase === "answer" ? "loop-faded" : undefined}>
        {holding ? (
          <path
            d={svgPath(points)}
            fill="none"
            stroke={INPUT_RED}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          ring && <ellipse className="loop-ring" {...ring} fill="none" stroke={INPUT_RED} strokeWidth={2.5} />
        )}
      </svg>

      {view.marks.map((m) => (
        <div
          key={`${m.n}-${m.box.x}-${m.box.y}-${m.current}`}
          className={`guide-ring${m.current ? "" : " faint"}`}
          style={{
            left: m.box.x * W - 4,
            top: m.box.y * H - 4,
            width: m.box.w * W + 8,
            height: m.box.h * H + 8,
          }}
        >
          <span className="mark-badge">{m.n}</span>
        </div>
      ))}

      {view.board && <Whiteboard board={view.board} style={boardRect(W, H, view.loop)} />}

      {spots.map(([x, y, w, h], i) => {
        const upright = h > w; // the spots on the middle of the left and right edges
        return (
          <div
            key={i}
            className="snap-spot"
            style={{
              left: x + NOTCH_WINDOW_PADDING,
              top: y + NOTCH_WINDOW_PADDING,
              width: upright ? 40 : Math.max(w - 2 * NOTCH_WINDOW_PADDING, 40),
              height: upright ? Math.max(h - 2 * NOTCH_WINDOW_PADDING, 40) : 40,
            }}
          />
        );
      })}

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
              placeholder={t("Ask about this…")}
              aria-label={t("Your question about what you circled")}
            />
            <button className="primary" type="submit" disabled={!question.trim()}>
              {t("Ask")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
