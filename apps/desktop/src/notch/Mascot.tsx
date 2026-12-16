// Halo, the helper: a little green planet with a gold ring, holding on to the top edge of the
// notch. Drawn in SVG units where the edge it grips is y = 0 and its middle is x = 0.
import { useEffect, useRef, useState, type ReactElement } from "react";
import { EDGE_TURN, followsTarget, pupilOffset, turnLook, type Edge, type Mood } from "../lib/mascot";

const GREEN = "#7CC4A4";
const INK = "#12241C";
const GOLD = "#F2C66D";
const GOLD_BACK = "#C9983F";
const RED = "#E5484D";

/** On-screen size: SVG units → CSS pixels. */
const SCALE = 0.36;
const VIEW = { x: -84, y: -112, w: 184, h: 126 };
/** Middle of the face: what the eyes look from. */
const FACE = { x: 2, y: -52 };

type Props = {
  mood: Mood;
  /** Point to look at, in physical screen pixels, or null to look ahead. */
  target: [number, number] | null;
  /** Top-left of this window, in physical screen pixels. */
  origin: [number, number];
  /** Peeking in from this screen edge, with the bar tucked away. */
  edge?: Edge;
};

/** How the body sits and how its ring tilts, for each mood. */
const POSE: Partial<Record<Mood, { lift?: number; tilt?: number; ringUp?: number }>> = {
  listening: { lift: 5 },
  thinking: { tilt: 12 },
  done: { lift: 7, ringUp: 4 },
  sleepy: { lift: -7, tilt: 4 },
  oops: { tilt: -27 },
  hiding: { lift: -125 },
};

/** How far it sinks behind the screen edge while it peeks: the eyes stay in view. */
const PEEK_SINK = 22;

export function Mascot({ mood, target, origin, edge }: Props) {
  const turn = edge ? EDGE_TURN[edge] : 0;
  const ref = useRef<SVGSVGElement>(null);
  const [look, setLook] = useState<[number, number]>([0, 0]);

  // Turn the screen point into a pupil offset, from where the eyes are on screen.
  useEffect(() => {
    const svg = ref.current;
    if (!svg || !target || !followsTarget(mood)) {
      setLook(mood === "thinking" ? [4, -6] : [0, 0]);
      return;
    }
    const box = svg.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    // The point between the eyes, in physical screen pixels.
    const eye: [number, number] = edge
      ? [origin[0] + (box.left + box.width / 2) * dpr, origin[1] + (box.top + box.height / 2) * dpr]
      : [
          origin[0] + (box.left + ((FACE.x - VIEW.x) / VIEW.w) * box.width) * dpr,
          origin[1] + (box.top + ((FACE.y - VIEW.y) / VIEW.h) * box.height) * dpr,
        ];
    // Reach the furthest look for anything more than ~150 CSS px away.
    setLook(turnLook(pupilOffset([eye[0] / dpr, eye[1] / dpr], [target[0] / dpr, target[1] / dpr], 14), turn));
  }, [mood, edge, target?.[0], target?.[1], origin[0], origin[1]]);

  const { lift = 0, tilt = -14, ringUp = 0 } = POSE[mood] ?? {};
  const ring = { transform: `translateY(${-ringUp}px) rotate(${tilt}deg)` };

  return (
    <svg
      ref={ref}
      className={`mascot mood-${mood}${edge ? " peeking" : ""}`}
      width={VIEW.w * SCALE}
      height={VIEW.h * SCALE}
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="mascot-body" cx=".36" cy=".22" r=".95">
          <stop offset="0" stopColor="#C4EBD7" />
          <stop offset=".48" stopColor={GREEN} />
          <stop offset="1" stopColor="#3F9470" />
        </radialGradient>
        <clipPath id="mascot-above-edge">
          <rect x={-140} y={-180} width={280} height={180} />
        </clipPath>
      </defs>
      <g clipPath="url(#mascot-above-edge)">
        <g className="mascot-body" style={{ transform: `translateY(${(edge ? PEEK_SINK : 0) - lift}px)` }}>
          <g className="mascot-float">
            {/* The ring passes behind the ball, then in front of it. */}
            <g className="mascot-ring" style={ring}>
              <path d="M-76 -62A76 19 0 0 1 76 -62" stroke={GOLD_BACK} strokeWidth={7} fill="none" />
            </g>
            <circle cy={-50} r={50} fill="url(#mascot-body)" />
            <ellipse cx={-20} cy={-80} rx={13} ry={6} fill="#fff" opacity={0.6} transform="rotate(-28 -20 -80)" />
            <Face mood={mood} look={look} />
            <g className="mascot-ring" style={ring}>
              <path
                d="M-76 -62A76 19 0 0 0 -44 -46.5M44 -46.5A76 19 0 0 0 76 -62"
                stroke={GOLD}
                strokeWidth={7}
                fill="none"
                strokeLinecap="round"
              />
            </g>
          </g>
        </g>
      </g>
      {mood !== "hiding" && [-34, 34].map((x) => <ellipse key={x} cx={x} cy={4} rx={11} ry={9} fill="url(#mascot-body)" />)}
      <Extras mood={mood} />
    </svg>
  );
}

const CHEERFUL: Mood[] = ["idle", "listening", "showing", "done", "wink", "hiding"];

function Face({ mood, look }: { mood: Mood; look: [number, number] }) {
  return (
    <>
      {CHEERFUL.includes(mood) && (
        <g fill="#F7B9A8" opacity={0.75}>
          <ellipse cx={-29} cy={-37} rx={7} ry={4.5} />
          <ellipse cx={33} cy={-37} rx={7} ry={4.5} />
        </g>
      )}
      {mood === "oops" && <Line d="M-23 -67l13 -4M27 -67l-13 -4" />}
      <Eyes mood={mood} look={look} />
      <Mouth mood={mood} />
    </>
  );
}

function Eyes({ mood, look }: { mood: Mood; look: [number, number] }): ReactElement {
  if (mood === "done") return <Line d="M-21 -49q8 -11 16 0M9 -49q8 -11 16 0" width={4} />;
  if (mood === "sleepy") return <Line d="M-21 -50q8 6 16 0M9 -50q8 6 16 0" width={3.6} />;
  if (mood === "wink")
    return (
      <>
        <Eye x={-13} look={look} />
        <Line d="M9 -50q8 -9 16 0" width={4} />
      </>
    );
  const size = mood === "listening" ? 1.2 : mood === "oops" ? 0.82 : 1;
  return (
    <g className={mood === "looking" ? "mascot-scan" : "mascot-blink"}>
      <Eye x={-13} look={look} size={size} />
      <Eye x={17} look={look} size={size} />
    </g>
  );
}

function Mouth({ mood }: { mood: Mood }): ReactElement {
  switch (mood) {
    case "listening":
      return <ellipse cx={2} cy={-31} rx={4.5} ry={5.5} fill={INK} />;
    case "looking":
      return <Line d="M-3 -32h10" />;
    case "thinking":
      return <Line d="M-5 -33q8 -4 14 0" />;
    case "showing":
      return (
        <g className="mascot-talk">
          <path d="M-7 -37h18q-1 13 -9 13t-9 -13z" fill={INK} />
          <ellipse cx={2} cy={-27} rx={4.5} ry={2.6} fill="#F28B82" />
        </g>
      );
    case "done":
      return <Line d="M-8 -36q10 11 20 0" />;
    case "sleepy":
      return <ellipse cx={2} cy={-33} rx={3.5} ry={3} fill={INK} />;
    case "oops":
      return <Line d="M-5 -30q7 -6 14 0" />;
    default:
      return <Line d="M-4 -34q6 5.5 12 0" />;
  }
}

/** Small signs around the head: thought bubbles, the recording dot, sparkles… */
function Extras({ mood }: { mood: Mood }): ReactElement | null {
  switch (mood) {
    case "thinking":
      return (
        <g className="mascot-sign">
          <circle className="mascot-dot d1" cx={64} cy={-90} r={4} />
          <circle className="mascot-dot d2" cx={77} cy={-100} r={5} />
          <circle className="mascot-dot d3" cx={92} cy={-111} r={6} />
        </g>
      );
    case "listening":
      return <circle className="mascot-rec" cx={72} cy={-104} r={6.5} fill={RED} />;
    case "done":
      return (
        <path
          fill={GOLD}
          d="M-74 -108l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3zM82 -112l2.5 6.5 6.5 2.5 -6.5 2.5 -2.5 6.5 -2.5 -6.5 -6.5 -2.5 6.5 -2.5z"
        />
      );
    case "sleepy":
      return (
        <text className="mascot-z mascot-sign" x={58} y={-88} fontSize={23} fontWeight={700}>
          z
        </text>
      );
    case "oops":
      return <path d="M62 -92c0 6-4 9-7 9s-7-3-7-9 7-13 7-13 7 7 7 13z" fill="#8FC3F2" />;
    default:
      return null;
  }
}

function Line({ d, width = 3.2 }: { d: string; width?: number }) {
  return <path d={d} stroke={INK} strokeWidth={width} fill="none" strokeLinecap="round" />;
}

function Eye({ x, look, size = 1 }: { x: number; look: [number, number]; size?: number }) {
  const [lx, ly] = look;
  return (
    <g className="mascot-pupil" style={{ transform: `translate(${lx}px, ${ly}px)` }}>
      <ellipse cx={x} cy={FACE.y} rx={7 * size} ry={10 * size} fill={INK} />
      <circle cx={x + 2.1 * size} cy={FACE.y - 4.2 * size} r={2.7 * size} fill="#fff" />
    </g>
  );
}
