"use client";

import { Spinner } from "@/components/ui";
import { sentenceOf } from "@/lib/api/department-weights";
import {
  scoreWords,
  weightsFromNote,
  type ApiEmployeeScore,
} from "@/lib/api/performance";
import { ScoreParts, partScoreWords } from "./score-parts";
import { SectionScores } from "./section-scores";
import { TierNotes } from "./tier-notes";

/**
 * What the score is made of, on the record: the one list (`ScoreParts`) and, in
 * its one tooltip, the sentences that used to be a paragraph above it, a note
 * under each part, a line about ratings no part uses and a reveal below.
 *
 * Absent where there is nothing to say: no card saying there is no score. A
 * refusal ("your rating is not final yet") is a state the status badge already
 * names. A read that failed is a plain muted line, since that is the one thing
 * here somebody may need to know went wrong.
 */
export function RatingParts({
  score,
  loading,
  message,
  showTotal,
}: {
  score: ApiEmployeeScore | null;
  loading: boolean;
  message: string | undefined;
  /** Before there is a rating of record, the score the parts add up to is the figure to read. */
  showTotal: boolean;
}) {
  if (loading) {
    return (
      <p className="flex items-center gap-2 text-body-sm text-muted">
        <Spinner size="sm" />
        Loading the score
      </p>
    );
  }
  if (!score) {
    return message ? (
      <p className="text-body-sm text-muted">{message}</p>
    ) : null;
  }

  return (
    <>
      <ScoreParts
        components={score.components}
        sectionParts={score.sectionParts}
        appraisals={score.appraisals}
        {...(showTotal && score.scoreBp !== null
          ? {
              total: {
                scoreBp: score.scoreBp,
                /* The headline's own words: the band and the figure where the API
                   sent a band, the figure out of 5 where it did not. */
                words: score.bandLabel
                  ? (scoreWords(score) ?? "")
                  : partScoreWords(score.scoreBp),
              },
            }
          : {})}
        notes={[
          score.weightsFrom === "period"
            ? weightsFromNote("period")
            : score.weightsFrom === "current"
              ? "Scored on the company's weights as they are today. This period never locked in its own set, so changing the company's weights would change this score, even though it has already been given."
              : null,
          score.unmappedRatings === 1
            ? "1 rating belongs to a category that no part of the score uses, so it is not in the score."
            : score.unmappedRatings > 1
              ? `${String(score.unmappedRatings)} ratings belong to categories that no part of the score uses, so they are not in the score.`
              : null,
          ...score.exceptions.map((issue) => issue.message),
        ]}
      />
      {/* Present only where this score was worked out on a department's weights that differ from the
          company's: the server's sentence, as it came, in plain words. Never a comparison of ours. */}
      {sentenceOf(score.departmentWeights?.sentence) !== null && (
        <p className="text-body-sm text-muted">
          {score.departmentWeights?.sentence}
        </p>
      )}
      {/* A closer look at the parts above, display only: absent from a server
          that does not send sections, and it moves no part of the mark. */}
      <SectionScores sections={score.sections} />
      {/* How the tiers of appraiser counted, where the period uses them: the server's sentences, drawn as
          they came. Nothing where it sent none. */}
      <TierNotes explanations={score.tiers?.explanations} />
    </>
  );
}
