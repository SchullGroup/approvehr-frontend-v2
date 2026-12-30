"use client";

import { ProgressMeter, Skeleton } from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import { RECOMMENDATION_LABEL } from "@/lib/api/recruitment";
import { useInterviewDetail } from "@/lib/store/recruitment";

/** The scorecards handed in for one interview. */
export function InterviewScorecards({ interviewId }: { interviewId: string }) {
  const { interview, loading, error, reload } = useInterviewDetail(interviewId);
  if (loading) return <Skeleton className="h-16 w-full" />;
  const cards = interview?.scorecards.filter((card) => card.submitted) ?? [];

  return (
    <div className="mt-3 flex flex-col divide-y divide-line border-t border-line">
      <LoadFailure subject="these scorecards" error={error} onRetry={reload} />
      {cards.map((card, index) => (
        <div key={card.id} className="py-4">
          <p className="text-body-sm font-semibold text-ink">
            {card.recommendation
              ? RECOMMENDATION_LABEL[card.recommendation]
              : `Scorecard ${String(index + 1)}`}
          </p>
          {card.notes && (
            <p className="mt-1 text-body-sm leading-relaxed text-body">
              {card.notes}
            </p>
          )}
          {card.ratings.length > 0 && (
            <div className="mt-3 grid gap-x-10 gap-y-2.5 sm:grid-cols-2">
              {card.ratings.map((rating) => (
                <ProgressMeter
                  key={rating.competency}
                  size="sm"
                  label={rating.competency}
                  value={rating.score}
                  max={5}
                  valueLabel={`${String(rating.score)} of 5`}
                />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
