"use client";

import { BarChart, Modal, SkeletonText } from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import type { ApiSurvey } from "@/lib/api/surveys";
import { useSurveyResults } from "@/lib/store/surveys";

/**
 * What came back.
 *
 * ## The withheld state is the feature, not an error
 *
 * Below the threshold the API returns `suppressed: true` and a sentence saying
 * how many more answers are needed. That renders as an ordinary, calm callout —
 * never as a failure, never as an empty chart. Three answers on a nine-person
 * team can be worked out by subtraction, and holding them back is the product
 * doing its job; showing a spinner or a red box would read as something being
 * broken.
 *
 * **Nothing partial is shown below the line**, and that is on the API's side
 * rather than this one's: no per-question counts, no average with a caveat. A
 * report that shows some of the answer is a report somebody completes by
 * subtraction.
 */
export function ResultsPanel({
  survey,
  onClose,
}: {
  survey: ApiSurvey;
  onClose: () => void;
}) {
  const { results, loading, error, reload } = useSurveyResults(survey.id);

  return (
    <Modal
      open
      onClose={onClose}
      title={survey.title}
      description={
        survey.anonymous
          ? "Anonymous: nobody's name is stored with an answer."
          : "Answers have names on them."
      }
    >
      {error ? (
        <LoadFailure subject="the results" error={error} onRetry={reload} />
      ) : loading || !results ? (
        <SkeletonText lines={6} />
      ) : results.suppressed ? (
        <div>
          <p className="font-medium text-ink">Not enough answers yet</p>
          {/* The API's own sentence, verbatim. It carries the count and the
              shortfall; re-deriving either here is how two screens come to
              disagree about the same number. */}
          <p className="mt-1 text-body-sm text-body">{results.reason}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-10">
          <p className="tabular text-body-sm text-muted">
            {results.responded} {results.responded === 1 ? "person" : "people"}{" "}
            answered
          </p>

          {results.questions.map((question) => (
            <section key={question.id} className="flex flex-col gap-3">
              {/* The count is per question, not per response: an optional one
                  can be skipped, and an average over people who said nothing
                  is the absent-is-not-zero rule wearing a chart. */}
              <h4 className="flex flex-wrap items-baseline justify-between gap-x-4 text-body-sm font-semibold text-ink">
                {question.prompt}
                {question.answered < results.responded && (
                  <span className="font-normal text-muted">
                    {question.answered === 0
                      ? "Nobody answered"
                      : `${String(question.answered)} answered`}
                  </span>
                )}
              </h4>

              {/* Left out, never 0. A 0 on a 1-to-5 scale is not a rating
                  anybody gave. */}
              {question.kind === "SCALE" && question.average !== null && (
                <p className="text-ink">
                  <span className="tabular text-h3">{question.average}</span>
                  <span className="text-body-sm text-muted">
                    {" "}
                    out of {question.scaleMax ?? 5}
                  </span>
                </p>
              )}

              {question.tally && (
                <BarChart
                  caption={question.prompt}
                  points={Object.entries(question.tally).map(
                    ([label, value]) => ({ label, value }),
                  )}
                />
              )}

              {question.text && question.text.length > 0 && (
                <div>
                  {/* Said once, above the answers it applies to: on an
                      anonymous survey this is the one thing that can still
                      identify somebody. */}
                  {results.anonymous && (
                    <p className="pb-2 text-body-sm text-muted">
                      What people write can give them away. Keep it private.
                    </p>
                  )}
                  <ul className="divide-y divide-line border-y border-line">
                    {question.text.map((line, index) => (
                      <li
                        key={`${question.id}-${index}`}
                        className="py-3 text-body-sm whitespace-pre-wrap text-body"
                      >
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </Modal>
  );
}
