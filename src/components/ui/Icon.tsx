// Small hand-drawn icon set (no external dependency) matching a single
// consistent stroke style, for icon-first buttons across the app. Each icon
// is 20x20, inherits color via currentColor, and takes no props beyond a
// className so callers size/color them with Tailwind like any other element.

import { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps) {
  return {
    width: 18,
    height: 18,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...props,
  };
}

export function MenuIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <line x1="3" y1="5" x2="17" y2="5" />
      <line x1="3" y1="10" x2="17" y2="10" />
      <line x1="3" y1="15" x2="17" y2="15" />
    </svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="6.5" y="6.5" width="9" height="11" rx="1.5" />
      <path d="M4.5 13.5h-1a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v1" />
    </svg>
  );
}

export function CopyStyledIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="5.5" y="6.5" width="9" height="11" rx="1.5" />
      <path d="M3.5 13.5h-1a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v1" />
      <path d="M16.5 2.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ImageIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="2.5" y="3.5" width="15" height="13" rx="1.5" />
      <circle cx="7" cy="8" r="1.4" fill="currentColor" stroke="none" />
      <path d="M2.5 14.5l4.5-4.5 3 3 3.5-3.5 4 4" />
    </svg>
  );
}

export function SaveIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 3.5h10l2.5 2.5V16a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z" />
      <path d="M6.5 3.5V8h6V3.5" />
      <path d="M6.5 16.5V11h7v5.5" />
    </svg>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12.5 4.5 7 10l5.5 5.5" />
    </svg>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M7.5 4.5 13 10l-5.5 5.5" />
    </svg>
  );
}

export function ChevronUpIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 12.5 10 7l5.5 5.5" />
    </svg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 7.5 10 13l5.5-5.5" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 6h12" />
      <path d="M8 6V4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V6" />
      <path d="M5.5 6l.6 9a1 1 0 0 0 1 .9h5.8a1 1 0 0 0 1-.9l.6-9" />
      <line x1="8.3" y1="9" x2="8.6" y2="13.5" />
      <line x1="11.7" y1="9" x2="11.4" y2="13.5" />
    </svg>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" />
      <circle cx="10" cy="10" r="2.5" />
    </svg>
  );
}

export function EyeOffIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2 10s3-5.5 8-5.5c1.4 0 2.6.4 3.7 1M18 10s-3 5.5-8 5.5c-1.4 0-2.6-.4-3.7-1" />
      <path d="M8.2 11.8a2.5 2.5 0 0 1 3.6-3.6" />
      <line x1="3.5" y1="16.5" x2="16.5" y2="3.5" />
    </svg>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M10 3v9.5" />
      <path d="M6.5 9l3.5 3.5L13.5 9" />
      <path d="M4 15.5h12" />
    </svg>
  );
}

export function UploadIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M10 12.5V3" />
      <path d="M6.5 6.5L10 3l3.5 3.5" />
      <path d="M4 15.5h12" />
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="8.75" cy="8.75" r="5.25" />
      <line x1="12.7" y1="12.7" x2="16.5" y2="16.5" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <line x1="5" y1="5" x2="15" y2="15" />
      <line x1="15" y1="5" x2="5" y2="15" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

/** The standings' bars standing on a floor running back to the horizon — the League page. */
/** A league's trophy: its cup and handles, on a stem and base — the League pages. */
export function LeagueRoomIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 3.5h8v4a4 4 0 0 1-8 0z" />
      <path d="M6 5H3.5v1.25A2.75 2.75 0 0 0 6.25 9" />
      <path d="M14 5h2.5v1.25A2.75 2.75 0 0 1 13.75 9" />
      <path d="M10 11.5v3" />
      <path d="M6.5 16.5h7" />
      <path d="M7.5 14.5h5v2h-5z" strokeWidth={1.5} />
    </svg>
  );
}

export function DocumentIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5.5 3h6l3 3v11a.5.5 0 0 1-.5.5h-8.5a.5.5 0 0 1-.5-.5V3.5a.5.5 0 0 1 .5-.5z" />
      <path d="M11.5 3v3h3" />
      <line x1="7" y1="10.5" x2="13" y2="10.5" />
      <line x1="7" y1="13" x2="13" y2="13" />
    </svg>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="10" cy="10.5" r="6.5" />
      <path d="M10 6.5V10.5l3.2 1.9" />
    </svg>
  );
}

/** The commissioner's walkie-talkie, in outline, as in the app's logo: antenna and knob up top, a screen, the speaker's lines, push-to-talk button on the side. */
export function WalkieTalkieIcon(props: IconProps) {
  return (
    <svg {...base(props)} strokeWidth={props.strokeWidth ?? 1.5}>
      <rect x="6" y="6.5" width="8" height="11.5" rx="1.5" />
      <path d="M8.5 6.5V2.5" />
      <path d="M12 6.5V5" />
      <rect x="7.75" y="8.25" width="4.5" height="3" rx="0.5" />
      <path d="M8.5 13.75h3M8.5 15.75h3" />
      <path d="M4 9.5v3" />
    </svg>
  );
}

export function CrownIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.5 15.5h13l-1-8-3.5 3-2-5.5-2 5.5-3.5-3z" />
      <line x1="3.5" y1="15.5" x2="16.5" y2="15.5" />
    </svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.5" y="4.5" width="13" height="12" />
      <line x1="3.5" y1="8" x2="16.5" y2="8" />
      <line x1="7" y1="3" x2="7" y2="6" />
      <line x1="13" y1="3" x2="13" y2="6" />
    </svg>
  );
}

export function OneQBIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="10" cy="6.5" r="3" />
      <path d="M4 17c0-3.3 2.7-6 6-6s6 2.7 6 6" />
    </svg>
  );
}

export function SuperflexIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="7" cy="6.5" r="2.6" />
      <circle cx="13" cy="6.5" r="2.6" />
      <path d="M2.5 17c0-2.8 2-5 4.5-5s4.5 2.2 4.5 5" />
      <path d="M8.5 17c0-2.8 2-5 4.5-5s4.5 2.2 4.5 5" />
    </svg>
  );
}

export function DotIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="10" cy="10.5" r="2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function PlusCircleIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="10" cy="10.5" r="6.5" />
      <line x1="10" y1="7.5" x2="10" y2="13.5" />
      <line x1="7" y1="10.5" x2="13" y2="10.5" />
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <line x1="10" y1="4.5" x2="10" y2="15.5" />
      <line x1="4.5" y1="10" x2="15.5" y2="10" />
    </svg>
  );
}

export function ExternalLinkIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8.5 5H4.5a1 1 0 0 0-1 1v9.5a1 1 0 0 0 1 1H14a1 1 0 0 0 1-1v-4" />
      <path d="M9 11l7-7" />
      <path d="M12.5 4H16v3.5" />
    </svg>
  );
}

export function HomeIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 9.5L10 3.5l7 6" />
      <path d="M5 8v8.5h3.5v-4.5h3v4.5H15V8" />
    </svg>
  );
}

/** Up and down chevrons — or, `inward`, pointing at each other. */
export function ExpandVerticalIcon({ inward = false, ...props }: IconProps & { inward?: boolean }) {
  return (
    <svg {...base(props)}>
      {inward ? (
        <>
          <path d="M6.5 3.5L10 7l3.5-3.5" />
          <path d="M6.5 16.5L10 13l3.5 3.5" />
        </>
      ) : (
        <>
          <path d="M6.5 7L10 3.5L13.5 7" />
          <path d="M6.5 13L10 16.5l3.5-3.5" />
        </>
      )}
    </svg>
  );
}

/**
 * A draft pick's face — nobody yet: a person in a plain outline, filling its frame (shoulders to its foot), its lines as
 * thin however big it's drawn. Wherever a pick stands in for a player (a card, a row) — but the trades', which stand
 * a solid figure in for his photo (see PickFigure).
 */
export function PickFaceIcon(props: IconProps) {
  return (
    <svg {...base({ width: "100%", height: "100%", strokeWidth: 1.25, ...props })}>
      <circle cx="10" cy="7.5" r="3.5" vectorEffect="non-scaling-stroke" />
      <path d="M3 19.5c.9-4.2 3.6-6.5 7-6.5s6.1 2.3 7 6.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A pick figure's fill: the muted ink taken most of the way to black. */
const PICK_FIGURE_FILL = "color-mix(in srgb, var(--ink-muted) 45%, #000)";

/**
 * A draft pick's figure where the trades stand it in for a player's photo, framed and sized as one is: an oval head
 * floating over a person's shoulders, no neck, as the narrowest of Sleeper's player photos stand — the head about as
 * wide as a player's face, the shoulders about three quarters of the photo's width, as tall as three quarters of it —
 * solid, a dark grey outlined in black, every edge rounded smooth and nothing seen through it.
 */
export function PickFigure({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 73"
      preserveAspectRatio="xMidYMax meet"
      className={className}
      style={{ fill: PICK_FIGURE_FILL }}
      stroke="#000"
      strokeWidth={2.25}
      strokeLinejoin="round"
      aria-hidden
    >
      <ellipse cx="50" cy="26" rx="14.5" ry="18.5" />
      <path d="M13 71.5V66C13 59.5 17 56 25 54L39 51.5Q50 49.5 61 51.5L75 54C83 56 87 59.5 87 66V71.5Z" />
    </svg>
  );
}

/** A door with an arrow leaving through it — signing out. */
export function SignOutIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8 3.5H4.5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1H8" />
      <path d="M12.5 6.5 16 10l-3.5 3.5" />
      <path d="M16 10H7.5" />
    </svg>
  );
}

/** A playoff bracket: two pairs of lines meeting, from either side, at a pedestal in the middle — the Bracket Challenge. */
/** The bracket icon's lines (in its 20 by 20 box): two sides meeting in the middle, a trophy's stem and foot under it. */
export const BRACKET_ICON_PATHS = ["M2.5 4h4v5.5h2", "M2.5 15h4V9.5", "M17.5 4h-4v5.5h-2", "M17.5 15h-4V9.5", "M10 9.5v4.5", "M8 16.5h4"];

export function BracketIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      {BRACKET_ICON_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="10" cy="6.5" r="3.25" />
      <path d="M3.5 17c.8-3.2 3.3-5 6.5-5s5.7 1.8 6.5 5" />
    </svg>
  );
}

/** A line climbing across a baseline — player values. */
export function TrendIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 16.5h14" />
      <path d="M3.5 13l4-4 3 2.5L16.5 5" />
      <path d="M12.5 5h4v4" />
    </svg>
  );
}

/** A clipboard with picks listed — the draft. */
export function ClipboardIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4" y="4" width="12" height="13.5" />
      <path d="M7.5 2.5h5v3h-5z" />
      <line x1="7" y1="9.5" x2="13" y2="9.5" />
      <line x1="7" y1="12.5" x2="13" y2="12.5" />
    </svg>
  );
}

/** Two arrows passing each other — trades. */
export function SwapIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.5 7h12" />
      <path d="M12.5 4l3 3-3 3" />
      <path d="M16.5 13h-12" />
      <path d="M7.5 10l-3 3 3 3" />
    </svg>
  );
}

/** A bench: its seat, its back, its legs — the players sitting out. */
export function BenchIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 10.5h14" />
      <path d="M4 6.5h12" />
      <path d="M5 6.5v4M15 6.5v4" />
      <path d="M4.5 10.5 3.5 15M15.5 10.5l1 4.5" />
    </svg>
  );
}

/** A score graph: two lines climbing over the week, against its axes. */
export function ScoreGraphIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 3v14h14" />
      <path d="M5.5 13.5 9 9.5l2.5 2 4.5-5.5" />
      <path d="M5.5 15.5 9.5 13l2.5.8L16 11" strokeOpacity={0.55} />
    </svg>
  );
}

/** A payout: a dollar sign in a coin. */
export function PayoutIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M12.3 7.6c-.4-.8-1.3-1.3-2.3-1.3-1.3 0-2.3.7-2.3 1.8 0 2.3 4.7 1.2 4.7 3.6 0 1.1-1 1.9-2.4 1.9-1.1 0-2-.5-2.4-1.4" />
      <path d="M10 5v1.3M10 13.6V15" />
    </svg>
  );
}

/** A league's history: a clock with its hand wound back. */
export function HistoryIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.5 10a6.5 6.5 0 1 0 1.9-4.6" />
      <path d="M3.2 3.4v3.4h3.4" />
      <path d="M10 6.5V10l2.5 1.6" />
    </svg>
  );
}

/** A calculator: its screen over its keys. */
export function CalculatorIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4.5" y="2.5" width="11" height="15" rx="1.5" />
      <path d="M7 5.5h6" />
      <path d="M7.5 9.5h.01M10 9.5h.01M12.5 9.5h.01M7.5 12h.01M10 12h.01M12.5 12h.01M7.5 14.5h.01M10 14.5h.01M12.5 14.5h.01" strokeWidth={2.2} />
    </svg>
  );
}

/** Standings: a podium, first in the middle, second and third either side. */
export function StandingsIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M7.5 17V7.5h5V17" />
      <path d="M2.5 17v-6h5M12.5 17v-4h5v4" />
      <path d="M2 17h16" />
    </svg>
  );
}
