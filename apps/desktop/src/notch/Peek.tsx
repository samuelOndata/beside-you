// Peek: a round green helper holding on to the top edge of the notch. Drawn in SVG units
// where the edge he grips is y = 0 and his middle is x = 0.
import { useEffect, useRef, useState, type ReactElement } from "react";
import { followsTarget, pupilOffset, type Mood } from "../lib/peek";

const G = "#7CC4A4";
const GD = "#4E9C79";
const INK = "#16171A";
const RED = "#E5484D";

/** On-screen size: SVG units → CSS pixels. */
export const PEEK_SCALE = 0.42;
const VIEW = { x: -72, y: -86, w: 176, h: 98 };
export const PEEK_WIDTH = VIEW.w * PEEK_SCALE;
export const PEEK_HEIGHT = VIEW.h * PEEK_SCALE;
/** How far above the card's top edge he reaches, in CSS pixels. */
export const PEEK_ROOM = -VIEW.y * PEEK_SCALE;

const EYES: [number, number][] = [
  [-20, -26],
  [20, -26],
];

type Props = {
  mood: Mood;
  /** Point to look at, in screen CSS pixels, or null to look ahead. */
  target: [number, number] | null;
};

export function Peek({ mood, target }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const [look, setLook] = useState<[number, number]>([0, 0]);

  // Turn the screen point into a pupil offset, from where the eyes are on screen.
  useEffect(() => {
    const svg = ref.current;
    if (!svg || !target || !followsTarget(mood)) {
      setLook(mood === "thinking" ? [4, -4] : [0, 0]);
      return;
    }
    const box = svg.getBoundingClientRect();
    const toScreen = (ux: number, uy: number): [number, number] => [
      window.screenX + box.left + ((ux - VIEW.x) / VIEW.w) * box.width,
      window.screenY + box.top + ((uy - VIEW.y) / VIEW.h) * box.height,
    ];
    const [ex, ey] = toScreen(0, -26);
    const [dx, dy] = pupilOffset([ex, ey], target, 10 / PEEK_SCALE);
    // Back to SVG units, capped so the pupil stays inside the eye.
    const cap = (v: number) => Math.max(-4.5, Math.min(4.5, v * PEEK_SCALE));
    setLook([cap(dx), cap(dy)]);
  }, [mood, target?.[0], target?.[1]]);

  const lift = mood === "listening" ? 6 : mood === "hiding" ? -64 : 0;
  const wide = mood === "listening";
  const r = wide ? 12 : 10;

  let eyes: ReactElement;
  if (mood === "done" || mood === "wink") {
    eyes =
      mood === "done" ? (
        <path d="M-29 -24q9-10 18 0M11 -24q9-10 18 0" stroke={INK} strokeWidth={5} fill="none" strokeLinecap="round" />
      ) : (
        <>
          <Pupil x={-20} y={-26} r={10} look={[0, 0]} />
          <path d="M11 -25q9-8 18 0" stroke={INK} strokeWidth={5} fill="none" strokeLinecap="round" />
        </>
      );
  } else if (mood === "sleepy") {
    eyes = <path d="M-30 -24h20M10 -24h20" stroke={INK} strokeWidth={4.5} strokeLinecap="round" />;
  } else {
    eyes = (
      <g className={mood === "looking" ? "peek-scan" : "peek-blink"}>
        {EYES.map(([x, y]) => (
          <Pupil key={x} x={x} y={y} r={mood === "oops" ? 8 : r} look={look} />
        ))}
      </g>
    );
  }

  const mouth =
    mood === "listening" ? (
      <ellipse cx={0} cy={-9} rx={4.5} ry={5.5} fill={INK} />
    ) : mood === "oops" ? (
      <path d="M-10 -7q10-6 20 0" stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round" />
    ) : mood === "thinking" ? (
      <path d="M-8 -9q8-3 16 1" stroke={INK} strokeWidth={3.5} fill="none" strokeLinecap="round" />
    ) : mood === "looking" ? (
      <path d="M-6 -10h12" stroke={INK} strokeWidth={3.5} strokeLinecap="round" />
    ) : mood === "sleepy" ? (
      <ellipse cx={0} cy={-9} rx={3.5} ry={3} fill={INK} />
    ) : (
      <path d={mood === "done" ? "M-12 -13q12 10 24 0" : "M-7 -11q7 4 14 0"} stroke={INK} strokeWidth={3.5} fill="none" strokeLinecap="round" />
    );

  return (
    <svg
      ref={ref}
      className={`peek mood-${mood}`}
      width={PEEK_WIDTH}
      height={PEEK_HEIGHT}
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="peek-above-edge">
          <rect x={VIEW.x} y={VIEW.y} width={VIEW.w} height={-VIEW.y} />
        </clipPath>
      </defs>
      <g clipPath="url(#peek-above-edge)">
        <g className="peek-body" style={{ transform: `translateY(${-lift}px)` }}>
          <path d="M-60 0c0-35 27-60 60-60s60 25 60 60z" fill={G} />
          {mood === "oops" && (
            <path d="M-32 -42l14 -5M32 -42l-14 -5" stroke={INK} strokeWidth={3.5} strokeLinecap="round" />
          )}
          {eyes}
          {mouth}
        </g>
      </g>
      {mood !== "hiding" &&
        [-56, -42, 42, 56].map((x) => (
          <path key={x} d={`M${x - 6} 0v8a6 6 0 0 0 12 0v-8z`} fill={G} stroke={GD} strokeWidth={1.5} />
        ))}
      {mood === "thinking" && (
        <g fill={G}>
          <circle className="peek-dot d1" cx={70} cy={-34} r={4} />
          <circle className="peek-dot d2" cx={82} cy={-48} r={5} />
          <circle className="peek-dot d3" cx={96} cy={-64} r={6} />
        </g>
      )}
      {mood === "listening" && <circle className="peek-rec" cx={86} cy={-48} r={7} fill={RED} />}
      {mood === "sleepy" && (
        <text className="peek-z" x={66} y={-46} fontSize={20} fontWeight={700} fill={G}>
          z
        </text>
      )}
      {mood === "oops" && <path d="M74 -50c0 6-4 9-6 9s-6-3-6-9 6-12 6-12 6 6 6 12z" fill="#8FC3F2" />}
    </svg>
  );
}

function Pupil({ x, y, r, look }: { x: number; y: number; r: number; look: [number, number] }) {
  const [lx, ly] = look;
  return (
    <g className="peek-pupil" style={{ transform: `translate(${lx}px, ${ly}px)` }}>
      <circle cx={x} cy={y} r={r} fill={INK} />
      <circle cx={x + r * 0.3} cy={y - r * 0.3} r={r * 0.32} fill="#fff" />
    </g>
  );
}
