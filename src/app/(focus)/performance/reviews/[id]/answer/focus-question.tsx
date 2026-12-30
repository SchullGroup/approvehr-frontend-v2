"use client";

import { Fragment, useEffect, useRef } from "react";
import { FileField, RadioCard, RatingScale } from "@/components/ui";
import type { ApiFormQuestion, ApiRatingScale } from "@/lib/api/performance";
import {
  AttachedEvidence,
  type Draft,
} from "@/app/(app)/performance/review-parts";
import type { InlineFile } from "@/lib/api/uploads";
import {
  EVIDENCE_ASKING_HELP,
  EVIDENCE_REPLACING_HELP,
  keptFileOf,
  sameFile,
} from "@/lib/performance/evidence";
import { isScoredPick } from "@/lib/performance/scored-pick";
import {
  isSubsectionQuestion,
  questionKind,
  subsectionLevels,
  type SubsectionQuestion,
} from "@/lib/performance/subsection-answer";
import { TEXT_LIMIT } from "./focus-logic";

/**
 * The input for one question, big enough to be the only thing on the page.
 *
 * What a question *is* — its kinds, how a draft becomes an answer, what counts
 * as filled — stays in `review-parts.tsx`, shared with the record. This file
 * only decides what it looks like when it has the page to itself, and which keys
 * pick which option.
 */

/** One pickable option, with the key that picks it. */
export type PickOption = {
  value: string;
  label: string;
  /** What the option means, where it has a longer explanation. */
  meaning?: string;
  key: string;
  /** Set on a rating: the list is then drawn as numbered buttons on one line. */
  level?: number;
};

/** A, B, C… for the Nth option of a list. */
const letter = (index: number) => String.fromCharCode(65 + index);

/** The company's own rating scale as options, each picked with its number. */
export function ratingOptions(scale: ApiRatingScale): PickOption[] {
  return scale.levels
    .filter((entry) => entry.level >= 0 && entry.level <= 9)
    .map((entry) => ({
      value: String(entry.level),
      label: entry.label,
      ...(entry.meaning ? { meaning: entry.meaning } : {}),
      key: String(entry.level),
      level: entry.level,
    }));
}

const yesNo = (): PickOption[] => [
  { value: "yes", label: "Yes", key: "Y" },
  { value: "no", label: "No", key: "N" },
];

/**
 * The options of a directly rated subsection's own question.
 *
 * **Drawn from the subsection**: a level for each of its own levels, 1 to its own
 * ceiling, however many words the company's scale has; a yes or no; or its
 * choices, with the choice's **id** as the value so two choices that share a label
 * stay two options and what is sent is the id. A digit picks a level and a letter
 * picks a choice, and one past what a single key can name has no key at all
 * (`""`, which the key handler never matches) rather than being left out of the
 * list: a tenth level and a twenty-seventh choice are still answers somebody gave.
 *
 * A subsection answered in words has nothing to pick: `null`, which is what sends
 * the question to the box to write in, exactly as an ordinary text question goes.
 */
function subsectionPickOptions(
  question: SubsectionQuestion,
  scale: ApiRatingScale,
): PickOption[] | null {
  const { subsection } = question;
  switch (subsection.answerKind) {
    case "RATING":
      return subsectionLevels(subsection.scaleMax, scale).map((entry) => ({
        value: String(entry.level),
        label:
          entry.words ??
          `${String(entry.level)} of ${String(subsection.scaleMax)}`,
        ...(entry.meaning ? { meaning: entry.meaning } : {}),
        key: entry.level <= 9 ? String(entry.level) : "",
        level: entry.level,
      }));
    case "BOOLEAN":
      return yesNo();
    case "CHOICE":
      return subsection.choices.map((choice, index) => ({
        value: choice.id,
        label: choice.label,
        key: index < 26 ? letter(index) : "",
      }));
    case "TEXT":
      return null;
  }
}

/**
 * The options of a one-of-several question, or null for any other kind.
 *
 * A rating is picked with its number, because that is how people say it out
 * loud ("I gave her a four"); a yes/no with Y and N; a list with letters.
 */
export function pickOptions(
  question: ApiFormQuestion,
  scale: ApiRatingScale,
): PickOption[] | null {
  if (isSubsectionQuestion(question)) {
    return subsectionPickOptions(question, scale);
  }
  if (question.kind === "RATING") return ratingOptions(scale);
  if (question.kind === "BOOLEAN") return yesNo();
  /* A pick question that counts towards the score: the choice's **id** is the value, so two
     choices that share a label stay two options and what is sent is the id. One past what a
     single key can name has no key (`""`, which the key handler never matches) and is still an
     answer somebody gave. A person is never shown what a choice is worth. */
  if (isScoredPick(question)) {
    return question.choices.map((choice, index) => ({
      value: choice.id,
      label: choice.label,
      key: index < 26 ? letter(index) : "",
    }));
  }
  if (question.kind === "CHOICE") {
    return question.options.slice(0, 26).map((option, index) => ({
      value: option,
      label: option,
      key: letter(index),
    }));
  }
  return null;
}

/** The draft that picking `value` makes. */
export function draftForPick(question: ApiFormQuestion, value: string): Draft {
  const kind = questionKind(question);
  if (kind === "RATING") return { rating: value };
  if (kind === "BOOLEAN") return { bool: value };
  return { choice: value };
}

/** Which option a draft currently has picked. */
export function pickedValue(
  question: ApiFormQuestion,
  held: Draft,
): string | undefined {
  const kind = questionKind(question);
  if (kind === "RATING") return held.rating;
  if (kind === "BOOLEAN") return held.bool;
  return held.choice;
}

function KeyBadge({ children }: { children: string }) {
  return (
    <span className="inline-flex size-6 items-center justify-center rounded-md border border-line bg-surface text-meta font-medium text-muted">
      {children}
    </span>
  );
}

/**
 * The numbered buttons with each name over its own number, where there is room
 * for the names in one line; in a narrow place, the same names as the usual
 * legend. The names were one running line over the buttons, and a person had to
 * count along both to know what they were pressing.
 */
function NamedScale({
  levels,
  value,
  ...rest
}: {
  name: string;
  label?: string;
  levels: { level: number; label: string }[];
  value: number | null;
  onChange: (level: number) => void;
}) {
  return (
    <div className="@container flex flex-col gap-2">
      {/* The usual legend, kept from breaking between a number and its name. */}
      <p className="text-body-sm text-muted @lg:hidden">
        {levels.map((one, at) => (
          <Fragment key={one.level}>
            <span className="inline-block">{`${String(one.level)} ${one.label}${at < levels.length - 1 ? " ·" : ""}`}</span>{" "}
          </Fragment>
        ))}
      </p>
      <div
        aria-hidden="true"
        className="hidden items-end gap-2 @lg:grid"
        style={{
          gridTemplateColumns: `repeat(${String(levels.length)}, minmax(0, 1fr))`,
        }}
      >
        {levels.map((one) => (
          <span
            key={one.level}
            className={`text-center text-body-sm text-balance ${value === one.level ? "font-medium text-ink" : "text-muted"}`}
          >
            {one.label}
          </span>
        ))}
      </div>
      {/* A hairline is too faint an edge for something to press, in dark most
          of all, so these take the form-field line. */}
      <RatingScale
        legend={false}
        levels={levels}
        value={value}
        className="[&_label]:border-control-line"
        {...rest}
      />
    </div>
  );
}

/**
 * Options as large cards, with their keys.
 *
 * `RadioCard` is the shared choice card, so a checked option looks the same
 * wherever somebody picks one. The key sits in the card's icon slot.
 */
export function PickList({
  name,
  options,
  value,
  onPick,
  columns = 1,
}: {
  name: string;
  options: PickOption[];
  value: string | undefined;
  onPick: (value: string) => void;
  columns?: 1 | 2;
}) {
  /* A rating is numbered buttons on one line with the names in a legend, the
     same everywhere somebody grades (owner, 24 Nov 2026). */
  if (options.length > 0 && options.every((o) => o.level !== undefined)) {
    return (
      <NamedScale
        name={name}
        levels={options.map((o) => ({
          level: o.level as number,
          label: o.label,
        }))}
        value={value === undefined ? null : Number(value)}
        onChange={(level) => onPick(String(level))}
      />
    );
  }
  return (
    <div
      role="radiogroup"
      className={`grid gap-3 [&_label]:border-control-line${columns === 2 ? " sm:grid-cols-2" : ""}`}
    >
      {options.map((option) => (
        <RadioCard
          key={option.value}
          name={name}
          value={option.value}
          label={option.label}
          {...(option.meaning ? { description: option.meaning } : {})}
          {...(option.key ? { icon: <KeyBadge>{option.key}</KeyBadge> } : {})}
          checked={value === option.value}
          onChange={() => onPick(option.value)}
        />
      ))}
    </div>
  );
}

/**
 * A paragraph box with no box: a line to write on.
 *
 * Grows with what is typed rather than scrolling inside itself, so a long
 * answer reads as a page and not as a small window onto one.
 */
export function WriteBox({
  value,
  onChange,
  labelledBy,
  placeholder = "Type your answer here",
  limit = TEXT_LIMIT,
}: {
  value: string;
  onChange: (next: string) => void;
  labelledBy: string;
  placeholder?: string;
  /** The most the server takes in this box. */
  limit?: number;
}) {
  const box = useRef<HTMLTextAreaElement>(null);

  /* Fit the box to its text. A DOM measurement, not state: nothing about it
     needs to be rendered, only applied. */
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${String(element.scrollHeight)}px`;
  }, [value]);

  /* Arriving on a writing step puts the cursor in it. */
  useEffect(() => {
    box.current?.focus();
  }, []);

  /* The API refuses more than this, and it refuses the whole save — so a
     person who had written past it would have had nothing save, and no way to
     see why. The box stops at the limit, and says how close they are once they
     are near it. */
  const nearLimit = value.length >= limit * 0.9;

  return (
    <div>
      <textarea
        ref={box}
        rows={2}
        value={value}
        maxLength={limit}
        aria-labelledby={labelledBy}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="block max-h-[60dvh] min-h-24 w-full resize-none overflow-y-auto border-0 border-b-2 border-control-line bg-transparent px-0 py-2 text-lead text-ink placeholder:text-muted focus:border-accent focus:outline-none"
      />
      {nearLimit && (
        <p
          className={`mt-1.5 text-meta ${value.length >= limit ? "font-medium text-warning-text" : "text-muted"}`}
        >
          {value.length.toLocaleString("en-GB")} of{" "}
          {limit.toLocaleString("en-GB")} characters
        </p>
      )}
    </div>
  );
}

/**
 * The answer to a question that asks for a file.
 *
 * Three states, and the screen says which one it is in:
 *
 * - **Chosen and not saved yet.** The name and size, a Remove, and the picker to choose another.
 *   Saving follows the typing pause like every other answer, so this is a short window, and a file
 *   taken back inside it is simply never sent.
 * - **Saved.** On the record, in this visit or an earlier one: the name, the size, an Open, and the
 *   picker to replace it. **No Remove**: nothing on the API takes a saved file off an answer (a file
 *   replaces and is never deleted), and a button that only cleared the screen would leave the file where
 *   it was and tell the person otherwise. The help line says so in words.
 * - **Nothing.** The picker alone.
 *
 * What the server holds is the file saved in this visit if there is one, else the record the page loaded
 * with, because the record is read once and is stale after a save.
 */
export function EvidenceAnswer({
  question,
  picked,
  savedFile,
  reviewId,
  onAttached,
  onBusyChange,
}: {
  question: ApiFormQuestion;
  /** The file chosen in this visit, saved or not. */
  picked: InlineFile | null;
  /** The file this visit's last save sent, so a chosen file that is that one is known to be kept. */
  savedFile: InlineFile | null;
  reviewId: string;
  onAttached: (file: InlineFile | null) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const kept = keptFileOf(savedFile, question.answer?.attachment);
  const pending = picked !== null && !sameFile(picked, savedFile);
  return (
    <div className="flex flex-col gap-3">
      <FileField
        label="Attach a file"
        help={kept ? EVIDENCE_REPLACING_HELP : EVIDENCE_ASKING_HELP}
        restrictTypes
        held={pending ? picked : null}
        replacing={kept !== null}
        onAttached={onAttached}
        onBusyChange={onBusyChange}
      />
      {kept && !pending && (
        <AttachedEvidence
          reviewId={reviewId}
          questionId={question.id}
          attachment={kept}
        />
      )}
    </div>
  );
}

export function FocusQuestion({
  question,
  held,
  reviewId,
  headingId,
  scale,
  onServer,
  onChange,
  onPick,
  onBusyChange,
}: {
  question: ApiFormQuestion;
  held: Draft;
  reviewId: string;
  /** Read once by the form and handed down, not asked for again on every page. */
  scale: ApiRatingScale;
  /**
   * What the server holds for this question from a save in this visit, or nothing. The page loaded once,
   * so its record is stale after a save: this is how a file saved a moment ago is known to be saved.
   */
  onServer?: Draft;
  /** The id of the heading that carries the prompt, for the field's label. */
  headingId: string;
  /** A change that is not a pick: typing, or a file. */
  onChange: (next: Draft) => void;
  /** A pick from a list. The page moves on shortly after one. */
  onPick: (value: string) => void;
  /** So the page can hold Send while a file is still being read. */
  onBusyChange: (busy: boolean) => void;
}) {
  const options = pickOptions(question, scale);

  if (options) {
    return (
      <PickList
        name={`question-${question.id}`}
        options={options}
        value={pickedValue(question, held)}
        onPick={onPick}
        columns={questionKind(question) === "BOOLEAN" ? 2 : 1}
      />
    );
  }

  if (question.kind === "FILE") {
    return (
      <EvidenceAnswer
        question={question}
        picked={held.file ?? null}
        savedFile={onServer?.file ?? null}
        reviewId={reviewId}
        onAttached={(file) => onChange({ file: file ?? undefined })}
        onBusyChange={onBusyChange}
      />
    );
  }

  const box = (
    <WriteBox
      value={held.text ?? ""}
      onChange={(text) => onChange({ text })}
      labelledBy={headingId}
    />
  );
  /* A written question this form rates carries a rating on the five rating names beside the words. */
  if (question.kind !== "TEXT" || question.takesRating !== true) return box;
  return (
    <div className="flex flex-col gap-6">
      {box}
      <RatingBesideWords
        question={question}
        held={held}
        scale={scale}
        onChange={onChange}
      />
    </div>
  );
}

/**
 * The rating that goes with a written answer: the company's own rating names, numbered, under the words.
 *
 * A change here is a change to the draft like typing is and not a pick: the page does not move on when a
 * rating is chosen, because the words may still be coming. Next says so when one is still needed.
 */
function RatingBesideWords({
  question,
  held,
  scale,
  onChange,
}: {
  question: ApiFormQuestion;
  held: Draft;
  scale: ApiRatingScale;
  onChange: (next: Draft) => void;
}) {
  const levels = ratingOptions(scale).map((option) => ({
    level: option.level as number,
    label: option.label,
  }));
  return (
    <section
      aria-label="Your rating of this answer"
      className="flex flex-col gap-2"
    >
      <p className="text-body-sm font-semibold text-ink">Your rating</p>
      <NamedScale
        name={`question-${question.id}-rating`}
        label="Your rating of this answer"
        levels={levels}
        value={held.rating === undefined ? null : Number(held.rating)}
        onChange={(level) => onChange({ rating: String(level) })}
      />
    </section>
  );
}
