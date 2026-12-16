"use client";

import { Field, Input } from "@/components/ui";

/**
 * The time of day a period's answers are due, beside its due date.
 *
 * A time needs a day: it is off until there is a due date, and the server clears it with the date. The
 * box holds a 24-hour time and shows it the way the person's browser does ("11:59 PM"). The time is
 * the company's own, for everybody (see `lib/performance/due-time.ts`), which is why the label says
 * so: a person in another zone reading "5:00 PM" must not have to guess whose five it is.
 */
export function DueTimeField({
  value,
  onChange,
  disabled = false,
  label = "Due time",
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <Field label={`${label} (company time)`}>
      <Input
        type="time"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}
