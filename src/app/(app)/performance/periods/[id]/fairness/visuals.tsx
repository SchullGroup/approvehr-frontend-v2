"use client";

import {
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  gapOutOf5,
  outOf5,
  signedOutOf5,
  sizeOutOf5,
} from "@/lib/performance/fairness-words";

/*
 * The fairness check's two pictures: groups against an average, and what was
 * given against the evidence. Everything is on the 1 to 5 scale. The colour for
 * "waiting" means "look at this"; the rest is grey. Never red.
 */

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(Math.max(n, lo), hi);

const signed = (gap: number) =>
  `${gap > 0 ? "+" : gap < 0 ? "-" : ""}${Math.abs(gap).toFixed(1)}`;

export type ComparisonRow = {
  label: string;
  /** People in the group, or changes made. */
  count: number;
  /** The group's own average. Left out where the figure is already a change. */
  meanBp?: number;
  /** Distance from the centre line. Negative goes left. */
  valueBp: number;
  /** The likely range round that distance, when there is one. */
  lowBp?: number | null;
  highBp?: number | null;
  /** How far the scores in it vary among themselves. */
  spreadBp?: number | null;
  /** A short remark under the label. */
  note?: string | undefined;
  flagged?: boolean;
};

/**
 * One row a group, with how far its average sits from a centre line: the
 * company's average, or no change at all. The two groups a finding is about are
 * the ones in colour.
 */
export function ComparisonTable({
  rows,
  caption,
  what,
  counted,
  centre,
  centreBp = null,
}: {
  rows: readonly ComparisonRow[];
  caption: string;
  /** The first column: "Group", "Manager". */
  what: string;
  /** What the count is of: "People", "Changes". */
  counted: string;
  /** What the bars start from: "Against the average, 3.4". */
  centre: string;
  /** The average itself, where the bars start from one. */
  centreBp?: number | null;
}) {
  /* What the two printed averages differ by, so 3.2 against 3.4 is -0.2. */
  const figure = (row: ComparisonRow) =>
    row.meanBp === undefined || centreBp === null
      ? signedOutOf5(row.valueBp)
      : signed(gapOutOf5(row.meanBp, centreBp));
  const reach = Math.max(
    500,
    ...rows.flatMap((row) =>
      [row.valueBp, row.lowBp, row.highBp]
        .filter((v): v is number => typeof v === "number")
        .map(Math.abs),
    ),
  );
  const at = (bp: number) => 50 + (clamp(bp, -reach, reach) / reach) * 50;
  const averaged = rows.some((row) => row.meanBp !== undefined);
  const spread = rows.some((row) => row.spreadBp !== undefined);

  return (
    <TableWrap caption={caption}>
      <THead>
        <TH>{what}</TH>
        <TH align="right" className="hidden sm:table-cell">
          {counted}
        </TH>
        {averaged && (
          <TH align="right" className="hidden sm:table-cell">
            Average
          </TH>
        )}
        {spread && (
          <TH align="right" className="hidden lg:table-cell">
            Spread
          </TH>
        )}
        <TH align="right" className="w-1/2">
          {centre}
        </TH>
      </THead>
      <TBody>
        {rows.map((row) => {
          const value = at(row.valueBp);
          return (
            <TR key={row.label}>
              <TDPrimary
                title={row.label}
                subtitle={
                  <>
                    <span className="sm:hidden">
                      {row.count} {counted.toLowerCase()}
                      {row.meanBp !== undefined && `, ${outOf5(row.meanBp)}`}
                    </span>
                    {row.note && (
                      <span className="max-sm:block">{row.note}</span>
                    )}
                  </>
                }
              />
              <TD align="right" className="tabular hidden sm:table-cell">
                {row.count}
              </TD>
              {averaged && (
                <TD align="right" className="tabular hidden sm:table-cell">
                  {row.meanBp === undefined ? null : outOf5(row.meanBp)}
                </TD>
              )}
              {spread && (
                <TD align="right" className="tabular hidden lg:table-cell">
                  {row.spreadBp == null ? null : sizeOutOf5(row.spreadBp)}
                </TD>
              )}
              <TD align="right">
                <span className="flex items-center justify-end gap-4">
                  <span
                    aria-hidden="true"
                    className="relative block h-5 min-w-16 max-w-80 flex-1"
                  >
                    <span className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
                    {typeof row.lowBp === "number" &&
                      typeof row.highBp === "number" && (
                        <span
                          className="absolute top-1/2 h-px -translate-y-1/2 bg-line-strong"
                          style={{
                            left: `${String(at(row.lowBp))}%`,
                            width: `${String(at(row.highBp) - at(row.lowBp))}%`,
                          }}
                        />
                      )}
                    <span
                      className={cn(
                        "absolute top-1/2 h-2 -translate-y-1/2 rounded-full",
                        row.flagged ? "bg-warning" : "bg-line-strong",
                      )}
                      style={{
                        left: `${String(Math.min(50, value))}%`,
                        width: `${String(Math.max(Math.abs(value - 50), 0.6))}%`,
                      }}
                    />
                  </span>
                  <span
                    className={cn(
                      "tabular w-10 shrink-0",
                      row.flagged ? "font-semibold text-ink" : "text-muted",
                    )}
                  >
                    {figure(row)}
                  </span>
                </span>
              </TD>
            </TR>
          );
        })}
      </TBody>
    </TableWrap>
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
  onOpen?: (() => void) | undefined;
};

/** A gap this wide, or wider, is worth a look. The API's own figure: 0.4 of a score. */
export const DUMBBELL_GAP_BP = 1000;

/**
 * One row per area: a dot for what the manager gave, a ring for what the
 * evidence says, and the stretch between them in colour when it is wide enough
 * to look at. A row with no evidence shows the dot alone and says so.
 */
export function DumbbellRows({
  rows,
  caption,
}: {
  rows: DumbbellRow[];
  caption: string;
}) {
  return (
    <div className="text-body-sm">
      <p className="sr-only">{caption}</p>
      <div className="flex gap-5 pb-2 text-muted">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-ink" />
          Manager
        </span>
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full border-2 border-accent-text bg-surface"
          />
          Evidence
        </span>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {rows.map((row) => {
          const both = row.managerBp !== null && row.evidenceBp !== null;
          const wide =
            both &&
            Math.abs((row.managerBp ?? 0) - (row.evidenceBp ?? 0)) >=
              DUMBBELL_GAP_BP;
          const manager = row.managerBp === null ? null : row.managerBp / 100;
          const evidence =
            row.evidenceBp === null ? null : row.evidenceBp / 100;
          const source =
            row.evidenceBp === null
              ? "No evidence to compare"
              : `${row.evidenceLabel ?? "Evidence"} ${outOf5(row.evidenceBp)}${both ? "" : ", no manager score"}`;
          const body = (
            <>
              <span className="min-w-0">
                <span
                  className={cn(
                    "block truncate text-ink",
                    wide && "font-semibold",
                  )}
                >
                  {row.label}
                </span>
                <span className="block truncate text-muted">{source}</span>
              </span>
              <span aria-hidden="true" className="relative block h-6">
                <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-sunken" />
                {wide && manager !== null && evidence !== null && (
                  <span
                    data-testid="dumbbell-gap"
                    className="absolute top-1/2 h-1 -translate-y-1/2 bg-warning"
                    style={{
                      left: `${String(Math.min(manager, evidence))}%`,
                      width: `${String(Math.abs(manager - evidence))}%`,
                    }}
                  />
                )}
                {evidence !== null && (
                  <span
                    data-testid="dumbbell-evidence"
                    className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent-text bg-surface"
                    style={{ left: `${String(clamp(evidence, 0, 100))}%` }}
                  />
                )}
                {manager !== null && (
                  <span
                    data-testid="dumbbell-manager"
                    className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink"
                    style={{ left: `${String(clamp(manager, 0, 100))}%` }}
                  />
                )}
              </span>
              <span className="tabular text-right font-semibold text-ink">
                {row.managerBp === null ? "" : outOf5(row.managerBp)}
                {both &&
                  gapOutOf5(row.managerBp ?? 0, row.evidenceBp ?? 0) !== 0 && (
                    <span className="block font-normal text-muted">
                      {signed(
                        gapOutOf5(row.managerBp ?? 0, row.evidenceBp ?? 0),
                      )}
                    </span>
                  )}
              </span>
            </>
          );
          const grid =
            "grid w-full grid-cols-[minmax(6rem,36%)_1fr_2.75rem] items-center gap-x-4 py-3 text-left";
          return (
            <li key={row.id}>
              {row.onOpen && both ? (
                <button
                  type="button"
                  onClick={row.onOpen}
                  className={cn(grid, "hover:bg-canvas")}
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
