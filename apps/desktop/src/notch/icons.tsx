// Small line icons for the notch. They take the text colour, so they follow the theme.
import type { ReactNode } from "react";

const Svg = ({ children, size = 16 }: { children: ReactNode; size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const GripIcon = () => (
  <svg width={10} height={16} viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
    {[2, 8, 14].map((y) => [2, 8].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r={1.6} />))}
  </svg>
);

export const EyeIcon = () => (
  <Svg>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
    <circle cx={12} cy={12} r={3} />
  </Svg>
);

export const CheckIcon = () => (
  <Svg>
    <path d="M5 12.5 10 17 19 7" />
  </Svg>
);

export const LoopIcon = () => (
  <Svg>
    <path d="M7 6.5C3.5 8.5 3.2 14.8 7.8 17.4c4.6 2.6 11 .6 12-4.2C20.8 8.4 15.6 4.6 10 5.4" />
  </Svg>
);

export const GearIcon = () => (
  <Svg size={15}>
    <circle cx={12} cy={12} r={3} />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </Svg>
);

export const NotesIcon = () => (
  <Svg size={15}>
    <path d="M7 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 7 20V3.5Z" />
    <path d="M15 3.5V8h4M10 12h6M10 15.5h6" />
  </Svg>
);

export const AlertIcon = () => (
  <Svg>
    <circle cx={12} cy={12} r={9} />
    <path d="M12 7.5v5M12 16.2v.1" />
  </Svg>
);

export const ThinkingDots = () => (
  <span className="thinking-dots" aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);
