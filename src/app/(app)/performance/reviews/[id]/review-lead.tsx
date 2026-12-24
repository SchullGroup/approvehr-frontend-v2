import { AttentionMark } from "@/components/ui";
import { LedgerHead } from "@/components/ui/ledger";
import type { ApiReviewDetail } from "@/lib/api/performance";
import {
  appraiserStripLine,
  scoreHeadline,
} from "@/lib/performance/score-wording";

/**
 * What the appraisal came to: the score in the company's words with its figure
 * out of 5, what the person said when they acknowledged it, and what HR
 * recommended as it was made final.
 *
 * Nothing at all where there is none of it yet, so a form being written opens on
 * its one button and not on an empty score.
 *
 * HR's recommendation travels with the score, and the person reads it with their
 * score, so it is here and not behind a tab only HR can open.
 */
export function ReviewLead({
  review,
  isSubject,
  headline,
  label,
}: {
  review: ApiReviewDetail;
  isSubject: boolean;
  /** "Exceeds Expectations · 3.5", or null while there is none to read. */
  headline: string | null;
  label: string;
}) {
  const about = review.appraiser
    ? [
        review.appraiser.note,
        appraiserStripLine({
          appraiser: review.appraiser,
          mine: review.mine,
          asksMark: review.overallMark === true,
        }),
      ]
    : [];
  const recommendation =
    review.kind === "MANAGER" ? review.hrRecommendation : null;
  const first = review.subjectName.split(" ")[0] ?? review.subjectName;
  if (!headline && !review.employeeComment && !recommendation) return null;

  return (
    <div className="flex flex-col gap-6">
      {headline && (
        <LedgerHead
          title={label}
          figure={
            <p className="tabular text-h2 font-semibold text-ink">
              {scoreHeadline(headline)}
              <AttentionMark
                text={about}
                label="About this appraiser"
                className="ml-2"
              />
            </p>
          }
        />
      )}
      {review.employeeComment && (
        <Said
          by={
            review.disputed
              ? isSubject
                ? "Why you disputed it"
                : `Why ${first} disputed it`
              : isSubject
                ? "Your comment"
                : `${first}'s comment`
          }
          words={review.employeeComment}
        />
      )}
      {recommendation && (
        <Said by="HR's recommendation" words={recommendation} />
      )}
    </div>
  );
}

function Said({ by, words }: { by: string; words: string }) {
  return (
    <section aria-label={by} className="max-w-prose">
      <p className="text-meta font-medium text-muted">{by}</p>
      <p className="mt-1 text-body-md leading-relaxed whitespace-pre-line text-ink">
        {words}
      </p>
    </section>
  );
}
