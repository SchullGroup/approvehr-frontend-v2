"use client";

import { useState } from "react";
import { FileQuestion } from "lucide-react";
import {
  Button,
  ButtonLink,
  EmptyState,
  RowActions,
  Tabs,
  type RowAction,
} from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { LoadState } from "@/components/ui/load-state";
import { AskPeersDialog } from "../../periods/[id]/ask-peers";
import {
  outcomeWords,
  ratingWordsFrom,
  scoreWords,
  showsOverallMark,
  type ApiReviewDetail,
} from "@/lib/api/performance";
import { useCan } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import { useShowsSubsections } from "@/lib/store/features";
import {
  useEmployeeScore,
  useRatingScale,
  useReview,
  useReviewFlag,
  useSignOff,
  useSubjectSelfReview,
} from "@/lib/store/performance";
import { useReviewRounds } from "@/lib/store/review-rounds";
import { useProjectsGate } from "@/lib/store/project-session";
import { useWorkEvidence } from "@/lib/store/work-trackers";
import { WorkEvidence } from "@/components/performance/work-evidence";
import { WorkBehindTheMark } from "@/components/performance/kept-work";
import {
  RoundsPanel,
  SendToEmployee,
} from "@/components/performance/rounds/rounds-panel";
import {
  RatingParts,
  hasRatingParts,
} from "@/components/performance/rating-parts";
import { RecordCheck, wordFor } from "@/components/performance/record-check";
import { FinaliseDialog } from "./finalise-dialog";
import { ReviewAnswers, hasAnswers } from "./review-answers";
import { ReviewLead } from "./review-lead";
import { SignOffDialog } from "./sign-off-dialog";
import { recordLine, recordStatus, recordTitle } from "./record-words";

/**
 * One appraisal, projected by who is reading it.
 *
 * ## The projection, and why it is three lines rather than three routes
 *
 * | Reader | What is different |
 * |---|---|
 * | The person it is about | the answer they owe: acknowledge it |
 * | The person who wrote it | the form, and finalising it into the mark of record |
 * | Records permission | both of the above, read-only, plus recording a dispute if the subject does not accept it |
 *
 * Everything else — the mark, the answers, what the mark is made of — is the same
 * document for all three. The incumbent ships `self-appraisal`,
 * `manager-appraisal`, `manager-view` and `hr-view` as four routes over one
 * record; the reading is decided here, from `review.mine`, the subject id and one
 * permission, and the API refuses anything the projection would have hidden
 * anyway. A screen that only *hides* a control is a screen where the API is the
 * real gate, which is exactly the arrangement to want.
 *
 * The page does not say which reading it is. It used to open with "You are
 * reading this as the person who wrote it", which tells a reader what they did
 * not ask; what it says instead is whose appraisal this is, in the title.
 *
 * ## Tabs, not a stack of cards
 *
 * The header says whose appraisal it is, where it stands and who wrote it, with
 * one button for the one thing to do; everything else is in its menu. The score
 * leads the page (`ReviewLead`), then:
 *
 * | Tab | What it holds | Who sees it |
 * |---|---|---|
 * | Answers | the questions and what was answered, beside the self-appraisal | when there is something to read |
 * | Score | what the score is made of | whoever may read the breakdown |
 * | Work | what was finished in the period (`WorkTab`) | when there is work to read |
 * | Fairness | the score against the evidence | only who may read it (`VIEW_FAIRNESS`, not the subject, not the author) |
 * | Sent to employee, From HR | HR's requests | HR, and the author of one HR returned |
 *
 * Nothing a reader could not see before is shown to them now: each tab is the
 * same gate around the same component, and a tab with nothing in it is not drawn.
 *
 * ## The rating and the score are different figures and both can be absent
 *
 * `rating` is one person's overall mark out of five. `scoreBp` is the composite
 * over the weighted components. Neither is rendered as 0 when it is missing: "no
 * overall mark" is a form the author chose not to put a number on, and "no score"
 * is a person nothing counted for. Printing a zero for either is a claim about
 * somebody that is not true.
 *
 * ## The form is read here and answered on its own page
 *
 * This page is the record. Answering is one implementation — the full-page,
 * one-question-at-a-time form at `/performance/reviews/[id]/answer` — and this
 * links to it rather than growing a second one: a read-only copy of a form
 * drifts until it renders a question the form has stopped asking.
 */
export function ReviewScreen({ reviewId }: { reviewId: string }) {
  const { review: fresh, loading, error, reload } = useReview(reviewId);
  /* The last appraisal that loaded, shown while the next one is on its way.
     `reload` empties the answer until the new one lands, which blanked the whole
     page to a spinner — and took the dialog that had just recorded something
     with it. Only while it is loading: an answer that failed is not papered
     over with a stale one. */
  const [kept, setKept] = useState<ApiReviewDetail | null>(null);
  if (fresh && fresh !== kept) setKept(fresh);
  const review = fresh ?? (loading && kept?.id === reviewId ? kept : null);
  /* The company's own words. A record of a mark is the last place that should
     be quoting a scale the company renamed — it is the screen somebody reads
     when they are being told what they were marked. */
  const { scale } = useRatingScale();
  const ratingWords = ratingWordsFrom(scale.levels);
  /* Whether a subsection's name is a heading on the answers: the company's Use subsections switch. */
  const subsections = useShowsSubsections();
  const { actingId } = useSession();
  const canSeeCompany = useCan("EDIT_RECORDS");
  const canSeeFairness = useCan("VIEW_FAIRNESS");
  const canManageSettings = useCan("MANAGE_SETTINGS");
  const signOff = useSignOff();
  const projects = useProjectsGate();

  const [signingOff, setSigningOff] = useState(false);
  const [finalising, setFinalising] = useState(false);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  /* The tab somebody chose. Null until they do, so that what is open follows
     what there is (see `tabs`) rather than a default fixed before it is known. */
  const [chosen, setChosen] = useState<string | null>(null);

  const isSubject = review !== null && review.subjectId === actingId;

  /* What the employee said about their own period, for an appraiser writing
     theirs. Every piece of this already existed — the permission, the query and
     a typed API wrapper with no consumers — and no screen ever asked. */
  const { selfReview, loading: selfLoading } = useSubjectSelfReview(review);

  /* Only a manager review carries a rating of record, so it is the only kind
     with a composite behind it. A self-review is an input to the conversation and
     peer feedback reaches its subject as an aggregate nobody signs. */
  const score = useEmployeeScore(
    review?.cycleId ?? null,
    review?.subjectId ?? null,
    review !== null &&
      review.kind === "MANAGER" &&
      (isSubject || review.mine || canSeeCompany),
  );

  const record = useReviewFlag(
    review?.cycleId ?? null,
    review?.subjectId ?? null,
    review !== null &&
      review.kind === "MANAGER" &&
      canSeeFairness &&
      !isSubject &&
      !review.mine,
  );

  /* What HR sent to the person this appraisal is about, and what came back. Asked only of the
     readers it can be for: HR, and the author, who reads what HR forwarded to them. The server says
     which of them the caller is, and what each may see and do. */
  const rounds = useReviewRounds(
    review?.id ?? null,
    review !== null &&
      review.kind === "MANAGER" &&
      !isSubject &&
      (canManageSettings || review.mine),
  );

  /* Whether there is work to read, so that the Work tab is there only when it
     has something in it. The project boards' list is there whenever the company
     has Projects (and the kind is not peer feedback, which has none); what is
     left to ask is the connected tools' evidence, and only where the boards do
     not already settle it. */
  const boards = projects.enabled && review?.kind !== "PEER";
  const tools = useWorkEvidence(
    boards ? null : (review?.subjectId ?? null),
    review?.cycleId ? { cycleId: review.cycleId } : {},
  );
  const hasWork = boards || (tools.evidence?.tasks.length ?? 0) > 0;

  const breadcrumb = [{ href: "/performance", label: "Performance" }];

  if (!review) {
    return (
      <>
        <PageHeader breadcrumb={breadcrumb} title="Appraisal" />
        <PageBody>
          <LoadState loading={loading} error={null} subject="this appraisal">
            {/* `plain`: a sealed record and one that is not there read the same,
                in the server's own words, and neither is a fault to retry. */}
            <EmptyState
              plain
              icon={<FileQuestion aria-hidden="true" />}
              title="That appraisal is not available to you"
              description={
                error?.message ??
                "Either it does not exist or it is not yours to read."
              }
            />
          </LoadState>
        </PageBody>
      </>
    );
  }

  /* After a write: the record and its score are read again. */
  const reread = () => {
    reload();
    score.reload();
  };

  /* HR knows there is a round open, and the server will not make the rating final under it, so the
     button is not offered: a control whose only outcome is a refusal is not drawn. HR also waits for the
     rounds to be read before it is, or it would be drawn and then taken away. The manager who wrote the
     review is not told of a round, so for them it stays at once, and the refusal is neutral. */
  const roundOpenForHr =
    rounds.rounds?.reader === "HR" && rounds.rounds.openRoundId !== null;

  const mayFinalise =
    review.kind === "MANAGER" &&
    review.submitted &&
    !review.finalised &&
    (review.mine || canSeeCompany);

  /* The subject owes an acknowledgement only once the mark is theirs, and
     only once. Disputing is no longer something they do here — see
     `SignOffDialog` and `assertMayDispute` on the API, which is the actual
     gate this mirrors. */
  const owesAcknowledgement =
    isSubject && review.finalised && !review.acknowledged && !review.disputed;

  /* The author's own form, not sent. Its next step is to fill it in, and that is
     all the page says about it. */
  const filling = review.mine && !review.submitted;

  /* Whether anything on this page speaks of an overall mark. The company's
     setting says whether its forms end with one, and a mark already given is
     shown whatever the setting says now. See `showsOverallMark`. */
  const markShown = showsOverallMark(review);
  /* The one answer the person is given, once there is one (U36). */
  const outcomeLine =
    review.kind === "MANAGER" ? outcomeWords(review.outcome) : null;
  /* With their self review in, the two overall marks are one row of the
     comparison on the Answers tab, side by side. Said again here they would be
     said twice. */
  const comparing = review.kind === "MANAGER" && selfReview !== null;
  /* The person it is about reads the one answer and no other figure: the
     author's own overall mark and the breakdown are for whoever decides. */
  const readsOutcomeOnly = isSubject && outcomeLine !== null;
  const ownMark =
    markShown && !comparing && review.rating !== null && !readsOutcomeOnly
      ? ratingWords(review.rating)
      : null;
  /* Before it is final, the period's score as it stands now, for whoever decides. */
  const soFar =
    review.kind === "MANAGER" && outcomeLine === null && score.score
      ? scoreWords(score.score)
      : null;
  const headline = outcomeLine ?? soFar ?? ownMark;

  const first = review.subjectName.split(" ")[0] ?? review.subjectName;
  const started = review.questions.some((question) => question.answer !== null);
  const reader = rounds.rounds?.reader;
  const hasRounds =
    (reader === "HR" || reader === "MANAGER") &&
    (rounds.rounds?.rounds.length ?? 0) > 0;
  const answerBack = reader === "HR" && rounds.rounds?.can?.forward === true;
  const returned = reader === "MANAGER" && hasRounds && filling;

  /* A form nobody has started has nothing to read: its questions are on the
     form, one at a time. The person's own answers beside it are worth reading. */
  const readable =
    hasAnswers(review, selfReview) &&
    (review.submitted || started || comparing);
  const breakdown = review.kind === "MANAGER" && !readsOutcomeOnly;
  const breakdownFailed = score.available ? score.error?.message : undefined;

  const tabs = [
    ...(readable ? [{ id: "answers", label: "Answers" }] : []),
    ...(breakdown &&
    (hasRatingParts(score.score, projects.enabled) ||
      (review.submitted && score.loading) ||
      breakdownFailed)
      ? [{ id: "score", label: "Score" }]
      : []),
    ...(hasWork ? [{ id: "work", label: "Work" }] : []),
    ...(record.flag ? [{ id: "fairness", label: "Fairness" }] : []),
    ...(hasRounds
      ? [
          {
            id: "rounds",
            label: reader === "MANAGER" ? "From HR" : "Sent to employee",
          },
        ]
      : []),
  ];
  const active =
    chosen !== null && tabs.some((tab) => tab.id === chosen)
      ? chosen
      : tabs[0]?.id;

  const status = recordStatus(review);
  const flagged = record.flag ? FLAGGED[record.flag.status] : undefined;

  const lead = filling ? (
    <ButtonLink
      variant="accent"
      href={`/performance/reviews/${review.id}/answer`}
    >
      {started
        ? "Continue"
        : review.kind === "SELF"
          ? "Write your self-appraisal"
          : review.kind === "MANAGER"
            ? `Appraise ${first}`
            : "Give feedback"}
    </ButtonLink>
  ) : owesAcknowledgement ? (
    <Button variant="accent" onClick={() => setSigningOff(true)}>
      I have seen this
    </Button>
  ) : answerBack ? (
    active === "rounds" ? null : (
      <Button variant="accent" onClick={() => setChosen("rounds")}>
        Read {first}&apos;s response
      </Button>
    )
  ) : mayFinalise &&
    signOff.canFinalise &&
    !roundOpenForHr &&
    !(canManageSettings && rounds.loading) ? (
    <Button variant="accent" onClick={() => setFinalising(true)}>
      Make it final
    </Button>
  ) : null;

  const more: RowAction[] = [
    {
      label: "Ask colleagues",
      available:
        review.kind === "MANAGER" &&
        review.mine &&
        review.cycleStage !== "PUBLISHED" &&
        review.cycleStage !== "DRAFT",
      onSelect: () => setAsking(true),
    },
    {
      label: "Send to employee",
      available: rounds.rounds?.can?.send === true,
      onSelect: () => setSending(true),
    },
  ];
  const history = {
    label: isSubject ? "Your past scores" : "Past scores",
    href: `/performance/history/${review.subjectId}`,
  };

  const panel =
    active === "answers" ? (
      <ReviewAnswers
        review={review}
        selfReview={selfReview}
        selfLoading={selfLoading}
        ratingWords={ratingWords}
        subsections={subsections}
      />
    ) : active === "work" ? (
      <WorkTab review={review} own={isSubject} />
    ) : active === "rounds" && rounds.rounds !== null ? (
      <RoundsPanel
        rounds={rounds.rounds}
        subjectName={review.subjectName}
        ratingLabelNow={ratingWords(review.rating)}
        ratingWords={ratingWords}
        onChanged={() => {
          reread();
          rounds.reload();
        }}
      />
    ) : active === "fairness" && record.flag ? (
      <RecordCheck
        cycleId={review.cycleId}
        flag={record.flag}
        claims={record.claims}
        word={wordFor(score.score, record.flag.markBp)}
      />
    ) : active === "score" ? (
      <RatingParts
        score={score.score}
        loading={score.loading}
        message={breakdownFailed}
      />
    ) : null;

  return (
    <>
      <PageHeader
        breadcrumb={breadcrumb}
        title={recordTitle(review, isSubject)}
        subline={
          <>
            <StatusLine tone={status.tone}>{status.label}</StatusLine>
            {flagged && <StatusLine tone="waiting">{flagged}</StatusLine>}
            <span>{review.cycleName}</span>
            <span>
              {recordLine(
                /* The title already says whose self-appraisal it is. */
                review.kind === "SELF"
                  ? { ...review, authorName: null }
                  : review,
                {
                  rated: headline !== ownMark && !isSubject ? ownMark : null,
                },
              )}
            </span>
          </>
        }
        action={
          <>
            {lead}
            {more.some((one) => one.available) ? (
              <RowActions
                label="More for this appraisal"
                items={[...more, history]}
              />
            ) : (
              <ButtonLink variant="outline" href={history.href}>
                {history.label}
              </ButtonLink>
            )}
          </>
        }
      />

      <PageBody>
        <div className="flex flex-col gap-8">
          {returned && active !== "rounds" && (
            <QuietLine
              text="HR sent this back to you"
              label="Read HR's note"
              onPress={() => setChosen("rounds")}
            />
          )}
          {roundOpenForHr && !answerBack && active !== "rounds" && (
            <QuietLine
              text={`Waiting for ${first} to answer. Close the request to make the score final.`}
              label="See the request"
              onPress={() => setChosen("rounds")}
            />
          )}

          <ReviewLead
            review={review}
            isSubject={isSubject}
            headline={headline}
            label={
              review.kind !== "MANAGER"
                ? "Overall rating"
                : outcomeLine !== null
                  ? "Score"
                  : soFar !== null
                    ? "Score so far"
                    : "Overall rating"
            }
          />

          {tabs.length > 1 && active ? (
            <Tabs items={tabs} value={active} onChange={setChosen}>
              {panel}
            </Tabs>
          ) : active === "work" ? (
            <LedgerSection title={isSubject ? "Your work" : `${first}'s work`}>
              {panel}
            </LedgerSection>
          ) : (
            (panel ??
            (review.unsent && (
              <EmptyState
                plain
                title={`${first} has not sent this yet`}
                description="You can read it once they do."
              />
            )))
          )}
        </div>
      </PageBody>

      {signingOff && (
        <SignOffDialog
          reviewId={review.id}
          periodName={review.cycleName}
          onClose={() => setSigningOff(false)}
          onConfirm={async (comment) => {
            await signOff.acknowledge(review, comment);
            reread();
          }}
        />
      )}

      <FinaliseDialog
        open={finalising}
        review={review}
        /* The period's score as it stands now, for the reader who may read it:
           what the person will be told, and not this author's mark. */
        scoreNow={score.score ? scoreWords(score.score) : null}
        /* HR's alone, and the server's field says it has the column to put it
           in: an API without it would ignore what was typed. */
        canRecommend={canSeeCompany && review.hrRecommendation !== undefined}
        onClose={() => setFinalising(false)}
        onConfirm={async (recommendation) => {
          const outcome = await signOff.finalise(review.id, recommendation);
          reread();
          return { subjectNotified: outcome.subjectNotified };
        }}
      />

      {asking && (
        <AskPeersDialog
          open
          cycleId={review.cycleId}
          subjectId={review.subjectId}
          subjectName={review.subjectName}
          onClose={() => setAsking(false)}
          onAsked={() => setAsking(false)}
        />
      )}
      {rounds.rounds?.can?.send === true && (
        <SendToEmployee
          open={sending}
          onClose={() => setSending(false)}
          reviewId={review.id}
          subjectName={review.subjectName}
          ratingLabel={ratingWords(review.rating)}
          onSent={() => {
            reread();
            rounds.reload();
          }}
        />
      )}
    </>
  );
}

/** Only what somebody should look at: a score that matches says nothing. */
const FLAGGED: Partial<Record<string, string>> = {
  below: "Below the evidence",
  above: "Above the evidence",
};

/** One plain line and the one thing to press about it. */
function QuietLine({
  text,
  label,
  onPress,
}: {
  text: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-3">
      <p className="text-body-sm text-muted">{text}</p>
      <Button variant="outline" size="sm" onClick={onPress}>
        {label}
      </Button>
    </div>
  );
}

/**
 * The Work tab: the two work components, as they are.
 *
 * Connected tools' tickets, and what was finished on the project boards (the
 * kept record where the rating is final and one was kept, the live list
 * otherwise). Kept as one small block so that what they say inside can change
 * without this screen changing.
 */
function WorkTab({ review, own }: { review: ApiReviewDetail; own: boolean }) {
  return (
    <div className="flex flex-col gap-10">
      <WorkEvidence
        employeeId={review.subjectId}
        range={review.cycleId ? { cycleId: review.cycleId } : {}}
        title="Work from connected tools this period"
      />
      <WorkBehindTheMark
        reviewId={review.id}
        kind={review.kind}
        final={review.finalised}
        disputed={review.disputed}
        subjectId={review.subjectId}
        cycleId={review.cycleId}
        periodStart={review.periodStart}
        periodEnd={review.periodEnd}
        subjectName={review.subjectName}
        own={own}
      />
    </div>
  );
}
