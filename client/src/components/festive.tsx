import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useFestiveSeason } from "@/lib/festive";

/*
 * Christmas decoration. Everything here is hidden from assistive technology (except the
 * greeting text), ignores the pointer, never prints and holds still under
 * prefers-reduced-motion (see index.css). Outside the season every component renders nothing.
 */

const BULB_COLOURS = ["#ff3b3b", "#ffc928", "#22c55e", "#3b9dff"];

/** A string of glowing lights hanging from the top edge of the nearest positioned parent. */
export function FestiveLights({ size = "lg", className }: { size?: "sm" | "lg"; className?: string }) {
  const id = useId().replace(/:/g, "");
  if (!useFestiveSeason()) return null;

  const scale = size === "lg" ? 1 : 0.5;
  const tile = 48 * BULB_COLOURS.length;
  const height = 46 * scale;
  const pattern = { width: tile, height: 60, patternUnits: "userSpaceOnUse" as const, patternTransform: `scale(${scale})` };

  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-x-0 top-0 z-20 overflow-hidden print:hidden", className)}
      style={{ height }}
    >
      <svg className="absolute inset-0 h-full w-full" focusable="false">
        <pattern id={`${id}w`} {...pattern}>
          {BULB_COLOURS.map((colour, i) => (
            <g key={colour}>
              <path d={`M${i * 48} 2Q${i * 48 + 24} 24 ${i * 48 + 48} 2`} fill="none" stroke="#14532d" strokeWidth="2.5" />
              <rect x={i * 48 + 20} y="11" width="8" height="7" rx="1.5" fill="#14532d" />
            </g>
          ))}
        </pattern>
        <rect width="100%" height="100%" fill={`url(#${id}w)`} />
      </svg>
      {/* One layer per colour, so blinking only changes opacity and stays cheap on old tills. */}
      {BULB_COLOURS.map((colour, i) => (
        <svg
          key={colour}
          className="festive-bulb absolute inset-0 h-full w-full"
          style={{ animationDelay: `${i * -0.6}s` }}
          focusable="false"
        >
          <radialGradient id={`${id}g${i}`}>
            <stop offset="0%" stopColor={colour} stopOpacity="0.7" />
            <stop offset="100%" stopColor={colour} stopOpacity="0" />
          </radialGradient>
          <pattern id={`${id}b${i}`} {...pattern}>
            <circle cx={i * 48 + 24} cy="26" r="19" fill={`url(#${id}g${i})`} />
            <path d={`M${i * 48 + 18} 21c0-4 12-4 12 0c1 7-3 14-6 17c-3-3-7-10-6-17Z`} fill={colour} />
            <ellipse cx={i * 48 + 21.5} cy="24" rx="1.6" ry="3.4" fill="#fff" opacity="0.75" />
          </pattern>
          <rect width="100%" height="100%" fill={`url(#${id}b${i})`} />
        </svg>
      ))}
    </div>
  );
}

const BAUBLES: [number, number, string][] = [
  [100, 66, "#ef4444"], [82, 88, "#facc15"], [118, 92, "#60a5fa"], [100, 112, "#facc15"], [70, 124, "#ef4444"],
  [132, 128, "#f472b6"], [92, 146, "#60a5fa"], [118, 154, "#ef4444"], [58, 166, "#facc15"], [144, 172, "#facc15"],
  [80, 186, "#f472b6"], [104, 192, "#ef4444"], [128, 198, "#60a5fa"], [46, 198, "#ef4444"], [156, 200, "#ef4444"],
];

function TreeArt({ gifts = true }: { gifts?: boolean }) {
  return (
    <g>
      <ellipse cx="100" cy="246" rx="92" ry="10" fill="#0b1f4d" opacity="0.14" />
      <rect x="88" y="208" width="24" height="36" rx="3" fill="#7c4a21" />
      <path d="M100 128 172 206q-14 10-26 2q-12 12-24 2q-11 11-22 1q-11 10-22-1q-12 10-24-2q-12 8-26-2Z" fill="#0f6b35" />
      <path d="M100 82 156 150q-12 9-23 1q-10 10-21 1q-12 10-24 0q-10 8-21-1q-12 8-23-1Z" fill="#15803d" />
      <path d="M100 34 140 98q-10 8-20 1q-10 9-20 0q-10 9-20 0q-10 7-20-1Z" fill="#1a9a49" />
      <path d="M72 92q30 18 62-4M58 142q42 22 88-8M44 196q56 20 116-10" fill="none" stroke="#fde68a" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M100 34 113 55q-7 5-13 0q-6 5-13 0ZM60 98q10 8 20 1l-9-9-5-2ZM44 150q12 8 23 1l-10-13ZM28 206q14 10 26 2l-12-15ZM140 98q-9 7-17 2l12-10ZM156 150q-11 8-20 2l13-12ZM172 206q-13 9-24 3l14-14Z" fill="#fff" opacity="0.92" />
      {BAUBLES.map(([x, y, colour], i) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="10" fill={colour} opacity="0.28" className="festive-bulb" style={{ animationDelay: `${i * -0.45}s` }} />
          <circle cx={x} cy={y} r="5.6" fill={colour} />
          <circle cx={x - 1.8} cy={y - 1.9} r="1.6" fill="#fff" opacity="0.85" />
        </g>
      ))}
      <circle cx="100" cy="26" r="25" fill="#fde047" opacity="0.32" className="festive-bulb" />
      <path d="m100 5 6.2 13.4 14.7 1.7-10.9 10 2.9 14.5L100 37.4l-12.9 7.2L90 30.1l-10.9-10 14.7-1.7Z" fill="#facc15" stroke="#f59e0b" strokeWidth="1.5" strokeLinejoin="round" />
      {gifts && (
        <g>
          <rect x="22" y="218" width="42" height="30" rx="3" fill="#dc2626" /><path d="M40 218h7v30h-7ZM22 229h42v5H22Z" fill="#fde68a" />
          <path d="M43 218c-12-14-20-2-1 0c14-15 21-3 1 0" fill="none" stroke="#fde68a" strokeWidth="4" />
          <rect x="116" y="226" width="30" height="22" rx="3" fill="#2563eb" /><path d="M128 226h6v22h-6Z" fill="#fff" />
          <rect x="148" y="212" width="34" height="36" rx="3" fill="#9333ea" /><path d="M162 212h6v36h-6ZM148 226h34v5h-34Z" fill="#fbcfe8" />
          <path d="M165 212c-10-13-18-2-1 0c12-14 19-2 1 0" fill="none" stroke="#fbcfe8" strokeWidth="4" />
        </g>
      )}
    </g>
  );
}

/** A decorated Christmas tree with a star, lights and presents. */
export function FestiveTree({ className, gifts = true }: { className?: string; gifts?: boolean }) {
  if (!useFestiveSeason()) return null;
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 200 258" className={cn("pointer-events-none shrink-0 print:hidden", className)}>
      <TreeArt gifts={gifts} />
    </svg>
  );
}

/** Baubles hanging on ribbons from the top of the nearest positioned parent. */
export function FestiveBaubles({ className }: { className?: string }) {
  if (!useFestiveSeason()) return null;
  const baubles: [number, number, number, string, string][] = [
    [30, 70, 19, "#dc2626", "#fecaca"], [82, 118, 24, "#eab308", "#fef9c3"], [136, 56, 16, "#15803d", "#bbf7d0"], [178, 92, 20, "#2563eb", "#dbeafe"],
  ];
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 210 150" className={cn("pointer-events-none absolute top-0 print:hidden", className)}>
      {baubles.map(([x, y, r, colour, shine], i) => (
        <g key={x} className="festive-swing" style={{ transformOrigin: `${x}px 0px`, animationDelay: `${i * -1.1}s` }}>
          <path d={`M${x} 0V${y - r - 5}`} stroke="#ca8a04" strokeWidth="1.6" />
          <rect x={x - 4.5} y={y - r - 6} width="9" height="7" rx="1.5" fill="#ca8a04" />
          <circle cx={x} cy={y} r={r} fill={colour} />
          <path d={`M${x - r * 0.95} ${y - 2}Q${x} ${y + r * 0.45} ${x + r * 0.95} ${y - 2}`} fill="none" stroke={shine} strokeWidth="2.4" opacity="0.85" />
          <ellipse cx={x - r * 0.38} cy={y - r * 0.45} rx={r * 0.2} ry={r * 0.3} fill="#fff" opacity="0.75" transform={`rotate(35 ${x - r * 0.38} ${y - r * 0.45})`} />
        </g>
      ))}
    </svg>
  );
}

/** A small sprig of holly to sit beside a title. */
export function FestiveHolly({ className }: { className?: string }) {
  if (!useFestiveSeason()) return null;
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 16" className={cn("pointer-events-none h-3.5 w-5 shrink-0 print:hidden", className)}>
      <path d="M12 9C9 3 5 2 1 4c1 2 1 3 0 5 4 2 8 2 11 0Z" fill="#15803d" />
      <path d="M12 9c3-6 7-7 11-5-1 2-1 3 0 5-4 2-8 2-11 0Z" fill="#16a34a" />
      <circle cx="10" cy="11" r="2.2" fill="#dc2626" />
      <circle cx="14" cy="11" r="2.2" fill="#ef4444" />
      <circle cx="12" cy="8" r="2.2" fill="#dc2626" />
    </svg>
  );
}

// Fixed, evenly scattered positions: no jumps when a screen re-renders.
const FLAKES = Array.from({ length: 48 }, (_, i) => ({
  left: (i * 61.8) % 100,
  size: 4 + ((i * 7) % 6),
  duration: 9 + ((i * 5) % 11),
  delay: -((i * 3.7) % 20),
}));

/** Falling snow that fills the nearest positioned parent. */
export function FestiveSnow({ count = 48, tone = "white", className }: { count?: number; tone?: "white" | "blue"; className?: string }) {
  if (!useFestiveSeason()) return null;
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden print:hidden", className)}>
      {FLAKES.slice(0, count).map((flake, i) => (
        <span
          key={i}
          className="festive-flake"
          style={{ left: `${flake.left}%`, animationDuration: `${flake.duration}s`, animationDelay: `${flake.delay}s` }}
        >
          <i style={{ width: flake.size, height: flake.size, background: tone === "white" ? "#fff" : "#93c5fd" }} />
        </span>
      ))}
    </div>
  );
}

function Cabin() {
  return (
    <>
      <path d="M104-30q-12-18 4-32t-2-32" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" opacity="0.35" />
      <rect x="94" y="-28" width="20" height="40" fill="#7f1d1d" /><rect x="90" y="-34" width="28" height="9" rx="4" fill="#fff" />
      <rect x="10" y="30" width="130" height="66" fill="#8a5a33" /><path d="M10 46h130M10 62h130M10 78h130" stroke="#6f4526" strokeWidth="2" />
      <path d="M-8 36 75-22 158 36Z" fill="#fff" /><path d="M8 36 75-9 142 36Z" fill="#5b371d" />
      <rect x="62" y="54" width="28" height="42" rx="2" fill="#7f1d1d" /><circle cx="76" cy="66" r="8" fill="none" stroke="#22c55e" strokeWidth="4" />
      <g className="festive-bulb"><rect x="24" y="52" width="26" height="22" fill="#fde047" /><rect x="102" y="52" width="26" height="22" fill="#fde047" /></g>
      <path d="M37 52v22M24 63h26M115 52v22M102 63h26" stroke="#5b371d" strokeWidth="2.5" />
    </>
  );
}

function Snowman() {
  return (
    <>
      <circle cx="0" cy="44" r="32" fill="#f8fbff" stroke="#cfe0f7" strokeWidth="2" /><circle cx="0" cy="2" r="23" fill="#f8fbff" stroke="#cfe0f7" strokeWidth="2" /><circle cx="0" cy="-31" r="17" fill="#f8fbff" stroke="#cfe0f7" strokeWidth="2" />
      <path d="M-16-14q16 9 32 0v7q-16 9-32 0ZM9-9l8 25-9 1-6-24Z" fill="#dc2626" /><path d="M-20-43h40v5h-40ZM-12-68h24v26h-24Z" fill="#111827" /><path d="M-12-50h24v5h-24Z" fill="#dc2626" />
      <circle cx="-6" cy="-34" r="2.3" fill="#111827" /><circle cx="6" cy="-34" r="2.3" fill="#111827" /><path d="m0-30 15 4-15 2Z" fill="#f97316" />
      <circle cx="0" cy="2" r="2.4" fill="#111827" /><circle cx="0" cy="12" r="2.4" fill="#111827" /><path d="M-22 0-46-14M22 0 46-16" stroke="#6b4423" strokeWidth="3.5" strokeLinecap="round" />
    </>
  );
}

function Pine({ x, y, s, fill }: { x: number; y: number; s: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-5-8h10V4H-5Z" fill="#3b2a20" />
      <path d="M0-120 26-74H14L38-40H22L48-6H-48L-22-40H-38L-14-74H-26Z" fill={fill} />
      <path d="M0-120 13-97 4-101 0-94-5-101-13-97ZM-38-40-28-54-20-46-24-40ZM38-40 28-54 18-45 24-40ZM-48-6-36-23-26-12-32-6ZM48-6 36-23 24-11 32-6Z" fill="#fff" opacity="0.9" />
    </g>
  );
}

const Reindeer = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`} stroke="#c08a55" strokeLinecap="round" fill="#c08a55">
    <ellipse cx="0" cy="0" rx="11" ry="4.6" stroke="none" />
    <path d="M8-2 14-11" strokeWidth="4" /><ellipse cx="17" cy="-12.5" rx="4.6" ry="2.6" stroke="none" />
    <path d="M-7 3-14 11M-4 4-8 13M6 3 14 9M8 1 18 5M-10-2-14-5" strokeWidth="1.9" fill="none" />
    <path d="M14-14 11-22M12.5-18 8-20M15-14 17-22M16-18 20-20" strokeWidth="1.3" fill="none" />
  </g>
);

/** Santa's sleigh and reindeer, crossing the sky. */
function Sleigh() {
  return (
    <svg viewBox="0 0 230 64" className="festive-sleigh absolute left-0 top-[9%] w-40 sm:w-60" focusable="false">
      <path d="M52 34Q90 26 118 28T166 24T206 20" fill="none" stroke="#facc15" strokeWidth="1.2" />
      <path d="M8 24c2 16 8 20 20 20h18c8 0 10-6 10-14l-6 2c-2 5-8 5-16 4-8-1-10-10-14-16Z" fill="#b91c1c" stroke="#0a1330" strokeWidth="1.2" />
      <path d="M8 50h46q8 0 8-8M18 44v6M44 44v6" fill="none" stroke="#facc15" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M10 26q-6-16 6-18q12 2 8 20Z" fill="#7c4a21" />
      <path d="M26 36q-2-16 8-17t11 17Z" fill="#dc2626" /><circle cx="35" cy="16" r="5" fill="#fcd9b6" />
      <path d="M30 17q5 10 10 0l1 6q-6 6-12 0Z" fill="#fff" /><path d="M29.5 13q2-9 9-9q-1 3 2.5 9Z" fill="#dc2626" /><circle cx="29" cy="7" r="2" fill="#fff" /><path d="M29 13h12" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" /><path d="M42 25 54 32" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
      <Reindeer x={92} y={32} /><Reindeer x={140} y={29} /><Reindeer x={188} y={25} />
      <circle cx="209.5" cy="12" r="2.4" fill="#ef4444" />
    </svg>
  );
}

/** A snowy Christmas night that fills the nearest positioned parent: sky, moon, sleigh, cabin, trees. */
export function FestiveScene({ compact = false, className }: { compact?: boolean; className?: string }) {
  if (!useFestiveSeason()) return null;
  const stars = Array.from({ length: 60 }, (_, i) => [(i * 61.8) % 100, (i * 37.7) % 58, 0.8 + (i % 3) * 0.5] as const);
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 overflow-hidden print:hidden", className)}
      style={{ background: "linear-gradient(#081130 0%, #12265c 45%, #2f59a8 78%, #6d95d6 100%)" }}
    >
      <svg className="absolute inset-0 h-full w-full" focusable="false">
        {stars.map(([x, y, r], i) => (
          <circle key={i} cx={`${x}%`} cy={`${y}%`} r={r} fill="#fff" opacity={0.9} className={i % 4 === 0 ? "festive-bulb" : undefined} style={{ animationDelay: `${i * -0.3}s` }} />
        ))}
      </svg>
      <div
        className={cn("absolute rounded-full bg-[#fff7d6]", compact ? "left-[46%] top-14 hidden h-12 w-12 lg:block" : "right-[10%] top-[9%] h-16 w-16 sm:h-24 sm:w-24")}
        style={{ boxShadow: "0 0 50px 16px rgba(255,247,214,.42)" }}
      />
      {!compact && <Sleigh />}
      {compact ? (
        <>
          <div className="absolute -inset-x-10 -bottom-8 h-16 rounded-[50%] bg-[#dbe8fb]" />
          <svg viewBox="0 0 700 200" preserveAspectRatio="xMaxYMax meet" className="absolute bottom-0 right-0 h-[125px] w-auto max-w-none sm:h-full" focusable="false">
            {[60, 150, 250, 345, 500, 590].map((x, i) => (
              <Pine key={x} x={x} y={176 + (i % 2) * 6} s={0.62 + (i % 3) * 0.12} fill={i % 2 ? "#1c4f57" : "#174349"} />
            ))}
            <path d="M0 200Q160 158 380 178T700 166V200Z" fill="#fff" />
            <g transform="translate(392 100) scale(0.82)"><Cabin /></g>
            <g transform="translate(300 138) scale(0.62)"><Snowman /></g>
            <g transform="translate(545 30) scale(0.66)"><TreeArt /></g>
            <g transform="translate(165 66) scale(0.5)"><TreeArt /></g>
          </svg>
        </>
      ) : (
        <svg viewBox="0 0 1600 420" preserveAspectRatio="xMidYMax slice" className="absolute inset-x-0 bottom-0 h-[46%] min-h-[260px] w-full" focusable="false">
          <path d="M0 250Q200 150 420 220T860 200T1260 210T1600 170V420H0Z" fill="#a9c4ec" />
          {[40, 130, 215, 330, 430, 540, 640, 745, 850, 960, 1050, 1160, 1260, 1365, 1470, 1560].map((x, i) => (
            <Pine key={x} x={x} y={258 + ((i * 17) % 26)} s={0.72 + ((i * 5) % 4) * 0.13} fill={i % 2 ? "#1c4f57" : "#174349"} />
          ))}
          <path d="M0 300Q260 225 560 285T1120 270T1600 290V420H0Z" fill="#dbe8fb" />
          <g transform="translate(1130 210)"><Cabin /></g>
          <path d="M0 345Q300 290 700 335T1600 322V420H0Z" fill="#fff" />
          <g transform="translate(150 128) scale(1.02)"><TreeArt /></g>
          <g transform="translate(1340 118) scale(1.08)"><TreeArt /></g>
          <g transform="translate(420 306)"><Snowman /></g>
        </svg>
      )}
      <FestiveSnow count={compact ? 26 : 48} />
    </div>
  );
}

/** The Christmas greeting shown at the top of the dashboard. */
export function FestiveBanner({ title, children }: { title: string; children: ReactNode }) {
  if (!useFestiveSeason()) return null;
  return (
    <section className="relative isolate overflow-hidden rounded-3xl shadow-lg print:hidden">
      <FestiveScene compact className="-z-10" />
      <FestiveLights />
      <div className="min-h-[270px] px-5 pt-14 sm:flex sm:min-h-[190px] sm:flex-col sm:justify-center sm:px-8 sm:pb-8 lg:pr-[56%]">
        <p className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl" style={{ textShadow: "0 2px 12px rgba(8,17,48,.85)" }}>{title}</p>
        <p className="mt-1 max-w-md text-sm font-semibold text-white sm:text-base" style={{ textShadow: "0 1px 8px rgba(8,17,48,.95)" }}>{children}</p>
      </div>
    </section>
  );
}

/** A short Christmas wish that sits above a headline. */
export function FestiveWish({ className }: { className?: string }) {
  if (!useFestiveSeason()) return null;
  return (
    <p className={cn("flex w-fit items-center gap-2.5 rounded-full bg-[#b91c1c] py-1.5 pl-3 pr-4 text-sm font-bold text-white shadow-md print:hidden", className)}>
      <FestiveHolly className="h-5 w-7" />
      Merry Christmas and a Happy New Year
    </p>
  );
}

/** A full-width Christmas night with a greeting, for the public home page. */
export function FestiveGreetingBand({ name }: { name: string }) {
  if (!useFestiveSeason()) return null;
  return (
    <section aria-label="Christmas greeting" className="relative isolate h-[430px] overflow-hidden sm:h-[520px] print:hidden">
      <FestiveScene className="-z-10" />
      <FestiveLights />
      <FestiveTree className="absolute bottom-3 left-1/2 w-36 -translate-x-1/2 sm:hidden" />
      <div className="mx-auto max-w-3xl px-5 pt-20 text-center text-white sm:pt-24" style={{ textShadow: "0 2px 14px rgba(8,17,48,.9)" }}>
        <h2 className="text-4xl font-extrabold tracking-tight sm:text-6xl" style={{ color: "#fff" }}>Merry Christmas</h2>
        <p className="mt-3 text-base font-semibold sm:text-xl">From all of us at {name}, thank you for doing business with us this year.</p>
      </div>
    </section>
  );
}
