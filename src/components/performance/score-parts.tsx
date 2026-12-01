"use client";

import { AttentionMark } from "@/components/ui";
import { Disclosure } from "@/components/ui/disclosure";
import { ProgressMeter } from "@/components/ui/progress";
import { AppraisalHeading } from "@/components/performance/appraisal-heading";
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
import { useProjectsGate } from "@/lib/store/project-session";
import { cn } from "@/lib/cn";

/**
 * What a score is made of: one list, drawn the same on the record of an
 * appraisal and in the history drawer.
 *
 * Each part is its name, one thin bar, the score in the words the headline uses
 * (out of 5, not a percentage, so there is one unit on the screen) and its
 * weight, small. That is all the list says. Every sentence that used to sit
 * under a part, above the list or in a reveal below it (a part left out, a
 * weight set at something else, why a part has nothing) is one tooltip beside
 * it.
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
        label: part.label,
        scoreBp: part.scoreBp,
        effectiveWeightBp: part.effectiveWeightBp,
      });
      const note = setAtNote(part);
      if (note) setAt.push(`${part.label}: ${note}`);
    } else if (part.weightBp > 0 && part.excludedNote) {
      /* The API's own words for why it counted for nobody. A part weighted at
         nothing never held a weight, so there is nothing to explain. */
      reasons.push(`${part.label}: ${part.excludedNote}`);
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
        label: part.label,
        scoreBp: part.scoreBp,
        effectiveWeightBp: part.effectiveWeightBp,
      });
      const note = setAtNote(part);
      if (note) setAt.push(`${part.label}: ${note}`);
    } else if (part.weightBp > 0 && part.excludedNote) {
      reasons.push(`${part.label}: ${part.excludedNote}`);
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

export function ScoreParts({
  components,
  sectionParts,
  appraisals,
  notes,
  total,
  className,
}: {
  components: readonly ApiComponentScore[];
  /** The sections that read as none of the old parts, from the same score. Absent draws none. */
  sectionParts?: readonly ApiSectionPartScore[] | undefined;
  /**
   * The three appraisals the server read the score as, with the share of the
   * score each carried. With them the parts are listed under Results, Manager
   * appraisal and Self appraisal, in the server's order; without them, or when
   * any part is not placed under one, the list is flat as it always was.
   */
  appraisals?: readonly ApiAppraisalGroup[] | undefined;
  /** Other sentences about this score (frozen weights, what was not counted), for the one tooltip. */
  notes?: readonly (string | null | false)[];
  /**
   * The score the parts add up to, as the first row of the list, for a place
   * with no headline above it saying so. The record of an appraisal passes it
   * before there is a rating of record; once there is, the headline is the same
   * figure and this is left out.
   */
  total?: { scoreBp: number; words: string };
  className?: string;
}) {
  const projects = useProjectsGate();
  const { rows, lines } = scorePartsOf(components, {
    projects: projects.enabled,
    ...(notes ? { notes } : {}),
    sectionParts,
  });
  if (rows.length === 0) return null;

  const row = (part: ScorePartRow) => (
    <li key={part.key}>
      <ProgressMeter
        size="sm"
        label={part.label}
        /* The bar is the score's place on the 1.0 to 5.0 scale: 0 basis
           points is 1.0 and 10000 is 5.0, which is this fraction. */
        value={part.scoreBp}
        max={10000}
        valueLabel={
          <>
            <span className="text-ink">{partScoreWords(part.scoreBp)}</span>
            <span className="ml-2 text-meta text-faint">
              {weightLabel(part.effectiveWeightBp)} weight
            </span>
          </>
        }
      />
    </li>
  );
  /* Under the three appraisals only where the server placed every part, so
     nothing is guessed. An appraisal nothing counted for is still named, and
     says so, rather than disappearing as if it had never been one. */
  const sections = groupByAppraisal(rows, {
    componentOf: (part) => part.component,
    appraisalOf: (part) => part.appraisal,
    groups: appraisals ?? null,
  });
  const byAppraisal = new Map(
    (sections ?? []).map((section) => [section.appraisal, section]),
  );

  return (
    <div className={cn("flex items-start gap-3", className)}>
      <ul className="flex min-w-0 flex-1 flex-col gap-4">
        {total && (
          <li className="border-b border-line pb-4">
            <ProgressMeter
              size="sm"
              label="Score"
              value={total.scoreBp}
              max={10000}
              valueLabel={
                <span className="font-semibold text-ink">{total.words}</span>
              }
            />
          </li>
        )}
        {sections && appraisals
          ? appraisals.map((group) => {
              const section = byAppraisal.get(group.appraisal);
              const id = `score-appraisal-${group.appraisal.toLowerCase()}`;
              const figure = section
                ? `${weightLabel(group.subtotalBp)} of the score`
                : "Not counted";
              /* An appraisal nothing counted for has nothing inside it to fold,
                 so it is a plain heading and says so. */
              if (!section) {
                return (
                  <li key={group.appraisal} aria-labelledby={id}>
                    <AppraisalHeading
                      id={id}
                      label={group.label}
                      figure={figure}
                    />
                  </li>
                );
              }
              /* Open to begin with, as the list always was: folding one is the
                 reader's choice and is not kept. */
              return (
                <li key={group.appraisal}>
                  <Disclosure
                    dense
                    defaultOpen
                    title={group.label}
                    meta={
                      <span className="tabular text-body-sm font-normal text-muted">
                        {figure}
                      </span>
                    }
                  >
                    <ul className="flex flex-col gap-4">
                      {section.items.map(row)}
                    </ul>
                  </Disclosure>
                </li>
              );
            })
          : rows.map(row)}
      </ul>
      <AttentionMark tone="info" text={lines} label="About this score" />
    </div>
  );
}
