"use client";

import { ProgressMeter } from "@/components/ui";
import { useAi2Usage } from "@/lib/store/ai2-usage";

/**
 * How much of the assistant's budget this organisation has spent, for the head
 * of a chat. Reads `useAi2Usage`, which is shared across every mount, so asking
 * here costs no extra request. Renders nothing while offline, loading, or
 * unreadable: an absent gauge is honest, a `0` one is a claim about spend
 * nobody measured.
 *
 * The reading is a **percentage**, never a token count. A token is not a unit
 * anybody running a company has an opinion about. The server rounds it, so both
 * ends show one number. Settings, Assistant says today and the month both.
 */

function toneFor(percent: number): "accent" | "warning" | "danger" {
  return percent >= 95 ? "danger" : percent >= 80 ? "warning" : "accent";
}

export function UsageGauge({ className }: { className?: string }) {
  const usage = useAi2Usage();
  if (!usage) return null;

  /* Room for one bar, so it shows whichever window is closer to being spent:
     that is the one about to stop somebody mid-question. */
  const { day, month } = usage;
  const tighter = day.usedPercent >= month.usedPercent ? day : month;
  return (
    <div className={className}>
      <ProgressMeter
        label={tighter === day ? "Used today" : "Used this month"}
        value={tighter.usedPercent}
        max={100}
        size="sm"
        tone={toneFor(tighter.usedPercent)}
      />
    </div>
  );
}
