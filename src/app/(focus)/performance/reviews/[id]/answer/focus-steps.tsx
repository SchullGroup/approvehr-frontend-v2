"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { StatusLine, TextLink } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { AnswerPins, type Pinning } from "@/components/performance/answer-pins";
import { PinsRead } from "@/components/performance/pins-read";
import { LanguageNote } from "@/components/performance/language-check";
import {
  SuggestButton,
  SuggestionPanel,
} from "@/components/performance/suggestions";
import type { useDevelopmentSuggestions } from "@/lib/store/ai";
import type { ApiPin } from "@/lib/api/work-pins";
import {
  ratingWordsFrom,
  type ApiFormQuestion,
  type ApiRatingScale,
  type ApiReviewDetail,
} from "@/lib/api/performance";
import {
  ReadAnswerBody,
  SelfAnswerLine,
  periodWords,
  waitingForRating,
  filled,
  type Draft,
} from "@/app/(app)/performance/review-parts";
import { AnswerComment } from "@/components/performance/answer-comment";
import { takesComment } from "@/lib/performance/answer-comments";
import { shortDate } from "@/lib/today";
import { COUNTS_LABEL } from "@/lib/performance/question-scoring";
import { FormHeadings } from "@/components/performance/form-headings";
import { headingOf, withHeadings } from "@/lib/performance/form-groups";
import {
  isSectionQuestion,
  questionLabel,
  sectionSelfAnswerWords,
} from "@/lib/performance/section-answer";
import {
  isSubsectionQuestion,
  questionKind,
  selfAnswerWords,
} from "@/lib/performance/subsection-answer";
import {
  FocusQuestion,
  PickList,
  WriteBox,
  ratingOptions,
} from "./focus-question";
import {
  answersLeft,
  answersLeftLine,
  closingNoteWords,
  markPageWords,
} from "./focus-logic";
import { SelfAnswerPanel, type SelfBeside } from "./self-beside";
import { stageWords } from "@/lib/performance/stage-words";

/**
 * What each page of the review says.
 *
 * The engine — which page you are on, what is saved, what the keys do — is
 * `focus-form.tsx`. This file is only the pages, so a change to the wording of
 * one never has to be made inside the logic that moves between them.
 */

/** The heading every page opens with. Focus lands on it unless there is a box to type in. */
function Frame({
  kicker,
  title,
  beside,
  headingId,
  focusHeading = true,
  wide = false,
  lead,
  children,
}: {
  /** Where this page is in the form, above its title. */
  kicker?: ReactNode;
  title: string;
  /** An info icon after the title, outside it so the title's name stays its own. */
  beside?: ReactNode;
  headingId: string;
  /** Off for a page that puts the cursor in a box instead. */
  focusHeading?: boolean;
  /** Use the whole column, which is wider on a form with their answers beside. */
  wide?: boolean;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);

  return (
    <section className="flex flex-col">
      {kicker && <p className="mb-3 text-body-sm text-muted">{kicker}</p>}
      <div className="flex items-center gap-2">
        <h1
          id={headingId}
          ref={heading}
          tabIndex={-1}
          className="min-w-0 text-h3 text-balance text-ink outline-none sm:text-h2"
        >
          {title}
        </h1>
        {beside}
      </div>
      {lead && <div className="mt-3 text-body-md text-muted">{lead}</div>}
      {children && (
        <div className={`mt-8 flex flex-col gap-6 ${wide ? "" : "max-w-2xl"}`}>
          {children}
        </div>
      )}
    </section>
  );
}

const HEADING = "focus-heading";

/**
 * Why the form is closed, said where somebody is about to start and again where
 * Send would be.
 *
 * The reason is the API's own sentence, shown as it comes: it names the person
 * and, when there is one, the date that would release it. While it is closed the
 * API refuses a manager's **answers** as well as the send, so nothing is rated
 * blind. The first page therefore offers the questions to read and no Start: a
 * whole form used to be filled in with nothing saved. It is plain text, not a
 * warning: nothing is wrong.
 */
export function SendClosed({
  reason,
  what = "Sending",
}: {
  reason: string;
  what?: "Answering" | "Sending";
}) {
  return (
    <p className="text-body-sm text-body">
      <span className="font-medium text-ink">{what} is not open yet.</span>{" "}
      {reason}
    </p>
  );
}

/**
 * HR sent this form back, said at the top of it and again where Send would be: one plain line, the API's
 * sentence and then what HR wrote, as written. It is the reason the form is open again, and the
 * notification that brought the person here deliberately does not carry it.
 */
export function RevisionNote({
  request,
}: {
  request: NonNullable<ApiReviewDetail["revisionRequest"]>;
}) {
  return (
    <p className="text-body-sm text-body">
      <span className="font-medium text-ink">{request.sentence}</span>{" "}
      <span className="whitespace-pre-line">{request.reason}</span>
    </p>
  );
}

/** A plain link in the middle of a page: the extra actions are links, never buttons. */
const LINK =
  "cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline";

/**
 * The first screen: the title, one small line and the start button in the footer.
 *
 * The company's instructions and guide (and the period they are for, and any note
 * the appraiser was given) are behind one plain link, and the link is only there
 * when there is something behind it.
 */
export function IntroStep({ review }: { review: ApiReviewDetail }) {
  const [notesOpen, setNotesOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const total = review.questions.length;
  const facts = [
    /* Their own form's name is already in the bar above. */
    review.kind === "SELF" ? null : review.cycleName,
    total === 0
      ? "No questions yet"
      : total === 1
        ? "1 question"
        : `${String(total)} questions`,
    review.dueDate ? `due ${shortDate(review.dueDate)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const appraiserNote = review.appraiser?.note ?? null;
  /* The period's message is addressed to the people being appraised, so it is
     theirs and nobody else's: a manager is never asked to complete a self-appraisal,
     and a link to it is not offered where it would open on nothing. */
  const message = review.kind === "SELF" ? review.instructions : null;
  const period = periodWords(review.periodStart, review.periodEnd);

  return (
    <Frame
      headingId={HEADING}
      title={
        review.kind === "SELF"
          ? "Your self-appraisal"
          : `${stageWords(review.kindLabel)} for ${review.subjectName}`
      }
      lead={facts}
    >
      <div className="flex flex-col gap-4 text-body-sm text-body">
        {review.anonymous && (
          <p>This is anonymous. Nobody is told who wrote it.</p>
        )}
        {review.revisionRequest && (
          <RevisionNote request={review.revisionRequest} />
        )}
        {review.sendBlockedBy && (
          <SendClosed reason={review.sendBlockedBy} what="Answering" />
        )}
        {/* Whose answer counts, in the server's own sentence: one appraiser, several with their
            shares, or the person's own. Nothing where the server sends none. */}
        {review.scoredAnswers && <p>{review.scoredAnswers.line}</p>}
        {(message || review.guideUrl || appraiserNote) && (
          <div>
            <button
              type="button"
              aria-expanded={notesOpen}
              onClick={() => setNotesOpen((open) => !open)}
              className={LINK}
            >
              {notesOpen ? "Hide the instructions" : "Read the instructions"}
            </button>
            {notesOpen && (
              <div className="mt-3 flex flex-col gap-3 border-l-2 border-line pl-4">
                {period && (
                  <p className="font-medium text-ink">
                    For the period {period}
                  </p>
                )}
                {message && (
                  <p className="leading-relaxed whitespace-pre-line">
                    {message}
                  </p>
                )}
                {review.guideUrl && (
                  <p>
                    {/* `noreferrer` too: somebody at the company typed this address, and it
                        has no business being told which screen the reader came from. */}
                    <TextLink
                      href={review.guideUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Read the company&apos;s guide
                    </TextLink>
                  </p>
                )}
                {appraiserNote && (
                  <p className="leading-relaxed whitespace-pre-line">
                    {appraiserNote}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        {/* Closed, so there is no Start: what will be asked can still be read. */}
        {review.sendBlockedBy && total > 0 && (
          <div>
            <button
              type="button"
              aria-expanded={listOpen}
              onClick={() => setListOpen((open) => !open)}
              className={LINK}
            >
              {listOpen ? "Hide the questions" : "Read the questions"}
            </button>
            {listOpen && (
              <ol className="mt-3 flex list-decimal flex-col gap-2 pl-6">
                {review.questions.map((question) => (
                  <li key={question.id}>{questionLabel(question)}</li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </Frame>
  );
}

export function QuestionStep({
  question,
  progress,
  held,
  reviewId,
  scale,
  onServer,
  savedStays,
  pinning = null,
  onPinDialogChange,
  selfBeside = null,
  onChange,
  onPick,
  onBusyChange,
}: {
  question: ApiFormQuestion;
  /** "Question 2 of 5". */
  progress: string;
  held: Draft;
  reviewId: string;
  scale: ApiRatingScale;
  /** What the server holds for this question from a save in this visit: see `FocusQuestion`. */
  onServer?: Draft;
  /** The box is empty, but an answer saved earlier will stand. */
  savedStays: boolean;
  /**
   * The finished work pinned to this answer and what can be done to it, or nothing to draw. Only
   * on a person's own self-appraisal, and only where the company has switched the setting on or a
   * pin was already written.
   */
  pinning?: Pinning | null;
  /** The picker for work to pin opened or closed, so the form can leave its keys alone. */
  onPinDialogChange?: (open: boolean) => void;
  /**
   * What the person answered to this very question on their own self review, to be read beside the
   * manager's answer. Only on a manager's form, only for a question both were asked and only where
   * they answered it: otherwise nothing, and the page is as it was.
   */
  selfBeside?: SelfBeside | null;
  onChange: (next: Draft) => void;
  onPick: (value: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  /* A directly rated subsection is drawn and answered as the subsection is, and
     an ordinary question as its own kind: `questionKind` is the one place that
     says which. */
  const kind = questionKind(question);
  const isWriting = kind === "TEXT";
  /* What the person said of themselves, on their manager's form, once they have
     sent it. Nothing at all otherwise: not "No answer", and never a zero. */
  const own = isSubsectionQuestion(question)
    ? selfAnswerWords(question, scale)
    : isSectionQuestion(question)
      ? sectionSelfAnswerWords(question, scale)
      : null;

  /* Its section's name, and its subsection's after it where the company uses them: said above the
     question so a person knows what part of the form they are in. Nothing for a question that sits
     in no section. */
  const where = headingOf(question.placement, { subsections: true });
  const title = questionLabel(question);
  const kicker = [progress, where.section, where.subsection]
    .filter((part) => part && part !== title)
    .join(" · ");
  /* Said plainly, never what a choice is worth: the form is shown what counts, and a person answering
     decides which description fits, not which figure they want. */
  const counts = (question.countsHere ?? question.countsTowardsScore) === true;

  /* The manager's own answer and what hangs off it, the same whether or not there is an answer beside it. */
  const controls = (
    <>
      <FocusQuestion
        question={question}
        held={held}
        reviewId={reviewId}
        headingId={HEADING}
        scale={scale}
        {...(onServer ? { onServer } : {})}
        onChange={onChange}
        onPick={onPick}
        onBusyChange={onBusyChange}
      />
      {/* A comment beside the answer, only where the server says this question takes one on this form. */}
      {takesComment(question) && (
        <AnswerComment
          value={held.comment ?? ""}
          answered={filled(question, held)}
          onChange={(comment) => onChange({ comment })}
        />
      )}
      {savedStays && (
        <p className="text-body-sm text-muted">
          Your saved answer stands until you write a new one.
        </p>
      )}
      {pinning && (
        <AnswerPins
          pinning={pinning}
          {...(onPinDialogChange
            ? { onDialogOpenChange: onPinDialogChange }
            : {})}
        />
      )}
    </>
  );

  return (
    <Frame
      headingId={HEADING}
      focusHeading={!isWriting}
      wide={selfBeside !== null}
      kicker={kicker}
      title={title}
      {...(counts ? { lead: COUNTS_LABEL } : {})}
    >
      {selfBeside ? (
        /* Side by side on a wide screen, the person's answer first and the manager's
           control beside it, with room for the rating's names; one above the other on
           a phone. */
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[2fr_3fr] lg:items-start">
          <SelfAnswerPanel beside={selfBeside} />
          <div className="flex min-w-0 flex-col gap-3 lg:border-l lg:border-line lg:pl-10">
            <p className="text-body-sm font-semibold text-ink">Your answer</p>
            {controls}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <SelfAnswerLine
            words={own}
            comment={question.selfAnswer?.comment ?? null}
          />
          {controls}
        </div>
      )}
    </Frame>
  );
}

export function MarkStep({
  scale,
  mark,
  onPick,
  onClear,
  required = false,
  appraiser,
  held = false,
}: {
  scale: ApiRatingScale;
  mark: string;
  onPick: (value: string) => void;
  onClear: () => void;
  /** This period needs it: there is no "leave it blank". See `needsOverallMark`. */
  required?: boolean;
  /**
   * What the author is to the subject, for the tooltip that says what a mark
   * counts for: the strip's own figures, so the two screens agree.
   */
  appraiser?: ApiReviewDetail["appraiser"];
  /**
   * The record already holds a mark, and a given mark can be replaced but not
   * taken back, so there is no "Leave it blank instead" for it: pressing that
   * would empty the box and leave the record's mark standing under a preview that
   * said there was none.
   */
  held?: boolean;
}) {
  const words = markPageWords(required, appraiser);
  const canClear = Boolean(mark) && !required && !held;
  return (
    <Frame
      headingId={HEADING}
      title={words.title}
      {...(words.tip
        ? {
            beside: (
              <InfoTooltip label="What this counts for" text={words.tip} />
            ),
          }
        : {})}
    >
      <div className="flex flex-col gap-3">
        <PickList
          name="overall-mark"
          options={ratingOptions(scale)}
          value={mark || undefined}
          onPick={onPick}
        />
        {canClear && (
          <p className="text-body-sm">
            <button type="button" onClick={onClear} className={LINK}>
              Leave it blank instead
            </button>
          </p>
        )}
      </div>
    </Frame>
  );
}

export function SummaryStep({
  review,
  summary,
  onChange,
  development,
  languageTexts,
}: {
  review: ApiReviewDetail;
  summary: string;
  onChange: (next: string) => void;
  development: ReturnType<typeof useDevelopmentSuggestions>;
  /**
   * Every box on a manager's or peer's form that carries prose, for the quiet note
   * beside this one. Left out on a self-appraisal: the check is about whether a
   * judgement of somebody else would survive a dispute.
   */
  languageTexts?: string[];
}) {
  const words = closingNoteWords(review.kind);
  return (
    <Frame
      headingId={HEADING}
      focusHeading={false}
      title={words.title}
      lead={words.lead}
    >
      <div className="flex flex-col gap-3">
        <WriteBox
          value={summary}
          onChange={onChange}
          labelledBy={HEADING}
          placeholder={words.placeholder}
        />
        {languageTexts && (
          <LanguageNote
            texts={languageTexts}
            subjectName={review.subjectName}
          />
        )}
      </div>

      {/* Development areas, on a form about somebody else. Not on a
          self-appraisal: the suggestion is built from competency scores other
          people gave, and handing somebody their own gaps phrased as
          development areas is a conversation their appraiser should be having.
          Built only from competencies scored below their target, and a person
          meeting every target is refused rather than handed a weakness. */}
      {review.kind !== "SELF" && (
        <div className="flex flex-col gap-3">
          <SuggestButton
            use="appraisals"
            loading={development.loading}
            label="Suggest development areas"
            onClick={() =>
              void development.ask({
                employeeId: review.subjectId,
                cycleId: review.cycleId,
              })
            }
          />
          <SuggestionPanel
            state={development}
            onDismiss={development.clear}
            useLabel="Add to my notes"
            emptyHint={`${review.subjectName} never sees this: it is a note for you.`}
            onUse={(suggestion) =>
              onChange(
                [summary.trim(), `${suggestion.title}: ${suggestion.detail}`]
                  .filter(Boolean)
                  .join("\n\n"),
              )
            }
          />
        </div>
      )}
    </Frame>
  );
}

export function CheckStep({
  review,
  scale,
  onRecord,
  pinsFor,
  withMark,
  markRequired = false,
  mark,
  withPotential = false,
  potential = "",
  potentialReason = "",
  summary,
  outstanding,
  onEdit,
  before = null,
}: {
  review: ApiReviewDetail;
  scale: ApiRatingScale;
  /** What will be on the record for a question — see `onRecordOf`. */
  onRecord: (question: ApiFormQuestion) => Draft;
  /**
   * The work pinned to a question in this visit and before it, for the row to read back. Left out,
   * no row says anything about pins, which is every form that is not a self-appraisal with some.
   */
  pinsFor?: (questionId: string) => ApiPin[];
  /** Whether the company asks for an overall mark, so whether it has a row here. */
  withMark: boolean;
  /** This period needs one, so a missing mark is something to answer, like a required question. */
  markRequired?: boolean;
  mark: string;
  /** A manager's form in a period that asks how far they could go, so it has a row here. */
  withPotential?: boolean;
  potential?: string;
  potentialReason?: string;
  summary: string;
  outstanding: ApiFormQuestion[];
  /** Jump to the page where a question (or the mark, the potential or the note) is answered. */
  onEdit: (where: ApiFormQuestion | "mark" | "potential" | "summary") => void;
  /** What is worth a second look first, above the answers. */
  before?: ReactNode;
}) {
  const words = ratingWordsFrom(scale.levels);
  const markMissing = withMark && markRequired && !mark;
  const reasonMissing =
    withPotential && potentialNeedsReason(potential, potentialReason);
  const left = answersLeft(outstanding.length, markMissing, reasonMissing);
  return (
    <Frame
      headingId={HEADING}
      title="Check your answers"
      wide
      lead={
        left > 0
          ? answersLeftLine(left)
          : review.sendBlockedBy
            ? undefined
            : "You cannot change them after you send."
      }
    >
      {(review.revisionRequest || review.sendBlockedBy) && (
        <div className="flex flex-col gap-3">
          {review.revisionRequest && (
            <RevisionNote request={review.revisionRequest} />
          )}
          {review.sendBlockedBy && <SendClosed reason={review.sendBlockedBy} />}
        </div>
      )}

      {before}

      <ul className="divide-y divide-line border-y border-line">
        {withHeadings(review.questions, { subsections: true }).map(
          ({ item: question, section, subsection: under }) => {
            /* A subsection answered as itself is not named twice. */
            const subsection = under === questionLabel(question) ? null : under;
            const held = onRecord(question);
            /* The file picked in this visit, else the one already on the record. */
            const file =
              question.kind === "FILE"
                ? (held.file?.filename ?? question.answer?.attachment?.filename)
                : undefined;
            const missing = outstanding.includes(question);
            /* Words are in and the rating beside them is what is left. */
            const unrated = missing && waitingForRating(question, held);
            return (
              <li key={question.id}>
                {/* A heading only where the section changes, in the order the form was walked. */}
                {(section !== null || subsection !== null) && (
                  <div className="pt-6">
                    <FormHeadings section={section} subsection={subsection} />
                  </div>
                )}
                <CheckRow
                  label={questionLabel(question)}
                  needs={
                    unrated
                      ? "Needs a rating"
                      : missing
                        ? "Needs an answer"
                        : null
                  }
                  onOpen={() => onEdit(question)}
                >
                  {missing && !unrated ? null : file ? (
                    /* Its name alone: the row is a button, so it cannot hold an "Open" of its own. */
                    <Said>{file}</Said>
                  ) : (
                    /* No `reviewId`: with one, an attached file brings its own "Open"
                       button, and a button inside the row's button is invalid. */
                    <ReadAnswerBody question={question} held={held} />
                  )}
                  {/* Plain text, no links: this row is itself a button. */}
                  {pinsFor && <PinsRead pins={pinsFor(question.id)} linkless />}
                </CheckRow>
              </li>
            );
          },
        )}
        {withMark && (
          <li>
            <CheckRow
              label="Overall rating"
              needs={markMissing ? "Needs an answer" : null}
              onOpen={() => onEdit("mark")}
            >
              {!markMissing && (
                <Said>
                  {mark ? (words(Number(mark)) ?? mark) : "No overall rating"}
                </Said>
              )}
            </CheckRow>
          </li>
        )}
        {withPotential && (
          <li>
            <CheckRow
              label={`How far could ${review.subjectName.split(" ")[0] ?? review.subjectName} go?`}
              needs={reasonMissing ? "Needs a reason" : null}
              onOpen={() => onEdit("potential")}
            >
              <Said>
                {potential
                  ? (POTENTIAL_WORDS[potential] ?? potential)
                  : "Not answered"}
              </Said>
              {potential === "HIGH" && potentialReason.trim() && (
                <p className="text-body-sm leading-relaxed break-words whitespace-pre-line text-body">
                  {potentialReason.trim()}
                </p>
              )}
            </CheckRow>
          </li>
        )}
        <li>
          <CheckRow
            label={closingNoteWords(review.kind).row}
            onOpen={() => onEdit("summary")}
          >
            <Said>{summary.trim() || "Nothing added"}</Said>
          </CheckRow>
        </li>
      </ul>
    </Frame>
  );
}

/** One answer to check: the whole line opens the page it was given on. */
function CheckRow({
  label,
  needs = null,
  onOpen,
  children,
}: {
  label: string;
  /** What is missing, in place of or under the answer. */
  needs?: string | null;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full cursor-pointer items-start gap-4 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
    >
      <div className="grid min-w-0 flex-1 gap-x-8 gap-y-1 sm:grid-cols-[2fr_3fr]">
        <p className="text-body-sm text-muted">{label}</p>
        <div className="flex min-w-0 flex-col gap-1">
          {children}
          {needs && <StatusLine tone="waiting">{needs}</StatusLine>}
        </div>
      </div>
      <Pencil
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-faint transition-colors group-hover:text-ink"
      />
    </button>
  );
}

const Said = ({ children }: { children: ReactNode }) => (
  <p className="text-body-sm leading-relaxed break-words whitespace-pre-line text-ink">
    {children}
  </p>
);

/** How far could they go: the three answers a manager can give. */
export const POTENTIAL_OPTIONS = [
  { value: "HIGH", label: "Ready for a bigger role", key: "1" },
  { value: "MEDIUM", label: "Could grow in this role", key: "2" },
  { value: "LOW", label: "Happy where they are", key: "3" },
] as const;

export const POTENTIAL_WORDS: Record<string, string> = Object.fromEntries(
  POTENTIAL_OPTIONS.map((option) => [option.value, option.label]),
);

/** Why "Ready for a bigger role" needs a sentence behind it. */
export const POTENTIAL_REASON_MIN = 10;

/**
 * "Ready for a bigger role" is read by whoever decides a promotion, so it has to
 * say why; the other two answers need nothing more. Said once, for the page that
 * holds Next away, the preview row and the send, which must all agree.
 */
export function potentialNeedsReason(
  potential: string,
  reason: string,
): boolean {
  return potential === "HIGH" && reason.trim().length < POTENTIAL_REASON_MIN;
}

const REASON_LABEL = "potential-reason-label";

export function PotentialStep({
  firstName,
  potential,
  reason,
  onPick,
  onClear,
  onReason,
}: {
  firstName: string;
  potential: string;
  reason: string;
  onPick: (value: string) => void;
  onClear: () => void;
  onReason: (next: string) => void;
}) {
  return (
    <Frame headingId={HEADING} title={`How far could ${firstName} go?`}>
      <div className="flex flex-col gap-3">
        <PickList
          name="potential"
          options={[...POTENTIAL_OPTIONS]}
          value={potential || undefined}
          onPick={onPick}
        />
        {potential === "HIGH" && (
          <div className="flex flex-col gap-2">
            {/* The box was named by the page's heading, so what was typed in it
                was nobody's answer to anything once the placeholder had gone. */}
            <span id={REASON_LABEL} className="sr-only">
              Your reason
            </span>
            <WriteBox
              labelledBy={REASON_LABEL}
              value={reason}
              onChange={onReason}
              placeholder="What you have seen that puts them here."
            />
          </div>
        )}
        {potential && (
          <p className="text-body-sm">
            <button type="button" onClick={onClear} className={LINK}>
              Leave it blank instead
            </button>
          </p>
        )}
      </div>
    </Frame>
  );
}
