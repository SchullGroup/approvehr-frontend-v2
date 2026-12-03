import { describe, expect, it } from "vitest";
import type { ApiFormQuestion } from "@/lib/api/performance";
import {
  ANSWER_COMMENT_MAX_LENGTH,
  ANSWER_COMMENT_TOO_LONG,
  commentChoiceBody,
  commentChoiceOf,
  commentCounter,
  commentProblem,
  commentToSend,
  commentTooLong,
  commentsOffer,
  commentsSettingOf,
  commentsTag,
  kindOffersComments,
  takesComment,
} from "@/lib/performance/answer-comments";
import { answerBodyFor, draftFrom } from "@/app/(app)/performance/review-parts";

/**
 * Comments with answers, as pure decisions: the limit and its counter, what is sent for a comment, and
 * the question's own setting. The server decides every rule; what is pinned here is what a screen draws
 * and sends, and that a server that says nothing is read as saying nothing.
 */

const rating = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion => ({
  id: "q1",
  competencyId: null,
  prompt: "How did the quarter go?",
  kind: "RATING",
  required: true,
  options: [],
  allowCustom: false,
  order: 0,
  answer: null,
  commentsAllowed: true,
  ...over,
});

describe("the limit", () => {
  it("is the server's thousand, said in the server's sentence", () => {
    expect(ANSWER_COMMENT_MAX_LENGTH).toBe(1000);
    expect(ANSWER_COMMENT_TOO_LONG).toBe("Keep it to 1000 characters.");
  });

  it("takes a thousand characters and refuses a thousand and one, counted after trimming", () => {
    expect(commentTooLong("a".repeat(1000))).toBe(false);
    expect(commentTooLong("a".repeat(1001))).toBe(true);
    expect(commentTooLong(`  ${"a".repeat(1000)}  `)).toBe(false);
    expect(commentProblem("a".repeat(1001))).toBe(
      "Keep it to 1000 characters.",
    );
    expect(commentProblem("a".repeat(1000))).toBeNull();
  });

  it("says how many only from nine hundred, so a short comment is not nagged", () => {
    expect(commentCounter("a".repeat(899))).toBeNull();
    expect(commentCounter("a".repeat(900))).toBe("900 of 1,000 characters");
    expect(commentCounter("a".repeat(1012))).toBe("1,012 of 1,000 characters");
  });
});

describe("whether a question takes a comment", () => {
  it("is what the server says on this form, and absent is not 'takes one'", () => {
    expect(takesComment({ commentsAllowed: true })).toBe(true);
    expect(takesComment({ commentsAllowed: false })).toBe(false);
    expect(takesComment({})).toBe(false);
  });
});

describe("what is sent for a comment", () => {
  const sent = (
    held: { comment?: string },
    question: Partial<ApiFormQuestion> = {},
  ) => commentToSend(rating(question), held);

  it("sends the text, trimmed", () => {
    expect(sent({ comment: "  A good quarter.  " })).toBe("A good quarter.");
  });

  it("sends no key for a comment nobody touched", () => {
    expect(sent({})).toBeUndefined();
  });

  it("clears what was saved when the box is emptied, and sends nothing for a blank where none was", () => {
    const saved = {
      answer: {
        ratingValue: 4,
        textValue: null,
        choiceValue: null,
        boolValue: null,
        comment: "Before",
        attachment: null,
        answeredAt: "2026-12-01T10:00:00Z",
      },
    };
    expect(sent({ comment: "" }, saved)).toBeNull();
    expect(sent({ comment: "   " }, saved)).toBeNull();
    expect(sent({ comment: "" })).toBeUndefined();
    expect(sent({ comment: "   " })).toBeUndefined();
  });

  it("sends none where the server did not say the question takes one", () => {
    expect(
      sent({ comment: "Hello" }, { commentsAllowed: false }),
    ).toBeUndefined();
    expect(
      sent({ comment: "Hello" }, { commentsAllowed: undefined }),
    ).toBeUndefined();
  });

  it("never sends a comment that is over the limit", () => {
    expect(sent({ comment: "a".repeat(1001) })).toBeUndefined();
    expect(sent({ comment: "a".repeat(1000) })).toHaveLength(1000);
  });
});

describe("the body of an answer", () => {
  it("carries the comment with the answer, in one request", () => {
    expect(
      answerBodyFor(rating(), { rating: "4", comment: "Steady." }),
    ).toEqual({
      questionId: "q1",
      ratingValue: 4,
      comment: "Steady.",
    });
  });

  it("sends a comment for a yes or no and a pick", () => {
    expect(
      answerBodyFor(rating({ kind: "BOOLEAN" }), {
        bool: "yes",
        comment: "On time.",
      }),
    ).toEqual({ questionId: "q1", boolValue: true, comment: "On time." });
    expect(
      answerBodyFor(rating({ kind: "CHOICE", options: ["A", "B"] }), {
        choice: "A",
        comment: "Clean.",
      }),
    ).toEqual({ questionId: "q1", choiceValue: "A", comment: "Clean." });
  });

  it("never sends a comment alone: with no answer there is no request at all", () => {
    expect(answerBodyFor(rating(), { comment: "Steady." })).toBeNull();
  });

  it("leaves the key out when nothing was written, so an older server is never sent one", () => {
    expect(answerBodyFor(rating(), { rating: "4" })).toEqual({
      questionId: "q1",
      ratingValue: 4,
    });
    expect(
      answerBodyFor(rating({ commentsAllowed: undefined }), {
        rating: "4",
        comment: "Steady.",
      }),
    ).toEqual({ questionId: "q1", ratingValue: 4 });
  });

  it("reads a saved comment back into the draft, and none where the server sent none", () => {
    const answer = {
      ratingValue: 4,
      textValue: null,
      choiceValue: null,
      boolValue: null,
      attachment: null,
      answeredAt: "2026-12-01T10:00:00Z",
    };
    expect(
      draftFrom(rating({ answer: { ...answer, comment: "Saved." } })).comment,
    ).toBe("Saved.");
    expect(draftFrom(rating({ answer })).comment).toBeUndefined();
    expect(
      draftFrom(rating({ answer: { ...answer, comment: null } })).comment,
    ).toBeUndefined();
  });
});

describe("a question's own setting", () => {
  it("reads null and absent as following the period", () => {
    expect(commentChoiceOf({ allowComment: true })).toBe("allow");
    expect(commentChoiceOf({ allowComment: false })).toBe("none");
    expect(commentChoiceOf({ allowComment: null })).toBe("follow");
    expect(commentChoiceOf({})).toBe("follow");
  });

  it("sends true or false for an override, and null to take one off", () => {
    expect(commentChoiceBody("allow")).toBe(true);
    expect(commentChoiceBody("none")).toBe(false);
    expect(commentChoiceBody("follow")).toBeNull();
  });

  it("is offered for a rating, a yes or no and a pick, and never for words or a file", () => {
    expect(
      (["RATING", "BOOLEAN", "CHOICE", "TEXT", "FILE"] as const).filter(
        kindOffersComments,
      ),
    ).toEqual(["RATING", "BOOLEAN", "CHOICE"]);
  });

  it("is drawn only where the server says something, shut once the period has started", () => {
    const offer = (over: Partial<Parameters<typeof commentsOffer>[0]> = {}) =>
      commentsOffer({
        kind: "RATING",
        periodSays: false,
        questionSays: undefined,
        started: false,
        ...over,
      });
    expect(offer()).toEqual({ state: "offered" });
    expect(offer({ kind: "TEXT" })).toEqual({ state: "hidden" });
    expect(offer({ kind: "FILE" })).toEqual({ state: "hidden" });
    expect(offer({ periodSays: undefined })).toEqual({ state: "hidden" });
    expect(offer({ periodSays: undefined, questionSays: null })).toEqual({
      state: "offered",
    });
    expect(offer({ started: true })).toEqual({
      state: "locked",
      reason: "Fixed when the period started.",
    });
  });

  it("is tagged in a list only when it differs from the period", () => {
    const tag = (
      allowComment: boolean | null | undefined,
      periodSays: boolean | undefined,
      kind: "RATING" | "TEXT" = "RATING",
    ) => commentsTag({ allowComment, kind }, periodSays);
    expect(tag(true, false)).toBe("Comments on");
    expect(tag(false, true)).toBe("No comments");
    /* quiet: follows the period, or says what the period says */
    expect(tag(null, true)).toBeNull();
    expect(tag(undefined, true)).toBeNull();
    expect(tag(true, true)).toBeNull();
    expect(tag(false, false)).toBeNull();
    /* nothing where the server did not say what the period is, or for a kind that takes none */
    expect(tag(true, undefined)).toBeNull();
    expect(tag(true, false, "TEXT")).toBeNull();
  });
});

describe("the period's setting", () => {
  it("has three states: on, off, and not said", () => {
    expect(commentsSettingOf({ allowAnswerComments: true })).toBe("on");
    expect(commentsSettingOf({ allowAnswerComments: false })).toBe("off");
    expect(commentsSettingOf({})).toBe("not said");
  });
});
