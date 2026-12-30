"use client";

import { useRouter } from "next/navigation";
import {
  AttentionMark,
  ButtonLink,
  LoadState,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
  TextLink,
} from "@/components/ui";
import {
  LedgerSection,
  StatusLine,
  type StatusTone,
} from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { RatingParts } from "@/components/performance/rating-parts";
import { OverviewCard } from "@/components/performance/results/overview-card";
import { SnapshotCard } from "@/components/performance/results/snapshot-card";
import type { ApiError } from "@/lib/api/client";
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
  type ReviewLine,
} from "@/lib/performance/person-period";
import type { ApiSnapshot } from "@/lib/api/performance-insights";
import { selfGapWords, sinceWords } from "@/lib/performance/insights";
import { scoreHeadline } from "@/lib/performance/score-wording";
import { useRatingScale, useEmployeeScore } from "@/lib/store/performance";
import { usePersonInsights } from "@/lib/store/performance-insights";
import { usePersonReviews } from "@/lib/store/person-reviews";
import { useSession } from "@/lib/store/session";

/**
 * One person's appraisal in one period.
 *
 * ## What is on it, and what is deliberately not
 *
 * | Block | What it answers | Where it comes from |
 * |---|---|---|
 * | the score | what did it come to, how did it move, what stands out | the person's score and its snapshot (`GET /cycles/:id/insights/:employeeId`) |
 * | Summary | what was written, in a few lines | written by AI where the company switched it on, never on their own page |
 * | How the score is made up | what is that figure made of | the same read, through the shared breakdown |
 * | Appraisals | who wrote what, and has it been sent | the forms listed for this person in this period |
 * | What was written | the words, not only the marks | the same list: closing notes and the person's reply |
 *
 * Every figure is the API's: nothing here works out a score, a band or a
 * sign-off, so this page cannot disagree with the period's list or the appraisal
 * it links to. The answers themselves are not copied onto this page. They are on the
 * appraisal, one click away, because a read-only second copy of a form drifts until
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
  const { insights } = usePersonInsights(cycleId, employeeId, score !== null);
  /* Their own page has their score and their figures. The written summary is for the
     people about to talk to them. */
  const own = useSession().user?.employeeId === employeeId;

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
        title={score?.employeeName ?? "Appraisal"}
        {...(score
          ? {
              subline: (
                <>
                  <span>
                    {[score.jobTitle, score.departmentName]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                  <Standing score={score} />
                </>
              ),
            }
          : {})}
        action={
          <ButtonLink
            href={`/performance/history/${employeeId}`}
            variant="outline"
          >
            Past scores
          </ButtonLink>
        }
      />
      <PageBody>
        {detail.available ? (
          <LoadState
            loading={detail.loading}
            error={detail.error}
            subject="this appraisal"
            onRetry={detail.reload}
            skeleton="detail"
          >
            {score && (
              <div className="flex flex-col gap-10">
                <div className="flex flex-col gap-4 empty:hidden">
                  <Lead score={score} snapshot={insights?.snapshot ?? null} />
                  {!own && score.scoreBp !== null && (
                    <OverviewCard
                      cycleId={cycleId}
                      what={{ of: "PERSON", employeeId }}
                      settled={
                        score.stage === "PUBLISHED" || score.signOff.finalised
                      }
                    />
                  )}
                </div>
                <Appraisals
                  loading={forms.loading}
                  error={forms.error}
                  reviews={forms.reviews}
                  onRetry={forms.reload}
                />
                <RatingParts
                  score={score}
                  loading={false}
                  message={undefined}
                />
              </div>
            )}
          </LoadState>
        ) : (
          <p className="text-body-sm text-muted">{detail.refusal}</p>
        )}
      </PageBody>
    </>
  );
}

const SIGN_OFF_TONE: Record<string, StatusTone> = {
  Acknowledged: "good",
  Disputed: "waiting",
};

/** How far they have got: the sign-off once there is one, the period's stage until then. */
function Standing({ score }: { score: ApiEmployeeScore }) {
  const signOff = signOffStat(score.signOff);
  return (
    <>
      <StatusLine
        tone={signOff ? (SIGN_OFF_TONE[signOff.value] ?? "moving") : "moving"}
      >
        {signOff?.value ?? stageName(score.stage)}
      </StatusLine>
      {signOff?.hint && <span>{signOff.hint}</span>}
    </>
  );
}

/** The score, how it moved, what stands out, and what was changed and why. */
function Lead({
  score,
  snapshot,
}: {
  score: ApiEmployeeScore;
  snapshot: ApiSnapshot | null;
}) {
  const words = scoreWords(score);
  const objectives = objectivesLine(score.objectives);
  const agreed = score.objectives.agreed > 0;
  const moved = calibrationLine(score.calibration);
  if (words === null && !agreed && objectives.hint === null && moved === null) {
    return null;
  }
  return (
    <SnapshotCard
      title="Score"
      figure={
        <p
          className={
            words === null
              ? "text-h4 text-ink"
              : "tabular text-h2 font-semibold text-ink"
          }
        >
          {words === null ? "Not recorded" : scoreHeadline(words)}
        </p>
      }
      lines={[
        snapshot && sinceWords(snapshot.before, 1),
        [
          agreed
            ? `${objectives.value.replace(" agreed", "")} agreed ${score.objectives.agreed === 1 ? "objective" : "objectives"}`
            : null,
          objectives.hint,
        ]
          .filter(Boolean)
          .join(", "),
        snapshot && selfGapWords(snapshot.selfAndManager, "person"),
        moved,
      ]}
      snapshot={snapshot}
    />
  );
}

/**
 * Who wrote what about them, one row for each, and what each of them said in
 * words. A row opens the appraisal.
 *
 * A form with no rating draws no rating, and one not sent draws no date: a dash
 * in either place would read as a result.
 */
function Appraisals({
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
  const router = useRouter();
  const { scale } = useRatingScale();
  const ratingWords = ratingWordsFrom(scale.levels);
  const { lines, peers } = reviewLines(reviews ?? []);
  const rated = lines.some((line) => line.rating !== null);
  const written = lines.filter(
    (line) => line.note !== null || line.response !== null,
  );

  return (
    <LoadState
      loading={loading}
      error={error}
      subject="the forms written about them"
      onRetry={onRetry}
      skeleton="list"
    >
      <LedgerSection title="Appraisals">
        {lines.length === 0 && peers === null ? (
          <p className="text-body-sm text-muted">
            Nobody has written about them in this period
          </p>
        ) : (
          <TableWrap caption="Everything written about them in this period">
            <THead>
              <TH>Written by</TH>
              <TH>Sent</TH>
              {rated && (
                <TH align="right" className="hidden sm:table-cell">
                  Overall rating
                </TH>
              )}
            </THead>
            <TBody>
              {lines.map((line) => {
                const href = `/performance/reviews/${line.id}`;
                return (
                  <TR
                    key={line.id}
                    interactive
                    onClick={rowClick(() => router.push(href))}
                  >
                    <TDPrimary
                      {...(line.by
                        ? { avatar: line.by, personId: line.byId }
                        : {})}
                      title={
                        <TextLink href={href}>{line.by ?? line.form}</TextLink>
                      }
                      {...(line.by ? { subtitle: line.form } : {})}
                    />
                    <TD>
                      <StatusLine tone={LINE_TONE[line.status] ?? "moving"}>
                        {line.sentOn ?? line.status}
                      </StatusLine>
                      {line.rating !== null && (
                        <span className="mt-0.5 block text-ink sm:hidden">
                          {ratingWords(line.rating)}
                        </span>
                      )}
                    </TD>
                    {rated && (
                      <TD
                        align="right"
                        className="hidden text-ink sm:table-cell"
                      >
                        {ratingWords(line.rating)}
                      </TD>
                    )}
                  </TR>
                );
              })}
              {peers && (
                <TR>
                  <TDPrimary
                    title="Colleagues"
                    subtitle={
                      <span className="inline-flex items-center gap-1.5">
                        Not named
                        <AttentionMark
                          label="About colleagues' feedback"
                          text="It is counted here, and nobody can see who wrote what."
                        />
                      </span>
                    }
                  />
                  <TD className="tabular">{peerWords(peers)}</TD>
                  {rated && <TD className="hidden sm:table-cell">{null}</TD>}
                </TR>
              )}
            </TBody>
          </TableWrap>
        )}
      </LedgerSection>
      {written.length > 0 && <Written lines={written} />}
    </LoadState>
  );
}

const LINE_TONE: Record<string, StatusTone> = {
  "Not sent": "waiting",
  Sent: "good",
  Final: "good",
  Acknowledged: "good",
  Disputed: "waiting",
};

/** Closing notes and the person's own reply, in the words they were written in. */
function Written({ lines }: { lines: ReviewLine[] }) {
  return (
    <LedgerSection title="What was written">
      <ul className="max-w-prose divide-y divide-line border-y border-line">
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
                        ? "Why they disputed the score"
                        : "Their comment on the score",
                    text: line.response,
                  },
                ]
              : []),
          ])
          .map((item) => (
            <li key={item.key} className="flex flex-col gap-1 py-4">
              <p className="text-meta font-medium text-muted">{item.label}</p>
              <p className="text-body-md leading-relaxed whitespace-pre-line text-ink">
                {item.text}
              </p>
            </li>
          ))}
      </ul>
    </LedgerSection>
  );
}
