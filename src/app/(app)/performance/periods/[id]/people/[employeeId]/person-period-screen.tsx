"use client";

import { LineChart } from "lucide-react";
import {
  AttentionMark,
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  LoadState,
  Stat,
  TextLink,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type { ApiError } from "@/lib/api/client";
import { RatingParts } from "@/components/performance/rating-parts";
import {
  ratingWordsFrom,
  scoreWords,
  type ApiEmployeeScore,
  type ApiReview,
} from "@/lib/api/performance";
import {
  calibrationLine,
  objectivesLine,
  peerWords,
  reviewLines,
  signOffStat,
  stageName,
  type PeerSummary,
  type ReviewLine,
} from "@/lib/performance/person-period";
import { useRatingScale, useEmployeeScore } from "@/lib/store/performance";
import { usePersonReviews } from "@/lib/store/person-reviews";

/**
 * One person's appraisal in one period.
 *
 * ## What is on it, and what is deliberately not
 *
 * | Block | What it answers | Where it comes from |
 * |---|---|---|
 * | the figures | where does their appraisal stand | the person's score (`GET /cycles/:id/scores/:employeeId`) |
 * | How the score is made up | what is that figure made of | the same read, through the shared breakdown |
 * | Forms | who wrote what, and has it been sent | the forms listed for this person in this period |
 * | What was written | the words, not only the marks | the same list: closing notes and the person's reply |
 *
 * Every figure is the API's: nothing here works out a score, a band or a
 * sign-off, so this page cannot disagree with the Scores tab or the review it
 * links to. The answers themselves are not copied onto this page. They are on the
 * review, one click away, because a read-only second copy of a form drifts until
 * it shows a question the form has stopped asking.
 *
 * ## Two reads that fail apart
 *
 * The score and the forms are separate requests with separate rules (the list is
 * narrowed to what the reader may open), so a forms list that failed leaves the
 * score on screen and says so where the forms would be, instead of blanking the
 * page. Neither is ever drawn as empty while it is still loading or after it
 * failed (`LoadState`).
 *
 * ## Who may open it
 *
 * The API decides, and its own sentence is shown when it refuses. The page asks
 * no permission of its own: a manager reaching a report's page is as welcome as
 * HR, and an employee reading their own once it is final is too.
 */
export function PersonPeriodScreen({
  cycleId,
  employeeId,
}: {
  cycleId: string;
  employeeId: string;
}) {
  const detail = useEmployeeScore(cycleId, employeeId, true);
  const forms = usePersonReviews(cycleId, employeeId, true);
  const score = detail.score;

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/performance", label: "Performance" },
          {
            href: `/performance/periods/${cycleId}`,
            label: score?.cycleName ?? "Appraisal period",
          },
        ]}
        title={score?.employeeName ?? "Appraisal overview"}
        meta={
          score ? (
            <>
              <span>
                {[score.jobTitle, score.departmentName]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <Badge
                tone={score.stage === "PUBLISHED" ? "neutral" : "info"}
                size="sm"
                dot
              >
                Stage: {stageName(score.stage)}
              </Badge>
            </>
          ) : undefined
        }
        action={
          <ButtonLink
            href={`/performance/history/${employeeId}`}
            variant="secondary"
          >
            <LineChart aria-hidden="true" className="size-4" />
            Appraisal history
          </ButtonLink>
        }
      />
      <PageBody className="flex flex-col gap-6">
        {detail.available ? (
          <LoadState
            loading={detail.loading}
            error={detail.error}
            subject="this appraisal"
            onRetry={detail.reload}
            skeleton="detail"
          >
            {score && (
              <>
                <Figures score={score} forms={forms.reviews} />
                <Card>
                  <CardHeader title="How the score is made up" level={2} />
                  <CardBody className="flex flex-col gap-5">
                    {calibrationLine(score.calibration) && (
                      <p className="text-body-sm text-muted">
                        {calibrationLine(score.calibration)}
                      </p>
                    )}
                    <RatingParts
                      score={score}
                      loading={false}
                      message={undefined}
                      showTotal
                    />
                  </CardBody>
                </Card>
                <FormsCard
                  loading={forms.loading}
                  error={forms.error}
                  reviews={forms.reviews}
                  onRetry={forms.reload}
                />
              </>
            )}
          </LoadState>
        ) : (
          <Card>
            <CardBody className="text-body-sm text-muted">
              {detail.refusal}
            </CardBody>
          </Card>
        )}
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The four figures that frame the page: the score, the sign-off, who wrote the
 * forms, and where their objectives stand.
 *
 * A figure with nothing behind it says so in words ("Not recorded", "Nothing to
 * sign off yet") and is never a dash or a nought: nothing recorded is not a
 * result.
 */
function Figures({
  score,
  forms,
}: {
  score: ApiEmployeeScore;
  forms: ApiReview[] | null;
}) {
  const words = scoreWords(score);
  const signOff = signOffStat(score.signOff);
  const objectives = objectivesLine(score.objectives);
  const appraisers = appraiserNames(forms);
  /* Four figures that all say "nothing yet" say nothing: no strip until one
     of them has something behind it. */
  if (
    words === null &&
    signOff === null &&
    appraisers.length === 0 &&
    score.objectives.agreed === 0 &&
    objectives.hint === null
  ) {
    return null;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Score" value={words ?? "Not recorded"} />
      <Stat
        label="Sign-off"
        value={signOff?.value ?? "Nothing to sign off yet"}
        {...(signOff?.hint ? { hint: signOff.hint } : {})}
      />
      <Stat
        label={appraisers.length === 1 ? "Appraiser" : "Appraisers"}
        value={
          appraisers.length === 0 ? "Not known yet" : appraisers.join(", ")
        }
      />
      <Stat
        label="Objectives"
        value={objectives.value}
        {...(objectives.hint ? { hint: objectives.hint } : {})}
      />
    </div>
  );
}

/** The people who wrote a manager review, from the forms list. Empty while it is not known. */
function appraiserNames(forms: ApiReview[] | null): string[] {
  if (!forms) return [];
  return reviewLines(forms)
    .lines.filter((line) => line.kind === "MANAGER" && line.by)
    .map((line) => line.by as string);
}

/* -------------------------------------------------------------------------- */

/**
 * The forms written about this person, each with who wrote it, where it
 * stands and a way in; and under them what was written, where anyone wrote
 * anything.
 *
 * Its own `LoadState` so a failed list is said here and the score above it stays.
 */
function FormsCard({
  loading,
  error,
  reviews,
  onRetry,
}: {
  loading: boolean;
  error: ApiError | null;
  reviews: ApiReview[] | null;
  onRetry: () => void;
}) {
  const { scale } = useRatingScale();
  const ratingWords = ratingWordsFrom(scale.levels);
  const { lines, peers } = reviewLines(reviews ?? []);
  const written = lines.filter(
    (line) => line.note !== null || line.response !== null,
  );

  return (
    <Card>
      <CardHeader title="Forms" level={2} />
      <CardBody className="flex flex-col gap-6">
        <LoadState
          loading={loading}
          error={error}
          subject="the forms written about them"
          onRetry={onRetry}
          skeleton="list"
        >
          {lines.length === 0 && peers === null ? (
            <p className="text-body-sm text-muted">
              No form has been written about them in this period.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {lines.map((line) => (
                <FormRow key={line.id} line={line} ratingWords={ratingWords} />
              ))}
              {peers && <PeerRow peers={peers} />}
            </ul>
          )}
          {written.length > 0 && <Written lines={written} />}
        </LoadState>
      </CardBody>
    </Card>
  );
}

function FormRow({
  line,
  ratingWords,
}: {
  line: ReviewLine;
  ratingWords: (level: number | null | undefined) => string | null;
}) {
  const rating = ratingWords(line.rating);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
      <div className="min-w-0">
        <p className="text-body-md font-medium text-ink">{line.form}</p>
        {line.by && (
          <p className="text-body-sm text-muted">Written by {line.by}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="text-body-sm text-ink">
          {line.status}
          {line.sentOn && <span className="text-muted"> · {line.sentOn}</span>}
        </span>
        {rating && (
          <span className="flex items-center gap-1.5 text-body-sm text-muted">
            Overall rating
            <span className="font-medium text-ink">{rating}</span>
          </span>
        )}
        <TextLink
          href={`/performance/reviews/${line.id}`}
          aria-label={`Open, ${line.form.toLowerCase()}${line.by ? ` by ${line.by}` : ""}`}
          className="text-body-sm"
        >
          Open
        </TextLink>
      </div>
    </li>
  );
}

/**
 * Peer feedback as a count. The API returns no author for it, to anybody, so
 * this names nobody and has nowhere to open: the feedback reaches the person as a
 * summary nobody signs.
 */
function PeerRow({ peers }: { peers: PeerSummary }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
      <div className="min-w-0">
        <p className="text-body-md font-medium text-ink">Peer feedback</p>
        <p className="flex items-center gap-1.5 text-body-sm text-muted">
          Colleagues are not named
          <AttentionMark
            label="About peer feedback"
            text="Peer feedback is anonymous. It is counted here, and nobody can see who wrote what."
          />
        </p>
      </div>
      <span className="text-body-sm text-ink">{peerWords(peers)}</span>
    </li>
  );
}

/** What was written, in the words of whoever wrote it: closing notes and the person's reply. */
function Written({ lines }: { lines: ReviewLine[] }) {
  return (
    <section
      aria-label="What was written"
      className="flex flex-col gap-4 border-t border-line pt-5"
    >
      <h3 className="text-body-md font-semibold text-ink">What was written</h3>
      <ul className="flex flex-col gap-4">
        {lines
          .flatMap((line) => [
            ...(line.note
              ? [
                  {
                    key: `${line.id}-note`,
                    label:
                      line.kind === "MANAGER"
                        ? `${line.by ?? "The appraiser"}, recommendations`
                        : `${line.by ?? "The person"}, own note`,
                    text: line.note,
                  },
                ]
              : []),
            ...(line.response
              ? [
                  {
                    key: `${line.id}-response`,
                    label:
                      line.responseKind === "disputed"
                        ? "Their reason for disputing the rating"
                        : "Their comment on the rating",
                    text: line.response,
                  },
                ]
              : []),
          ])
          .map((item) => (
            <li key={item.key} className="flex flex-col gap-1">
              <p className="text-meta font-medium text-muted">{item.label}</p>
              <p className="border-l-2 border-line-strong pl-3 text-body-sm leading-relaxed whitespace-pre-line text-ink">
                {item.text}
              </p>
            </li>
          ))}
      </ul>
    </section>
  );
}
