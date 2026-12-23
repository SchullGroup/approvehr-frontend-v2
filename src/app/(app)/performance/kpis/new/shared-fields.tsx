"use client";

import { Field, Select } from "@/components/ui";
import type { ApiGoal } from "@/lib/api/performance";
import { quarterText } from "../../goal-dialogs";

/** Which appraisal it is scored in. */
export function PeriodField({
  value,
  periods,
  required,
  error,
  disabled = false,
  onChange,
}: {
  value: string;
  periods: readonly { id: string; name: string }[];
  /** A person's own objective is scored in one, so there is no "none". */
  required: boolean;
  error?: string | undefined;
  disabled?: boolean;
  onChange: (id: string) => void;
}) {
  return (
    <Field label="Counts in" {...(error ? { error } : {})}>
      <Select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {required ? (
          value === "" && <option value="">Choose an appraisal</option>
        ) : (
          <option value="">No appraisal</option>
        )}
        {periods.map((period) => (
          <option key={period.id} value={period.id}>
            {period.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function DueField({
  value,
  quarters,
  disabled = false,
  onChange,
}: {
  value: string;
  quarters: readonly string[];
  disabled?: boolean;
  onChange: (quarter: string) => void;
}) {
  const options =
    value === "" || quarters.includes(value) ? quarters : [value, ...quarters];
  return (
    <Field label="Due">
      <Select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((quarter) => (
          <option key={quarter} value={quarter}>
            {quarterText(quarter)}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** The objective above it, if there is one. */
export function SupportsField({
  value,
  parents,
  loading,
  disabled = false,
  onChange,
}: {
  value: string;
  parents: readonly ApiGoal[];
  loading: boolean;
  disabled?: boolean;
  onChange: (id: string) => void;
}) {
  const known = parents.some((goal) => goal.id === value);
  return (
    <Field label="Supports">
      <Select
        value={value}
        disabled={disabled || (loading && parents.length === 0)}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Nothing above it</option>
        {value !== "" && !known && (
          <option value={value}>
            {loading ? "Loading" : "The objective it was started from"}
          </option>
        )}
        {parents.map((goal) => {
          const whose = goal.ownerName ?? goal.departmentName;
          return (
            <option key={goal.id} value={goal.id}>
              {whose ? `${goal.title} · ${whose}` : goal.title}
            </option>
          );
        })}
      </Select>
    </Field>
  );
}
