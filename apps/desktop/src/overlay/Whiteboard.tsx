// The whiteboard: a calm panel where a short lesson is drawn step by step. Earlier steps stay
// in grey; the current step's shapes draw themselves in green.
import type { ReactElement } from "react";
import type { Board } from "../lib/notchState";
import type { Shape } from "../lib/protocol";

const clamp = (v: number | undefined | null, lo = 0, hi = 100) => Math.min(Math.max(Number(v) || 0, lo), hi);

/** Squeeze a label into `room` board units when it would not fit (text is ~2.3 units a letter). */
function fitText(text: string, room: number): { textLength?: number; lengthAdjust?: "spacingAndGlyphs" } {
  return text.length * 2.3 > room && room > 4 ? { textLength: room, lengthAdjust: "spacingAndGlyphs" } : {};
}

function ShapeView({ shape, current }: { shape: Shape; current: boolean }): ReactElement | null {
  const x = clamp(shape.x);
  const y = clamp(shape.y);
  const w = clamp(shape.w, 0, 100 - x);
  const h = clamp(shape.h, 0, 100 - y);
  const cls = `wb-shape${current ? " current" : ""}`;
  const text = (shape.text ?? "").slice(0, 60);
  switch (shape.kind) {
    case "box": {
      const bw = w || 24;
      const bh = h || 10;
      return (
        <g className={cls}>
          <rect x={x} y={y} width={bw} height={bh} rx={2} pathLength={1} />
          {text && (
            <text x={x + bw / 2} y={y + bh / 2} textAnchor="middle" dominantBaseline="central" {...fitText(text, bw - 3)}>
              {text}
            </text>
          )}
        </g>
      );
    }
    case "circle": {
      const cw = w || 14;
      const ch = h || cw;
      return (
        <g className={cls}>
          <ellipse cx={x + cw / 2} cy={y + ch / 2} rx={cw / 2} ry={ch / 2} pathLength={1} />
          {text && (
            <text x={x + cw / 2} y={y + ch / 2} textAnchor="middle" dominantBaseline="central" {...fitText(text, cw - 3)}>
              {text}
            </text>
          )}
        </g>
      );
    }
    case "arrow":
    case "line": {
      const x2 = clamp(shape.to_x ?? x + w);
      const y2 = clamp(shape.to_y ?? y + h);
      return (
        <g className={cls}>
          <line
            x1={x}
            y1={y}
            x2={x2}
            y2={y2}
            pathLength={1}
            markerEnd={shape.kind === "arrow" ? `url(#wb-head${current ? "-on" : ""})` : undefined}
          />
          {text && (
            <text x={(x + x2) / 2} y={(y + y2) / 2 - 2.5} textAnchor="middle" className="small">
              {text}
            </text>
          )}
        </g>
      );
    }
    case "label":
      return text ? (
        <g className={cls}>
          <text x={x} y={y} dominantBaseline="hanging" className="fill" {...fitText(text, 100 - x)}>
            {text}
          </text>
        </g>
      ) : null;
    case "formula":
      return text ? (
        <g className={cls}>
          <text x={x} y={y} dominantBaseline="hanging" className="fill formula" {...fitText(text, (100 - x) * 0.85)}>
            {text}
          </text>
        </g>
      ) : null;
    default:
      return null;
  }
}

export function Whiteboard({ board, style }: { board: Board; style: React.CSSProperties }) {
  const empty = board.layers.every((l) => l.length === 0);
  return (
    <div className="card whiteboard" style={style}>
      <div className="wb-head">
        <span>Whiteboard</span>
      </div>
      <svg viewBox="-2 -2 104 104" role="img" aria-label="A drawing that explains the answer">
        <defs>
          {["", "-on"].map((s) => (
            <marker key={s} id={`wb-head${s}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M0 0 L10 5 L0 10 z" className={`wb-arrowhead${s}`} />
            </marker>
          ))}
        </defs>
        {board.layers.map((layer, i) =>
          layer.map((shape, j) => (
            <ShapeView key={`${board.replay}-${board.step}-${i}-${j}`} shape={shape} current={i === board.step} />
          )),
        )}
      </svg>
      {empty && <p className="sub wb-empty">Listen along. There's nothing to draw yet.</p>}
      <p className="wb-caption" aria-live="polite">
        {board.caption}
      </p>
    </div>
  );
}
