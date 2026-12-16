// The whiteboard: a sheet of grid paper where the lesson is sketched by hand, piece by piece,
// while the voice explains. Everything drawn stays on the sheet, so it grows into one diagram.
// One pen does it all without stopping: it traces every line and writes every word, letter
// after letter. Once drawn, arrows can carry moving dots that show which way things go.
import { useEffect, useMemo, useRef } from "react";
import rough from "roughjs";
import type { Board } from "../lib/notchState";
import { BOARD_H as H, BOARD_W as W, penSlots, type BoardPiece, type Slot } from "../lib/board";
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

type Line = { x: number; y: number; text: string };
type Words = { lines: Line[]; cls: string; anchor: "start" | "middle"; color: string; room: number };

const LETTER = 10.6; // about how wide a handwritten letter is, in drawing units
const LINE_GAP = 5.6 * S;
const SMALL_GAP = 4.8 * S;

/** Where the words of a piece go, if it has any. Positions in drawing units. */
function words(shape: Sh): Words | null {
  const text = (shape.text ?? "").slice(0, 200);
  if (!text) return null;
  const { stroke } = ink(shape.color);
  const x = clamp(shape.x, 0, W) * S;
  const y = clamp(shape.y, 0, H) * S;
  const free = (W - shape.x - 2) * S;
  const small = !!shape.small;
  const make = (cls: string, anchor: "start" | "middle", color: string, room: number, mx: number, top: number, t = text): Words => ({
    cls: small ? `${cls} small` : cls,
    anchor,
    color,
    room,
    lines: t.split("\n").map((line, i) => ({
      x: mx,
      y: top + i * (small ? SMALL_GAP : LINE_GAP),
      text: line,
    })),
  });
  const first = (small ? SMALL_GAP : LINE_GAP) / 2;
  const anchor = shape.center ? "middle" : "start";
  switch (shape.kind) {
    case "picture":
      return null;
    case "box":
    case "circle": {
      const [w, h] = size(shape);
      return make("wb-text", "middle", TEXT_INK, (w - 3) * S, x + (w * S) / 2, y + (h * S) / 2);
    }
    case "arrow":
    case "line": {
      const [ex, ey] = arrowEnd(shape);
      return make("wb-text small", "middle", stroke, free, (x + ex * S) / 2 + 8, (y + ey * S) / 2 - 12);
    }
    case "step":
      return make("wb-text step", "middle", stroke, 99, x + 3.2 * S, y + 3.4 * S, text.slice(0, 2));
    case "icon":
      return make("wb-icon", anchor, TEXT_INK, 99, x, y + 4 * S, firstSymbol(text));
    case "formula":
      return make("wb-text formula", anchor, TEXT_INK, shape.center ? shape.w * S : free, x, y + first);
    default: // label
      return make("wb-text", anchor, shape.color ? stroke : small ? "#4A4E57" : TEXT_INK, shape.center && shape.w ? shape.w * S : free, x, y + first);
  }
}

/** The first whole emoji: some are made of several characters. */
function firstSymbol(text: string): string {
  const parts = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  return parts[Symbol.iterator]().next().value?.segment ?? "";
}

const ms = (v: number) => `${Math.round(v)}ms`;
const timing = (start: number, length: number) => ({ "--d": ms(start), "--t": ms(Math.max(length, 1)) }) as React.CSSProperties;

/** Share a piece's time between its lines, its words and, within them, each line of words. */
function schedule(slot: Slot, strokeCount: number, lines: Line[]) {
  const letters = lines.reduce((n, l) => n + l.text.length, 0);
  const forStrokes = strokeCount === 0 ? 0 : letters === 0 ? slot.length : Math.min(slot.length * 0.5, 520);
  const each = strokeCount ? forStrokes / strokeCount : 0;
  let at = slot.start + forStrokes;
  return {
    strokes: Array.from({ length: strokeCount }, (_, i) => ({ start: slot.start + i * each, length: each })),
    lines: lines.map((l) => {
      const length = ((slot.length - forStrokes) * l.text.length) / Math.max(letters, 1);
      const part = { start: at, length };
      at += length;
      return part;
    }),
  };
}

function Piece({ piece, slot }: { piece: BoardPiece; slot: Slot | null }) {
  const shape = useMemo(() => norm(piece.shape), [piece.shape]);
  const paths = useMemo(() => strokes(shape, piece.seed), [shape, piece.seed]);
  const label = words(shape);
  const isFill = (p: Stroke) => !!p.fill && p.fill !== "none";
  const outline = paths.filter((p) => !isFill(p));
  const plan = schedule(slot ?? { start: 0, length: 0 }, outline.length, label?.lines ?? []);
  const end = slot ? slot.start + slot.length : 0;
  const [ex, ey] = arrowEnd(shape);
  const grow = shape.motion === "grow";
  return (
    <g className={`wb-piece${slot ? " drawing" : ""}${grow ? " grow" : ""}`} style={slot ? timing(slot.start, slot.length) : undefined}>
      {shape.kind === "picture" && shape.image && (
        <g className="wb-picture">
          <rect x={shape.x * S - 5} y={shape.y * S - 5} width={shape.w * S + 10} height={shape.h * S + 10} rx={4} fill="#fff" stroke="#D5D0C4" />
          <image href={shape.image} x={shape.x * S} y={shape.y * S} width={shape.w * S} height={shape.h * S} preserveAspectRatio="xMidYMid meet" />
        </g>
      )}
      {paths.filter(isFill).map((p, i) => (
        <path key={`f${i}`} d={p.d} stroke="none" fill={p.fill} className="wb-fill" />
      ))}
      {outline.map((p, i) => (
        <path
          key={`s${i}`}
          d={p.d}
          stroke={p.stroke}
          strokeWidth={p.strokeWidth}
          fill="none"
          pathLength={1}
          className="wb-stroke"
          data-start={slot ? plan.strokes[i].start : undefined}
          data-length={slot ? plan.strokes[i].length : undefined}
          style={slot ? timing(plan.strokes[i].start, plan.strokes[i].length) : undefined}
        />
      ))}
      {label?.lines.map((line, i) => (
        <text
          key={`t${i}`}
          x={line.x}
          y={line.y}
          textAnchor={label.anchor}
          dominantBaseline="central"
          className={label.cls}
          fill={label.color}
          data-start={slot ? plan.lines[i].start : undefined}
          data-length={slot ? plan.lines[i].length : undefined}
          style={slot ? timing(plan.lines[i].start, plan.lines[i].length) : undefined}
          {...(line.text.length * LETTER * (shape.small ? 0.84 : 1) > label.room && label.room > 20
            ? { textLength: label.room, lengthAdjust: "spacingAndGlyphs" as const }
            : {})}
        >
          {line.text}
        </text>
      ))}
      {shape.motion === "flow" && (
        <circle r={5} fill="#E9A93C" className="wb-flow" style={{ "--d": ms(end) } as React.CSSProperties}>
          <animateMotion dur="1.8s" repeatCount="indefinite" path={`M ${shape.x * S} ${shape.y * S} L ${ex * S} ${ey * S}`} />
        </circle>
      )}
    </g>
  );
}

/** Where the pen is while `el` is being traced or written, `t` from 0 to 1, in drawing units. */
function penAt(el: SVGGraphicsElement, t: number): [number, number] {
  if (el instanceof SVGPathElement) {
    const p = el.getPointAtLength(el.getTotalLength() * t);
    return [p.x, p.y];
  }
  // Writing: along the line, dipping up and down with each letter.
  const box = el.getBBox();
  const letters = Math.max(el.textContent?.length ?? 1, 1);
  return [box.x + box.width * t, box.y + box.height * (0.62 + 0.16 * Math.sin(t * letters * Math.PI * 2))];
}

export function Whiteboard({ board, style }: { board: Board; style: React.CSSProperties }) {
  const svg = useRef<SVGSVGElement>(null);
  const pen = useRef<HTMLSpanElement>(null);
  const current = board.pieces.filter((p) => p.step === board.step);
  // The title is written first, then the pieces of this step.
  const titleShape: Shape | null = board.title && board.step === 0 ? { kind: "label", text: board.title } : null;
  const slots = useMemo(
    () => penSlots([...(titleShape ? [titleShape] : []), ...current.map((p) => p.shape)], board.caption),
    [board.step, board.replay, board.caption, board.title, current.length],
  );
  const titleSlot = titleShape ? slots[0] : null;
  const pieceSlots = titleShape ? slots.slice(1) : slots;

  // The pen follows whatever is being traced or written right now.
  useEffect(() => {
    const el = pen.current;
    const parts = [...(svg.current?.querySelectorAll<SVGGraphicsElement>("[data-start]") ?? [])].map((part) => ({
      part,
      start: Number(part.dataset.start),
      length: Number(part.dataset.length),
    }));
    if (!el || parts.length === 0) return;
    const began = performance.now();
    let frame = 0;
    const move = () => {
      const now = performance.now() - began;
      const last = parts[parts.length - 1];
      const part = parts.find((p) => now < p.start + p.length);
      el.style.opacity = part && now >= parts[0].start ? "1" : "0";
      if (part) {
        const t = Math.min(Math.max((now - part.start) / Math.max(part.length, 1), 0), 1);
        const [x, y] = penAt(part.part, t);
        el.style.left = `${(x / (W * S)) * 100}%`;
        el.style.top = `${(y / (H * S)) * 100}%`;
      }
      if (now < last.start + last.length) frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [slots]);

  return (
    <div className="whiteboard" style={style}>
      <svg ref={svg} viewBox={`0 0 ${W * S} ${H * S}`} role="img" aria-label={board.title || "A drawing that explains the answer"}>
        <defs>
          <pattern id="wb-grid" width={5 * S} height={5 * S} patternUnits="userSpaceOnUse">
            <path d={`M ${5 * S} 0 L 0 0 0 ${5 * S}`} fill="none" stroke="#E9E3D6" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={W * S} height={H * S} fill="url(#wb-grid)" />
        {board.title && (
          <g key={`title-${board.replay}`} className={`wb-piece${titleSlot ? " drawing" : ""}`}>
            <text
              x={5 * S}
              y={7 * S}
              className="wb-title"
              fontSize={Math.min(44, ((W - 10) * S) / (board.title.length * 0.46))}
              dominantBaseline="central"
              data-start={titleSlot?.start}
              data-length={titleSlot?.length}
              style={titleSlot ? timing(titleSlot.start, titleSlot.length) : undefined}
            >
              {board.title}
            </text>
          </g>
        )}
        {board.pieces.map((p) => {
          const i = current.indexOf(p);
          return <Piece key={`${board.replay}-${p.id}`} piece={p} slot={i >= 0 ? (pieceSlots[i] ?? null) : null} />;
        })}
      </svg>
      <span ref={pen} className="wb-pen" style={{ opacity: 0 }} aria-hidden>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M3 21l3.5-1 11-11-2.5-2.5-11 11L3 21z" fill="#2F9E6E" stroke="#16171A" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      </span>
    </div>
  );
}
