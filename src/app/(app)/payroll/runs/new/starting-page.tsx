"use client";

import { FinishPage } from "@/components/ui";
import { monthName } from "@/components/payroll/run-changes";
import { periodLabel } from "@/lib/api/payroll";

/** The page while a month is being worked out. It goes when the payroll opens. */
export function StartingPage({ period }: { period: string | null }) {
  if (!period) return null;
  const month = periodLabel(period);
  return (
    <FinishPage
      open
      onClose={() => undefined}
      about={`${month} payroll`}
      working={`Working out ${monthName(month)} payroll`}
      title=""
      actions={null}
    />
  );
}
