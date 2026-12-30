"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import {
  Button,
  Drawer,
  IconButton,
  RowActions,
  StatusLine,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import type {
  AnswerBody,
  ApiFormQuestion,
  ApiReviewDetail,
  SubmitReviewBody,
} from "@/lib/api/performance";
import { useDevelopmentSuggestions } from "@/lib/store/ai";
import { useRatingScale, useReviewMutations } from "@/lib/store/performance";
import { useReviewPins } from "@/lib/store/work-pins";
import {
  answerBodyFor,
  draftFrom,
  filled,
  waitingForRating,
  type Draft,
} from "@/app/(app)/performance/review-parts";
import { SelfEvidence } from "@/app/(app)/performance/self-evidence";
import type { Pinning } from "@/components/performance/answer-pins";
import { WorkThisCycle } from "@/components/performance/work-this-cycle";
import {
  clearLocalDraft,
  readLocalDraft,
  writeLocalDraft,
} from "./draft-storage";
import { draftForPick, pickOptions, ratingOptions } from "./focus-question";
import { takesComment } from "@/lib/performance/answer-comments";
import {
  KEPT_HERE_STATUS,
  answersLeft,
  asksOverallMark,
  closingNoteWords,
  commentOverLimit,
  continueKeys,
  footerAction,
  keyboardHint,
  keptInBrowser,
  keptInBrowserLine,
  neededWords,
  type Need,
  needsOverallMark,
  onRecordOf,
  savedAnswerStands,
  sigOf,
  startIndex,
  startingMark,
} from "./focus-logic";
import {
  CheckStep,
  IntroStep,
  MarkStep,
  POTENTIAL_OPTIONS,
  PotentialStep,
  QuestionStep,
  SummaryStep,
  potentialNeedsReason,
} from "./focus-steps";
import { SelfReviewRead, selfBesideFor } from "./self-beside";
import { BeforeSending } from "./before-sending";
import { ObjectivesToMention } from "./objectives-to-mention";
import { forgetAppraisalCheck } from "@/lib/store/appraisal-check";
import { stageWords } from "@/lib/performance/stage-words";

/**
 * A review, one question to a page.
 *
 * ## What it keeps from the popup form, and why
 *
 * Everything that decides what a review *is* is unchanged and shared: the
 * questions and their kinds, what counts as answered, how a draft becomes a
 * request (`answerBodyFor`), the language check, the development suggestions,
 * the rule that sending is refused while a required question is blank. Only the
 * presentation and the saving changed.
 *
 * ## Saved as you go
 *
 * The popup saved when somebody pressed "Save and finish later", and lost
 * everything if they closed it any other way. A page that says it saves as you
 * go has to mean it: answers are sent to the API shortly after they stop
 * changing, on every move between pages, when the tab is hidden, when the page
 * is left, and on close. The overall mark and the closing note have no endpoint
 * of their own — they travel with the send — so those are kept in this browser
 * until it goes (`draft-storage.ts`). The header never calls that "Saved": on the
 * pages that hold one of them it says "Kept in this browser", with the list in a
 * tooltip, because a person who finishes on a phone should not find it gone.
 *
 * ## The overall mark is the company's choice, and sometimes the period's
 *
 * A review is its answers, and the form ends with "Is there an overall mark?"
 * only where the company has switched that on (`ApiReviewDetail.overallMark`, set
 * in Appraisal scoring). Where it is off there is no page for it, nothing here
 * sends a `rating`, and a mark held in an older draft is ignored. Whether it is
 * asked is read **once**, when the form opens: a switch moved while somebody is
 * halfway through must not reshuffle the pages under them, and the API takes a
 * mark either way.
 *
 * A manager's form in a period that weights the Manager appraisal part is the
 * exception (`overallMarkRequired`): the page is there whatever the company's
 * switch says, it does not ask whether there is one, and the review does not go
 * until one is given. It is treated like a required question: Next asks for it,
 * and the last page's button walks to it before there is a Send.
 *
 * A review sent back for revision keeps the mark it was given, so where the form
 * asks for one it opens on that mark unless this browser remembers a newer pick
 * (`startingMark`), and a given mark can be replaced but not left blank. A
 * first-time form holds none, and still has to be given one.
 *
 * ## What is on the record is not always what is in the box
 *
 * A saved answer cannot be taken back, only replaced (see `onRecordOf`). So
 * everything that says "this is what you are sending" reads the record, and a
 * box somebody has emptied says that the saved answer stands.
 *
 * ## Sending is deliberate
 *
 * It is the one thing here that cannot be undone, so it is never reached by a
 * keystroke: Enter and Ctrl/⌘ Enter go *to* the last page, and only a press
 * on the Send button goes past it. Key repeat is ignored everywhere, because a
 * held key walked straight through that page and sent. One press sends: the
 * language check is a quiet note beside the closing note and holds nothing back.
 *
 * ## Next is always there
 *
 * Pressed on a page that is not finished, it says what is missing beside itself
 * and puts the cursor there. It used to disappear instead, and a page with no way
 * on and no reason reads as broken. `footerAction` decides all of it in one place.
 *
 * ## The last page fixes what is missing, one at a time
 *
 * With answers missing its button walks through them, each opening as the one
 * before is given, and comes back to the last page at the end. Opening one answer
 * from there to change it comes straight back too, rather than through every page
 * after it.
 *
 * ## Work pinned to an answer
 *
 * Where the company has switched on "Work in review answers" (`review.workPins`),
 * a person's own self-appraisal lets them add finished project work under any
 * question. A pin hangs off the question and not off the answer's text, so it is
 * saved to the server as it is added rather than with the answer, and closing the
 * page after pinning loses nothing. The form owns the pins (`useReviewPins`) so
 * the question page can draw them and the preview can read them back, and it
 * leaves its keys alone while the picker is open on top of it: a letter typed to
 * choose a task must not pick an answer on the page behind.
 */

type Step =
  | { kind: "intro" }
  | { kind: "question"; question: ApiFormQuestion; position: number }
  | { kind: "mark" }
  | { kind: "potential" }
  | { kind: "summary" }
  | { kind: "check" };

type SaveState = "idle" | "saving" | "saved" | "failed";

/**
 * How somebody is moving through the pages: in order; through the answers that
 * are missing; or into one answer from the last page and back.
 */
type Walk = "order" | "missing" | "one";

/** What the page needs to say about a review that has just gone. */
export type SentInfo = { answered: number; mark: string | null };

export function FocusForm({
  review,
  selfReview = null,
  onSent,
  onSending,
}: {
  review: ApiReviewDetail;
  /**
   * On a manager's form, what the person wrote about themselves, once they have sent it: read beside
   * each question both were asked, and in full from the first page. Null otherwise, and the form is
   * as it was.
   */
  selfReview?: ApiReviewDetail | null;
  /** Called once the review has gone; the page swaps this form for the confirmation. */
  onSent: (info: SentInfo) => void;
  /**
   * Called with true just before the request that sends the review, and with
   * false if it did not go. The store reports a review as sent the moment it is,
   * which is *before* this form hears back, and the page must not read that as
   * "this is somebody else's now" and walk the person away from their own send.
   */
  onSending: (sending: boolean) => void;
}) {
  const router = useRouter();
  const { save, send } = useReviewMutations();
  const { scale } = useRatingScale();
  const development = useDevelopmentSuggestions();

  /* Read once. See "The overall mark is the company's choice" above. */
  const [withMark] = useState(() => asksOverallMark(review));
  const [markRequired] = useState(() => needsOverallMark(review));

  /* How far could they go: asked at the end of a manager's review, in a period
     that asks it. It fills the talent map as reviews are sent. */
  const [withPotential] = useState(
    () => review.kind === "MANAGER" && review.askPotential !== false,
  );

  const steps = useMemo<Step[]>(
    () => [
      { kind: "intro" },
      ...review.questions.map((question, at): Step => ({
        kind: "question",
        question,
        position: at + 1,
      })),
      ...(withMark ? [{ kind: "mark" } as Step] : []),
      ...(withPotential ? [{ kind: "potential" } as Step] : []),
      { kind: "summary" },
      { kind: "check" },
    ],
    [review.questions, withMark, withPotential],
  );

  const [local] = useState(() => readLocalDraft(review.id));
  /* A closed form opens on its first page, which says why: the server would refuse
     every answer given further in. */
  const [start] = useState(() =>
    review.sendBlockedBy
      ? 0
      : startIndex(review, local, withMark, withPotential),
  );
  const [index, setIndex] = useState(start);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [walk, setWalk] = useState<Walk>("order");
  /** Next was pressed on this page before it was finished. */
  const [pressedEarly, setPressedEarly] = useState(false);
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  /** What has been saved during this visit, which the review itself does not show until it is read again. */
  const [savedHeld, setSavedHeld] = useState<Record<string, Draft>>({});
  /* A mark left in a draft from before the setting moved is not carried in. What
     the review already holds is, where the form asks for one: a review sent back
     for revision keeps its rating. See `startingMark`. */
  const [mark, setMark] = useState(() =>
    startingMark({ asks: withMark, local: local.mark, held: review.rating }),
  );
  const [summary, setSummary] = useState(local.summary);
  /* Remembered in this browser like the mark and the note: they travel with the send
     and nothing holds them before it. Only read on a form that asks for them. */
  const [potential, setPotential] = useState(() =>
    withPotential ? local.potential : "",
  );
  const [potentialReason, setPotentialReason] = useState(() =>
    withPotential ? local.potentialReason : "",
  );
  /** Why the mark stands though the evidence points elsewhere. Belongs to the mark it was written for. */
  const [markReason, setMarkReason] = useState(local.markReason);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [failed, setFailed] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [sending, setSending] = useState(false);
  const [workOpen, setWorkOpen] = useState(false);
  /** Their whole self review, read only, in a drawer. */
  const [selfOpen, setSelfOpen] = useState(false);
  /** The picker for work to pin is open on top of the page: the form's keys are not for it. */
  const [pinOpen, setPinOpen] = useState(false);
  const pins = useReviewPins(review);

  /** What the server holds for each question, as signatures. */
  const savedSig = useRef<Record<string, string>>({});
  /** Saves run one after another, so a slow one never lands after a newer one. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** The pending move on after picking an option. */
  const autoMove = useRef<number | null>(null);
  /** The page in the middle, to find its first box in. */
  const page = useRef<HTMLDivElement>(null);
  /** Taken the instant a send starts. State would not do: three clicks in one tick all read it as free. */
  const sendLock = useRef(false);

  /** What is in the box now. */
  const value = (question: ApiFormQuestion): Draft =>
    draft[question.id] ?? draftFrom(question);
  /** What was last saved. */
  const saved = (question: ApiFormQuestion): Draft =>
    savedHeld[question.id] ?? draftFrom(question);
  /** What will be on the record. */
  const onRecord = (question: ApiFormQuestion): Draft =>
    onRecordOf(question, draft[question.id], saved(question));

  const outstanding = review.questions.filter(
    (question) => question.required && !filled(question, onRecord(question)),
  );
  const answered = review.questions.filter((question) =>
    filled(question, onRecord(question)),
  ).length;

  /** The API says answers and Send would be refused right now, and why. See `ApiReviewDetail`. */
  const sendClosed = Boolean(review.sendBlockedBy);

  /** The period needs an overall mark and none has been picked. */
  const markMissing = withMark && markRequired && !mark;

  /** "Ready for a bigger role" with no reason yet: the API would refuse it at the send. */
  const potentialShort =
    withPotential && potentialNeedsReason(potential, potentialReason);

  /** Manager and peer forms get the language note beside the closing note; a self-appraisal does not. */
  const coaching = review.kind !== "SELF";
  /* A manager's comment is read by the same check as their written answers, so it is held to the same
     account of what would survive a dispute. Never the person's own words: a self-appraisal is not checked. */
  const languageTexts = coaching
    ? [
        ...review.questions.map((question) => onRecord(question).text ?? ""),
        ...review.questions.map((question) =>
          takesComment(question) ? (onRecord(question).comment ?? "") : "",
        ),
        summary,
      ]
    : undefined;

  /* Typing or attaching changes one thing about an answer and leaves the rest as it is, so it starts from
     what is held (this visit's draft, else the saved answer): a comment typed first must not hide the saved
     rating behind a draft that holds only the comment. */
  const patch = (question: ApiFormQuestion, next: Draft) => {
    setDraft((current) => ({
      ...current,
      [question.id]: {
        ...(current[question.id] ?? draftFrom(question)),
        ...next,
      },
    }));
  };

  /**
   * Send whatever has changed since the last save.
   *
   * Takes the draft as an argument rather than reading state, because it is
   * called from timers and key handlers that were made a render ago. Resolves
   * false when the save failed, so a caller that is about to leave can say so.
   */
  const flush = useCallback(
    (snapshot: Record<string, Draft>): Promise<boolean> => {
      const run = async (): Promise<boolean> => {
        const changed: {
          id: string;
          sig: string;
          held: Draft;
          body: AnswerBody;
        }[] = [];
        for (const question of review.questions) {
          const held = snapshot[question.id];
          if (!held) continue;
          const sig = sigOf(held);
          const known =
            savedSig.current[question.id] ?? sigOf(draftFrom(question));
          if (sig === known) continue;
          const body = answerBodyFor(question, held);
          if (body) {
            changed.push({ id: question.id, sig, held, body });
          } else {
            /* Nothing to send for an emptied box: the API takes no empty
               answer, so what was saved stands. Remembered, or it would be
               looked at again on every save for ever. */
            savedSig.current[question.id] = sig;
          }
        }
        if (changed.length === 0) return true;
        setSaveState("saving");
        try {
          await save(
            review.id,
            changed.map((entry) => entry.body),
          );
          for (const entry of changed) savedSig.current[entry.id] = entry.sig;
          setSavedHeld((current) => ({
            ...current,
            ...Object.fromEntries(changed.map((e) => [e.id, e.held])),
          }));
          setSaveState("saved");
          setFailed(null);
          return true;
        } catch (caught) {
          setSaveState("failed");
          setFailed(
            caught instanceof ApiError
              ? caught.message
              : "Your last answers did not save.",
          );
          return false;
        }
      };
      const next = queue.current.then(run);
      queue.current = next;
      return next;
    },
    [review.id, review.questions, save],
  );

  /* The newest draft and saver, for the two places that cannot wait for a
     render: leaving the page, and the tab going away. */
  const latest = useRef({ draft, flush });
  useEffect(() => {
    latest.current = { draft, flush };
  });

  /* Shortly after typing stops. */
  useEffect(() => {
    const timer = window.setTimeout(() => void flush(draft), 1200);
    return () => window.clearTimeout(timer);
  }, [draft, flush]);

  /* When the tab is hidden, which is how most people leave; when the page is
     left, by Back or a link, which unmounts this; and when it is closed. */
  useEffect(() => {
    const now = () => void latest.current.flush(latest.current.draft);
    const onHide = () => {
      if (document.visibilityState === "hidden") now();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", now);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", now);
      now();
    };
  }, []);

  /* The two boxes with nowhere to go before the send, and the page. */
  useEffect(() => {
    writeLocalDraft(review.id, {
      mark,
      summary,
      step: index,
      potential,
      potentialReason,
      markReason,
    });
  }, [review.id, mark, summary, index, potential, potentialReason, markReason]);

  /* A move queued by picking an option is for the page it was picked on. */
  useEffect(
    () => () => {
      if (autoMove.current !== null) window.clearTimeout(autoMove.current);
    },
    [index],
  );

  const current: Step = steps[index] ?? { kind: "intro" };

  /* What the footer offers on this page. Nothing in it can only refuse: see
     `footerAction`. */
  const optionalAndEmpty =
    (current.kind === "question" &&
      !current.question.required &&
      !filled(current.question, onRecord(current.question))) ||
    (current.kind === "mark" && !mark && !markRequired) ||
    (current.kind === "potential" && !potential) ||
    (current.kind === "summary" && !summary.trim());

  /* What this page still needs. "Ready for a bigger role" needs a reason because
     whoever decides a promotion reads it; the other two answers need nothing more.
     A comment that is too long is not sent, so it is shortened before going on. */
  const needsNow = (): Need | null => {
    if (current.kind === "mark") return markMissing ? "pick" : null;
    if (current.kind === "potential") return potentialShort ? "reason" : null;
    if (current.kind !== "question") return null;
    const question = current.question;
    if (commentOverLimit(question, draft[question.id], saved(question)))
      return "comment";
    if (!question.required || filled(question, onRecord(question))) return null;
    if (pickOptions(question, scale) !== null) return "pick";
    if (question.kind === "FILE") return "file";
    return waitingForRating(question, value(question)) ? "rating" : "words";
  };

  const need = needsNow();
  const left = answersLeft(outstanding.length, markMissing, potentialShort);
  const footer = footerAction({
    page: current.kind,
    resumed: start > 0,
    needs: need && neededWords(need),
    skippable: optionalAndEmpty,
    left,
    editing: walk === "one",
    sendClosed,
  });

  /* A page answered by pressing the key beside an option. */
  const picksByKey =
    (current.kind === "question" &&
      pickOptions(current.question, scale) !== null) ||
    current.kind === "mark";
  const hint = keyboardHint(
    current.kind,
    picksByKey,
    continueKeys(),
    !(current.kind === "question" && takesComment(current.question)),
  );

  /**
   * What the question page needs to draw and change this question's pins, or `null` when there is
   * nothing to draw and nothing that could ever be: no pins, nothing to add (the setting is off) and
   * nothing to take off (the review is not the person's own unsent self-appraisal).
   *
   * Where the person can take pins off, the section stays mounted even with none and nothing to add:
   * it draws nothing then, but it is the place focus lands when the last pin is taken off with the
   * setting off. Unmounting it the moment the last pin went left focus on the page, where this form's
   * keys act (a letter picks an answer, Enter goes on).
   */
  const pinningFor = (question: ApiFormQuestion): Pinning | null => {
    const held = pins.pinsFor(question.id);
    if (held.length === 0 && !pins.canAdd && !pins.canRemove) return null;
    return {
      pins: held,
      canAdd: pins.canAdd,
      canRemove: pins.canRemove,
      work: {
        subjectId: review.subjectId,
        cycleId: review.cycleId,
        periodStart: review.periodStart,
        periodEnd: review.periodEnd,
      },
      prompt: question.prompt,
      onPin: (issueId, note) => pins.pin(question.id, issueId, note),
      onUnpin: (pinId) => pins.unpin(question.id, pinId),
    };
  };

  const lastIndex = steps.length - 1;

  const go = (to: number, how: Walk = "order") => {
    const target = Math.min(Math.max(to, 0), lastIndex);
    setDirection(target >= index ? "forward" : "back");
    void flush(draft);
    setPressedEarly(false);
    setWalk(target === lastIndex ? "order" : how);
    setIndex(target);
  };

  /** One answer from the last page, and back to it. */
  const editOne = (where: ApiFormQuestion | "mark" | "potential" | "summary") =>
    go(
      steps.findIndex((step) =>
        typeof where === "string"
          ? step.kind === where
          : step.kind === "question" && step.question === where,
      ),
      "one",
    );

  /* Worth a second look, once there is nothing left to answer and it can be sent. */
  const beforeSending =
    current.kind !== "check" ||
    left > 0 ||
    review.sendBlockedBy ? null : review.kind === "MANAGER" ? (
      <BeforeSending
        reviewId={review.id}
        rating={withMark && mark ? Number(mark) : null}
        summary={summary}
        answers={JSON.stringify(
          review.questions.map((question) => {
            const { text, comment, rating } = onRecord(question);
            return [text, comment, rating];
          }),
        )}
        questions={review.questions}
        saved={() => flush(draft)}
        reason={markReason}
        onReason={setMarkReason}
        onEdit={editOne}
      />
    ) : review.kind === "SELF" ? (
      <ObjectivesToMention
        cycleId={review.cycleId}
        written={[
          ...review.questions.flatMap((question) => {
            const { text, comment } = onRecord(question);
            return [text ?? "", comment ?? ""];
          }),
          summary,
        ]}
        onAdd={() => editOne("summary")}
      />
    ) : null;

  /** The first page with an answer missing, or the last page when none is. */
  const firstMissing = (): number => {
    const open = steps.findIndex(
      (step) =>
        (step.kind === "question" && outstanding.includes(step.question)) ||
        (step.kind === "mark" && markMissing) ||
        (step.kind === "potential" && potentialShort),
    );
    return open === -1 ? lastIndex : open;
  };

  /** Where Next leads, which is not always the next page. */
  const onward = () => {
    if (walk === "one") go(lastIndex);
    else if (walk === "missing") go(firstMissing(), "missing");
    else go(index + 1);
  };

  const newestOnward = useRef(onward);
  useEffect(() => {
    newestOnward.current = onward;
  });

  const back = () => go(walk === "order" ? index - 1 : lastIndex);

  /** Pick an option, then move on after a beat, long enough to see it land. By
      then the pick has been drawn, so the newest `onward` knows about it. */
  const moveOnSoon = () => {
    if (autoMove.current !== null) window.clearTimeout(autoMove.current);
    autoMove.current = window.setTimeout(() => newestOnward.current(), 380);
  };

  const pick = (question: ApiFormQuestion, optionValue: string) => {
    /* Picking replaces the answer and keeps what is written beside it. */
    const comment = value(question).comment;
    setDraft({
      ...draft,
      [question.id]: {
        ...draftForPick(question, optionValue),
        ...(comment !== undefined ? { comment } : {}),
      },
    });
    /* A question that takes a comment does not move on by itself: the person may want to write one under
       the answer they have just picked, and a page that left in the middle of that would give them no time. */
    if (!takesComment(question)) moveOnSoon();
  };

  const pickMark = (optionValue: string) => {
    if (optionValue !== mark) setMarkReason("");
    setMark(optionValue);
    moveOnSoon();
  };

  const sendIt = async () => {
    if (sendLock.current || reading || sendClosed) return;
    if (left > 0) {
      /* The last page does not offer Send while an answer is missing; this is the
         same rule where a send is reached some other way. A browser draft can
         arrive there with a bigger role and no reason. */
      go(firstMissing(), "missing");
      return;
    }
    sendLock.current = true;
    setFailed(null);
    setSending(true);
    try {
      if (!(await flush(draft))) return;
      const body: SubmitReviewBody = {};
      if (withMark && mark) body.rating = Number(mark);
      if (summary.trim()) body.summary = summary.trim();
      if (review.kind === "MANAGER" && markReason.trim())
        body.markReason = markReason.trim();
      if (withPotential && potential) {
        body.potential = potential as "LOW" | "MEDIUM" | "HIGH";
        /* The reason belongs to "ready for a bigger role" and goes only beside it:
           one typed and then left behind by a change of answer is not sent. */
        if (potential === "HIGH" && potentialReason.trim())
          body.potentialReason = potentialReason.trim();
      }
      onSending(true);
      await send(review.id, body, []);
      clearLocalDraft(review.id);
      forgetAppraisalCheck();
      onSent({ answered, mark: withMark && mark ? mark : null });
    } catch (caught) {
      onSending(false);
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  };

  /**
   * The footer's button. From the last page it sends, but only when it is pressed
   * and never by a key (`byKey`). A page that is not finished says what it needs.
   */
  const advance = (byKey = false) => {
    if (footer.kind === "leave") {
      if (!byKey) void close();
      return;
    }
    if (current.kind === "check") {
      if (byKey) return;
      if (footer.kind === "send") void sendIt();
      else go(firstMissing(), "missing");
      return;
    }
    if (reading || footer.kind !== "go") return;
    if (need !== null) {
      setPressedEarly(true);
      page.current?.querySelector<HTMLElement>(NEEDED_BOX[need])?.focus();
      return;
    }
    onward();
  };

  const close = async () => {
    if (await flush(draft)) router.push("/performance");
  };

  /* The keys. Re-registered every render because it reads the current page, the
     current draft and the current handlers — and costs one listener. Typing in
     a box is left alone, except for Escape and Ctrl/⌘ Enter. A held key does
     nothing after its first press. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat) return;
      /* The picker for work to pin, and the drawer of finished work (with the
         flag dialog that opens on it), have the keyboard while they are open:
         every key, because Ctrl/⌘ Enter goes on even from inside a box, and
         pressing it to send a reason would move the form on behind both. Escape
         is theirs too — they close on it — and must not close the form as well. */
      if (pinOpen || workOpen || selfOpen) return;
      if (event.key === "Escape") {
        event.preventDefault();
        void close();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        advance(true);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const typing =
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (tag === "INPUT" && (target as HTMLInputElement).type !== "radio") ||
        Boolean(target?.isContentEditable);
      if (typing) return;

      const options:
        readonly { key?: string | undefined; value: string }[] | null =
        current.kind === "question"
          ? pickOptions(current.question, scale)
          : current.kind === "mark"
            ? ratingOptions(scale)
            : current.kind === "potential"
              ? POTENTIAL_OPTIONS
              : null;
      if (options) {
        const pressed = event.key.length === 1 ? event.key.toUpperCase() : "";
        /* An option past what one key can name has an empty key. Shift, Tab and
           the arrows press `""`, and must not pick it. */
        const hit =
          pressed === ""
            ? undefined
            : options.find((option) => option.key === pressed);
        if (hit) {
          event.preventDefault();
          if (current.kind === "question") pick(current.question, hit.value);
          else if (current.kind === "mark") pickMark(hit.value);
          else setPotential(hit.value);
          /* With the cursor already on an answer, take it to the one picked. */
          if (tag === "INPUT")
            page.current
              ?.querySelectorAll<HTMLElement>("input[type=radio]")
              [options.indexOf(hit)]?.focus();
          return;
        }
      }

      if (event.key === "Enter") {
        /* A focused button or link acts on Enter by itself. */
        if (tag === "BUTTON" || tag === "A") return;
        event.preventDefault();
        advance(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* "Saved" is about the answers to the questions. On the pages that ask for
     what is only held in this browser it would be a claim about the wrong thing,
     so the header says where that is, once there is something in it. */
  const onHeldPage =
    current.kind === "mark" ||
    current.kind === "potential" ||
    current.kind === "summary";
  const heldHere =
    (current.kind === "mark" && mark !== "") ||
    (current.kind === "potential" && potential !== "") ||
    (current.kind === "summary" && summary.trim() !== "");
  const kept = keptInBrowser(review.kind, {
    mark: withMark,
    potential: withPotential,
  });

  /* On a detour from the last page the bar stays where that page is. */
  const reached = walk === "order" ? index : lastIndex;
  const label =
    current.kind === "question"
      ? `Question ${String(current.position)} of ${String(review.questions.length)}`
      : current.kind === "intro"
        ? "Before you start"
        : current.kind === "mark"
          ? "Overall rating"
          : current.kind === "potential"
            ? "Potential"
            : current.kind === "summary"
              ? closingNoteWords(review.kind).row
              : "Check your answers";

  /* The self review shows what you did, and the manager's what they did: both
     read-only, one press away at the top. Peer feedback has none. */
  const ownReview = review.kind === "SELF";
  const showWork = ownReview || review.kind === "MANAGER";
  const firstName = review.subjectName.split(" ")[0] ?? review.subjectName;
  /* One word for the button and the drawer it opens. */
  const workWords = ownReview ? "Your work" : `${firstName}'s work`;
  const selfWords = `${firstName}'s self-appraisal`;
  /* What there is to look at while answering, the same on every page. */
  const looks = [
    ...(selfReview
      ? [{ label: selfWords, onSelect: () => setSelfOpen(true) }]
      : []),
    ...(showWork
      ? [{ label: workWords, onSelect: () => setWorkOpen(true) }]
      : []),
  ];
  const needed = pressedEarly && footer.kind === "go" ? footer.needs : null;
  /* With their answers to read beside the manager's, every page of the form is
     wider, so the title, both answers and the buttons keep one pair of edges. */
  const column = selfReview ? "max-w-2xl lg:max-w-5xl" : "max-w-2xl";

  /* A fixed frame: the bar, the progress line and the buttons stay where they
     are, and only the middle scrolls. On a phone a tall page would otherwise push
     Next off the screen. */
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-16 shrink-0 items-center gap-4 border-b border-line pr-3 pl-5 sm:h-18 sm:pr-5 sm:pl-7">
        <Logo size={24} className="max-sm:hidden" />
        <p className="min-w-0 truncate text-body-sm font-semibold text-ink sm:border-l sm:border-line sm:pl-4">
          {`${stageWords(review.kindLabel)} · ${ownReview ? review.cycleName : review.subjectName}`}
        </p>

        {/* Quiet, and only once there is something to say. */}
        <div
          aria-live="polite"
          className="ml-auto flex shrink-0 items-center text-body-sm text-muted"
        >
          {saveState === "saving" && "Saving"}
          {saveState === "saved" && !onHeldPage && "Saved"}
          {onHeldPage &&
            heldHere &&
            saveState !== "saving" &&
            saveState !== "failed" && (
              /* Not on a phone, where it takes half of the bar. */
              <span className="hidden items-center gap-1.5 sm:inline-flex">
                {KEPT_HERE_STATUS}
                <InfoTooltip
                  label="Where this is kept"
                  text={keptInBrowserLine(kept)}
                />
              </span>
            )}
          {saveState === "failed" && (
            <StatusLine tone="waiting">Not saved</StatusLine>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {looks.map((look) => (
            <Button
              key={look.label}
              size="sm"
              variant="outline"
              className="max-sm:hidden"
              onClick={look.onSelect}
            >
              {look.label}
            </Button>
          ))}
          {looks.length > 0 && (
            <RowActions
              label="Look something up"
              items={looks}
              className="sm:hidden"
            />
          )}
          <IconButton
            label="Save and close"
            className="bg-transparent"
            onClick={() => void close()}
          >
            <X aria-hidden="true" className="size-4.5" />
          </IconButton>
        </div>
      </header>

      <div
        role="progressbar"
        aria-label="How far through"
        aria-valuemin={0}
        aria-valuemax={lastIndex}
        aria-valuenow={reached}
        aria-valuetext={label}
        className="-mt-px h-0.5 shrink-0"
      >
        <div
          className="h-full bg-accent transition-[width] duration-300 ease-out"
          style={{ width: `${String((reached / lastIndex) * 100)}%` }}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {/* Keyed so each page arrives fresh: up from below going on, a plain
            fade coming back. Reduced motion collapses both. */}
        <div
          ref={page}
          key={current.kind === "question" ? current.question.id : current.kind}
          className={`mx-auto flex w-full ${column} flex-1 flex-col px-5 py-8 sm:py-12 ${current.kind === "check" ? "" : "sm:justify-center"} ${direction === "forward" ? "animate-rise" : "animate-fade"}`}
        >
          {current.kind === "intro" && <IntroStep review={review} />}
          {current.kind === "question" && (
            <QuestionStep
              question={current.question}
              progress={label}
              held={value(current.question)}
              reviewId={review.id}
              scale={scale}
              onServer={saved(current.question)}
              savedStays={savedAnswerStands(
                current.question,
                draft[current.question.id],
                saved(current.question),
              )}
              pinning={pinningFor(current.question)}
              onPinDialogChange={setPinOpen}
              selfBeside={selfBesideFor(selfReview, current.question.id)}
              onChange={(next) => patch(current.question, next)}
              onPick={(optionValue) => pick(current.question, optionValue)}
              onBusyChange={setReading}
            />
          )}
          {current.kind === "mark" && (
            <MarkStep
              scale={scale}
              mark={mark}
              onPick={pickMark}
              onClear={() => setMark("")}
              required={markRequired}
              appraiser={review.appraiser}
              held={review.rating != null}
            />
          )}
          {current.kind === "potential" && (
            <PotentialStep
              firstName={firstName}
              potential={potential}
              reason={potentialReason}
              onPick={setPotential}
              onClear={() => {
                setPotential("");
                setPotentialReason("");
              }}
              onReason={setPotentialReason}
            />
          )}
          {current.kind === "summary" && (
            <SummaryStep
              review={review}
              summary={summary}
              onChange={setSummary}
              development={development}
              {...(languageTexts ? { languageTexts } : {})}
            />
          )}
          {current.kind === "check" && (
            <CheckStep
              review={review}
              scale={scale}
              onRecord={onRecord}
              pinsFor={pins.pinsFor}
              withMark={withMark}
              markRequired={markRequired}
              mark={mark}
              withPotential={withPotential}
              potential={potential}
              potentialReason={potentialReason}
              summary={summary}
              outstanding={outstanding}
              onEdit={editOne}
              before={beforeSending}
            />
          )}
        </div>
      </div>

      <footer className="shrink-0 border-t border-line">
        <div
          className={`mx-auto flex w-full ${column} flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3`}
        >
          {/* Beside the buttons, so it is on screen however far down the page
              somebody is: at the top of a long page a failed send was invisible. */}
          {failed && (
            <p role="alert" className="basis-full text-body-sm text-ink">
              {failed}
              {saveState === "failed" && (
                <span className="ml-3 inline-flex gap-3">
                  <button
                    type="button"
                    onClick={() => void flush(draft)}
                    className={FOOTER_LINK}
                  >
                    Try again
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push("/performance")}
                    className={FOOTER_LINK}
                  >
                    Leave anyway
                  </button>
                </span>
              )}
            </p>
          )}
          {index > 0 && (
            <Button variant="outline" size="lg" onClick={back}>
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back
            </Button>
          )}
          {needed && (
            <p
              role="alert"
              className="text-body-sm text-ink max-sm:order-first max-sm:basis-full sm:ml-auto"
            >
              {needed}
            </p>
          )}
          <div
            className={`flex items-center gap-3 ${needed ? "max-sm:ml-auto" : "ml-auto"}`}
          >
            {hint && !needed && (
              <span className="hidden sm:inline-flex">
                <InfoTooltip label="Keyboard shortcuts" text={hint} />
              </span>
            )}
            <Button
              variant="accent"
              size="lg"
              loading={sending}
              disabled={reading}
              onClick={() => advance()}
            >
              {footer.kind === "send"
                ? SEND_WORDS[review.kind]
                : footer.kind === "leave"
                  ? "Back to performance"
                  : footer.label}
            </Button>
          </div>
        </div>
      </footer>

      {selfReview && (
        <Drawer
          open={selfOpen}
          onClose={() => setSelfOpen(false)}
          title={selfWords}
          size="lg"
        >
          <SelfReviewRead review={selfReview} />
        </Drawer>
      )}

      {showWork && (
        <Drawer
          open={workOpen}
          onClose={() => setWorkOpen(false)}
          title={workWords}
        >
          <div className="flex flex-col gap-6">
            {ownReview ? (
              <SelfEvidence />
            ) : (
              <SelfEvidence subjectId={review.subjectId} />
            )}
            <WorkThisCycle
              subjectId={review.subjectId}
              cycleId={review.cycleId}
              periodStart={review.periodStart}
              periodEnd={review.periodEnd}
              subjectName={review.subjectName}
              own={ownReview}
            />
            {/* The one line for a drawer with nothing in it, and only then: when the list and the
                objectives draw nothing this is the only child and shows. */}
            <p className="hidden text-body-sm text-muted only:block">
              Not recorded
            </p>
          </div>
        </Drawer>
      )}
    </div>
  );
}

/** The box a page is waiting for, so the cursor can be put in it. */
const NEEDED_BOX: Record<Need, string> = {
  pick: "input",
  words: "textarea",
  rating: "input[type=radio]",
  file: "button",
  comment: "textarea[aria-invalid]",
  reason: "textarea",
};

const FOOTER_LINK =
  "cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline";

const SEND_WORDS: Record<ApiReviewDetail["kind"], string> = {
  SELF: "Send your self-appraisal",
  MANAGER: "Send your review",
  PEER: "Send your feedback",
};
