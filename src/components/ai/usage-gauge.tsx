"use client";

import { useAi2Usage } from "@/lib/store/ai2-usage";

/** Below this there is plenty left, and saying so would only be noise. */
const WORTH_SAYING = 80;

/**
 * How much of the company's allowance is used, once it is worth knowing.
 *
 * A percentage and never a token count: a token is not a unit anybody running a
 * company has an opinion about. Of the day and the month it says whichever is
 * closer to running out. Settings, Assistant shows both, always.
 */
export function UsageLine() {
  const usage = useAi2Usage();
  if (!usage) return null;
  const { day, month } = usage;
  const tighter = day.usedPercent >= month.usedPercent ? day : month;
  if (tighter.usedPercent < WORTH_SAYING) return null;
  return (
    <span className="tabular">
      {Math.min(100, tighter.usedPercent)}% used{" "}
      {tighter === day ? "today" : "this month"}
    </span>
  );
}
