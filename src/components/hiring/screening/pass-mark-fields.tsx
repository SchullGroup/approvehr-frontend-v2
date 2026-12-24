"use client";

import { Checkbox, Field, FieldRow, Input, Select } from "@/components/ui";
import type {
  PassMark,
  PassMarkCount,
  PassMarkInput,
} from "@/lib/hiring/screening/model";
import { count } from "@/lib/hiring/screening/score";
import type { usePassMarkCount } from "@/lib/hiring/screening/use-screening";

/**
 * The pass mark: who is shown to a person first.
 *
 * ## It flags. It turns nobody down.
 *
 * A pass mark has two independent, optional parts, a fit score and a test result, and
 * anybody below either is **flagged** for a person to look at. Knockout answers flag
 * the same way, unless somebody turns that off. The flagged people go to one list, and
 * a person confirms there before anybody is turned down.
 *
 * ## The test mark is a percentage, of one test
 *
 * A test marked out of 60 and one marked out of 100 are held to the same line because
 * both are read as a percentage. When an advert has results from more than one test
 * the mark is told which one to read; with none chosen it reads the one entered last.
 *
 * ## The number is shown before it is saved
 *
 * The count is asked of the API for what is in the boxes now, and says when it is
 * still answering an earlier figure. People with no score are named apart, never
 * counted as below: a missing score is not a low one.
 */

/** What is in the boxes, as typed. */
export type PassMarkDraft = {
  fit: string;
  assessment: string;
  test: string;
  flagKnockouts: boolean;
};

const show = (value: number | null): string =>
  value === null ? "" : String(value);

export const passMarkDraft = (mark: PassMark): PassMarkDraft => ({
  fit: show(mark.fitMin),
  assessment: show(mark.assessmentMin),
  test: mark.assessmentTest ?? "",
  flagKnockouts: mark.flagKnockouts,
});

/** A whole number within a range, or `null` for a blank, or `"bad"`. */
function parseBound(text: string, max: number): number | null | "bad" {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return "bad";
  const value = Number(trimmed);
  return value >= 0 && value <= max ? value : "bad";
}

/** The boxes read: what would be saved, what is wrong, and whether it differs. */
export function readPassMark(draft: PassMarkDraft, mark: PassMark) {
  const fit = parseBound(draft.fit, 100);
  const assessment = parseBound(draft.assessment, mark.assessmentMax);
  const input: PassMarkInput = {
    fitMin: fit === "bad" ? null : fit,
    assessmentMin: assessment === "bad" ? null : assessment,
    assessmentTest: draft.test === "" ? null : draft.test,
    flagKnockouts: draft.flagKnockouts,
  };
  const valid = fit !== "bad" && assessment !== "bad";
  return {
    input,
    valid,
    fitProblem: fit === "bad" ? "A number from 0 to 100." : undefined,
    assessmentProblem:
      assessment === "bad"
        ? `A number from 0 to ${String(mark.assessmentMax)}.`
        : undefined,
    dirty:
      !valid ||
      input.fitMin !== mark.fitMin ||
      input.assessmentMin !== mark.assessmentMin ||
      input.assessmentTest !== mark.assessmentTest ||
      input.flagKnockouts !== mark.flagKnockouts,
  };
}

export function PassMarkFields({
  mark,
  draft,
  onChange,
}: {
  mark: PassMark;
  draft: PassMarkDraft;
  onChange: (next: PassMarkDraft) => void;
}) {
  const { fitProblem, assessmentProblem } = readPassMark(draft, mark);
  /* The saved test is offered even when nobody has a result in it yet. */
  const tests =
    mark.assessmentTest !== null &&
    !mark.tests.some((known) => known.name === mark.assessmentTest)
      ? [
          ...mark.tests,
          {
            key: mark.assessmentTest,
            name: mark.assessmentTest,
            applicants: 0,
          },
        ]
      : mark.tests;

  return (
    <div className="flex flex-col gap-6">
      <FieldRow>
        <Field
          label="Fit score, at least"
          help="0 to 100. Leave it empty for none."
          {...(fitProblem ? { error: fitProblem } : {})}
        >
          <Input
            inputMode="decimal"
            value={draft.fit}
            onChange={(event) =>
              onChange({ ...draft, fit: event.target.value })
            }
          />
        </Field>
        <Field
          label="Test result, at least"
          help="As a percentage of what the test is marked out of. Leave it empty for none."
          {...(assessmentProblem ? { error: assessmentProblem } : {})}
        >
          <Input
            inputMode="decimal"
            suffix="%"
            value={draft.assessment}
            onChange={(event) =>
              onChange({ ...draft, assessment: event.target.value })
            }
          />
        </Field>
      </FieldRow>

      {tests.length > 0 && draft.assessment.trim() !== "" && (
        <Field label="Which test">
          <Select
            value={draft.test}
            onChange={(event) =>
              onChange({ ...draft, test: event.target.value })
            }
          >
            <option value="">The one entered last</option>
            {tests.map((known) => (
              <option key={known.key} value={known.name}>
                {known.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <div>
        <Checkbox
          label="Flag a wrong answer to a knockout question too"
          checked={draft.flagKnockouts}
          onChange={(event) =>
            onChange({ ...draft, flagKnockouts: event.target.checked })
          }
        />
        {draft.flagKnockouts && mark.knockouts.length > 0 && (
          <ul className="mt-1 pl-7 text-body-sm text-muted">
            {mark.knockouts.map((rule) => (
              <li key={rule.id}>
                {rule.question} Flags {rule.flagWhen}.
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- the count */

/**
 * Who would be below it.
 *
 * `basis` says what the number is about: the mark as it is saved, the one in the
 * boxes, or, when what is looked for has changed too, only the scores people have
 * today, because nobody has been scored on the change yet.
 */
export function PassMarkCountLines({
  counted,
  valid,
  basis,
  none,
}: {
  counted: ReturnType<typeof usePassMarkCount>;
  valid: boolean;
  basis: "saved" | "typed" | "todays-scores";
  /** There is no pass mark, in the boxes or saved. */
  none: boolean;
}) {
  if (!valid) return null;
  const data = counted.count;
  if (counted.error && !data) {
    return (
      <p role="alert" className="text-body-sm text-ink">
        {counted.error.message}
      </p>
    );
  }
  if (!data) {
    return (
      <p className="text-body-sm text-muted" aria-live="polite">
        Counting
      </p>
    );
  }
  const lines = none ? [] : apart(data);
  return (
    <div
      className={counted.current ? undefined : "opacity-60"}
      aria-live="polite"
      aria-busy={!counted.current}
      data-testid="pass-mark-count"
    >
      <p className="tabular text-body-sm font-medium text-ink">
        {none
          ? "No pass mark, so nobody is flagged."
          : `${LEAD[basis]}${belowWords(data, basis === "saved" ? "is" : "would be")}.`}
      </p>
      {lines.map((line) => (
        <p key={line} className="tabular text-body-sm text-muted">
          {line}
        </p>
      ))}
      {!counted.current && <span className="sr-only">Updating the count</span>}
    </div>
  );
}

const LEAD = {
  saved: "Now, ",
  typed: "If you save this, ",
  "todays-scores": "With today's scores, ",
} as const;

/** "412 of 4,210 people are below it", or "nobody is". */
export function belowWords(
  { below, total }: Pick<PassMarkCount, "below" | "total">,
  verb: "is" | "would be",
): string {
  if (below === 0) return `nobody ${verb} below it`;
  const are = verb === "is" && below !== 1 ? "are" : verb;
  return `${count(below)} of ${count(total)} ${total === 1 ? "person" : "people"} ${are} below it`;
}

/** Why they are below, and who was left out of the count. */
function apart(data: PassMarkCount): string[] {
  const { fit, assessment, knockout } = data.byReason;
  const reasons = [
    fit > 0 ? `${count(fit)} on fit score` : null,
    assessment > 0 ? `${count(assessment)} on test result` : null,
    knockout > 0 ? `${count(knockout)} on a flagged answer` : null,
  ].filter((part): part is string => part !== null);
  const some = (n: number, one: string, many: string) =>
    n === 0 ? null : `${count(n)} ${n === 1 ? one : many}`;
  return [
    data.below > 0 && reasons.length > 0
      ? `${reasons.join(", ")}.${
          fit + assessment + knockout > data.below
            ? " Some are below for more than one reason."
            : ""
        }`
      : null,
    some(
      data.kept,
      "is under it but was kept in the running by a person, so is not counted.",
      "are under it but were kept in the running by a person, so are not counted.",
    ),
    some(
      data.noAssessment,
      "has no test result yet, so is not counted as below on it.",
      "have no test result yet, so are not counted as below on it.",
    ),
    some(
      data.notScored,
      "has no score yet, so is not counted as below.",
      "have no score yet, so are not counted as below.",
    ),
  ].filter((line): line is string => line !== null);
}
