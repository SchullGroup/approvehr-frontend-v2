"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, CalendarClock, CalendarRange } from "lucide-react";
import { StageProgress } from "@/components/performance/stage-progress";
import { EmptyState, LoadState, Tabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ApiCycle } from "@/lib/api/performance";
import { dueLabel } from "@/lib/performance/due-time";
import { ARCHIVED_EMPTY } from "@/lib/performance/period-end";
import { useCan } from "@/lib/permissions";
import { countsFromReport } from "@/lib/performance/stage-fill";
import {
  useAppraisals,
  useArchivedPeriods,
  useCycleReport,
} from "@/lib/store/performance";
import { departmentTone } from "@/components/ui/department-card";
import { periodWords } from "./review-parts";

/**
 * The appraisal periods, as large cards.
 *
 * A card says three things: the name, the dates, and which stage it is at. No
 * counts and no button, because the whole card is the way in and what to do next
 * is the period page's job. Running periods are under **Open**; published ones,
 * which are a record, are under **History**.
 *
 * It names the stage and does **not** draw a percentage. The old card filled a
 * bar by the share of stages passed, so a period read "25%" with nothing sent
 * and "100%" once published with self-reviews still outstanding: a figure that
 * is about the calendar, wearing the face of a figure about the work. A period
 * that has not started says so in words and draws no bar, so it no longer looks
 * like an open one.
 *
 * **Archived** is a third tab for the people who can archive, and it asks the server only while it
 * is open. The first two lists never contain an archived period (the server leaves them out), so
 * putting one away takes it out of both.
 */
type PeriodsTabId = "open" | "history" | "archived";

export function PeriodsTab() {
  const appraisals = useAppraisals();
  const canManage = useCan("MANAGE_SETTINGS");
  const [tab, setTab] = useState<PeriodsTabId>("open");

  const periods = appraisals.cycles;
  const open = periods.filter((period) => period.stage !== "PUBLISHED");
  const history = periods.filter((period) => period.stage === "PUBLISHED");
  const shown = tab === "open" ? open : history;

  return (
    <LoadState
      loading={appraisals.loading}
      error={appraisals.error}
      subject="the appraisal periods"
      onRetry={appraisals.reload}
      hasData={periods.length > 0}
      skeleton="list"
    >
      <Tabs
        items={[
          { id: "open", label: "Open", count: open.length },
          { id: "history", label: "History", count: history.length },
          ...(canManage ? [{ id: "archived", label: "Archived" }] : []),
        ]}
        value={tab}
        onChange={(id) => setTab(id as PeriodsTabId)}
      >
        {tab === "archived" ? (
          <ArchivedPeriods />
        ) : shown.length === 0 ? (
          <EmptyState
            compact
            icon={<CalendarRange aria-hidden="true" />}
            title={
              tab === "open"
                ? "No appraisal period is open"
                : "Nothing here yet"
            }
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {shown.map((period) => (
              <li key={period.id}>
                <PeriodCard period={period} />
              </li>
            ))}
          </ul>
        )}
      </Tabs>
    </LoadState>
  );
}

/**
 * The periods that have been put away. Mounted only while its tab is open, so the request is made
 * then and not before, and read again each time the tab is opened.
 */
function ArchivedPeriods() {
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
      {archived.periods.length === 0 ? (
        <EmptyState
          compact
          icon={<Archive aria-hidden="true" />}
          title={ARCHIVED_EMPTY}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {archived.periods.map((period) => (
            <li key={period.id}>
              <PeriodCard period={period} />
            </li>
          ))}
        </ul>
      )}
    </LoadState>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * One period, as a card. Shared by the periods list and the Overview, so a
 * period looks the same wherever it is met.
 */
export function PeriodCard({
  period,
  className,
}: {
  period: ApiCycle;
  className?: string;
}) {
  const dates = periodWords(period.periodStart, period.periodEnd);
  const finished = period.stage === "PUBLISHED";
  /* Each period keeps its own light colour, taken from its name, so a list of them
     is easy to tell apart at a glance and the same period is the same colour on
     the Overview and here. */
  const tone = departmentTone(period.name);
  /* A running period's bar follows the work, so a form coming in moves it. A draft has none to
     count and a published one is a record, so neither asks for the report. Somebody who may not
     see the company's figures gets the stage-only bar. */
  const canSeeCompany = useCan("EDIT_RECORDS");
  const running = period.stage !== "DRAFT" && period.stage !== "PUBLISHED";
  const { report } = useCycleReport(period.id, canSeeCompany && running);

  return (
    <Link
      href={`/performance/periods/${period.id}`}
      className={cn(
        "group flex h-full min-h-48 flex-col gap-5 rounded-2xl border border-line p-5 shadow-sm transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2",
        finished ? "bg-sunken" : "bg-surface",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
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
      </div>

      <div className="min-w-0">
        <p className="text-h4 font-semibold text-ink">{period.name}</p>
        {dates && <p className="mt-0.5 text-body-sm text-muted">{dates}</p>}
      </div>

      <div className="mt-auto flex flex-col gap-3">
        <StageProgress
          stage={period.stage}
          counts={running ? countsFromReport(report) : null}
          tone={tone}
          label={period.name}
        />
        {period.dueDate && (
          <p className="flex items-center gap-1.5 text-meta text-muted">
            <CalendarClock aria-hidden="true" className="size-3.5" />
            Due {dueLabel(period)}
          </p>
        )}
      </div>
    </Link>
  );
}
