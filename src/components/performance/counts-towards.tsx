"use client";

import { Field, Select } from "@/components/ui";
import type { ScoreComponent } from "@/lib/api/performance";
import { sectionSourcesOf } from "@/lib/performance/section-sources";
import { useScoringWeights } from "@/lib/store/performance";

/**
 * Which part of the score a section's ratings feed.
 *
 * Every one of the company's own parts that ratings can feed is listed, from Settings under Appraisal
 * scoring, by the names it gave them, so the list matches Settings (`sectionSourcesOf` says which parts
 * those are and why the others are not). A section that feeds the same part as another is averaged in
 * with it.
 *
 * A section filed under something that is not one of the company's parts counts for nothing, which is
 * what **Not scored** says, so it reads that. Only while the parts are still on their way is its own
 * value kept, so it is not shown as unscored for a moment it is not.
 */
function useChoice(value: ScoreComponent | "") {
  const { weights: settings } = useScoringWeights();
  const offered = sectionSourcesOf(settings) ?? [];
  const known = offered.some((part) => part.component === value);
  const reading = value !== "" && !known && settings === null;
  return { offered, shown: known || reading ? value : "", reading };
}

function Options({
  offered,
  reading,
  value,
}: {
  offered: { component: ScoreComponent; label: string }[];
  reading: boolean;
  value: ScoreComponent | "";
}) {
  return (
    <>
      <option value="">Not scored</option>
      {offered.map((part) => (
        <option key={part.component} value={part.component}>
          {part.label}
        </option>
      ))}
      {reading && <option value={value}>Loading…</option>}
    </>
  );
}

/**
 * The choice with its own label above it: for a dialog. The label is what names the control, so its
 * accessible name is the words drawn above it (label in name), and nothing is set over it.
 */
export function CountsTowards({
  value,
  disabled,
  onChange,
}: {
  value: ScoreComponent | "";
  disabled: boolean;
  onChange: (value: ScoreComponent | "") => void;
}) {
  const { offered, shown, reading } = useChoice(value);
  return (
    <Field label="Counts towards">
      <Select
        value={shown}
        disabled={disabled}
        onChange={(event) =>
          onChange(event.target.value as ScoreComponent | "")
        }
      >
        <Options offered={offered} reading={reading} value={value} />
      </Select>
    </Field>
  );
}

/** The same choice with no label of its own, for a row that draws the label beside it. */
export function CountsTowardsSelect({
  value,
  disabled,
  label,
  onChange,
}: {
  value: ScoreComponent | "";
  disabled: boolean;
  /** The control's accessible name: it begins with the words the row draws beside it, then says whose it is. */
  label: string;
  onChange: (value: ScoreComponent | "") => void;
}) {
  const { offered, shown, reading } = useChoice(value);
  return (
    <Select
      value={shown}
      disabled={disabled}
      aria-label={label}
      className="min-w-[12rem] max-w-full"
      onChange={(event) => onChange(event.target.value as ScoreComponent | "")}
    >
      <Options offered={offered} reading={reading} value={value} />
    </Select>
  );
}
