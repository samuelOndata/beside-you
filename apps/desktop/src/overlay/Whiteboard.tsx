// The whiteboard: a sheet of grid paper where the lesson is sketched by hand, piece by piece,
// while the voice explains. Everything drawn stays on the sheet, so it grows into one diagram.
// A small pen shows where the next piece is being drawn.
import { useEffect, useMemo, useState } from "react";
import rough from "roughjs";
import type { Board } from "../lib/notchState";
import { BOARD_H as H, BOARD_W as W, pieceDelays, type BoardPiece } from "../lib/board";
import type { Shape } from "../lib/protocol";

/** Board units (140 x 100) to drawing units: rough.js is tuned for pixel-sized numbers. */
const S = 5;

const INK: Record<string, { stroke: string; fill: string }> = {
  green: { stroke: "#2F9E6E", fill: "#DDF1E6" },
  blue: { stroke: "#3B7DD8", fill: "#DCE8FA" },
  orange: { stroke: "#E07B2E", fill: "#FCE6D4" },
  red: { stroke: "#D94449", fill: "#FADCDD" },
  purple: { stroke: "#8155E0", fill: "#ECE3FD" },
  grey: { stroke: "#5B606B", fill: "#ECEDEF" },
};
const ink = (c?: string | null) => INK[c ?? "grey"] ?? INK.grey;
const TEXT_INK = "#2B2D33";

const gen = rough.generator();
const clamp = (v: number | undefined | null, lo: number, hi: number) => Math.min(Math.max(Number(v) || 0, lo), hi);

type Stroke = { d: string; stroke: string; strokeWidth: number; fill?: string };

/** A shape with every position filled in. */
type Sh = Shape & { x: number; y: number; w: number; h: number };
const norm = (s: Shape): Sh => ({ ...s, x: Number(s.x) || 0, y: Number(s.y) || 0, w: Number(s.w) || 0, h: Number(s.h) || 0 });

/** Size of a box or circle in board units, with sensible defaults when the model left it out. */
function size(shape: Sh): [number, number] {
  const dw = shape.kind === "box" ? 30 : 18;
  const dh = shape.kind === "box" ? 12 : 18;
  const w = clamp(shape.w, 0, W - shape.x) || dw;
  const h = clamp(shape.h, 0, H - shape.y) || (shape.kind === "circle" ? w : dh);
  return [w, h];
}

function arrowEnd(shape: Sh): [number, number] {
  return [clamp(shape.to_x ?? shape.x + shape.w, 0, W), clamp(shape.to_y ?? shape.y + shape.h, 0, H)];
}

/** Hand-drawn outline paths for one piece. `seed` keeps the wobble the same on every render. */
function strokes(shape: Sh, seed: number): Stroke[] {
  const { stroke, fill } = ink(shape.color);
  const x = clamp(shape.x, 0, W) * S;
  const y = clamp(shape.y, 0, H) * S;
  const opts = { seed, roughness: 1.1, bowing: 1.2, stroke, strokeWidth: 2.2 };
  const filled = shape.fill ? { fill, fillStyle: "solid" as const } : {};
  const toPaths = (d: ReturnType<typeof gen.line>): Stroke[] =>
    gen.toPaths(d).map((p) => ({ d: p.d, stroke: p.stroke, strokeWidth: p.strokeWidth, fill: p.fill }));
  switch (shape.kind) {
    case "box": {
      const [w, h] = size(shape);
      return toPaths(gen.rectangle(x, y, w * S, h * S, { ...opts, ...filled }));
    }
    case "circle": {
      const [w, h] = size(shape);
      return toPaths(gen.ellipse(x + (w * S) / 2, y + (h * S) / 2, w * S, h * S, { ...opts, ...filled }));
    }
    case "arrow":
    case "line": {
      const [ex, ey] = arrowEnd(shape);
      const x2 = ex * S;
      const y2 = ey * S;
      const out = toPaths(gen.line(x, y, x2, y2, opts));
      if (shape.kind === "arrow") {
        const a = Math.atan2(y2 - y, x2 - x);
        for (const turn of [0.45, -0.45]) {
          out.push(...toPaths(gen.line(x2, y2, x2 - 14 * Math.cos(a + turn), y2 - 14 * Math.sin(a + turn), { ...opts, seed: seed + 1 })));
        }
      }
      return out;
    }
    case "step":
      return toPaths(gen.circle(x + 3.2 * S, y + 3.2 * S, 6.4 * S, { ...opts, roughness: 0.8, fill: "#FFFFFF", fillStyle: "solid" }));
    default:
      return [];
  }
}

type Words = { x: number; y: number; text: string; cls: string; anchor: "start" | "middle"; color: string; room: number };

/** Where the words of a piece go, if it has any. Positions in drawing units. */
function words(shape: Sh): Words | null {
  const text = (shape.text ?? "").slice(0, 48);
  if (!text) return null;
  const { stroke } = ink(shape.color);
  const x = clamp(shape.x, 0, W) * S;
  const y = clamp(shape.y, 0, H) * S;
  const free = (W - shape.x - 2) * S;
  switch (shape.kind) {
    case "box":
    case "circle": {
      const [w, h] = size(shape);
      return { x: x + (w * S) / 2, y: y + (h * S) / 2, text, cls: "wb-text", anchor: "middle", color: TEXT_INK, room: (w - 3) * S };
    }
    case "arrow":
    case "line": {
      const [ex, ey] = arrowEnd(shape);
      return { x: (x + ex * S) / 2 + 8, y: (y + ey * S) / 2 - 12, text, cls: "wb-text small", anchor: "middle", color: stroke, room: free };
    }
    case "step":
      return { x: x + 3.2 * S, y: y + 3.4 * S, text: text.slice(0, 2), cls: "wb-text step", anchor: "middle", color: stroke, room: 99 };
    case "icon":
      return { x, y: y + 5 * S, text: [...text][0] ?? "", cls: "wb-icon", anchor: "start", color: TEXT_INK, room: 99 };
    case "formula":
      return { x, y: y + 3 * S, text, cls: "wb-text formula", anchor: "start", color: TEXT_INK, room: free };
    default: // label
      return { x, y: y + 3 * S, text, cls: "wb-text", anchor: "start", color: shape.color ? stroke : "#3A3D45", room: free };
  }
}

function Piece({ piece, delay, drawing }: { piece: BoardPiece; delay: number; drawing: boolean }) {
  const shape = useMemo(() => norm(piece.shape), [piece.shape]);
  const paths = useMemo(() => strokes(shape, piece.seed), [shape, piece.seed]);
  const label = words(shape);
  // Squeeze words that would not fit (handwriting is about 10 units a letter here).
  const squeeze =
    label && label.text.length * 10 > label.room && label.room > 20
      ? { textLength: label.room, lengthAdjust: "spacingAndGlyphs" as const }
      : {};
  return (
    <g
      className={`wb-piece${drawing ? " drawing" : ""}`}
      style={drawing ? ({ "--d": `${delay}ms` } as React.CSSProperties) : undefined}
    >
      {paths.map((p, i) => {
        const isFill = !!p.fill && p.fill !== "none";
        return (
          <path
            key={i}
            d={p.d}
            stroke={isFill ? "none" : p.stroke}
            strokeWidth={p.strokeWidth}
            fill={isFill ? p.fill : "none"}
            pathLength={isFill ? undefined : 1}
            className={isFill ? "wb-fill" : "wb-stroke"}
          />
        );
      })}
      {label && (
        <text
          x={label.x}
          y={label.y}
          textAnchor={label.anchor}
          dominantBaseline="central"
          className={label.cls}
          fill={label.color}
          {...squeeze}
        >
          {label.text}
        </text>
      )}
    </g>
  );
}

export function Whiteboard({ board, style }: { board: Board; style: React.CSSProperties }) {
  const current = board.pieces.filter((p) => p.step === board.step);
  const delays = useMemo(() => pieceDelays(current.length, board.caption), [board.step, board.replay, board.caption, current.length]);
  const [pen, setPen] = useState<{ x: number; y: number } | null>(null);

  // Move the pen to each piece of this step as it is drawn, then put it away.
  useEffect(() => {
    const timers = current.map((p, i) =>
      window.setTimeout(() => setPen({ x: clamp(p.shape.x, 0, W), y: clamp(p.shape.y, 0, H) }), delays[i] ?? 0),
    );
    timers.push(window.setTimeout(() => setPen(null), (delays[current.length - 1] ?? 0) + 900));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [board.step, board.replay, board.caption]);

  return (
    <div className="whiteboard" style={style}>
      <svg viewBox={`0 0 ${W * S} ${H * S}`} role="img" aria-label={board.title || "A drawing that explains the answer"}>
        <defs>
          <pattern id="wb-grid" width={5 * S} height={5 * S} patternUnits="userSpaceOnUse">
            <path d={`M ${5 * S} 0 L 0 0 0 ${5 * S}`} fill="none" stroke="#E9E3D6" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={W * S} height={H * S} fill="url(#wb-grid)" />
        {board.title && (
          <text x={5 * S} y={7 * S} className="wb-title" dominantBaseline="central">
            {board.title}
          </text>
        )}
        {board.pieces.map((p) => {
          const i = current.indexOf(p);
          return <Piece key={`${board.replay}-${p.id}`} piece={p} drawing={i >= 0} delay={i >= 0 ? (delays[i] ?? 0) : 0} />;
        })}
      </svg>
      {pen && (
        <span className="wb-pen" style={{ left: `${(pen.x / W) * 100}%`, top: `${(pen.y / H) * 100}%` }} aria-hidden>
          <svg viewBox="0 0 24 24" width="22" height="22">
            <path d="M3 21l3.5-1 11-11-2.5-2.5-11 11L3 21z" fill="#2F9E6E" stroke="#16171A" strokeWidth="1.2" strokeLinejoin="round" />
          </svg>
        </span>
      )}
    </div>
  );
}
