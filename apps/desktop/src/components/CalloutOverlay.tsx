export type Callout = { n: number; box: { x: number; y: number; w: number; h: number }; label?: string };

// Draws numbered callouts over the captured region. Boxes are normalised 0–1.
export function CalloutOverlay({ callouts }: { callouts: Callout[] }) {
  return (
    <svg viewBox="0 0 1 1" preserveAspectRatio="none" style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
      {callouts.map(({ n, box }) => (
        <g key={n}>
          <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#7c3aed" strokeWidth={0.003} />
          <circle cx={box.x} cy={box.y} r={0.015} fill="#7c3aed" />
          <text x={box.x} y={box.y + 0.005} fontSize={0.015} textAnchor="middle" fill="white">{n}</text>
        </g>
      ))}
    </svg>
  );
}
