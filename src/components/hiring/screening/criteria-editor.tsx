"use client";

import { useState } from "react";
import {
  Checkbox,
  Disclosure,
  Field,
  FieldRow,
  Input,
  Select,
} from "@/components/ui";
import { ChipInput } from "@/components/hiring/screening/chip-input";
import { PlaceInput } from "@/components/hiring/screening/place-input";
import {
  WEIGHT_LABEL,
  parseWeight,
  parseYears,
  weightsLine,
  type CriteriaProblems,
} from "@/lib/hiring/screening/criteria";
import {
  WEIGHT_KEYS,
  type Criteria,
  type EducationLevel,
  type FormQuestionRef,
  type Weights,
} from "@/lib/hiring/screening/model";

/**
 * What an advert's applicants are matched against.
 *
 * A controlled form: it shows the draft it is given and hands every change back.
 * Saving, previewing and the unsaved-changes guard belong to the page around it
 * (`screening-workbench.tsx`), so the form can be tested on its own.
 *
 * ## Written down, not learned
 *
 * Every box here is something a person typed: a list of skills, a number of years,
 * a level, a place. The score is a count of how many of them a CV mentions, and
 * the explanation says which. There is nothing hidden for it to weigh.
 *
 * ## What is behind "More"
 *
 * The settings most adverts never touch (which form question says where somebody is,
 * and how much each part counts), and the two things anybody may want to check: how
 * the score is worked out, and the API's own list of what it never uses. Education is
 * a step on a scale, never a school, and that list says so.
 */

export function CriteriaEditor({
  value,
  onChange,
  problems,
  scale,
  defaults,
  neverUsed,
  formula = "",
  formQuestions = [],
  savedLine,
}: {
  value: Criteria;
  onChange: (next: Criteria) => void;
  problems: CriteriaProblems;
  scale: EducationLevel[];
  defaults: Weights;
  /** What the score never uses, as the API lists it. */
  neverUsed: string[];
  /** How the score is worked out, in the API's own words. */
  formula?: string;
  /** The advert's form questions, for pointing location at one. */
  formQuestions?: FormQuestionRef[];
  /** "Version 3, saved 10 Oct 2026 by …". */
  savedLine?: string | undefined;
}) {
  const [more, setMore] = useState(false);
  const set = <K extends keyof Criteria>(key: K, next: Criteria[K]) =>
    onChange({ ...value, [key]: next });

  return (
    <div className="flex flex-col gap-6">
      <ChipInput
        label="Must-have skills"
        help="Press a skill to add other ways it is written, or to make it count for more."
        placeholder="Type a skill and press Enter"
        value={value.mustHave}
        error={problems.mustHave}
        onChange={(next) => set("mustHave", next)}
      />

      <ChipInput
        label="Nice-to-have skills"
        placeholder="Type a skill and press Enter"
        value={value.niceToHave}
        error={problems.niceToHave}
        onChange={(next) => set("niceToHave", next)}
      />

      <FieldRow>
        <YearsField
          value={value.minYears}
          problem={problems.minYears}
          onChange={(next) => set("minYears", next)}
        />
        <Field
          label="Education, at least"
          help="A level only. The score never looks at which school."
        >
          <Select
            value={value.education ?? ""}
            onChange={(event) => set("education", event.target.value || null)}
          >
            <option value="">Not asked</option>
            {scale.map((level) => (
              <option key={level.value} value={level.value}>
                {level.label}
              </option>
            ))}
          </Select>
        </Field>
      </FieldRow>

      <PlaceInput
        label="Places"
        help="Cities, states or countries. Somebody who is there scores in full."
        placeholder="Type a place and press Enter"
        value={value.places}
        error={problems.places}
        onChange={(next) => set("places", next)}
      />

      {problems.form && (
        <p role="alert" className="text-body-sm text-danger-text">
          {problems.form}
        </p>
      )}

      <Disclosure
        title="More"
        meta={
          value.weights ? (
            <span className="text-body-sm text-muted">
              You set your own weights
            </span>
          ) : undefined
        }
        /* A refusal about something in here is not left behind a closed line. */
        open={more || problems.weights !== undefined}
        onToggle={() => setMore((was) => !was)}
        keepMounted
      >
        <div className="flex flex-col gap-8">
          {value.places.length > 0 && formQuestions.length > 0 && (
            <LocationQuestions
              value={value}
              questions={formQuestions}
              onChange={onChange}
            />
          )}

          <WeightsField
            value={value.weights}
            defaults={defaults}
            problem={problems.weights}
            onChange={(next) => set("weights", next)}
          />

          {neverUsed.length > 0 && (
            <div>
              <h4 className="text-body-sm font-medium text-ink">
                What the score never uses
              </h4>
              <ul className="mt-1 list-disc columns-1 gap-8 pl-5 text-body-sm text-body sm:columns-2">
                {neverUsed.map((line) => (
                  <li key={line}>
                    {line.charAt(0).toUpperCase() + line.slice(1)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {formula && (
            <div>
              <h4 className="text-body-sm font-medium text-ink">
                How the score is worked out
              </h4>
              <p className="mt-1 text-body-sm text-body">{formula}</p>
            </div>
          )}

          {savedLine && (
            <p
              className="text-body-sm text-muted"
              data-testid="criteria-version"
            >
              {savedLine}
            </p>
          )}
        </div>
      </Disclosure>
    </div>
  );
}

/* ------------------------------------------------------------------ location */

const SAYS_WHERE = ["SHORT_TEXT", "LONG_TEXT", "SINGLE_CHOICE", "MULTI_CHOICE"];

/** Which form questions say where somebody is, and whether they would move. */
function LocationQuestions({
  value,
  questions,
  onChange,
}: {
  value: Criteria;
  questions: FormQuestionRef[];
  onChange: (next: Criteria) => void;
}) {
  const pick = (
    label: string,
    help: string,
    key: "locationQuestionId" | "relocateQuestionId",
    offered: FormQuestionRef[],
  ) => (
    <Field label={label} help={help}>
      <Select
        value={value[key] ?? ""}
        onChange={(event) =>
          onChange({ ...value, [key]: event.target.value || null })
        }
      >
        <option value="">None</option>
        {offered.map((question) => (
          <option key={question.id} value={question.id}>
            {question.label}
          </option>
        ))}
      </Select>
    </Field>
  );
  return (
    <FieldRow>
      {pick(
        "Question that asks where they are",
        "The answer is read as well as the CV.",
        "locationQuestionId",
        questions.filter((question) => SAYS_WHERE.includes(question.kind)),
      )}
      {pick(
        "Question that asks if they would move",
        "A yes counts for half when they are elsewhere.",
        "relocateQuestionId",
        questions.filter((question) => question.kind === "YES_NO"),
      )}
    </FieldRow>
  );
}

/* ------------------------------------------------------------------- weights */

function WeightsField({
  value,
  defaults,
  problem,
  onChange,
}: {
  value: Weights | null;
  defaults: Weights;
  problem: string | undefined;
  onChange: (next: Weights | null) => void;
}) {
  /* What is in each box as text, so a half-typed figure is not snapped to a
     number the moment it is typed. */
  const [text, setText] = useState<Partial<Record<keyof Weights, string>>>({});

  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-body-sm font-medium text-ink">
        How much each part counts
      </h4>
      <p className="text-body-sm text-body">
        {value
          ? "They count in proportion, so they need not add up to 100."
          : `Out of 100: ${weightsLine(defaults)}.`}{" "}
        A part you have not asked for does not count.
      </p>
      <Checkbox
        label="Set my own weights"
        checked={value !== null}
        onChange={(event) => {
          setText({});
          onChange(event.target.checked ? { ...defaults } : null);
        }}
      />
      {value && (
        <FieldRow cols={3} phone="pair">
          {WEIGHT_KEYS.map((key) => {
            const shown = text[key] ?? String(value[key]);
            const bad = parseWeight(shown) === null;
            return (
              <Field
                key={key}
                label={WEIGHT_LABEL[key]}
                {...(bad ? { error: "0 to 100" } : {})}
              >
                <Input
                  inputMode="numeric"
                  value={shown}
                  onChange={(event) => {
                    const next = event.target.value;
                    setText((now) => ({ ...now, [key]: next }));
                    const parsed = parseWeight(next);
                    if (parsed !== null) onChange({ ...value, [key]: parsed });
                  }}
                  onBlur={() =>
                    setText((now) => {
                      const rest = { ...now };
                      delete rest[key];
                      return rest;
                    })
                  }
                />
              </Field>
            );
          })}
        </FieldRow>
      )}
      {problem && (
        <p role="alert" className="text-body-sm text-danger-text">
          {problem}
        </p>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------- years */

/**
 * Whole or half years. What is typed is kept as text, so a "3." on the way to
 * "3.5" is not snapped to anything; only a valid figure reaches the criteria.
 */
function YearsField({
  value,
  problem,
  onChange,
}: {
  value: number | null;
  problem: string | undefined;
  onChange: (next: number | null) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value === null ? "" : String(value));
  const parsed = parseYears(shown);
  const pending = /^\d{1,2}[.,]$/.test(shown.trim());
  const bad = parsed === "bad" && !pending;
  return (
    <Field
      label="Years of experience, at least"
      {...(bad
        ? { error: "Use whole or half years, such as 3 or 3.5." }
        : problem
          ? { error: problem }
          : {})}
    >
      <Input
        inputMode="decimal"
        value={shown}
        placeholder="3"
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          const result = parseYears(next);
          if (result !== "bad") onChange(result);
        }}
        onBlur={() => setText(null)}
      />
    </Field>
  );
}
