"use client";

import { Skeleton } from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { sentenceOf } from "@/lib/api/department-weights";
import { weightsFromNote, type ApiEmployeeScore } from "@/lib/api/performance";
import { useProjectsGate } from "@/lib/store/project-session";
import { ScoreParts, scorePartsOf } from "./score-parts";
import { SectionScores } from "./section-scores";
import { TierNotes } from "./tier-notes";

const hasParts = (score: ApiEmployeeScore, projects: boolean) =>
  scorePartsOf(score.components, {
    projects,
    sectionParts: score.sectionParts,
  }).rows.length > 0;

/** Whether there is a breakdown to open, so nobody opens an empty tab. */
export function hasRatingParts(
  score: ApiEmployeeScore | null,
  projects: boolean,
): boolean {
  return (
    score !== null &&
    (hasParts(score, projects) ||
      [
        ...(score.sections?.manager ?? []),
        ...(score.sections?.self ?? []),
      ].some((one) => one.scoreBp !== null))
  );
}

/**
 * What the score is made of: the parts and their shares, the same score by
 * section, and how the tiers counted where a company uses them.
 *
 * Absent where there is nothing to say: nothing saying there is no score. A
 * refusal ("your rating is not final yet") is a state the status already names.
 * A read that failed is a plain muted line, since that is the one thing here
 * somebody may need to know went wrong.
 */
export function RatingParts({
  score,
  loading,
  message,
}: {
  score: ApiEmployeeScore | null;
  loading: boolean;
  message: string | undefined;
}) {
  const projects = useProjectsGate();
  if (loading) {
    return <Skeleton className="h-40 w-full" aria-label="Loading the score" />;
  }
  if (!score) {
    return message ? (
      <p className="text-body-sm text-muted">{message}</p>
    ) : null;
  }
  const counted = hasParts(score, projects.enabled);
  const weights = sentenceOf(score.departmentWeights?.sentence);

  return (
    <div className="flex flex-col gap-10">
      {counted && (
        <LedgerSection title="How the score is made up">
          <ScoreParts
            components={score.components}
            sectionParts={score.sectionParts}
            appraisals={score.appraisals}
            notes={[
              score.weightsFrom === "period"
                ? weightsFromNote("period")
                : score.weightsFrom === "current"
                  ? "Scored on the company's weights as they are today. This period never locked in its own set, so changing the company's weights changes this score."
                  : null,
              score.unmappedRatings === 1
                ? "1 rating belongs to a category that no part of the score uses, so it is not in the score."
                : score.unmappedRatings > 1
                  ? `${String(score.unmappedRatings)} ratings belong to categories that no part of the score uses, so they are not in the score.`
                  : null,
              ...score.exceptions.map((issue) => issue.message),
            ]}
          />
          {weights !== null && (
            <p className="mt-3 text-body-sm text-muted">{weights}</p>
          )}
        </LedgerSection>
      )}
      <SectionScores sections={score.sections} />
      <TierNotes explanations={score.tiers?.explanations} />
    </div>
  );
}
