"use client";

import { Field, Select } from "@/components/ui";
import type { QuestionSides } from "@/lib/api/performance";
import {
  COUNTS_FOR_CHOICES,
  COUNTS_FOR_LABEL,
  COUNTS_MANAGER_ONLY_WORDS,
  RATED_BY_CHOICES,
  RATED_BY_LABEL,
  RATED_BY_WORDS,
  type CountsForOffer,
  type RatedByOffer,
} from "@/lib/performance/question-sides";

/**
 * The two choices a question gets about its score beyond the switch: whose answer counts, for a
 * question asked of both, and who rates a written answer.
 *
 * Both are drawn by the Add questions step and by the Questions dialog, so a question reads the same
 * wherever it is written. Neither decides a rule: whether it is offered is `countsForOffer` and
 * `ratedByOffer` in `lib/performance/question-sides.ts`, and what each means is the API's own sentence,
 * said under the control while it matters and never behind an icon, because it changes what a score
 * is made of.
 */

/**
 * "Counts towards the score" as three choices: both, the manager only, or not at all. Shut, with the
 * API's reason beside it, once the period has started, and showing what is saved.
 */
export function CountsForField({
  offer,
  value,
  onChange,
  disabled = false,
}: {
  offer: Exclude<CountsForOffer, { state: "switch" }>;
  value: QuestionSides;
  onChange: (next: QuestionSides) => void;
  /** A save is under way. */
  disabled?: boolean;
}) {
  const locked = offer.state === "locked";
  return (
    <div className="flex flex-col gap-1.5">
      <Field label={COUNTS_FOR_LABEL}>
        <Select
          value={value}
          disabled={locked || disabled}
          onChange={(event) => onChange(event.target.value as QuestionSides)}
        >
          {COUNTS_FOR_CHOICES.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </Select>
      </Field>
      {locked && <p className="text-meta text-muted">{offer.reason}</p>}
      {value === "MANAGER" && (
        <p className="text-meta text-muted">{COUNTS_MANAGER_ONLY_WORDS}</p>
      )}
    </div>
  );
}

/**
 * "Rated by", for a written answer: nobody, the manager, or both. A rating on the five rating names then
 * sits beside the words, and the rating is what counts. Shut, with the API's reason beside it, once the
 * period has started.
 */
export function RatedByField({
  offer,
  value,
  onChange,
  disabled = false,
}: {
  offer: Exclude<RatedByOffer, { state: "hidden" }>;
  value: QuestionSides;
  onChange: (next: QuestionSides) => void;
  disabled?: boolean;
}) {
  const locked = offer.state === "locked";
  const open = offer.state === "offered" ? offer.choices : null;
  return (
    <div className="flex flex-col gap-1.5">
      <Field label={RATED_BY_LABEL}>
        <Select
          value={value}
          disabled={locked || disabled}
          onChange={(event) => onChange(event.target.value as QuestionSides)}
        >
          {RATED_BY_CHOICES.filter(
            (choice) => open === null || open.includes(choice.value),
          ).map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </Select>
      </Field>
      {locked && <p className="text-meta text-muted">{offer.reason}</p>}
      {value !== "NONE" && (
        <p className="text-meta text-muted">{RATED_BY_WORDS}</p>
      )}
    </div>
  );
}
