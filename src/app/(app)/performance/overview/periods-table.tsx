"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  EmptyState,
  LoadState,
  ProgressMeter,
  SegmentedControl,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { rowClick } from "@/components/ui/table";
import type { ApiCycle } from "@/lib/api/performance";
import { dueLabel } from "@/lib/performance/due-time";
import { ARCHIVED_EMPTY } from "@/lib/performance/period-end";
import { stageName } from "@/lib/performance/person-period";
import { countsFromReport } from "@/lib/performance/stage-fill";
import { useCan } from "@/lib/permissions";
import { useArchivedPeriods, useCycleReport } from "@/lib/store/performance";
import { periodWords } from "../review-parts";
import { openInOrder } from "./steps";

type View = "open" | "history" | "archived";

/** Every appraisal period and where each stands. A row opens its period. */
export function PeriodsTable({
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
    <LedgerSection
      title="Appraisal periods"
      action={
        <SegmentedControl
          label="Which periods"
          value={view}
          onChange={setView}
          options={[
            { value: "open", label: "Open" },
            { value: "history", label: "History" },
            ...(canManage
              ? [{ value: "archived" as const, label: "Archived" }]
              : []),
          ]}
        />
      }
    >
      {view === "archived" ? (
        <ArchivedPeriods today={today} />
      ) : (
        <PeriodRows
          periods={view === "open" ? open : history}
          empty={
            view === "open" ? "No appraisal period is open" : "Nothing here yet"
          }
          today={today}
        />
      )}
    </LedgerSection>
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
      <PeriodRows
        periods={archived.periods}
        empty={ARCHIVED_EMPTY}
        today={today}
      />
    </LoadState>
  );
}

function PeriodRows({
  periods,
  empty,
  today,
}: {
  periods: readonly ApiCycle[];
  empty: string;
  today: string;
}) {
  if (periods.length === 0) return <EmptyState compact title={empty} />;
  return (
    <TableWrap caption="Appraisal periods and where each one stands">
      <THead>
        <TH>Period</TH>
        <TH>Where it stands</TH>
        <TH className="hidden w-56 md:table-cell">Appraisals sent</TH>
        <TH align="right" className="hidden sm:table-cell">
          Due
        </TH>
      </THead>
      <TBody>
        {periods.map((period) => (
          <PeriodRow key={period.id} period={period} today={today} />
        ))}
      </TBody>
    </TableWrap>
  );
}

export function PeriodRow({
  period,
  today,
}: {
  period: ApiCycle;
  today: string;
}) {
  const router = useRouter();
  const href = `/performance/periods/${period.id}`;
  /* Read for a running period only, by somebody who may see the company's figures: a draft and a
     published one have nothing left to count. */
  const canSeeCompany = useCan("EDIT_RECORDS");
  const running = period.stage !== "DRAFT" && period.stage !== "PUBLISHED";
  const { report } = useCycleReport(period.id, canSeeCompany && running);
  const counts = running ? countsFromReport(report) : null;
  const of = counts ? counts.self.of + counts.manager.of : 0;
  const sent = counts ? counts.self.done + counts.manager.done : 0;
  const late =
    running &&
    sent < of &&
    period.dueDate !== null &&
    period.dueDate.slice(0, 10) < today;
  const dates = periodWords(period.periodStart, period.periodEnd);

  return (
    <TR interactive onClick={rowClick(() => router.push(href))}>
      <TDPrimary
        title={<TextLink href={href}>{period.name}</TextLink>}
        subtitle={dates}
      />
      <TD>
        <StatusLine
          tone={
            period.stage === "PUBLISHED"
              ? "good"
              : late
                ? "waiting"
                : running
                  ? "moving"
                  : "quiet"
          }
        >
          {stageName(period.stage)}
        </StatusLine>
      </TD>
      <TD className="hidden md:table-cell">
        {of > 0 && (
          <span className="flex items-center gap-3">
            <ProgressMeter size="sm" value={sent} max={of} className="w-24" />
            <span className="tabular text-meta text-muted">
              {`${String(sent)} of ${String(of)}`}
            </span>
          </span>
        )}
      </TD>
      <TD
        align="right"
        className="tabular hidden whitespace-nowrap text-muted sm:table-cell"
      >
        {period.stage === "PUBLISHED" ? null : dueLabel(period)}
        {late && (
          <span className="block text-meta text-warning-text">Late</span>
        )}
      </TD>
    </TR>
  );
}
