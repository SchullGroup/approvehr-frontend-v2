"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, CalendarClock, CalendarRange } from "lucide-react";
import { StageProgress } from "@/components/performance/stage-progress";
import { EmptyState, LoadState, Tabs } from "@/components/ui";
import { departmentTone } from "@/components/ui/department-card";
import { cn } from "@/lib/cn";
import type { ApiCycle } from "@/lib/api/performance";
import { ARCHIVED_EMPTY } from "@/lib/performance/period-end";
import { countsFromReport } from "@/lib/performance/stage-fill";
import { useCan } from "@/lib/permissions";
import { useArchivedPeriods, useCycleReport } from "@/lib/store/performance";
import { periodWords } from "../review-parts";
import { dueWords, openInOrder } from "./steps";

type View = "open" | "history" | "archived";

/**
 * The appraisal periods, as large cards (the owner's design): the name, the
 * dates and how far along it is. The whole card opens the period.
 */
export function PeriodCards({
  periods,
  today,
}: {
  periods: readonly ApiCycle[];
  today: string;
}) {
  const canManage = useCan("MANAGE_SETTINGS");
  const open = openInOrder(periods);
  const history = periods.filter((period) => period.stage === "PUBLISHED");
  const [view, setView] = useState<View>(open.length > 0 ? "open" : "history");

  return (
    <Tabs
      items={[
        { id: "open", label: "Open", count: open.length },
        { id: "history", label: "History", count: history.length },
        ...(canManage ? [{ id: "archived", label: "Archived" }] : []),
      ]}
      value={view}
      onChange={(id) => setView(id as View)}
    >
      <div className="pt-4">
        {view === "archived" ? (
          <ArchivedPeriods today={today} />
        ) : (
          <Grid
            periods={view === "open" ? open : history}
            today={today}
            empty={
              view === "open"
                ? "No appraisal period is open"
                : "Nothing here yet"
            }
          />
        )}
      </div>
    </Tabs>
  );
}

/** Asked for only when somebody opens it. */
function ArchivedPeriods({ today }: { today: string }) {
  const archived = useArchivedPeriods(true);
  return (
    <LoadState
      loading={archived.loading}
      error={archived.error}
      subject="the archived periods"
      onRetry={archived.reload}
      hasData={archived.periods.length > 0}
      skeleton="list"
    >
      <Grid
        periods={archived.periods}
        today={today}
        empty={ARCHIVED_EMPTY}
        icon={<Archive aria-hidden="true" />}
      />
    </LoadState>
  );
}

function Grid({
  periods,
  today,
  empty,
  icon = <CalendarRange aria-hidden="true" />,
}: {
  periods: readonly ApiCycle[];
  today: string;
  empty: string;
  icon?: React.ReactNode;
}) {
  if (periods.length === 0) {
    return <EmptyState compact icon={icon} title={empty} />;
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {periods.map((period) => (
        <li key={period.id} className="min-w-0">
          <PeriodCard period={period} today={today} />
        </li>
      ))}
    </ul>
  );
}

function PeriodCard({ period, today }: { period: ApiCycle; today: string }) {
  const dates = periodWords(period.periodStart, period.periodEnd);
  const finished = period.stage === "PUBLISHED";
  const running = period.stage !== "DRAFT" && !finished;
  /* Its own light colour, from its name, so it is the same one on its page. */
  const tone = departmentTone(period.name);
  /* Read for a running period only, by somebody who may see the company's
     figures: a draft and a published one have nothing left to count. */
  const canSeeCompany = useCan("EDIT_RECORDS");
  const { report } = useCycleReport(period.id, canSeeCompany && running);
  const due = finished ? null : dueWords(period, today);

  return (
    <Link
      href={`/performance/periods/${period.id}`}
      className={cn(
        "flex h-full min-h-48 flex-col gap-5 rounded-2xl border border-line p-5 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        finished ? "bg-sunken" : "bg-surface",
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl"
        style={{
          color: tone,
          background: `color-mix(in srgb, ${tone} 14%, var(--color-surface))`,
        }}
      >
        <CalendarRange className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-h4 font-semibold text-balance text-ink">
          {period.name}
        </p>
        {dates && <p className="mt-0.5 text-body-sm text-muted">{dates}</p>}
      </div>
      <div className="mt-auto flex flex-col gap-3">
        <StageProgress
          stage={period.stage}
          counts={running ? countsFromReport(report) : null}
          tone={tone}
          label={period.name}
        />
        {due && (
          <p className="flex items-center gap-1.5 text-meta text-muted">
            <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
            {due}
          </p>
        )}
      </div>
    </Link>
  );
}
