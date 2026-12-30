"use client";

import {
  AttentionMark,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { LEDGER_TABLE } from "@/components/ui/ledger";
import { ShareBar } from "./share-bar";
import {
  outOf5FromBp,
  outOf5Label,
  visibleComponents,
  weightLabel,
  type ApiAppraisalGroup,
  type ApiComponentScore,
  type ApiSectionPartScore,
  type AppraisalKey,
  type ScoreComponent,
} from "@/lib/api/performance";
import { groupByAppraisal } from "@/lib/performance/appraisal-groups";
import {
  leftOutLabels,
  leftOutNote,
  setAtNote,
} from "@/lib/performance/score-wording";
import { appraisalWords } from "@/lib/performance/stage-words";
import { useProjectsGate } from "@/lib/store/project-session";

/**
 * What a score is made of: one table, drawn the same on the record of an
 * appraisal, on a person's page in a period and in the history drawer.
 *
 * Each part is its name, one thin bar, the score in the unit the headline uses
 * (out of 5, not a percentage, so there is one unit on the screen) and its
 * share. That is all the table says. Every other sentence (a part left out, a
 * weight set at something else, why a part has nothing) is one tooltip on the
 * Share heading. The total is not a row: it leads the page.
 *
 * ## A part with nothing recorded is not in the list
 *
 * It was a row reading "Nothing recorded" beside a badge reading "not counted".
 * A part that gave up its weight is named in the tooltip with the API's own
 * reason, which is different every time, and it never appears as a bar at
 * nothing: an empty bar reads as a mark somebody was given.
 *
 * A score with no part that has anything recorded draws nothing at all.
 *
 * ## A section listed by its own name
 *
 * The parts are the old seven. A section filed under none of them (every section a
 * company makes, now that nothing files a section under a part) has no part to be
 * listed as, so the API lists it by its own name (`sectionParts`) and it is a row
 * here like any other, under the appraisal the API says it sits under. Without it
 * the rows under Manager appraisal added up to less than its heading said, or to
 * nothing. An API that sends none draws none: absent is not "no such sections".
 *
 * ## Where the figures come from
 *
 * Every figure is the API's. This changes a part's score from basis points to
 * the 1.0 to 5.0 scale (`outOf5FromBp`, the API's own conversion) and reads the
 * weight it actually carried; it works out nothing and bands nothing, which is
 * why there is no word beside a part's figure: the thresholds for those live
 * once, in the API.
 */

export type ScorePartRow = {
  /** What tells one row from another: the part, or the section for one listed by its own name. */
  key: string;
  /** The old part it is. Absent for a section listed by its own name. */
  component?: ScoreComponent;
  /** The appraisal the server placed the part under. Absent from an older API. */
  appraisal?: AppraisalKey;
  label: string;
  /** 0 to 10000. Never null: a part with nothing recorded has no row. */
  scoreBp: number;
  /** The weight it actually carried, after left-out parts were dropped. */
  effectiveWeightBp: number;
};

/**
 * The rows the list draws and the lines its tooltip says, as data.
 *
 * Pure, so that "which parts are in the list" and "what the tooltip says" are
 * decisions about two arrays rather than things to find by reading JSX.
 */
export function scorePartsOf(
  components: readonly ApiComponentScore[],
  options: {
    projects: boolean;
    notes?: readonly (string | null | false)[];
    /** The sections that read as none of the old parts, from the same score. */
    sectionParts?: readonly ApiSectionPartScore[] | undefined;
  },
): { rows: ScorePartRow[]; lines: string[] } {
  const visible = visibleComponents([...components], {
    projects: options.projects,
  });

  const rows: ScorePartRow[] = [];
  const reasons: string[] = [];
  const setAt: string[] = [];
  for (const part of visible) {
    if (part.included && part.scoreBp !== null) {
      rows.push({
        key: part.component,
        component: part.component,
        ...(part.appraisal ? { appraisal: part.appraisal } : {}),
        label: appraisalWords(part.label),
        scoreBp: part.scoreBp,
        effectiveWeightBp: part.effectiveWeightBp,
      });
      const note = setAtNote(part);
      if (note) setAt.push(`${part.label}: ${note}`);
    } else if (part.weightBp > 0 && part.excludedNote) {
      /* The API's own words for why it counted for nobody. A part weighted at
         nothing never held a weight, so there is nothing to explain. */
      reasons.push(appraisalWords(`${part.label}: ${part.excludedNote}`));
    }
  }

  /* After the old parts, in the API's order, and held to the same two rules: a row only for one that
     counted and has a figure, and the API's reason for one that held a weight and did not count. */
  const sectionParts = options.sectionParts ?? [];
  for (const part of sectionParts) {
    if (part.included && part.scoreBp !== null) {
      rows.push({
        key: `section:${part.sectionId}`,
        appraisal: part.appraisal,
        label: appraisalWords(part.label),
        scoreBp: part.scoreBp,
        effectiveWeightBp: part.effectiveWeightBp,
      });
      const note = setAtNote(part);
      if (note) setAt.push(`${part.label}: ${note}`);
    } else if (part.weightBp > 0 && part.excludedNote) {
      reasons.push(appraisalWords(`${part.label}: ${part.excludedNote}`));
    }
  }

  const lines = [
    leftOutNote(leftOutLabels([...components, ...sectionParts])),
    ...reasons,
    ...setAt,
    ...(options.notes ?? []),
  ].filter((line): line is string => typeof line === "string" && line !== "");

  return { rows, lines };
}

/** A part's score the way the headline says one: "3.6 out of 5". */
export const partScoreWords = (scoreBp: number): string =>
  `${outOf5Label(outOf5FromBp(scoreBp))} out of 5`;

/**
 * The weights as whole percentages that add up to what they add up to.
 *
 * A part that gives up its weight leaves the others with shares like 52.94%,
 * which nobody chose and nobody can read. Those are rounded to whole numbers,
 * the largest remainders first, so the column still adds up to 100. Weights a
 * company typed are shown as they typed them.
 */
export function shareLabels(weightsBp: readonly number[]): string[] {
  if (weightsBp.every((bp) => bp % 50 === 0)) return weightsBp.map(weightLabel);
  const total = Math.round(weightsBp.reduce((sum, bp) => sum + bp, 0) / 100);
  const whole = weightsBp.map((bp) => Math.floor(bp / 100));
  const short = total - whole.reduce((sum, share) => sum + share, 0);
  const next = weightsBp
    .map((bp, at) => ({ at, rest: bp % 100 }))
    .sort((a, b) => b.rest - a.rest)
    .slice(0, Math.max(0, short));
  for (const { at } of next) whole[at] = (whole[at] ?? 0) + 1;
  return whole.map((share) => `${String(share)}%`);
}

/** What the parts of one appraisal carried together: the shares beside them, added up. */
const groupShare = (subtotalBp: number, shares: readonly string[]): string =>
  subtotalBp % 50 === 0
    ? weightLabel(subtotalBp)
    : `${String(shares.reduce((sum, share) => sum + parseFloat(share), 0))}%`;

export function ScoreParts({
  components,
  sectionParts,
  appraisals,
  notes,
}: {
  components: readonly ApiComponentScore[];
  /** The company's own sections that no part carries. Absent draws none. */
  sectionParts?: readonly ApiSectionPartScore[] | undefined;
  /**
   * The three appraisals and the share each carried, from the server. With them
   * the parts are listed under the one the server placed them in; without them,
   * or with any part it did not place, the list is flat.
   */
  appraisals?: readonly ApiAppraisalGroup[] | undefined;
  /** More lines for the tooltip. */
  notes?: readonly (string | null | false)[];
}) {
  const projects = useProjectsGate();
  const { rows, lines } = scorePartsOf(components, {
    projects: projects.enabled,
    ...(notes ? { notes } : {}),
    sectionParts,
  });
  if (rows.length === 0) return null;

  const shares = new Map(
    shareLabels(rows.map((part) => part.effectiveWeightBp)).map(
      (share, at) => [rows[at]?.key, share] as const,
    ),
  );
  const row = (part: ScorePartRow) => (
    <TR key={part.key}>
      <TDPrimary title={part.label} />
      <TD className="hidden w-2/5 sm:table-cell">
        <ShareBar bp={part.scoreBp} />
      </TD>
      <TD align="right" className="tabular text-ink">
        {outOf5Label(outOf5FromBp(part.scoreBp))}
      </TD>
      <TD align="right" className="tabular text-muted">
        {shares.get(part.key)}
      </TD>
    </TR>
  );

  const sections = groupByAppraisal(rows, {
    componentOf: (part) => part.component,
    appraisalOf: (part) => part.appraisal,
    groups: appraisals ?? null,
  });
  const byAppraisal = new Map(
    (sections ?? []).map((section) => [section.appraisal, section]),
  );

  return (
    <TableWrap caption="What the score is made of" className={LEDGER_TABLE}>
      <THead>
        <TH>Part</TH>
        <TH className="hidden sm:table-cell">
          <span className="sr-only">Score as a bar</span>
        </TH>
        <TH align="right">Out of 5</TH>
        <TH align="right">
          <span className="inline-flex items-center gap-1.5">
            Share
            <AttentionMark text={lines} label="About this score" />
          </span>
        </TH>
      </THead>
      {sections && appraisals ? (
        appraisals.map((group) => {
          const items = byAppraisal.get(group.appraisal)?.items ?? [];
          return (
            <TBody key={group.appraisal}>
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={2}
                  className="pt-5 pb-2 text-left text-body-sm font-semibold text-ink"
                >
                  {appraisalWords(group.label)}
                </th>
                <td className="hidden sm:table-cell" />
                <td className="tabular pt-5 pb-2 text-right text-body-sm whitespace-nowrap text-muted">
                  {items.length === 0
                    ? "Not counted"
                    : items.length > 1
                      ? groupShare(
                          group.subtotalBp,
                          items.map((part) => shares.get(part.key) ?? "0"),
                        )
                      : null}
                </td>
              </tr>
              {items.map(row)}
            </TBody>
          );
        })
      ) : (
        <TBody>{rows.map(row)}</TBody>
      )}
    </TableWrap>
  );
}
