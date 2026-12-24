"use client";

import { DescriptionList, Spinner } from "@/components/ui";
import { AppraisalHeading } from "@/components/performance/appraisal-heading";
import { weightLabel, type ApiCycle } from "@/lib/api/performance";
import { groupByAppraisal } from "@/lib/performance/appraisal-groups";
import { partsShown, periodWeightsLine } from "@/lib/performance/score-wording";
import { useRatingScale, useScoringWeights } from "@/lib/store/performance";

/**
 * What a score is made of, read-only: the parts, their shares and the scale.
 * Everybody who is scored can read it; only somebody who can change it is
 * offered the way to.
 */
export function ScoringSettingsBody({
  period,
}: {
  /** The period this screen is about: its weights are how a score is made now. */
  period: ApiCycle | undefined;
}) {
  const { weights, loading: weightsLoading } = useScoringWeights();
  const { scale, loading: scaleLoading } = useRatingScale();
  /* The period's own weights when the server sent them, and the company's as they
     are today when it did not. A score is made from the period's, so listing the
     company's current set over it described a mark nobody was given (F44). */
  const shown = partsShown(weights, period?.weights);
  const basis = periodWeightsLine(period?.weights?.basis);
  /* Under the server's three appraisals where it sends them, in its order and
     with its figure; flat where it does not. The groups are the period's when
     the parts are, the company's otherwise. */
  const sections = groupByAppraisal(shown.parts, {
    componentOf: (part) => part.component,
    groups:
      shown.from === "period"
        ? period?.weights?.appraisals
        : weights?.appraisals,
  });

  return (
    <div className="flex flex-col gap-4">
      {weightsLoading || scaleLoading || !weights ? (
        <span className="flex items-center gap-2 text-body-sm text-muted">
          <Spinner size="sm" />
          Loading
        </span>
      ) : (
        <>
          {sections ? (
            sections.map((section) => {
              const headingId = `score-appraisal-${section.appraisal.toLowerCase()}`;
              return (
                <div
                  key={section.appraisal}
                  role="group"
                  aria-labelledby={headingId}
                  className="flex flex-col gap-2"
                >
                  <AppraisalHeading
                    id={headingId}
                    label={section.label}
                    figure={weightLabel(section.shareBp)}
                    level={4}
                  />
                  <DescriptionList
                    layout="rows"
                    items={section.items.map((part) => ({
                      term: part.label,
                      value: weightLabel(part.shareBp),
                    }))}
                  />
                </div>
              );
            })
          ) : (
            <DescriptionList
              layout="rows"
              items={shown.parts.map((part) => ({
                term: part.label,
                value: weightLabel(part.shareBp),
              }))}
            />
          )}
          <p className="text-meta text-muted">
            {shown.from === "period" && period
              ? `${period.name}${basis ? `. ${basis}` : "."}`
              : "Your company's weights as they are today."}
          </p>
          <p className="text-body-sm text-muted">
            {scale.levels
              .map((level) => `${level.level} ${level.label}`)
              .join(" · ")}
          </p>
        </>
      )}
    </div>
  );
}
