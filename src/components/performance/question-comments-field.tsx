"use client";

import { Field, Select } from "@/components/ui";
import {
  COMMENT_CHOICES,
  COMMENTS_FIELD,
  type CommentChoice,
  type CommentsOffer,
} from "@/lib/performance/answer-comments";

/**
 * "Comments on this question": the question's own say on whether an answer can carry a comment, beside
 * the period's.
 *
 * Follow the period (the default), Allow comments, or No comments. Drawn by the Add questions step and by
 * the Questions dialog, so a question reads the same wherever it is written. Neither decides a rule:
 * whether it is offered is `commentsOffer`, and a refusal is the API's own sentence, shown as it comes.
 *
 * - Nothing for a kind that takes no comment, and nothing where the server did not say (it would look saved
 *   and change nothing).
 * - Shut once the period has started, with the reason beside it, showing what is saved: the answers were
 *   given under the rule it started with.
 * - One short line says what "Follow the period" means right now, only where the server says what the
 *   period is. It does not say what a comment is: the period's own setting does.
 */
export function CommentsField({
  offer,
  choice,
  onChange,
  periodSays,
  disabled = false,
}: {
  offer: CommentsOffer;
  choice: CommentChoice;
  onChange: (next: CommentChoice) => void;
  /** The period's setting as the server says it, or undefined when it does not. */
  periodSays: boolean | undefined;
  /** A save is under way. */
  disabled?: boolean;
}) {
  if (offer.state === "hidden") return null;
  const locked = offer.state === "locked";
  /* What "Follow the period" means is a hint, so it sits behind the field's own help mark. Why a control
     is shut is not: that is text on the page, beside the control it explains. */
  const help =
    locked || periodSays === undefined
      ? undefined
      : `Following the period means comments are ${periodSays ? "on" : "off"}.`;
  return (
    <Field label={COMMENTS_FIELD} {...(help ? { help } : {})}>
      <Select
        value={choice}
        disabled={locked || disabled}
        onChange={(event) => onChange(event.target.value as CommentChoice)}
      >
        {COMMENT_CHOICES.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      {locked && <p className="mt-1 text-meta text-muted">{offer.reason}</p>}
    </Field>
  );
}
