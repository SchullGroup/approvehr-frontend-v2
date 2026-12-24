"use client";

import { useRouter } from "next/navigation";
import {
  AttentionMark,
  LEDGER_TABLE,
  RowActions,
  Skeleton,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  formatMoney,
  rowClick,
} from "@/components/ui";
import { useDownload } from "@/components/portal/export-button";
import type { ApiTimesheetRow } from "@/lib/api/attendance";
import { attendanceCsv } from "@/lib/api/exports";
import { useCan } from "@/lib/permissions";
import { useRotaContext, type TimesheetState } from "@/lib/store/attendance";
import { shortDate } from "@/lib/today";
import { PersonName } from "@/components/people/person-name";
import { useOpensRecord } from "@/lib/opens-record";

/**
 * The window the table and its download both ask for.
 *
 * One number because they are two requests, and a file covering a different
 * fortnight than the table above it is a stale figure with a filename.
 */
export const TIMESHEET_DAYS = 15;

/**
 * Everybody's last fifteen days: how many they were in, the hours, and what
 * needs looking at.
 *
 * Two things here are somebody else's to work out and this links to them:
 * overtime, which `/people/overtime` derives from clock-outs, and a shift
 * worker's unpaid days, which payroll counts against their rota. For anybody on
 * a rota the office-week figures are not the ones a run would use, so the row
 * says where the real answer is instead of printing an amount nobody can
 * reconcile.
 */
export function TimesheetView({ sheet }: { sheet: TimesheetState }) {
  const router = useRouter();
  const opens = useOpensRecord();
  const rota = useRotaContext(sheet.from, sheet.to);
  const mayExport = useCan("EXPORT_DATA");
  const { busy, run } = useDownload();

  const rows = [...sheet.rows].sort(
    (a, b) => b.daysUnexplained - a.daysUnexplained,
  );
  const line = (row: ApiTimesheetRow) => {
    const onRota = rota.onRota.has(row.employeeId);
    return {
      onRota,
      days: onRota
        ? `${String(rota.rosteredDays.get(row.employeeId) ?? 0)} rostered days`
        : `${String(row.daysPresent)} of ${String(row.workingDays)}`,
      issues: issuesOf(row, onRota),
    };
  };
  /* Nobody has lost any pay and nobody is on a rota: a column of nothing. */
  const anyPay = rows.some(
    (row) => (row.proration.amount ?? 0) > 0 || rota.onRota.has(row.employeeId),
  );
  const save = (exceptionsOnly: boolean) =>
    void run(() =>
      attendanceCsv({
        days: TIMESHEET_DAYS,
        to: sheet.to,
        ...(exceptionsOnly ? { exceptionsOnly: true } : {}),
      }),
    );

  return (
    <section aria-label="Timesheet" className="min-w-0">
      <div className="mb-2 flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-1 text-body-md font-semibold text-ink">
          {`${shortDate(sheet.from)} to ${shortDate(sheet.to)}`}
          <AttentionMark
            label="How this is counted"
            text={[
              `${String(sheet.workingDays)} working days, without public holidays.`,
              "Hours are clocked time. Anybody on a rota is measured against their rota.",
            ]}
          />
        </h2>
        {/* `EXPORT_DATA`, and only connected. The file carries days, not money:
            what an absence takes off somebody's pay is a salary figure, and
            this download does not need the pay permission. */}
        <RowActions
          label="Download the timesheet"
          triggerText={busy ? "Preparing" : "Download"}
          disabled={busy}
          items={[
            {
              label: "Everybody",
              available: sheet.source === "api" && mayExport,
              onSelect: () => save(false),
            },
            {
              label: "Only people to look at",
              available: sheet.source === "api" && mayExport,
              onSelect: () => save(true),
            },
          ]}
        />
      </div>

      <div className="hidden sm:block">
        <TableWrap className={LEDGER_TABLE} caption="Timesheet, one row each">
          <THead>
            <TH>Person</TH>
            <TH align="right">Days in</TH>
            <TH align="right">Leave</TH>
            <TH align="right">Hours</TH>
            <TH>To look at</TH>
            {anyPay && <TH align="right">Off their pay</TH>}
          </THead>
          <TBody>
            {rows.map((row) => {
              const { onRota, days, issues } = line(row);
              return (
                <TR
                  key={row.employeeId}
                  {...(opens(row.employeeId)
                    ? {
                        interactive: true,
                        onClick: rowClick(() =>
                          router.push(`/people/${row.employeeId}`),
                        ),
                      }
                    : {})}
                >
                  <TDPrimary
                    avatar={row.employeeName}
                    personId={row.employeeId}
                    avatarTone="accent"
                    title={
                      <PersonName
                        id={row.employeeId}
                        name={row.employeeName}
                        className="text-ink"
                      />
                    }
                  />
                  <TD align="right" className="tabular text-ink">
                    {onRota ? row.daysPresent : days}
                    {onRota && (
                      <span className="block text-meta text-muted">{days}</span>
                    )}
                  </TD>
                  <TD align="right" className="tabular text-muted">
                    {row.daysOnLeave || ""}
                  </TD>
                  <TD align="right" className="tabular text-muted">
                    {row.hours || ""}
                  </TD>
                  <TD className="text-body">{issues}</TD>
                  {anyPay && (
                    <TD align="right">
                      <OffTheirPay
                        row={row}
                        onRota={onRota}
                        loading={rota.loading}
                      />
                    </TD>
                  )}
                </TR>
              );
            })}
          </TBody>
        </TableWrap>
      </div>

      <ul className="divide-y divide-line border-y border-line sm:hidden">
        {rows.map((row) => {
          const { onRota, days, issues } = line(row);
          return (
            <li key={row.employeeId} className="flex flex-col gap-1 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <PersonName
                  id={row.employeeId}
                  name={row.employeeName}
                  className="font-medium text-ink"
                />
                <OffTheirPay row={row} onRota={onRota} loading={rota.loading} />
              </div>
              <p className="text-body-sm text-muted">
                {[
                  onRota
                    ? `${String(row.daysPresent)} in, ${days}`
                    : `${days} days in`,
                  row.daysOnLeave > 0 && `${String(row.daysOnLeave)} on leave`,
                  row.hours > 0 && `${String(row.hours)} hours`,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {issues && <p className="text-body-sm text-body">{issues}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * What needs looking at, in the API's own words and counts, so this and the
 * downloaded report describe the same day the same way. Nothing for a clean
 * fortnight. A day with no clock-in means nothing for somebody on a rota: it is
 * counted against the office week.
 */
function issuesOf(row: ApiTimesheetRow, onRota: boolean): string {
  const text = row.exceptions
    .filter((issue) => !(onRota && issue.code === "NO_CLOCK_IN"))
    .map((issue, index) => {
      const label =
        index === 0
          ? issue.label
          : issue.label.charAt(0).toLowerCase() + issue.label.slice(1);
      return issue.days > 1 ? `${label} ${String(issue.days)} days` : label;
    });
  return text.join(", ");
}

/** What a run would hold back for days nobody explained. */
function OffTheirPay({
  row,
  onRota,
  loading,
}: {
  row: ApiTimesheetRow;
  onRota: boolean;
  loading: boolean;
}) {
  if (loading) return <Skeleton className="ml-auto h-4 w-20" />;
  if (onRota) return <TextLink href="/people/shifts">See the rota</TextLink>;
  const amount = row.proration.amount ?? 0;
  if (amount <= 0) return null;
  return (
    <span className="tabular block text-body-sm font-medium text-ink">
      {formatMoney(amount, "NGN", { decimals: true })}
      <span className="block text-meta font-normal text-muted">
        {`${String(row.proration.unpaidDays)} of ${String(row.proration.workingDaysPerMonth)} days`}
      </span>
    </span>
  );
}
