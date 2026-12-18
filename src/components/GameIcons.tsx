import type { GameId } from "@/lib/types";

/** Original monochrome glyphs for each game card. */
export function GameIcon({ id, className }: { id: GameId; className?: string }) {
  const common = { className, viewBox: "0 0 64 64", fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  switch (id) {
    case "chess":
      return (
        <svg {...common}>
          <path d="M22 54h20M24 48h16l-2-10H26zM26 38c-4-4-4-12 0-16l6-8 6 8c4 4 4 12 0 16" />
          <circle cx="32" cy="10" r="3" fill="currentColor" />
        </svg>
      );
    case "ludo":
      return (
        <svg {...common}>
          <rect x="10" y="10" width="44" height="44" rx="8" />
          <circle cx="22" cy="22" r="3.5" fill="currentColor" />
          <circle cx="42" cy="22" r="3.5" fill="currentColor" />
          <circle cx="32" cy="32" r="3.5" fill="#E5A93C" stroke="none" />
          <circle cx="22" cy="42" r="3.5" fill="currentColor" />
          <circle cx="42" cy="42" r="3.5" fill="currentColor" />
        </svg>
      );
    case "property-tycoon":
      return (
        <svg {...common}>
          <path d="M8 54h48M14 54V30l10-8 10 8v24M34 54V18l12-8 10 8v36" />
          <path d="M20 38h8M20 46h8M42 26h8M42 34h8M42 42h8" />
        </svg>
      );
    case "cipher-grid":
      return (
        <svg {...common}>
          {[0, 1, 2].map((r) =>
            [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={10 + c * 15} y={10 + r * 15} width="12" height="12" rx="2" fill={r === 1 && c === 1 ? "#2EC4B6" : r === 0 && c === 2 ? "#E5A93C" : "none"} stroke={r === 1 && c === 1 ? "#2EC4B6" : r === 0 && c === 2 ? "#E5A93C" : "currentColor"} />),
          )}
        </svg>
      );
    case "carrom":
      return (
        <svg {...common}>
          <rect x="8" y="8" width="48" height="48" rx="4" />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
          <circle cx="52" cy="12" r="3" fill="currentColor" />
          <circle cx="12" cy="52" r="3" fill="currentColor" />
          <circle cx="52" cy="52" r="3" fill="currentColor" />
          <circle cx="32" cy="32" r="4" fill="#E5A93C" stroke="none" />
          <circle cx="32" cy="23" r="4" />
          <circle cx="32" cy="41" r="4" fill="currentColor" />
          <circle cx="23" cy="32" r="4" fill="currentColor" />
          <circle cx="41" cy="32" r="4" />
        </svg>
      );
  }
}
