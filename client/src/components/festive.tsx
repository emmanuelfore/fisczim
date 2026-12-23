import { cn } from "@/lib/utils";
import { isFestiveSeason } from "@/lib/festive";

/*
 * Light Christmas decoration. Everything here is hidden from assistive technology, ignores
 * the pointer, never prints, holds still under prefers-reduced-motion (see index.css) and
 * takes no layout space, so screens behave exactly as they do the rest of the year.
 */

const BULB_COLOURS = ["#ef4444", "#facc15", "#22c55e", "#60a5fa"];
const SPAN = 24;
const BULBS_PER_TILE = BULB_COLOURS.length;

/** A string of small lights hanging from the top edge of the nearest positioned parent. */
export function FestiveLights({ id, className }: { id: string; className?: string }) {
  if (!isFestiveSeason()) return null;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={cn(
        "festive pointer-events-none absolute inset-x-0 top-0 h-3.5 w-full print:hidden",
        className,
      )}
    >
      <defs>
        <pattern id={id} width={SPAN * BULBS_PER_TILE} height="40" patternUnits="userSpaceOnUse">
          {BULB_COLOURS.map((colour, i) => {
            const x = i * SPAN;
            return (
              <g key={colour}>
                <path
                  d={`M${x} 0 Q${x + SPAN / 2} 8 ${x + SPAN} 0`}
                  fill="none"
                  stroke="#4d7c5f"
                  strokeWidth="1"
                />
                <ellipse
                  className="festive-bulb"
                  style={{ animationDelay: `${i * -0.9}s` }}
                  cx={x + SPAN / 2}
                  cy="7.5"
                  rx="2"
                  ry="3"
                  fill={colour}
                />
              </g>
            );
          })}
        </pattern>
      </defs>
      <rect width="100%" height="14" fill={`url(#${id})`} />
    </svg>
  );
}

/** A small sprig of holly to sit beside a title. */
export function FestiveHolly({ className }: { className?: string }) {
  if (!isFestiveSeason()) return null;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 16"
      className={cn("pointer-events-none h-3.5 w-5 shrink-0 print:hidden", className)}
    >
      <path d="M12 9C9 3 5 2 1 4c1 2 1 3 0 5 4 2 8 2 11 0Z" fill="#15803d" />
      <path d="M12 9c3-6 7-7 11-5-1 2-1 3 0 5-4 2-8 2-11 0Z" fill="#16a34a" />
      <circle cx="10" cy="11" r="2.2" fill="#dc2626" />
      <circle cx="14" cy="11" r="2.2" fill="#ef4444" />
      <circle cx="12" cy="8" r="2.2" fill="#dc2626" />
    </svg>
  );
}

// Fixed positions: the same quiet snowfall on every visit, with no random re-render jumps.
const FLAKES = [
  { left: 4, size: 5, duration: 19, delay: -3 },
  { left: 13, size: 3, duration: 24, delay: -14 },
  { left: 22, size: 6, duration: 17, delay: -8 },
  { left: 31, size: 4, duration: 22, delay: -19 },
  { left: 42, size: 3, duration: 26, delay: -5 },
  { left: 51, size: 5, duration: 20, delay: -12 },
  { left: 60, size: 4, duration: 23, delay: -1 },
  { left: 69, size: 6, duration: 18, delay: -15 },
  { left: 78, size: 3, duration: 25, delay: -9 },
  { left: 87, size: 5, duration: 21, delay: -17 },
  { left: 95, size: 4, duration: 24, delay: -6 },
];

/** Sparse snowfall for the sign-in screen only, never over working screens. */
export function FestiveSnow() {
  if (!isFestiveSeason()) return null;

  return (
    <div
      aria-hidden="true"
      className="festive pointer-events-none fixed inset-0 z-40 overflow-hidden print:hidden"
    >
      {FLAKES.map((flake) => (
        <span
          key={flake.left}
          className="festive-flake"
          style={{
            left: `${flake.left}%`,
            width: flake.size,
            height: flake.size,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`,
          }}
        />
      ))}
    </div>
  );
}
