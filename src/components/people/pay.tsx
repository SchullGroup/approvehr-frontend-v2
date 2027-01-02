"use client";

import { Field, Input, Money, SegmentedControl } from "@/components/ui";

/** Paid by the month, or for each day worked. */
export type PaidPer = "month" | "day";

/** What somebody is paid, in naira, whichever way that is. "Not set yet" when it is neither. */
export function PayFigure({
  monthly,
  daily,
  ...money
}: {
  monthly: number | null;
  daily?: number | null | undefined;
} & Omit<React.ComponentProps<typeof Money>, "amount">) {
  if (daily == null) return <Money amount={monthly} {...money} />;
  return (
    <>
      <Money amount={daily} {...money} />{" "}
      <span className="font-normal text-muted">a day</span>
    </>
  );
}

/**
 * Gross pay, by the month or by the day.
 *
 * One box, because somebody is paid one way at a time. The days themselves are entered on each
 * payroll, so the day rate is all there is to give here.
 */
export function PayField({
  label,
  per,
  onPer,
  optional = false,
  help,
  error,
  ...input
}: {
  /** Left out, it is "Gross pay a month" or "a day". */
  label?: string;
  per: PaidPer;
  onPer: (per: PaidPer) => void;
  optional?: boolean;
  /** Said while it is monthly. By the day, it says where the days come from. */
  help?: string;
  error?: string | undefined;
} & Omit<React.ComponentProps<typeof Input>, "size">) {
  const note =
    per === "day" ? "You enter the days they worked on each payroll." : help;
  return (
    <Field
      label={label ?? (per === "day" ? "Gross pay a day" : "Gross pay a month")}
      {...(optional ? { optional: true } : {})}
      {...(error ? { error } : note ? { help: note } : {})}
    >
      <div className="flex items-center gap-2">
        <Input
          inputMode="decimal"
          autoComplete="off"
          className="tabular flex-1"
          {...input}
        />
        <SegmentedControl
          label="Paid by the"
          value={per}
          onChange={onPer}
          options={[
            { value: "month", label: "Month" },
            { value: "day", label: "Day" },
          ]}
          className="shrink-0 flex-nowrap"
        />
      </div>
    </Field>
  );
}
