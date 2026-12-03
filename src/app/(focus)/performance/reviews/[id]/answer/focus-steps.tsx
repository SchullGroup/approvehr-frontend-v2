"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui";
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
  PeriodFraming,
  ReadAnswer,
  SelfAnswerLine,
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
import { KEPT_HERE, closingNoteWords, markPageWords } from "./focus-logic";
import { SelfAnswerPanel, type SelfBeside } from "./self-beside";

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
  eyebrow,
  title,
  headingId,
  focusHeading = true,
  lead,
  children,
}: {
  /** The section and subsection a question sits under, above the page's own eyebrow. */
  kicker?: ReactNode;
  eyebrow?: ReactNode;
  title: string;
  headingId: string;
  /** Off for a page that puts the cursor in a box instead. */
  focusHeading?: boolean;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);

  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      {kicker && <p className="mb-1 text-body-sm text-muted">{kicker}</p>}
      {eyebrow && (
        <p className="mb-3 flex items-center gap-1.5 text-body-sm font-medium text-accent-text">
          {eyebrow}
        </p>
      )}
      <h1
        id={headingId}
        ref={heading}
        tabIndex={-1}
        className="text-h3 text-ink outline-none sm:text-h2"
      >
        {title}
      </h1>
      {lead && <p className="mt-3 text-lead text-body">{lead}</p>}
      {children && <div className="mt-8 flex flex-col gap-6">{children}</div>}
    </section>
  );
}

const HEADING = "focus-heading";

/**
 * Why Send is shut, said where somebody is about to start and again where Send
 * would be.
 *
 * The reason is the API's own sentence, shown as it comes: it names the person
 * and, when there is one, the date that would release it. A manager used to find
 * this out only when Send was refused, after the whole form was filled in, and
 * reported it as being unable to do the appraisal at all. They can answer now;
 * what waits is Send. It is plain text, not a warning: nothing is wrong.
 */
export function SendClosed({ reason }: { reason: string }) {
  return (
    <p className="text-body-sm text-muted">
      <span className="font-medium text-ink">Sending is not open yet.</span>{" "}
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
    <p className="text-body-sm text-muted">
      <span className="font-medium text-ink">{request.sentence}</span>{" "}
      <span className="whitespace-pre-line text-body">{request.reason}</span>
    </p>
  );
}

/** A plain link in the middle of a page: the extra actions are links, never buttons. */
const LINK =
  "cursor-pointer font-medium text-accent-text underline decoration-accent-line underline-offset-4 hover:decoration-accent";

/**
 * The first screen: the title, one small line and the start button in the footer.
 *
 * The company's instructions and guide (and the period they are for, and any note
 * the appraiser was given) are behind one plain link, and the link is only there
 * when there is something behind it.
 */
export function IntroStep({
  review,
  onShowWork,
  onShowSelf = null,
}: {
  review: ApiReviewDetail;
  onShowWork: (() => void) | null;
  /**
   * Opens what the person wrote about themselves, read only, in a drawer: only on a manager's
   * form and only once the person has sent it, so a link is never offered to an empty page.
   */
  onShowSelf?: (() => void) | null;
}) {
  const [notesOpen, setNotesOpen] = useState(false);
  const total = review.questions.length;
  const facts = [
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
  /* The company's message to staff is for the people being appraised: a manager
     writing about somebody or a colleague giving feedback is not asked to
     complete a self-review, and `PeriodFraming` draws it only for one. The link
     must agree with it, or it opens on a box with nothing in it. */
  const hasNotes = Boolean(
    (review.kind === "SELF" && review.instructions) ||
    review.guideUrl ||
    appraiserNote,
  );

  return (
    <Frame
      headingId={HEADING}
      title={
        review.kind === "SELF"
          ? "Your self-review"
          : `${review.kindLabel} for ${review.subjectName}`
      }
    >
      <div className="flex flex-col gap-2 text-body-sm text-muted">
        <p>{facts}</p>
        {review.anonymous && (
          <p>This is anonymous. Nobody is told who wrote it.</p>
        )}
        {review.revisionRequest && (
          <RevisionNote request={review.revisionRequest} />
        )}
        {review.sendBlockedBy && <SendClosed reason={review.sendBlockedBy} />}
        {/* Whose answer counts, in the server's own sentence: one appraiser, several with their
            shares, or the person's own. Nothing where the server sends none. */}
        {review.scoredAnswers && <p>{review.scoredAnswers.line}</p>}
        {(hasNotes || onShowWork || onShowSelf) && (
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            {hasNotes && (
              <button
                type="button"
                aria-expanded={notesOpen}
                onClick={() => setNotesOpen((open) => !open)}
                className={LINK}
              >
                {notesOpen ? "Hide the instructions" : "Read the instructions"}
              </button>
            )}
            {onShowWork && (
              <button type="button" onClick={onShowWork} className={LINK}>
                {review.kind === "SELF"
                  ? "Your work"
                  : `${review.subjectName.split(" ")[0] ?? review.subjectName}'s work`}
              </button>
            )}
            {onShowSelf && (
              <button type="button" onClick={onShowSelf} className={LINK}>
                {`${review.subjectName.split(" ")[0] ?? review.subjectName}'s self review`}
              </button>
            )}
          </p>
        )}
      </div>

      {notesOpen && (
        <div className="flex flex-col gap-3">
          <PeriodFraming
            periodStart={review.periodStart}
            periodEnd={review.periodEnd}
            instructions={review.instructions}
            guideUrl={review.guideUrl}
            kind={review.kind}
          />
          {appraiserNote && (
            <p className="whitespace-pre-line text-body-sm text-body">
              {appraiserNote}
            </p>
          )}
        </div>
      )}
    </Frame>
  );
}

export function QuestionStep({
  question,
  position,
  held,
  reviewId,
  scale,
  editable,
  savedStays,
  pinning = null,
  onPinDialogChange,
  selfBeside = null,
  onChange,
  onPick,
  onBusyChange,
}: {
  question: ApiFormQuestion;
  position: number;
  held: Draft;
  reviewId: string;
  scale: ApiRatingScale;
  editable: boolean;
  /** The box is empty, but an answer saved earlier will stand. */
  savedStays: boolean;
  /**
   * The finished work pinned to this answer and what can be done to it, or nothing to draw. Only
   * on a person's own self-review, and only where the company has switched the setting on or a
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
  const kicker =
    where.section === null && where.subsection === null
      ? null
      : [where.section, where.subsection].filter(Boolean).join(" · ");

  /* The manager's own answer and what hangs off it, the same whether or not there is an answer beside it. */
  const controls = (
    <>
      <FocusQuestion
        question={question}
        held={held}
        reviewId={reviewId}
        headingId={HEADING}
        scale={scale}
        editable={editable}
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
        <p className="text-meta text-muted">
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
      kicker={kicker}
      eyebrow={
        <>
          {String(position)}
          <ArrowRight aria-hidden="true" className="size-3.5" />
          {question.required && (
            <Badge size="sm" className="font-normal">
              Needed
            </Badge>
          )}
          {/* Said plainly, never what a choice is worth: the form is shown what counts, and a
              person answering decides which description fits, not which figure they want. */}
          {(question.countsHere ?? question.countsTowardsScore) === true && (
            <Badge size="sm" className="font-normal">
              {COUNTS_LABEL}
            </Badge>
          )}
        </>
      }
      title={questionLabel(question)}
    >
      {selfBeside ? (
        /* Side by side on a wide screen, the person's answer first and the manager's
           control beside it; one above the other on a phone. The grid reaches past the
           column the page's text sits in, so the question above does not move when a
           page has no answer beside it. */
        <div className="grid gap-5 lg:-mx-24 lg:grid-cols-2 lg:items-start lg:gap-6">
          <SelfAnswerPanel beside={selfBeside} />
          <div className="flex min-w-0 flex-col gap-3">
            <p className="text-meta font-medium text-muted">Your answer</p>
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
      eyebrow={
        required || words.tip ? (
          <>
            {required && (
              <Badge size="sm" className="font-normal">
                Needed
              </Badge>
            )}
            {words.tip && (
              <InfoTooltip label="What this counts for" text={words.tip} />
            )}
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        <PickList
          name="overall-mark"
          options={ratingOptions(scale)}
          value={mark || undefined}
          onPick={onPick}
        />
        {canClear && (
          <p className="text-meta text-muted">
            <button
              type="button"
              onClick={onClear}
              className="cursor-pointer font-medium text-accent-text underline underline-offset-4"
            >
              Leave it blank instead
            </button>
          </p>
        )}
        {/* The mark travels with the send and is held in this browser until
            then, which the answers to the questions are not (F39). */}
        <p className="text-meta text-muted">{KEPT_HERE}</p>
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
   * beside this one. Left out on a self-review: the check is about whether a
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
        <p className="text-meta text-muted">{KEPT_HERE}</p>
        {languageTexts && (
          <LanguageNote
            texts={languageTexts}
            subjectName={review.subjectName}
          />
        )}
      </div>

      {/* Development areas, on a form about somebody else. Not on a
          self-review: the suggestion is built from competency scores other
          people gave, and handing somebody their own gaps phrased as
          development areas is a conversation their appraiser should be having.
          Built only from competencies scored below their target, and a person
          meeting every target is refused rather than handed a weakness. */}
      {review.kind !== "SELF" && (
        <div className="flex flex-col gap-3">
          <SuggestButton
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
}: {
  review: ApiReviewDetail;
  scale: ApiRatingScale;
  /** What will be on the record for a question — see `onRecordOf`. */
  onRecord: (question: ApiFormQuestion) => Draft;
  /**
   * The work pinned to a question in this visit and before it, for the row to read back. Left out,
   * no row says anything about pins, which is every form that is not a self-review with some.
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
  /** Jump to the page where a question (or the mark, or the note) is answered. */
  onEdit: (where: ApiFormQuestion | "mark" | "potential" | "summary") => void;
}) {
  const words = ratingWordsFrom(scale.levels);
  const markMissing = withMark && markRequired && !mark;
  return (
    <Frame headingId={HEADING} title="Preview">
      {review.revisionRequest && (
        <RevisionNote request={review.revisionRequest} />
      )}
      {review.sendBlockedBy && <SendClosed reason={review.sendBlockedBy} />}

      <ul className="flex flex-col gap-2">
        {withHeadings(review.questions, { subsections: true }).map(
          ({ item: question, section, subsection }) => {
            const missing = outstanding.includes(question);
            return (
              <li key={question.id} className="flex flex-col gap-2">
                {/* A heading only where the section changes, in the order the form was walked. */}
                {(section !== null || subsection !== null) && (
                  <div className="mt-2 first:mt-0">
                    <FormHeadings section={section} subsection={subsection} />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onEdit(question)}
                  className="block w-full cursor-pointer rounded-lg border border-line bg-surface px-4 py-3 text-left transition-colors hover:border-control-line hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                >
                  {/* No `reviewId`: with one, an attached file brings its own
                    "Open" button, and a button inside the row's button is
                    invalid and jumps the page back to the question when it is
                    pressed. A file picked in this visit is not on the record
                    yet, so its name is shown from the draft. */}
                  {question.kind === "FILE" && onRecord(question).file ? (
                    <div>
                      <p className="text-meta font-medium text-muted">
                        {question.prompt}
                      </p>
                      <p className="mt-1 text-body-sm leading-relaxed text-ink">
                        {onRecord(question).file?.filename}
                      </p>
                    </div>
                  ) : (
                    <ReadAnswer question={question} held={onRecord(question)} />
                  )}
                  {/* Plain text, no links: this row is itself a button. */}
                  {pinsFor && <PinsRead pins={pinsFor(question.id)} linkless />}
                  {missing && (
                    <span className="mt-1.5 block">
                      <Badge size="sm">
                        {/* Words are in and the rating beside them is what is left. */}
                        {waitingForRating(question, onRecord(question))
                          ? "Needs a rating"
                          : "Needed"}
                      </Badge>
                    </span>
                  )}
                </button>
              </li>
            );
          },
        )}
        {withMark && (
          <li>
            <button
              type="button"
              onClick={() => onEdit("mark")}
              className="block w-full cursor-pointer rounded-lg border border-line bg-surface px-4 py-3 text-left transition-colors hover:border-control-line hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
            >
              <p className="text-meta font-medium text-muted">Overall rating</p>
              <p className="mt-1 text-body-sm leading-relaxed text-ink">
                {mark
                  ? (words(Number(mark)) ?? mark)
                  : markRequired
                    ? "Not given yet"
                    : "No overall rating"}
              </p>
              {markMissing && (
                <span className="mt-1.5 block">
                  <Badge size="sm">Needed</Badge>
                </span>
              )}
            </button>
          </li>
        )}
        {withPotential && (
          <li>
            <button
              type="button"
              onClick={() => onEdit("potential")}
              className="block w-full cursor-pointer rounded-lg border border-line bg-surface px-4 py-3 text-left transition-colors hover:border-control-line hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
            >
              <p className="text-meta font-medium text-muted">
                How far could{" "}
                {review.subjectName.split(" ")[0] ?? review.subjectName} go?
              </p>
              <p className="mt-1 whitespace-pre-line text-body-sm leading-relaxed text-ink">
                {potential
                  ? (POTENTIAL_WORDS[potential] ?? potential)
                  : "Not answered"}
              </p>
              {potential === "HIGH" && potentialReason.trim() && (
                <p className="mt-1 whitespace-pre-line text-body-sm leading-relaxed text-body">
                  {potentialReason.trim()}
                </p>
              )}
              {potentialNeedsReason(potential, potentialReason) && (
                <span className="mt-1.5 block">
                  <Badge tone="danger" size="sm">
                    Say why
                  </Badge>
                </span>
              )}
            </button>
          </li>
        )}
        <li>
          <button
            type="button"
            onClick={() => onEdit("summary")}
            className="block w-full cursor-pointer rounded-lg border border-line bg-surface px-4 py-3 text-left transition-colors hover:border-control-line hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
          >
            <p className="text-meta font-medium text-muted">
              {closingNoteWords(review.kind).row}
            </p>
            <p className="mt-1 whitespace-pre-line text-body-sm leading-relaxed text-ink">
              {summary.trim() || "Nothing added"}
            </p>
          </button>
        </li>
      </ul>
    </Frame>
  );
}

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
 * say why. The other two answers need nothing more. Said once, for the page that
 * holds Next shut, the preview row and the send, which must all agree.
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
            {/* A placeholder is gone the moment somebody types, and the box
                was named by the page's heading, so what was typed had no
                label at all. */}
            <p id={REASON_LABEL} className="text-meta font-medium text-muted">
              Your reason
            </p>
            <WriteBox
              labelledBy={REASON_LABEL}
              value={reason}
              onChange={onReason}
              placeholder="What you have seen that puts them here."
            />
            {potentialNeedsReason(potential, reason) && (
              <p className="text-meta text-muted">
                Say why in a sentence, at least {POTENTIAL_REASON_MIN}{" "}
                characters.
              </p>
            )}
          </div>
        )}
        <div className="flex flex-col gap-1 text-meta text-muted">
          <p>
            <span className="pointer-coarse:hidden">
              Pick one, or press its number.
            </span>{" "}
            {potential && (
              <button
                type="button"
                onClick={onClear}
                className="cursor-pointer font-medium text-accent-text underline underline-offset-4"
              >
                Leave it blank instead
              </button>
            )}
          </p>
          <p>{KEPT_HERE}</p>
        </div>
      </div>
    </Frame>
  );
}
