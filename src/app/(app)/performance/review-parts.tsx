"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Badge, Button, TextLink, useToast } from "@/components/ui";
import {
  ratingWordsFrom,
  type ApiAppraiserContext,
  type AnswerBody,
  type ApiFormQuestion,
  type ReviewKind,
} from "@/lib/api/performance";
import { fileSizeWords, type InlineFile } from "@/lib/api/uploads";
import type { ApiPin } from "@/lib/api/work-pins";
import { PinsRead } from "@/components/performance/pins-read";
import { cn } from "@/lib/cn";
import {
  answerWords,
  isLivePick,
  isSubsectionQuestion,
  questionKind,
} from "@/lib/performance/subsection-answer";
import {
  isLiveScoredPick,
  isScoredPick,
  savedPickId,
  scoredPickLabel,
} from "@/lib/performance/scored-pick";
import { appraiserStripLine } from "@/lib/performance/score-wording";
import {
  COMMENT_LABEL,
  commentToSend,
} from "@/lib/performance/answer-comments";
import { questionLabel } from "@/lib/performance/section-answer";
import {
  NOTHING_ATTACHED,
  evidenceOpenFailure,
} from "@/lib/performance/evidence";
import { shortDate } from "@/lib/today";
import { useEvidenceFile, useRatingScale } from "@/lib/store/performance";

/**
 * The pieces a review is made of, shared by the page-by-page flow and the full
 * record.
 *
 * There are two places a review is opened — `/performance/reviews/[id]/answer`
 * as the flow that fills a form in, and `/performance/reviews/[id]` as the record
 * of a rating — and they are different acts on the same document: one fills a
 * form in, the other reads a mark and answers it. What they must **not** differ
 * about is what a question looks like, because a read-only copy that drifts
 * eventually renders a question the form has stopped asking, or renders an
 * unanswered one as blank rather than as unanswered.
 *
 * So the question, the answer, the scale and the appraiser strip live here once.
 * Neither surface owns them.
 */

/** What is in one answer box right now, before anything is saved. */
export type Draft = {
  text?: string;
  rating?: string;
  /**
   * The pick. **The text of the option for an ordinary pick-from-a-list
   * question, and the id of the choice for a subsection question and for a pick
   * question that counts towards the score.** Choices can share a label and can be
   * archived after somebody picked one, and a scored choice is worth what it is
   * worth, so what is held, compared and sent for them is the id, and the label is
   * only ever read for display (`lib/performance/subsection-answer.ts`,
   * `lib/performance/scored-pick.ts`).
   */
  choice?: string;
  bool?: string;
  /**
   * The comment beside the answer, where the question takes one. Held here with the answer it sits on and
   * saved with it, never alone: a comment typed before the question is answered waits on this page until it
   * is. Absent means none was typed and none is saved.
   */
  comment?: string;
  /**
   * A file picked in this session, not yet sent.
   *
   * Absent is not the same as "no file": a question answered on an earlier
   * visit has its attachment on `question.answer.attachment` and nothing in
   * the draft, because a `File` cannot be reconstructed from metadata. So
   * `filled` reads both, and re-picking is how you replace one.
   */
  file?: InlineFile;
};

/**
 * The saved answer as a draft, or an empty draft when there is none.
 *
 * `{}` and "answered with an empty string" are different facts, and this returns
 * the first as `{}` so `filled` below can tell them apart.
 */
export function draftFrom(question: ApiFormQuestion): Draft {
  const answer = question.answer;
  if (!answer) return {};
  return {
    text: answer.textValue ?? undefined,
    rating:
      answer.ratingValue === null ? undefined : String(answer.ratingValue),
    /* A subsection's pick, and a scored question's, is its choice's id, never the
       label saved beside it. */
    choice:
      (isSubsectionQuestion(question)
        ? answer.choiceOptionId
        : isScoredPick(question)
          ? savedPickId(answer)
          : answer.choiceValue) ?? undefined,
    bool:
      answer.boolValue === null ? undefined : answer.boolValue ? "yes" : "no",
    /* A saved comment, or none: absent from a server that sends none. Read with the answer it is on. */
    comment: answer.comment ?? undefined,
    /* No `file`, and it is not an omission. The saved answer carries the
       attachment's *metadata*; the bytes are behind a download route and a
       `File` cannot be rebuilt from a filename. An already-attached question
       renders what is on the record and offers to replace it. */
  };
}

/** Whether this question has an answer of the kind it asked for. */
export function filled(question: ApiFormQuestion, held: Draft): boolean {
  switch (questionKind(question)) {
    case "RATING":
      return Boolean(held.rating);
    case "CHOICE":
      /* A subsection's pick counts only while it is still on the list: one taken
         off since is a pick the API will refuse at send, and a form that called
         it answered would say a required question is done when it cannot go. */
      return isSubsectionQuestion(question)
        ? isLivePick(question, held.choice)
        : isScoredPick(question)
          ? isLiveScoredPick(question, held.choice)
          : Boolean(held.choice);
    case "BOOLEAN":
      return Boolean(held.bool);
    case "FILE":
      /* The draft **or** the record. Every other kind round-trips through
         `draftFrom`, so the draft alone is the whole answer; a file cannot,
         and reading only the draft would tell somebody who attached their
         evidence last week that a required question is still outstanding. */
      return Boolean(held.file ?? question.answer?.attachment);
    default:
      /* Words. A required written question this form rates is not finished until it has its rating
         too: the API holds Send back for it in the same way, and a form that called it done would say
         so and then be refused. An optional one is answered with words alone, and is left out of the
         score without a rating (the server says so). */
      return (
        Boolean(held.text && held.text.trim()) &&
        (question.takesRating === true && question.required
          ? Boolean(held.rating)
          : true)
      );
  }
}

/**
 * Whether this form's answer to a written question has words and is still waiting for its rating.
 * Said beside the rating control while it is, so a person who has written is told what is left.
 */
export function waitingForRating(
  question: ApiFormQuestion,
  held: Draft,
): boolean {
  return (
    question.takesRating === true &&
    Boolean(held.text && held.text.trim()) &&
    !held.rating
  );
}

/**
 * What to send for one question, or null when there is nothing to send.
 *
 * Only what has actually been typed. Re-answering replaces on the API side, and
 * an empty box is not an instruction to clear an answer, so it sends nothing.
 */
export function answerBodyFor(
  question: ApiFormQuestion,
  held: Draft,
): AnswerBody | null {
  const body: AnswerBody = { questionId: question.id };
  const kind = questionKind(question);
  if (kind === "RATING" && held.rating) {
    body.ratingValue = Number(held.rating);
  } else if (kind === "CHOICE" && held.choice) {
    /* The id for a subsection's choice and for a scored one, the text for an
       ordinary one, and never the other way round: the API matches each on its own
       and refuses a label for a question whose choices have scores. */
    if (isSubsectionQuestion(question) || isScoredPick(question))
      body.choiceOptionId = held.choice;
    else body.choiceValue = held.choice;
  } else if (kind === "BOOLEAN" && held.bool) {
    body.boolValue = held.bool === "yes";
  } else if (kind === "FILE" && held.file) {
    /* Only when a file was picked **in this session**. A question whose
       evidence is already on the record has no `file` in the draft, and
       re-sending it is not possible — the bytes are behind a download
       route, not in the browser. So this saves a replacement and leaves
       an unchanged answer alone, which is what `respond` expects. */
    body.file = {
      filename: held.file.filename,
      contentType: held.file.mimeType,
      contentBase64: held.file.contentBase64,
    };
  } else if (held.text && held.text.trim()) {
    body.textValue = held.text.trim();
    /* The rating beside the words, for a written question this form rates. Sent with them as one
       answer, since a save is the whole answer; a rating with no words yet is held here and sent once
       there are some, as the API takes no rating without them. */
    if (question.takesRating === true && held.rating)
      body.ratingValue = Number(held.rating);
  } else {
    return null;
  }
  /* A comment goes with its answer, in the same request, and only where the question takes one. With no
     answer there is nothing above to send, and the comment waits for one. */
  const comment = commentToSend(question, held);
  if (comment !== undefined) body.comment = comment;
  return body;
}

/**
 * The evidence already on an answer: what it is, and a way to open it.
 *
 * ## Who is shown the button
 *
 * Whoever is looking at the answer can read it: this is only drawn inside a review the API let them
 * open, and the file route is gated by the same rule (`mayReadReview`), so there is no second
 * permission to check here. A review that is not theirs to read never reaches this component, and a
 * file that cannot be opened for another reason (see below) shows no button rather than a dead one.
 *
 * ## When there is no Open
 *
 * `useEvidenceFile().canOpen` is false for a demo answer whose file was attached before a reload: the
 * demo keeps the name and the size and, deliberately, not the bytes (10MB of base64 would exceed the
 * quota of the storage the demo lives in and take it all down). Attached in this tab, it opens from
 * memory. The button is **absent**, never disabled or broken, where it cannot work.
 *
 * ## When the open is refused
 *
 * The server answers 404 for a review the reader may not see and for an answer that no longer has the
 * file (it was replaced after the page loaded). Both read as "not available", with a way forward, and
 * neither claims the file is still there (`evidenceOpenFailure`). The name is never part of a message.
 */
export function AttachedEvidence({
  reviewId,
  questionId,
  attachment,
  canOpen = true,
}: {
  reviewId: string;
  questionId: string;
  /** What the answer carries: the record's own metadata, or what this visit saved. */
  attachment: { filename: string; sizeBytes: number } | null;
  /** The caller's own say, for a screen that has no review to open it from. */
  canOpen?: boolean;
}) {
  const toast = useToast();
  const evidence = useEvidenceFile();
  const [opening, setOpening] = useState(false);

  if (!attachment) return null;

  const open = async () => {
    setOpening(true);
    try {
      await evidence.open(reviewId, questionId, attachment.filename);
    } catch (caught) {
      const failure = evidenceOpenFailure(caught);
      toast.push({
        title: failure.title,
        tone: "danger",
        detail: failure.detail,
      });
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-canvas px-3 py-2">
      <span className="min-w-0 break-words text-body-sm text-ink">
        {attachment.filename}
      </span>
      <span className="text-meta text-muted">
        {fileSizeWords(attachment.sizeBytes)}
      </span>
      {canOpen && evidence.canOpen(reviewId, questionId) && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={opening}
          onClick={() => void open()}
        >
          <Download aria-hidden="true" className="size-3.5" />
          Open
        </Button>
      )}
    </div>
  );
}

/**
 * A period as a range somebody reads, or null when the cycle states none.
 *
 * The year is on the end always and on the start **only when they differ**,
 * because "1 Jan 2026 – 31 Jul 2026" makes a reader check two years that are
 * the same one. A half that crosses December gets both.
 *
 * Null in, null out. A cycle with no stated period renders nothing rather than
 * a range invented from its name — see `ApiCycle.periodStart`.
 */
export function periodWords(
  start: string | null,
  end: string | null,
): string | null {
  if (!start || !end) return null;
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const from = sameYear
    ? shortDate(start)
    : `${shortDate(start)} ${start.slice(0, 4)}`;
  return `${from} – ${shortDate(end)} ${end.slice(0, 4)}`;
}

/**
 * What this form is about, and why it exists — above question 1.
 *
 * ## Why this is on the form and not only in a settings screen
 *
 * Schulltech's own appraisal form opens with four sentences: that it is
 * mandatory, what it is for, the deadline in words, and where the guide is.
 * `ReviewCycle` can hold all of that now, and holding it without showing it to
 * the person answering question 1 would make those columns decoration.
 *
 * ## Plain text, rendered with its line breaks
 *
 * `whitespace-pre-line` rather than a markdown parser. A parser here is a
 * second rendering path for HR-authored content on a screen every employee
 * opens, and the one thing anybody actually needs a link for has its own
 * field. `guideUrl` is `http(s)`-only on the API — zod's `.url()` accepts
 * `javascript:`, which on this screen would be stored XSS.
 *
 * Renders **nothing at all** when a cycle states none of it. Most existing
 * periods do, because nothing was back-filled, and an empty bordered box above
 * question 1 is worse than no box.
 *
 * ## The message is for the people being appraised
 *
 * `instructions` is the period's "message to staff" ("Please complete your
 * self-review honestly and add evidence."). It was drawn above every form, so a
 * manager writing about somebody and a colleague giving feedback were asked to
 * complete a self-review. It is shown only where `kind` says this is a
 * self-review; a caller that does not say gets the period and the guide and no
 * message, because a message addressed to the wrong reader is worse than none.
 */
export function PeriodFraming({
  periodStart,
  periodEnd,
  instructions,
  guideUrl,
  kind,
}: {
  periodStart: string | null;
  periodEnd: string | null;
  instructions?: string | null;
  guideUrl?: string | null;
  kind?: ReviewKind;
}) {
  const period = periodWords(periodStart, periodEnd);
  const message = kind === "SELF" ? instructions : null;
  if (!period && !message && !guideUrl) return null;

  return (
    <div className="rounded-md border border-line bg-canvas px-3.5 py-3">
      {period && (
        <p className="text-body-sm font-medium text-ink">
          For the period {period}
        </p>
      )}
      {message && (
        <p
          className={cn(
            "whitespace-pre-line text-body-sm leading-relaxed text-body",
            period && "mt-2",
          )}
        >
          {message}
        </p>
      )}
      {guideUrl && (
        <p className={cn("text-body-sm", (period || message) && "mt-2")}>
          <TextLink
            href={guideUrl}
            target="_blank"
            /* `noreferrer` as well as `noopener`: the guide is a URL somebody
               at the company typed, and it has no business being told which
               appraisal screen the reader came from. */
            rel="noopener noreferrer"
          >
            Read the company&apos;s guide
          </TextLink>
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * What this author is to this subject, and what their overall mark is worth.
 *
 * Only rendered when the API returned an assignment — `ApiReviewDetail.appraiser`
 * is **absent** on a self-review and on a manager form written before the
 * mapping existed. Absent means the question has no answer, so a role of "line
 * manager" or a weight of "0%" would be a claim rather than a blank.
 *
 * ## It used to say the review counted for the mark, and that was not true
 *
 * "Your review counts for 100% of the mark." The answers to the questions and the
 * closing note never counted, and the overall mark did not either unless a period
 * weighted the Manager appraisal part. So the line now follows the period's share
 * (`appraiser.markShareBp`) and says only what that share makes true
 * (`appraiserStripLine`): it counts, for how much, or it does not. From a server
 * that does not say it makes no claim about the mark at all.
 *
 * ## It used to say the same thing three times
 *
 * "You are appraising Chidera Anusiobi-Uzor as their line manager, and yours is
 * the whole mark." The badge beside it already says *Line manager*. The header
 * above it already says *About Chidera Anusiobi-Uzor*. So two thirds of
 * that sentence was restating what was on screen, and the third made a reader
 * work out that it meant 100%.
 *
 * One fact belongs here and it is the share, said as a number.
 */
export function AppraiserStrip({
  appraiser,
  mine,
  asksMark = false,
}: {
  appraiser: ApiAppraiserContext;
  /** Whether the reader wrote it. Only changes "Your" to "This". */
  mine: boolean;
  /** Whether the form asks for an overall mark at all (`ApiReviewDetail.overallMark`). */
  asksMark?: boolean;
}) {
  const shared = appraiser.appraiserCount > 1;
  const line = appraiserStripLine({ appraiser, mine, asksMark });

  return (
    <div className="rounded-md border border-line bg-canvas px-3.5 py-3">
      <p className="flex flex-wrap items-center gap-2 text-body-sm text-ink">
        <Badge tone="accent" size="sm">
          {appraiser.roleLabel}
        </Badge>
        {line && <span>{line}</span>}
      </p>
      {appraiser.note && (
        <p className="mt-1.5 text-body-sm text-body">{appraiser.note}</p>
      )}
      {shared && (
        <p className="mt-1.5 text-body-sm text-muted">
          {/* The instruction, without the arithmetic lesson that used to precede
              it. How a weighted average works is not something somebody needs
              in order to answer the question in front of them. */}
          Answer for the part of the work you actually saw.
        </p>
      )}
    </div>
  );
}

/**
 * The line beside a manager's control: what the person said of themselves.
 *
 * Absent for a form that is not a manager's, and absent until the person has
 * sent their self-review, and then nothing is drawn at all: not "No answer",
 * which would read as a gap somebody left, and never a nought.
 *
 * A written answer is shown in full, with its paragraphs, because it is the
 * person's own words and a manager who can only read the start of them has not read
 * what they were told.
 */
export function SelfAnswerLine({
  words,
  comment = null,
}: {
  words: string | null;
  /** Their own comment beside that answer, from the review they sent. Nothing is drawn for none. */
  comment?: string | null;
}) {
  if (words === null) return null;
  const said = (comment ?? "").trim();
  return (
    <>
      <p className="whitespace-pre-line break-words text-meta text-muted">
        Their own answer: {words}
      </p>
      {said !== "" && (
        <p className="whitespace-pre-line break-words text-meta text-muted">
          Their comment: {said}
        </p>
      )}
    </>
  );
}

/**
 * One answered question, read back: the question, then its answer.
 *
 * The answer is `ReadAnswerBody`, which a side-by-side comparison draws on its
 * own, once for each reader, under one question.
 */
export function ReadAnswer({
  question,
  held,
  reviewId,
  pins,
  pinnedBy,
}: {
  question: ApiFormQuestion;
  held: Draft;
  reviewId?: string;
  /** The finished work the person pinned to this answer. See `ReadAnswerBody`. */
  pins?: readonly ApiPin[];
  pinnedBy?: string | null;
}) {
  return (
    <div>
      <p className="text-meta font-medium text-muted">
        {questionLabel(question)}
      </p>
      <div className="mt-1">
        <ReadAnswerBody
          question={question}
          held={held}
          {...(reviewId ? { reviewId } : {})}
          {...(pins ? { pins } : {})}
          {...(pinnedBy !== undefined ? { pinnedBy } : {})}
        />
      </div>
    </div>
  );
}

/**
 * The answer to one question, read back, without the question.
 *
 * An unanswered question renders as "Not answered" rather than as an empty line.
 * A blank there reads as an answer somebody gave and cannot be told apart from a
 * question nobody reached, which on a rating somebody is disputing is the
 * difference between evidence and a gap.
 */
export function ReadAnswerBody({
  question,
  held,
  reviewId,
  pins,
  pinnedBy,
}: {
  question: ApiFormQuestion;
  held: Draft;
  /**
   * Needed only to open evidence. Optional so the two read-only screens that
   * predate `FILE` questions did not have to change, and a `FILE` answer
   * without it renders its filename and no download rather than crashing.
   */
  reviewId?: string;
  /**
   * The finished work the person pinned to this answer, read beside it. Passed by the screens that
   * read a **self-review** and by nobody else, so an answer on a manager's form never carries pins.
   * Nothing is drawn for none, and a title is never part of a pin.
   */
  pins?: readonly ApiPin[];
  /** Whose choice the pins were: "you", a name, or `null` when not known. See `PinsRead`. */
  pinnedBy?: string | null;
}) {
  const { scale } = useRatingScale();
  const attached = question.answer?.attachment ?? null;

  const answer = isSubsectionQuestion(question)
    ? /* A directly rated subsection, read back from its own scale and choices:
         a level in words where the company's scale is this one and `4 of 10`
         where it is not, a pick by its label. Read from what is held, so the
         preview says what is about to be sent and not only what was saved. */
      answerWords(
        question,
        {
          ratingValue: held.rating ? Number(held.rating) : null,
          boolValue: held.bool ? held.bool === "yes" : null,
          text: held.text,
          choiceOptionId: held.choice,
          /* The label the API saved with the pick, for the very choice it was
             saved with and no other: the record says what was chosen when it was
             chosen, even if the choice has been renamed or taken off since. A pick
             made in this visit has none yet and is found by its id. */
          choiceLabel:
            question.answer?.choiceOptionId === held.choice
              ? question.answer?.choiceValue
              : null,
        },
        scale,
      )
    : question.kind === "RATING"
      ? /* The words, not the digit, and **this company's** words. The scale
           the standup asked for was on the picker and nowhere a mark was read
           back; then it became configurable, and a read-back still quoting
           the constant would misquote every company that renamed a level. */
        ratingWordsFrom(scale.levels)(held.rating ? Number(held.rating) : null)
      : question.kind === "BOOLEAN"
        ? held.bool
          ? held.bool === "yes"
            ? "Yes"
            : "No"
          : null
        : question.kind === "CHOICE"
          ? isScoredPick(question)
            ? /* The label the API saved with the pick for the very choice it was
                 saved with, else the choice's own label by its id: a held id is
                 never what is read out. */
              scoredPickLabel(
                question,
                held.choice,
                savedPickId(question.answer) === held.choice
                  ? question.answer?.choiceValue
                  : null,
              )
            : (held.choice ?? null)
          : question.kind === "FILE"
            ? /* Rendered below rather than as a sentence: a filename is
                 something you open, not something you read. */
              null
            : (held.text ?? null);

  const pinned = pins ? (
    <PinsRead pins={pins} {...(pinnedBy !== undefined ? { pinnedBy } : {})} />
  ) : null;
  /* A comment is read back in full, with its paragraphs, beside the answer it sits on. Nothing is drawn
     for none: never "No comment". */
  const commentText = (held.comment ?? "").trim();

  if (question.kind === "FILE") {
    return (
      <>
        {attached ? (
          <AttachedEvidence
            reviewId={reviewId ?? ""}
            questionId={question.id}
            attachment={attached}
            canOpen={Boolean(reviewId)}
          />
        ) : (
          <p className="text-body-sm leading-relaxed text-ink">
            {NOTHING_ATTACHED}
          </p>
        )}
        {pinned}
      </>
    );
  }
  /* A written answer this form rates carries a rating beside its words: read back under them, in the
     company's own words for the level, or "Not rated" while the words stand alone. Nothing for a
     question nobody rates here. */
  const ratedWords =
    question.kind === "TEXT" && question.takesRating === true && answer !== null
      ? (ratingWordsFrom(scale.levels)(
          held.rating ? Number(held.rating) : null,
        ) ?? "Not rated")
      : null;
  /* `whitespace-pre-line` keeps the paragraphs somebody wrote, and `break-words` a
     long unbroken string (a link) from running out of its row. A level, a yes or no
     and a pick are one short word and look as they did. */
  return (
    <>
      <p
        className={cn(
          "whitespace-pre-line break-words text-body-sm leading-relaxed",
          answer === null ? "text-muted" : "text-ink",
        )}
      >
        {answer ?? "Not answered"}
      </p>
      {ratedWords !== null && (
        <p className="mt-1 text-body-sm text-ink">
          <span className="text-muted">Rating: </span>
          {ratedWords}
        </p>
      )}
      {commentText !== "" && (
        <div className="mt-2 border-l-2 border-line pl-3">
          <p className="text-meta font-medium text-muted">{COMMENT_LABEL}</p>
          <p className="whitespace-pre-line break-words text-body-sm leading-relaxed text-ink">
            {commentText}
          </p>
        </div>
      )}
      {pinned}
    </>
  );
}
