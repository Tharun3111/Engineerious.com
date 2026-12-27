import { useId } from "react";

import type { Paper } from "@/lib/day-paper";

/**
 * Our own ten figures. Each is one line 40 units thick, so thinner copies of the same line
 * give even steps down into the pad. The second path bridges closed shapes, as real cut
 * paper needs, or the middle of a 0 would fall out.
 */
const FIGURES: Record<string, { line: string; bridge?: string; width?: number }> = {
  0: { line: "M20 52A32 32 0 0184 52V98A32 32 0 0120 98Z", bridge: "M52 -6V44M52 106V156" },
  1: { line: "M20 20H46V130", width: 66 },
  2: { line: "M20 52A32 32 0 0184 52C84 88 20 92 20 130H84" },
  3: { line: "M20 20H54A27.5 27.5 0 0154 75H46M54 75A27.5 27.5 0 0154 130H20" },
  4: { line: "M20 20V90H84M72 20V130" },
  5: { line: "M82 20H20V72H55A29 29 0 0155 130H20" },
  6: { line: "M80 20H52A32 32 0 0020 52V101A29 29 0 0049 130H55A29 29 0 0055 72H20", bridge: "M52 104V156" },
  7: { line: "M20 20H84V34C84 78 48 84 48 130" },
  8: {
    line: "M47.5 20H56.5A27.5 27.5 0 0156.5 75H47.5A27.5 27.5 0 0147.5 20ZM47.5 75H56.5A27.5 27.5 0 0156.5 130H47.5A27.5 27.5 0 0147.5 75Z",
    bridge: "M52 -6V48M52 102V156",
  },
  9: { line: "M24 130H52A32 32 0 0084 98V49A29 29 0 0055 20H49A29 29 0 0049 78H84", bridge: "M52 -6V46" },
};
const WIDTH = 104;
const HEIGHT = 150;
const GAP = 10;
const THICK = 40;
const BRIDGE = 7;

function layout(value: number) {
  let x = 0;
  const figures = [...String(value)].map((digit) => {
    const { line, bridge, width = WIDTH } = FIGURES[digit];
    const at = x;
    x += width + GAP;
    return { at, line, bridge };
  });
  return { figures, width: x - GAP };
}

/** How thick each layer of the cut is, from the paper's edge in to the hole. */
function steps(count: number): number[] {
  if (count === 0) return [THICK];
  const hole = count > 2 ? 11 : count > 1 ? 14 : 19;
  return [...Array.from({ length: count }, (_, index) => THICK - (index * (THICK - hole)) / count), hole];
}

const ink = (paper: Paper | undefined) => (paper ? `var(--paper-${paper})` : "var(--hole)");

/** A date cut through the pad, with shadows. For the one or two large numbers on a page. */
export function CutNumber({ value, inside }: { value: number; inside: readonly Paper[] }) {
  const id = useId();
  const { figures, width } = layout(value);
  const area = { x: -4, y: -4, width: width + 8, height: HEIGHT + 8 };
  return (
    <svg viewBox={`0 0 ${Math.max(width, 2 * WIDTH + GAP)} ${HEIGHT}`} className="cut" aria-hidden="true">
      <filter id={`${id}s`} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
        <feOffset in="SourceAlpha" dx="1" dy="2.4" />
        <feGaussianBlur stdDeviation="1.3" result="moved" />
        <feFlood floodColor="#17163b" floodOpacity="0.5" />
        <feComposite in2="moved" operator="out" />
        <feComposite in2="SourceAlpha" operator="in" result="shade" />
        <feMerge>
          <feMergeNode in="SourceGraphic" />
          <feMergeNode in="shade" />
        </feMerge>
      </filter>
      {steps(inside.length).map((thick, index) => (
        <g key={index}>
          <mask id={`${id}${index}`} maskUnits="userSpaceOnUse" {...area}>
            <g fill="none">
              {figures.map(({ at, line, bridge }) => (
                <g key={at} transform={`translate(${at})`}>
                  <path d={line} stroke="#fff" strokeWidth={thick} strokeLinecap="square" />
                  {bridge && <path d={bridge} stroke="#000" strokeWidth={BRIDGE + THICK - thick} />}
                </g>
              ))}
            </g>
          </mask>
          <g filter={`url(#${id}s)`}>
            <rect {...area} mask={`url(#${id}${index})`} style={{ fill: ink(inside[index]) }} />
          </g>
        </g>
      ))}
    </svg>
  );
}

/** The same number without shadows, small enough to print a month of them. */
export function FlatNumber({ value, inside = [], paper }: { value: number; inside?: readonly Paper[]; paper: Paper }) {
  const { figures, width } = layout(value);
  return (
    <svg viewBox={`0 0 ${width} ${HEIGHT}`} className="flat" fill="none" aria-hidden="true">
      {figures.map(({ at, line, bridge }) => (
        <g key={at} transform={`translate(${at})`}>
          {steps(inside.length).map((thick, index) => (
            <path key={index} d={line} strokeLinecap="square" strokeWidth={thick} style={{ stroke: ink(inside[index]) }} />
          ))}
          {bridge && <path d={bridge} strokeWidth={BRIDGE} style={{ stroke: ink(paper) }} />}
        </g>
      ))}
    </svg>
  );
}

/** Marked on the sheet but not cut yet: a day that has not come. */
export function ScoredNumber({ value }: { value: number }) {
  const { figures, width } = layout(value);
  return (
    <svg viewBox={`0 0 ${width} ${HEIGHT}`} className="flat" fill="none" strokeLinecap="square" aria-hidden="true">
      {figures.map(({ at, line }) => (
        <g key={at} transform={`translate(${at})`}>
          <path d={line} stroke="currentColor" strokeWidth={THICK} />
          <path d={line} stroke="var(--bg)" strokeWidth={THICK - 6} />
        </g>
      ))}
    </svg>
  );
}
