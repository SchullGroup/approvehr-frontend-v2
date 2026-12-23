"use client";

import { useEffect, useState } from "react";
import { Switch } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  formatKobo,
  payrollApi,
  type RecurringDeduction,
} from "@/lib/api/payroll";

/**
 * What a payslip takes every month, each with a switch: the HMO premium, any
 * other benefit plan, a standing deduction.
 *
 * Off leaves that line off this person's payslip on this payroll, and only this
 * one: next month's payroll takes it again, and the plan or the standing
 * deduction on their record is not touched. That is why a switch and not a
 * delete, and why there is no way here to end the line for good.
 *
 * Shows nothing for somebody with no such line, and nothing when the API does
 * not know the question (an older one), so the typed deductions below it are
 * never held up by it.
 */
export function RecurringLines({
  runId,
  employeeId,
  onChanged,
}: {
  runId: string;
  employeeId: string;
  /** The payslip was rebuilt. The wizard re-reads the run. */
  onChanged: () => void;
}) {
  const [lines, setLines] = useState<RecurringDeduction[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const read = await payrollApi.recurringDeductions(runId, employeeId);
        if (!cancelled) setLines(read.lines);
      } catch {
        if (!cancelled) setLines([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runId, employeeId]);

  /** `on` is the switch: taken this month. */
  async function set(line: RecurringDeduction, on: boolean) {
    if (!lines) return;
    const left = lines
      .filter((l) => (l.code === line.code ? !on : l.waived))
      .map((l) => l.code);
    setBusy(true);
    setFailed(null);
    try {
      if (left.length === 0)
        await payrollApi.putBackRecurring(runId, employeeId);
      else
        await payrollApi.leaveOffRecurring(runId, { employeeId, codes: left });
      setLines((await payrollApi.recurringDeductions(runId, employeeId)).lines);
      onChanged();
    } catch (caught) {
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!lines || lines.length === 0) return null;

  return (
    <section
      aria-label="Taken every month"
      className="mb-5 rounded-lg border border-line p-4"
    >
      <h3 className="text-body-sm font-semibold text-ink">Taken every month</h3>
      <ul className="mt-3 flex flex-col gap-3">
        {lines.map((line) => (
          <li key={line.code}>
            <Switch
              label={
                <span className="flex items-baseline justify-between gap-3">
                  <span>{line.label}</span>
                  {line.amountKobo !== null && (
                    <span className="tabular text-muted">
                      {formatKobo(line.amountKobo)}
                    </span>
                  )}
                </span>
              }
              {...(line.waived
                ? { description: "Left off this payroll only." }
                : {})}
              checked={!line.waived}
              disabled={busy}
              onChange={(event) => void set(line, event.target.checked)}
            />
          </li>
        ))}
      </ul>
      {failed && (
        <p role="alert" className="mt-3 text-body-sm text-warning-text">
          {failed}
        </p>
      )}
    </section>
  );
}
