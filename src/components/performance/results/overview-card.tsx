"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui";
import type { OverviewOf } from "@/lib/api/performance-insights";
import { useCan } from "@/lib/permissions";
import { useAssistantAvailable } from "@/lib/store/ai";
import { useOrgTimezone } from "@/lib/store/session";
import { useOverview } from "@/lib/store/performance-insights";
import { formatDateShort } from "@/lib/time";

/**
 * The results in words: what was written across the appraisals, summed up by AI and
 * signed as such. It is never a score and never advice.
 *
 * Where a company has not switched it on, only somebody who can switch it on is told
 * about it, in one line. Where there is nothing to sum up yet, there is no card.
 */
export function OverviewCard({
  cycleId,
  what,
  settled,
}: {
  cycleId: string;
  what: OverviewOf;
  /** Whether these results are finished with: see `useOverview`. */
  settled: boolean;
}) {
  const { overview, writing, problem, write } = useOverview(
    cycleId,
    what,
    settled,
  );
  const { connected, uses } = useAssistantAvailable();
  const canSwitch = useCan("MANAGE_SETTINGS");
  const timeZone = useOrgTimezone();

  if (!overview) return null;
  if (!overview.canWrite) {
    /* Said once, on the company's page, and not again on everybody's. */
    return what.of === "COMPANY" &&
      connected &&
      uses?.appraisals === false &&
      canSwitch ? (
      <p className="text-body-sm text-muted">
        Want these results summed up in words?{" "}
        <Link
          href="/settings/ai"
          className="font-medium text-accent-text underline underline-offset-2"
        >
          Turn on appraisal help
        </Link>
      </p>
    ) : null;
  }

  const written = overview.written;
  const [lead, ...rest] = written?.parts ?? [];
  return (
    <section
      aria-label="Summary"
      aria-busy={writing}
      className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-body-sm font-medium text-muted">Summary</h2>
        {!writing && (!written || written.outOfDate || problem) && (
          <Button variant="outline" size="sm" onClick={() => void write()}>
            <Sparkles aria-hidden="true" className="size-3.5" />
            {problem
              ? "Try again"
              : written
                ? "Write it again"
                : "Write a summary"}
          </Button>
        )}
      </div>
      {writing ? (
        <div
          role="status"
          aria-label="Writing the summary"
          className="mt-4 flex flex-col gap-2.5"
        >
          {["w-11/12", "w-10/12", "w-2/3"].map((width) => (
            <span
              key={width}
              className={`h-4 animate-pulse rounded bg-sunken ${width}`}
            />
          ))}
        </div>
      ) : problem ? (
        <p className="mt-2 text-body-sm text-muted">{problem}</p>
      ) : written && lead ? (
        <div className="motion-swap-in">
          <p className="mt-2 max-w-prose text-body-md leading-relaxed text-ink">
            {lead.text}
          </p>
          {rest.length > 0 && (
            <div className="mt-5 grid gap-5 sm:grid-cols-2 sm:gap-10">
              {rest.map((part) => (
                <div key={part.heading} className="min-w-0">
                  <h3 className="text-body-sm font-semibold text-ink">
                    {part.heading}
                  </h3>
                  <p className="mt-1 text-body-sm leading-relaxed text-body">
                    {part.text}
                  </p>
                </div>
              ))}
            </div>
          )}
          <p className="mt-5 text-body-sm text-muted">
            Written by AI, {formatDateShort(written.writtenAt, timeZone)}
            {written.outOfDate
              ? ". The appraisals have changed since."
              : ". Check it before you rely on it."}
          </p>
        </div>
      ) : (
        <p className="mt-2 text-body-sm text-muted">
          {what.of === "PERSON"
            ? "What they and their manager wrote, in a few lines."
            : "What people wrote across these appraisals, in a few lines."}
        </p>
      )}
    </section>
  );
}
