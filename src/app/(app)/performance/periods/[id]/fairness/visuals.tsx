"use client";

import { cn } from "@/lib/cn";
import {
  exactPct,
  signedPoints,
  wholePct,
} from "@/components/performance/record-check";

/*
 * The fairness check's three pictures. All plain HTML on a percentage axis, so
 * they size themselves and need no measuring. Amber (`warning`) means "look at
 * this"; everything else is grey or indigo. Never red.
 */

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(Math.max(n, lo), hi);

/**
 * One person's mark against what the evidence supports, on a 0 to 100 track.
 * The amber stretch between the two markers is the gap.
 */
export function GapBar({
  markBp,
  expectedBp,
}: {
  markBp: number;
  expectedBp: number;
}) {
  const mark = markBp / 100;
  const evidence = expectedBp / 100;
  const lo = Math.min(mark, evidence);
  const hi = Math.max(mark, evidence);
  /* The labels hang off their markers but never past the track's ends. */
  const at = (v: number) => `${String(clamp(v, 9, 91))}%`;
  return (
    <figure
      className="mt-8 mb-9"
      aria-label={`Given ${wholePct(markBp)}, evidence ${wholePct(expectedBp)}`}
    >
      <div className="relative h-2 rounded-full bg-sunken">
        <span
          className="absolute inset-y-0 rounded-full bg-warning"
          style={{ left: `${String(lo)}%`, width: `${String(hi - lo)}%` }}
        />
        <span
          title={`Given ${exactPct(markBp)}`}
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink shadow-sm"
          style={{ left: `${String(mark)}%` }}
        />
        <span
          title={`Evidence ${exactPct(expectedBp)}`}
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-surface shadow-sm"
          style={{ left: `${String(evidence)}%` }}
        />
        <span
          className="absolute -top-7 -translate-x-1/2 whitespace-nowrap text-meta text-ink"
          style={{ left: at(mark) }}
        >
          <span className="text-muted">Given </span>
          <span className="font-semibold tabular-nums">{wholePct(markBp)}</span>
        </span>
        <span
          className="absolute top-5 -translate-x-1/2 whitespace-nowrap text-meta text-accent-text"
          style={{ left: at(evidence) }}
        >
          <span className="text-muted">Evidence </span>
          <span className="font-semibold tabular-nums">
            {wholePct(expectedBp)}
          </span>
        </span>
      </div>
      <div
        aria-hidden="true"
        className="mt-9 flex justify-between text-meta text-faint tabular-nums"
      >
        <span>0%</span>
        <span>100%</span>
      </div>
    </figure>
  );
}

export type DivergingRow = {
  label: string;
  /** Distance from the centre line, in basis points. Negative goes left. */
  valueBp: number;
  /** A likely range around that distance, when there is one. */
  lowBp?: number | null;
  highBp?: number | null;
  /** The figure printed at the far end: people, moves. */
  count?: number;
  /** A short remark under the label. */
  note?: string;
  flagged?: boolean;
  tip?: string;
};

/**
 * Bars either side of a centre line. Left is lower than the centre, right is
 * higher. The centre is whatever the caller is comparing against (the company
 * average, or no move at all).
 */
export function DivergingBars({
  rows,
  caption,
  centreLabel,
  countUnit,
}: {
  rows: DivergingRow[];
  caption: string;
  centreLabel: string;
  /** Said under each label next to its count: "people", "moves". */
  countUnit?: string;
}) {
  const extents = rows.flatMap((r) =>
    [r.valueBp, r.lowBp, r.highBp].filter(
      (v): v is number => typeof v === "number",
    ),
  );
  /* Whole points either side, never tighter than ±5 so a small gap stays small. */
  const reach = Math.max(
    500,
    Math.ceil(Math.max(...extents.map(Math.abs)) / 500) * 500,
  );
  const pos = (bp: number) => 50 + (clamp(bp, -reach, reach) / reach) * 48;

  return (
    <div role="img" aria-label={caption} className="text-meta">
      <div className="grid grid-cols-[minmax(72px,30%)_1fr_44px] sm:grid-cols-[minmax(84px,132px)_1fr_48px] items-end gap-x-3 pb-1 text-faint">
        <span />
        <span className="flex justify-between">
          <span className="whitespace-nowrap">
            ←<span className="hidden sm:inline"> lower</span>
          </span>
          <span className="whitespace-nowrap text-muted">{centreLabel}</span>
          <span className="whitespace-nowrap">
            <span className="hidden sm:inline">higher </span>→
          </span>
        </span>
        <span />
      </div>
      <ul className="divide-y divide-line">
        {rows.map((row) => {
          const v = pos(row.valueBp);
          const left = Math.min(50, v);
          const width = Math.abs(v - 50);
          const hasRange =
            typeof row.lowBp === "number" && typeof row.highBp === "number";
          return (
            <li
              key={row.label}
              title={row.tip}
              className="grid grid-cols-[minmax(72px,30%)_1fr_44px] sm:grid-cols-[minmax(84px,132px)_1fr_48px] items-center gap-x-3 py-2"
            >
              <span className="min-w-0">
                <span
                  className={cn(
                    "block truncate text-body-sm",
                    row.flagged ? "font-semibold text-ink" : "text-body",
                  )}
                >
                  {row.label}
                </span>
                {row.count !== undefined && (
                  <span className="block text-meta text-muted">
                    {row.count} {countUnit}
                  </span>
                )}
                {row.note && (
                  <span className="block text-meta text-warning-text">
                    {row.note}
                  </span>
                )}
              </span>
              <span className="relative block h-6">
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-1/2 w-px bg-line-strong"
                />
                <span
                  className={cn(
                    "absolute top-1.5 h-3 rounded-sm",
                    row.flagged ? "bg-warning" : "bg-line-strong",
                  )}
                  style={{
                    left: `${String(left)}%`,
                    width: `${String(Math.max(width, 0.6))}%`,
                  }}
                />
                {hasRange && (
                  <span
                    aria-hidden="true"
                    className="absolute top-[11px] h-0.5 bg-faint/60"
                    style={{
                      left: `${String(pos(row.lowBp!))}%`,
                      width: `${String(pos(row.highBp!) - pos(row.lowBp!))}%`,
                    }}
                  />
                )}
              </span>
              <span
                className={cn(
                  "text-right text-body-sm font-semibold tabular-nums",
                  row.flagged ? "text-warning-text" : "text-muted",
                )}
              >
                {signedPoints(row.valueBp)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export type DumbbellRow = {
  id: string;
  label: string;
  /** What the manager gave, in basis points. */
  managerBp: number | null;
  /** What the evidence says, in basis points. Null when there is nothing to compare. */
  evidenceBp: number | null;
  /** What the evidence is: "Objectives", "Peer feedback (overall)". */
  evidenceLabel?: string | null;
  /** Opens the detail behind the evidence. Left out, the row is not a button. */
  onOpen?: () => void;
};

/** A gap this wide, or wider, is worth a look: ten points. */
export const DUMBBELL_GAP_BP = 1000;

/**
 * One row per area: a dot for what the manager gave, a ring for what the
 * evidence says, and an amber stretch between them when they are ten points
 * apart or more. A row with no evidence shows the dot alone and says so.
 */
export function DumbbellRows({
  rows,
  caption,
}: {
  rows: DumbbellRow[];
  caption: string;
}) {
  return (
    <div className="text-meta">
      <p className="sr-only">{caption}</p>
      <div className="flex gap-4 pb-2 text-faint">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-ink" />
          Manager
        </span>
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full border-2 border-accent bg-surface"
          />
          Evidence
        </span>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((row) => {
          const hasEvidence = row.evidenceBp !== null && row.managerBp !== null;
          const gap =
            row.managerBp !== null && row.evidenceBp !== null
              ? row.managerBp - row.evidenceBp
              : null;
          const wide = gap !== null && Math.abs(gap) >= DUMBBELL_GAP_BP;
          const manager = row.managerBp === null ? null : row.managerBp / 100;
          const evidence =
            row.evidenceBp === null ? null : row.evidenceBp / 100;
          const body = (
            <>
              <span className="min-w-0">
                <span
                  className={cn(
                    "block truncate text-body-sm",
                    wide ? "font-semibold text-ink" : "text-body",
                  )}
                >
                  {row.label}
                </span>
                <span className="block truncate text-meta text-muted">
                  {hasEvidence
                    ? `${row.evidenceLabel ?? "Evidence"} ${wholePct(row.evidenceBp ?? 0)}`
                    : row.evidenceBp !== null
                      ? `${row.evidenceLabel ?? "Evidence"} ${wholePct(row.evidenceBp)}, no manager mark`
                      : "No evidence to compare"}
                </span>
              </span>
              <span className="relative block h-6">
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-sunken"
                />
                {wide && manager !== null && evidence !== null && (
                  <span
                    data-testid="dumbbell-gap"
                    aria-hidden="true"
                    className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-warning"
                    style={{
                      left: `${String(Math.min(manager, evidence))}%`,
                      width: `${String(Math.abs(manager - evidence))}%`,
                    }}
                  />
                )}
                {evidence !== null && (
                  <span
                    data-testid="dumbbell-evidence"
                    title={`${row.evidenceLabel ?? "Evidence"} ${exactPct(row.evidenceBp ?? 0)}`}
                    className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-surface"
                    style={{ left: `${String(clamp(evidence, 0, 100))}%` }}
                  />
                )}
                {manager !== null && (
                  <span
                    data-testid="dumbbell-manager"
                    title={`Manager ${exactPct(row.managerBp ?? 0)}`}
                    className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink shadow-sm"
                    style={{ left: `${String(clamp(manager, 0, 100))}%` }}
                  />
                )}
              </span>
              <span
                className={cn(
                  "text-right text-body-sm font-semibold tabular-nums",
                  wide ? "text-warning-text" : "text-muted",
                )}
              >
                {row.managerBp === null ? "—" : wholePct(row.managerBp)}
              </span>
            </>
          );
          const grid =
            "grid w-full grid-cols-[minmax(84px,32%)_1fr_44px] items-center gap-x-3 py-2.5 text-left";
          return (
            <li key={row.id}>
              {row.onOpen && hasEvidence ? (
                <button
                  type="button"
                  onClick={row.onOpen}
                  className={cn(grid, "rounded-md hover:bg-sunken/60")}
                >
                  {body}
                </button>
              ) : (
                <div className={grid}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
