"use client";

import { Plus, X } from "lucide-react";
import { Button, IconButton, Input, Switch } from "@/components/ui";
import {
  MAX_CHOICE_LENGTH,
  MAX_CHOICES,
} from "@/lib/performance/question-limits";
import type { ChoiceDraft, ChoiceProblem } from "@/lib/performance/answer-kind";
import {
  COUNTS_LABEL,
  newRowKey,
  type CountsOffer,
} from "@/lib/performance/question-scoring";

/**
 * The two controls a question gets for scoring: the box that makes its answer count, and, for a pick
 * question, the choices with what each is worth.
 *
 * Both are drawn by the Add questions step and by the Questions dialog, so a question reads the same
 * wherever it is written. Neither decides a rule: whether the box is offered is
 * `countsOffer` in `lib/performance/question-scoring.ts`, and a refusal is the API's own sentence,
 * shown beside the control it is about.
 */

/**
 * "Counts towards the score", a switch that starts on for a new question. Nothing when the question
 * is general (it sits in no section, which the Section it is filed under already says). Shut, with
 * the reason beside it, when it cannot change: the period has started, or the answer is words or a
 * file. It shows what is saved when it is shut. Where the form can still change the answer it also
 * says how to open it (`wayOut`), on a line of its own under the reason.
 */
export function CountsField({
  offer,
  checked,
  onChange,
  disabled = false,
  wayOut,
}: {
  offer: CountsOffer;
  checked: boolean;
  onChange: (next: boolean) => void;
  /** A save is under way. */
  disabled?: boolean;
  /**
   * What to do about a switch that is shut, on a line of its own under the reason, which stays the API's
   * own sentence. Only for a form that can still change the answer.
   */
  wayOut?: string;
}) {
  if (offer.state === "hidden") return null;
  const locked = offer.state === "locked";
  return (
    <Switch
      label={COUNTS_LABEL}
      checked={checked}
      disabled={locked || disabled}
      {...(locked
        ? {
            description: (
              <>
                {offer.reason}
                {wayOut ? <span className="mt-0.5 block">{wayOut}</span> : null}
              </>
            ),
          }
        : {})}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

/**
 * The choices of a pick question. A label for each, and, where the question counts, a score in
 * percent beside it: 0 to 100 with up to two decimals, which is exactly a basis point, so nothing a
 * field can produce is a figure the body has to lose. A bad one is refused, never clamped, and a
 * blank is not a score of nothing.
 *
 * - `scored`: the score fields are drawn.
 * - `scoresLocked`: the scores read as they are saved and cannot be typed over. Their number cannot
 *   change either, so a row has no remove and the list has no add. A label can still be corrected.
 * - `problems`: what is wrong, by field, said only once somebody has tried to save.
 * - `suggestions`: phrases offered as one-click adds, where a company has a bank of them.
 */
export function QuestionChoices({
  rows,
  onChange,
  scored,
  scoresLocked = false,
  problems = [],
  suggestions = [],
  disabled = false,
  footer = null,
}: {
  rows: ChoiceDraft[];
  onChange: (next: ChoiceDraft[]) => void;
  scored: boolean;
  scoresLocked?: boolean;
  problems?: readonly ChoiceProblem[];
  suggestions?: readonly string[];
  disabled?: boolean;
  /** Something that belongs inside the same box, under the list: a box about the typed answer. */
  footer?: React.ReactNode;
}) {
  const setRow = (
    key: string,
    patch: Partial<Pick<ChoiceDraft, "label" | "score">>,
  ) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const full = rows.length >= MAX_CHOICES;
  const countProblem = problems.find((problem) => problem.field === "count");
  const forRow = (key: string) =>
    problems.filter((problem) => "key" in problem && problem.key === key);
  /* A list whose scores cannot change cannot gain or lose a choice either; a pick question that
     does not count has no scores to hold still, and stays editable. */
  const fixedList = scored && scoresLocked;

  return (
    <div className="flex flex-col gap-3 rounded-md border border-line bg-canvas p-3">
      <span className="text-body-sm font-medium text-ink">Choices</span>
      {scored && (
        <p className="text-meta text-muted">
          Each choice is worth a score from 0% to 100%. People answering see the
          choices and never the scores.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {rows.map((row, index) => {
          const number = index + 1;
          const own = forRow(row.key);
          const badLabel = own.some((problem) => problem.field === "label");
          const badScore = own.some((problem) => problem.field === "score");
          return (
            <li key={row.key} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1 basis-32">
                  <Input
                    aria-label={`Choice ${String(number)}`}
                    placeholder={`Choice ${String(number)}`}
                    value={row.label}
                    maxLength={MAX_CHOICE_LENGTH}
                    aria-invalid={badLabel || undefined}
                    disabled={disabled}
                    onChange={(event) =>
                      setRow(row.key, { label: event.target.value })
                    }
                  />
                </div>
                {scored && (
                  <div className="w-24 shrink-0">
                    <Input
                      aria-label={`Score for choice ${String(number)}, as a percentage`}
                      placeholder="Score, %"
                      inputMode="decimal"
                      value={row.score}
                      aria-invalid={badScore || undefined}
                      disabled={disabled || scoresLocked}
                      onChange={(event) =>
                        setRow(row.key, { score: event.target.value })
                      }
                    />
                  </div>
                )}
                {!fixedList && rows.length > 2 && (
                  <IconButton
                    type="button"
                    label={`Remove choice ${String(number)}`}
                    disabled={disabled}
                    onClick={() =>
                      onChange(rows.filter((one) => one.key !== row.key))
                    }
                  >
                    <X aria-hidden="true" />
                  </IconButton>
                )}
              </div>
              {own.map((problem) => (
                <p
                  key={`${problem.field}-${problem.message}`}
                  className="text-body-sm text-danger-text"
                >
                  {problem.message}
                </p>
              ))}
            </li>
          );
        })}
      </ul>
      {countProblem && (
        <p className="text-body-sm text-danger-text">{countProblem.message}</p>
      )}
      {!fixedList && (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={full || disabled}
            onClick={() =>
              onChange([...rows, { key: newRowKey(), label: "", score: "" }])
            }
          >
            <Plus aria-hidden="true" className="size-3.5" />
            Add a choice
          </Button>
          {full && (
            <span className="text-meta text-muted">
              Ten is the most a question can have.
            </span>
          )}
        </span>
      )}
      {!fixedList && suggestions.length > 0 && !full && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-3">
          <span className="text-meta text-muted">
            Suggested phrasing (click to add)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.slice(0, 8).map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() =>
                  onChange([
                    ...rows.filter((row) => row.label.trim() !== ""),
                    { key: newRowKey(), label: phrase, score: "" },
                  ])
                }
                className="rounded-full border border-line px-2.5 py-1 text-meta text-body hover:bg-canvas-soft"
              >
                {phrase}
              </button>
            ))}
          </div>
        </div>
      )}
      {footer}
    </div>
  );
}
