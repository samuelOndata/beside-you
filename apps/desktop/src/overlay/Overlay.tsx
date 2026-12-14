// The transparent layer over the whole screen. While the key is held it catches the mouse so
// the user can drag a loop; the rest of the time clicks pass straight through to their apps.
import { useEffect, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import type { Point } from "../lib/protocol";
import { addPoint, svgPath, toFractions } from "../lib/loop";

export function Overlay() {
  const [holding, setHolding] = useState(false);
  const [points, setPoints] = useState<Point[]>([]);
  const drawing = useRef(false);
  const pointsRef = useRef<Point[]>([]);
  pointsRef.current = points;

  useEffect(() => {
    const unlisten = [
      listen<{ state: string }>("hotkey", ({ payload }) => {
        if (payload.state === "pressed") {
          setPoints([]);
          setHolding(true);
        } else {
          drawing.current = false;
          setHolding(false);
          const loop = toFractions(pointsRef.current, window.innerWidth, window.innerHeight);
          if (!loop) setPoints([]);
          void emit("loop", { loop });
        }
      }),
      listen("overlay-clear", () => {
        drawing.current = false;
        setHolding(false);
        setPoints([]);
      }),
    ];
    return () => unlisten.forEach((p) => void p.then((off) => off()));
  }, []);

  return (
    <div
      onMouseDown={(e) => {
        if (!holding) return;
        drawing.current = true;
        setPoints([[e.clientX, e.clientY]]);
      }}
      onMouseMove={(e) => {
        if (drawing.current) setPoints((p) => addPoint(p, [e.clientX, e.clientY]));
      }}
      onMouseUp={() => (drawing.current = false)}
      style={{
        position: "fixed",
        inset: 0,
        cursor: holding ? "crosshair" : "default",
        // A faint tint while holding shows that circling is on (and lets the window take the mouse).
        background: holding ? "rgba(20, 10, 40, 0.10)" : "transparent",
        transition: "background 120ms",
      }}
    >
      <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        <path
          d={svgPath(points)}
          fill="none"
          stroke="#ff2d2d"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.9}
        />
      </svg>
    </div>
  );
}
