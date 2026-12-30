"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

/**
 * The ApproveHR mark, moving: for a wait, a finish and an empty place.
 *
 * It is the logo and nothing added to it, so it suits a payroll as well as a
 * leave request. It is on screen for four things:
 *
 * - `working`: something is being worked out. A stroke runs along the peak for
 *   as long as that takes. Never a promise of how long.
 * - `done`: something big finished. The peak draws once, then the tick.
 * - `part`: some of it is done and some is still to do. The peak, no tick yet.
 * - `resting`: there is nothing to do here. The mark in grey, ticked.
 *
 * The movement is CSS (`approval-mark.css`) and stops under
 * `prefers-reduced-motion`, leaving the finished shape. Decorative: the words
 * beside it always say what is happening.
 */
export type ApprovalMarkState = "working" | "done" | "part" | "resting";

const PEAK_LEFT =
  "M327.48 105.59C334.293 99.43 341.267 96.35 348.4 96.35C355.533 96.35 362.51 99.43 369.33 105.59C375.308 110.937 380.983 116.612 386.33 122.59L471.18 235.85L533.47 163.76L446.7 47.69C435.525 32.6764 420.817 20.654 403.88 12.69C386.591 4.30082 367.617 -0.039 348.4 0C328.077 -0.10678 308.033 4.736 290 14.11C271.833 23.5234 257.237 35.69 246.21 50.61L9.73 368.84C3.24335 375.993 0 385.4 0 397.06C-0.112 403.215 1.03971 409.327 3.38412 415.018C5.72854 420.71 9.21573 425.86 13.63 430.15C17.9168 434.566 23.0648 438.054 28.7551 440.399C34.4454 442.743 40.5567 443.894 46.71 443.78C60.9767 443.78 72.9767 437.94 82.71 426.26L311.41 122.62C316.231 116.46 321.61 110.759 327.48 105.59Z";
const PEAK_RIGHT =
  "M692.92 379.06C690.36 373.628 687.085 368.563 683.18 364L605.38 259.93L543.16 331.93L613.16 425.31C622.233 437.637 634.567 443.8 650.16 443.8C656.301 443.823 662.386 442.629 668.064 440.289C673.742 437.949 678.901 434.509 683.243 430.166C687.585 425.823 691.024 420.663 693.363 414.985C695.702 409.306 696.894 403.221 696.87 397.08C696.905 390.855 695.556 384.7 692.92 379.06Z";
const TICK =
  "M381.67 275.63C378.659 272.146 374.992 269.289 370.878 267.222C366.763 265.156 362.281 263.92 357.689 263.585C348.415 262.909 339.251 265.945 332.215 272.025C325.179 278.105 320.846 286.731 320.17 296.006C319.835 300.598 320.408 305.211 321.856 309.582C323.305 313.953 325.599 317.996 328.61 321.48L398.3 402.13C401.591 405.94 405.664 408.996 410.242 411.09C414.82 413.185 419.796 414.269 424.83 414.269C429.864 414.269 434.84 413.185 439.418 411.09C443.996 408.996 448.069 405.94 451.36 402.13L660.43 160.19C666.347 153.132 669.25 144.03 668.512 134.85C667.774 125.67 663.455 117.149 656.487 111.127C649.519 105.104 640.462 102.065 631.272 102.664C622.082 103.263 613.497 107.454 607.37 114.33L424.83 325.57L381.67 275.63Z";

export function ApprovalMark({
  state,
  size = 132,
  className,
}: {
  state: ApprovalMarkState;
  /** The width in pixels. The height follows the logo's own shape. */
  size?: number;
  className?: string;
}) {
  const id = useId();
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 697 444"
      width={size}
      height={Math.round((size * 444) / 697)}
      className={cn("mark shrink-0", `mark-${state}`, className)}
    >
      {/* Each mask is one stroke wide enough to cover the shape under it, so
          drawing the stroke uncovers the logo's own outline. */}
      <mask
        id={`${id}-peak`}
        maskUnits="userSpaceOnUse"
        x="-60"
        y="-60"
        width="820"
        height="570"
      >
        <path
          className="mark-pen mark-pen-peak"
          pathLength="100"
          d="M46 397L276 90Q348 -4 420 90L651 397"
        />
      </mask>
      <mask
        id={`${id}-tick`}
        maskUnits="userSpaceOnUse"
        x="250"
        y="40"
        width="480"
        height="430"
      >
        <path
          className="mark-pen mark-pen-tick"
          pathLength="100"
          d="M345 290L425 382L640 130"
        />
      </mask>
      <g className="mark-ground">
        <path d={PEAK_LEFT} />
        <path d={PEAK_RIGHT} />
        <path d={TICK} />
      </g>
      {state !== "resting" && (
        <g className="mark-ink" mask={`url(#${id}-peak)`}>
          <path d={PEAK_LEFT} />
          <path d={PEAK_RIGHT} />
        </g>
      )}
      {(state === "done" || state === "resting") && (
        <path fill="#8AC97D" mask={`url(#${id}-tick)`} d={TICK} />
      )}
    </svg>
  );
}
