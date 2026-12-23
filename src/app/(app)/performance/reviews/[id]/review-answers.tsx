"use client";

import type { ReactNode } from "react";
import { Spinner } from "@/components/ui";
import {
  dayOf,
  showsOverallMark,
  type ApiFormQuestion,
  type ApiReviewDetail,
} from "@/lib/api/performance";
import { pinsOf } from "@/lib/api/work-pins";
import { FormHeadings } from "@/components/performance/form-headings";
import { questionLabel } from "@/lib/performance/section-answer";
import { inGroupOrder, withHeadings } from "@/lib/performance/form-groups";
import {
  MANAGER_REVIEW_LABEL,
  SELF_REVIEW_LABEL,
  closingNoteLabel,
  comparisonRows,
} from "@/lib/performance/review-comparison";
import { ReadAnswerBody, draftFrom } from "../../review-parts";

/**
 * Whether there is anything for the Answers tab to show: a question with an
 * answer to read, a closing note, or (beside a self-appraisal) the two overall
 * ratings. A form with none of it has no tab.
 */
export function hasAnswers(
  review: ApiReviewDetail,
  selfReview: ApiReviewDetail | null,
): boolean {
  const comparing = review.kind === "MANAGER" && selfReview !== null;
  if (!comparing) return review.questions.length > 0 || Boolean(review.summary);
  return (
    comparisonRows(review.questions, selfReview.questions).length > 0 ||
    showsOverallMark(review) ||
    showsOverallMark(selfReview) ||
    Boolean(review.summary) ||
    Boolean(selfReview.summary)
  );
}

/**
 * The questions and the answers of the appraisal being read, and of the person's
 * own self-appraisal beside it when there is one.
 *
 * One line for each question: what was asked on the left, what was answered on
 * the right. With the self-appraisal in there is a column for each side, so a
 * difference is something you see on one line, and the columns say who wrote
 * each and when. On a phone the two answers stack, each under its own label.
 *
 * ## When the self-appraisal is not there
 *
 * `selfReview` is null for several different reasons (it has not been sent, the
 * reader may not read it, there is no API) and none of them is "they wrote
 * nothing". So this says nothing about it and shows the one it has. While it is
 * loading it says so, in one line, and does not leave a column empty that will
 * fill.
 *
 * ## What is read from where
 *
 * Every answer is read from its own form's own question, through the one
 * `ReadAnswerBody`, so an answer is worded one way wherever it appears: the
 * company's words for a level, a pick by its label, a file as something to open
 * (with the id of the form it belongs to, since the evidence is that form's).
 *
 * ## Under the headings the company set up
 *
 * Questions are read in the order the section headings put them, with a
 * section's name where the section changes and a subsection's under it only
 * while the company uses subsections (`subsections`, which a server that has not
 * said leaves on). A subsection rated as one question is labelled by that name
 * already, so its heading is not said twice.
 */
export function ReviewAnswers({
  review,
  selfReview,
  selfLoading,
  ratingWords,
  subsections = true,
}: {
  review: ApiReviewDetail;
  selfReview: ApiReviewDetail | null;
  selfLoading: boolean;
  ratingWords: (level: number | null | undefined) => string | null;
  /** Whether a subsection's name is drawn: the company's Use subsections switch. */
  subsections?: boolean;
}) {
  const comparing = review.kind === "MANAGER" && selfReview !== null;

  if (!comparing) {
    const loadingSelf = review.kind === "MANAGER" && selfLoading;
    return (
      <div>
        {loadingSelf && (
          <p className="inline-flex items-center gap-2 pb-4 text-body-sm text-muted">
            <Spinner size="sm" />
            Loading their self-appraisal
          </p>
        )}
        <ul className="[&>li:first-child>[data-headings]]:pt-0">
          {withHeadings(inGroupOrder(review.questions, { subsections }), {
            subsections,
          }).map(({ item: question, section, subsection }) => (
            <li key={question.id}>
              <Headings
                section={section}
                subsection={subsection}
                label={questionLabel(question)}
              />
              <Line label={questionLabel(question)}>
                <ReadAnswerBody
                  question={question}
                  held={draftFrom(question)}
                  reviewId={review.id}
                  {...(review.kind === "SELF"
                    ? {
                        pins: pinsOf(question.pins),
                        pinnedBy: review.mine ? "you" : review.subjectName,
                      }
                    : {})}
                />
              </Line>
            </li>
          ))}
          {review.summary && (
            <li>
              <Line label={closingNoteLabel(review.kind)}>
                <Note text={review.summary} />
              </Line>
            </li>
          )}
        </ul>
      </div>
    );
  }

  const rows = withHeadings(
    inGroupOrder(comparisonRows(review.questions, selfReview.questions), {
      subsections,
    }),
    { subsections },
  );
  const showMark = showsOverallMark(review) || showsOverallMark(selfReview);
  const showNote = Boolean(review.summary || selfReview.summary);

  return (
    <div>
      {/* Hidden from a screen reader: each answer below says which side it is. */}
      <div
        aria-hidden="true"
        className={`hidden border-b border-line pb-3 sm:grid ${COLUMNS}`}
      >
        <span className="hidden lg:block" />
        <ColumnHead
          label={SELF_REVIEW_LABEL}
          by={review.subjectName}
          sentAt={selfReview.submittedAt}
        />
        <ColumnHead
          label={MANAGER_REVIEW_LABEL}
          by={review.authorName ?? "Not recorded"}
          sentAt={review.submittedAt}
        />
      </div>

      <ul>
        {rows.map(({ item: row, section, subsection }) => (
          <li key={row.id}>
            <Headings
              section={section}
              subsection={subsection}
              label={row.prompt}
            />
            <Pair
              label={row.wordings === null ? row.prompt : null}
              selfWording={row.wordings?.self}
              managerWording={row.wordings?.manager}
              self={
                <Answer
                  question={row.self}
                  reviewId={selfReview.id}
                  pinnedBy={selfReview.mine ? "you" : selfReview.subjectName}
                />
              }
              manager={<Answer question={row.manager} reviewId={review.id} />}
            />
          </li>
        ))}
        {showMark && (
          <li>
            <Pair
              label="Overall rating"
              self={<Mark rating={selfReview.rating} words={ratingWords} />}
              manager={<Mark rating={review.rating} words={ratingWords} />}
            />
          </li>
        )}
        {showNote && (
          <li>
            <Pair
              label={closingNoteLabel("BOTH")}
              self={<Note text={selfReview.summary} />}
              manager={<Note text={review.summary} />}
            />
          </li>
        )}
      </ul>
    </div>
  );
}

const COLUMNS =
  "gap-x-8 sm:grid-cols-2 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,1fr)]";

function Headings({
  section,
  subsection,
  label,
}: {
  section: string | null;
  subsection: string | null;
  label: string;
}) {
  const under = subsection === label ? null : subsection;
  if (section === null && under === null) return null;
  return (
    <div data-headings="" className="border-b border-line pt-7 pb-2">
      <FormHeadings
        section={section}
        subsection={under}
        sectionLevel={2}
        subsectionLevel={3}
      />
    </div>
  );
}

/** One question on the left and its one answer on the right. */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-1 border-b border-line py-3 sm:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <p className="text-body-sm text-muted">{label}</p>
      <div className="max-w-prose min-w-0">{children}</div>
    </div>
  );
}

function ColumnHead({
  label,
  by,
  sentAt,
}: {
  label: string;
  by: string;
  sentAt: string | null;
}) {
  return (
    <div>
      <p className="text-body-sm font-semibold text-ink">{label}</p>
      <p className="text-meta text-muted">
        {sentAt ? `${by}, sent ${dayOf(sentAt)}` : `${by}, not sent yet`}
      </p>
    </div>
  );
}

/**
 * One question and its two answers, side by side.
 *
 * Each answer carries its column's name: drawn above it on a phone, where the
 * heading row is not, and for a screen reader everywhere. Where the two sides
 * were asked in different words each column says its own.
 */
function Pair({
  label,
  self,
  manager,
  selfWording,
  managerWording,
}: {
  label: string | null;
  self: ReactNode;
  manager: ReactNode;
  selfWording?: string | undefined;
  managerWording?: string | undefined;
}) {
  return (
    <div className={`grid gap-y-2 border-b border-line py-3 ${COLUMNS}`}>
      {label !== null ? (
        <p className="text-body-sm text-muted sm:col-span-2 lg:col-span-1">
          {label}
        </p>
      ) : (
        <span aria-hidden="true" className="hidden lg:block" />
      )}
      <div className="min-w-0">
        <p className="text-meta text-muted sm:sr-only">{SELF_REVIEW_LABEL}</p>
        {selfWording !== undefined && (
          <p className="mb-1 text-body-sm text-muted">{selfWording}</p>
        )}
        {self}
      </div>
      <div className="min-w-0">
        <p className="text-meta text-muted sm:sr-only">
          {MANAGER_REVIEW_LABEL}
        </p>
        {managerWording !== undefined && (
          <p className="mb-1 text-body-sm text-muted">{managerWording}</p>
        )}
        {manager}
      </div>
    </div>
  );
}

/** One side's answer, or that this side was never asked it. */
function Answer({
  question,
  reviewId,
  pinnedBy,
}: {
  question: ApiFormQuestion | null;
  reviewId: string;
  /** Whose pins these are. Absent on the manager's side, which has none. */
  pinnedBy?: string;
}) {
  if (question === null) {
    return <p className="text-body-sm text-muted">Not asked</p>;
  }
  return (
    <ReadAnswerBody
      question={question}
      held={draftFrom(question)}
      reviewId={reviewId}
      {...(pinnedBy !== undefined
        ? { pins: pinsOf(question.pins), pinnedBy }
        : {})}
    />
  );
}

function Mark({
  rating,
  words,
}: {
  rating: number | null;
  words: (level: number | null | undefined) => string | null;
}) {
  const said = rating === null ? null : words(rating);
  return (
    <p
      className={
        said === null
          ? "text-body-sm text-muted"
          : "text-body-sm leading-relaxed text-ink"
      }
    >
      {said ?? "Not recorded"}
    </p>
  );
}

function Note({ text }: { text: string | null }) {
  return text ? (
    <p className="text-body-sm leading-relaxed whitespace-pre-line text-ink">
      {text}
    </p>
  ) : (
    <p className="text-body-sm text-muted">Nothing added</p>
  );
}
