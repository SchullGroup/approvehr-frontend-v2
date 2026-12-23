"use client";

import { BackHome } from "@/components/portal/require-permission";
import { Lock } from "lucide-react";
import {
  AreaChart,
  Button,
  ButtonLink,
  EmptyState,
  Field,
  Money,
  Select,
  Skeleton,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
} from "@/components/ui";
import {
  Fact,
  FactStrip,
  Facts,
  LEDGER_TABLE,
  LedgerSection,
} from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { usePermissions } from "@/lib/permissions";
import { useReports } from "@/lib/store/insights";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDay, formatMonth, todayIn } from "@/lib/time";
import { employmentTypeLabel, naira } from "@/lib/api/insights";
import { monthLabel } from "@/lib/api/overtime";
import { useMemo, useState } from "react";

/** `2026-08`, in UTC — the same key the API's `period` query parameter takes. */
function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * This month first, then back a year. Anything older is a different feature.
 *
 * "This month" is the company's, via `timeZone` — `todayIn` rather than a
 * bare `new Date()`, which named October's report September for the last
 * ninety minutes of every month in Africa/Lagos.
 */
function recentMonths(timeZone: string, count = 13): string[] {
  const [year, month] = todayIn(timeZone)
    .slice(0, 7)
    .split("-")
    .map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) =>
    monthKey(new Date(Date.UTC(year, month - 1 - i, 1))),
  );
}

/**
 * Reports, from `/insights/reports`.
 *
 * ## Money comes from payslips, not from today's records
 *
 * The previous version ran the frontend payroll engine over the current
 * employee list to produce a cost breakdown. That answers "what would this cost
 * if we ran it now", which is not what a report on August means: it changes
 * every time somebody gets a rise, so last month's report silently rewrites
 * itself.
 *
 * The server reads the payslips of the period's run instead. The consequence is
 * that a month with no run has **no money figures** — and it says so, with the
 * button that fixes it, rather than showing a plausible number.
 *
 * ## Permission shaping
 *
 * `payrollByDepartment` and `grossBreakdown` are null both when the caller may
 * not see salaries and when there is no run. The screen does not need to tell
 * those apart: in both cases there is nothing true to draw.
 *
 * ## The `EXPORT_DATA` gate is here because the API's isn't
 *
 * `nav.tsx` hides the `/reports` link behind `EXPORT_DATA`, but
 * `GET /insights/reports` carries no `requirePermissions` — by design, per its
 * own comment: it answers headcount and operational-load figures to every
 * signed-in caller and only shapes the payroll block by `VIEW_SALARIES`, the
 * same "answer something to everyone" idiom `/insights/dashboard` uses. That
 * leaves the nav's stated gate enforced nowhere, so anybody who typed the URL
 * saw company-wide headcount and operational load the nav pretended was
 * hidden. This screen is the fix on this side of the wire; see the router's
 * comment before assuming the backend also needs `requirePermissions` here —
 * the payroll figures already have their own, narrower gate.
 *
 * The gate is a separate component from the one that reads `useReports`, for
 * the same reason `AuditScreen` splits itself from `Trail`: hooks cannot be
 * skipped, so checking the permission inside the reporting component would
 * still fire the request before deciding whether to show what it returned.
 */
export function ReportsScreen() {
  const { can, loading } = usePermissions();

  if (loading) {
    return (
      <>
        <PageHeader title="Reports" />
        <PageBody>
          <Skeleton className="h-40 w-full" />
          <span className="sr-only">Loading reports</span>
        </PageBody>
      </>
    );
  }

  if (!can("EXPORT_DATA")) {
    return (
      <>
        <PageHeader title="Reports" />
        <PageBody>
          <EmptyState
            plain
            icon={<Lock aria-hidden="true" />}
            title="You cannot see reports"
            description="Ask whoever manages access in your company."
            action={<BackHome />}
          />
        </PageBody>
      </>
    );
  }

  return <Reports />;
}

function Reports() {
  /**
   * The period this report is about.
   *
   * `useReports()` was called with no argument at all, though the hook has
   * always accepted one — so every payroll panel resolved against the current
   * month and rendered "No payroll has been run for this period" while a run
   * sat in review for the month before. The figures were never wrong; the
   * report had no way to be asked about the month somebody wanted.
   *
   * The picker is on the loaded header only. A month control above a spinner
   * or an error is a control that cannot answer, and this screen already has
   * three states that render neither figure nor filter.
   */
  const timeZone = useOrgTimezone();
  const months = useMemo(() => recentMonths(timeZone), [timeZone]);
  /**
   * `null` until somebody picks a month, not `months[0]` snapshotted at
   * mount: `useOrgTimezone()` answers `"Africa/Lagos"` until the session
   * hydrates, so a company in another zone would otherwise have its first
   * render freeze `period` on the wrong month's list — for the whole rest of
   * the session, not just the loading flicker — with no re-sync once the
   * real zone arrives. Falling back to `months[0]` at the point of use keeps
   * this current with `months` for as long as nobody has chosen otherwise.
   */
  const [period, setPeriod] = useState<string | null>(null);
  const effectivePeriod = period ?? months[0] ?? "";
  const { data, loading, error, reload } = useReports(effectivePeriod);

  const monthPicker = (
    <div className="w-44">
      <Field label="Month" hideLabel>
        <Select
          value={effectivePeriod}
          onChange={(event) => setPeriod(event.target.value)}
        >
          {months.map((month) => (
            <option key={month} value={month}>
              {monthLabel(month)}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );

  if (loading) {
    return (
      <>
        <PageHeader title="Reports" />
        <PageBody>
          <div role="status" aria-label="Loading reports">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="mt-10 h-48 w-full" />
          </div>
        </PageBody>
      </>
    );
  }

  if (error || !data) {
    return (
      <Unavailable
        message={error ?? "The reports did not load. Try again in a moment."}
        onRetry={reload}
      />
    );
  }

  const {
    payrollByDepartment,
    grossBreakdown,
    headcount,
    operationalLoad,
    workforce,
  } = data;

  /**
   * A report that arrived without one of its sections.
   *
   * Refused as a whole rather than rendered around the gap, and **not**
   * defaulted to zeros: "0 approvals pending" and "we were not told how many"
   * are different facts, and this screen exists to be read as a figure
   * somebody acts on. Absent is not zero — the rule this codebase applies to
   * an unrated competency and an unscored week applies to a report section.
   *
   * It happens when the API is older than this bundle, which a browser cannot
   * pin: a deploy puts new code in front of people while the API behind it is
   * whatever it is. The dashboard hit the same skew and threw
   * `Cannot read properties of undefined (reading 'trend')` from inside a
   * render, because its sections were typed as always present. They are
   * optional now — see `ReportsData` — and this is the honest end of that.
   */
  if (!headcount || !operationalLoad || !workforce) {
    return (
      <Unavailable
        message="Some of these figures did not arrive. Try again in a minute."
        onRetry={reload}
      />
    );
  }
  const totalPeople = headcount.byDepartment.reduce((s, d) => s + d.count, 0);
  const totalGross =
    payrollByDepartment?.reduce((s, d) => s + d.grossKobo, 0) ?? 0;

  const paid = new Map(
    (payrollByDepartment ?? []).map((row) => [row.department, row]),
  );
  /* One table answers what three charts made you compare by eye: is a
     department expensive because it is big, or because it is expensive? */
  const departments = headcount.byDepartment
    .map((row) => ({ ...row, pay: paid.get(row.name) ?? null }))
    .sort((a, b) => b.count - a.count);
  const gross = grossBreakdown
    ? [
        { label: "Basic", kobo: grossBreakdown.basicKobo },
        { label: "Housing", kobo: grossBreakdown.housingKobo },
        { label: "Transport", kobo: grossBreakdown.transportKobo },
        { label: "Allowances", kobo: grossBreakdown.allowancesKobo },
      ].filter((row) => row.kobo > 0)
    : [];
  const waiting = [
    {
      label: "Decisions",
      value: operationalLoad.approvalsPending,
      href: "/approvals",
    },
    {
      label: "Leave requests",
      value: operationalLoad.leaveRequests,
      href: "/people/leave",
    },
    {
      label: "Help requests",
      value: operationalLoad.ticketsOpen,
      href: "/help",
    },
    {
      label: "Attendance corrections",
      value: operationalLoad.attendanceCorrections,
      href: "/people/attendance",
    },
  ].filter((row) => row.value > 0);

  return (
    <>
      <PageHeader
        title="Reports"
        action={
          <>
            {monthPicker}
            {/* These answer a fixed set of questions about one month. Anything
                else is the builder's job, and a screen nobody can find is a
                screen nobody has. */}
            <ButtonLink variant="outline" href="/reports/builder">
              Build a report
            </ButtonLink>
          </>
        }
      />

      <PageBody className="flex flex-col gap-12">
        <FactStrip
          facts={[
            /* One base for every headcount here (U95 / PERF-15: "On the payroll
               62", "Employed now 63" and "Employment mix 61" on one page). The
               API's own figure and day where it sends them. */
            {
              label: headcount.base
                ? `Employed on ${formatDay(headcount.base.asOf)}`
                : "Employed",
              value: (headcount.base?.total ?? totalPeople).toLocaleString(),
            },
            payrollByDepartment !== null && {
              label: "Gross pay",
              value: (
                <Money amount={naira(totalGross)} decimals size="inherit" />
              ),
            },
            /* Left out, not zero. A company with nobody has no turnover rate,
               and 0% would claim it retains everybody. */
            workforce.turnoverBp !== null && {
              label: `Turnover, ${String(workforce.turnoverWindowMonths)} months`,
              value: `${(workforce.turnoverBp / 100).toFixed(1)}%`,
            },
            workforce.averageTenureMonths !== null && {
              label: "Average time here",
              value: tenure(workforce.averageTenureMonths),
            },
          ]}
        />

        {/* Nothing is drawn without the real dates: an invented shape here is
            one an owner would quote in a board meeting. */}
        {workforce.trend.length > 0 && (
          <LedgerSection title="People over time">
            <div className="pt-5">
              <AreaChart
                caption="Headcount at each month end"
                height={180}
                format={(n: number) => n.toLocaleString()}
                points={workforce.trend.map((row) => ({
                  label: formatMonth(row.month),
                  value: row.headcount,
                }))}
              />
            </div>
          </LedgerSection>
        )}

        <LedgerSection title="By department">
          {departments.length === 0 ? (
            <p className="py-4 text-muted">
              Nobody is assigned to a department yet.
            </p>
          ) : (
            <TableWrap
              className={LEDGER_TABLE}
              caption="People and gross pay in each department"
            >
              <THead>
                <TH>Department</TH>
                <TH className="text-right">People</TH>
                {payrollByDepartment && (
                  <>
                    <TH className="text-right">Gross pay</TH>
                    <TH className="hidden text-right sm:table-cell">
                      Per person
                    </TH>
                  </>
                )}
              </THead>
              <TBody>
                {departments.map((row) => (
                  <TR key={row.name}>
                    <TDPrimary title={row.name} />
                    <TD className="tabular text-right">
                      {row.count.toLocaleString()}
                    </TD>
                    {payrollByDepartment && (
                      <>
                        <TD className="tabular text-right">
                          {row.pay ? (
                            <Money amount={naira(row.pay.grossKobo)} decimals />
                          ) : (
                            <span className="text-muted">Not paid</span>
                          )}
                        </TD>
                        <TD className="tabular hidden text-right sm:table-cell">
                          {/* Absent, not zero: a gross figure with nobody
                              behind it has no "per person". */}
                          {row.pay && row.pay.headcount > 0 && (
                            <Money
                              amount={
                                naira(row.pay.grossKobo) / row.pay.headcount
                              }
                              decimals
                            />
                          )}
                        </TD>
                      </>
                    )}
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </LedgerSection>

        <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
          <LedgerSection title="What gross pay is made of">
            {grossBreakdown ? (
              <Facts>
                {gross.map((row) => (
                  <Fact key={row.label} label={row.label}>
                    <Money amount={naira(row.kobo)} decimals />
                  </Fact>
                ))}
                <Fact label="Employer pension, on top">
                  <Money
                    amount={naira(grossBreakdown.employerPensionKobo)}
                    decimals
                  />
                </Fact>
              </Facts>
            ) : (
              <NoRunYet />
            )}
          </LedgerSection>

          <LedgerSection title="How people are employed">
            {headcount.byEmploymentType.length > 0 ? (
              <Facts>
                {headcount.byEmploymentType.map((row) => (
                  <Fact key={row.type} label={employmentTypeLabel(row.type)}>
                    {row.count.toLocaleString()}
                  </Fact>
                ))}
              </Facts>
            ) : (
              <p className="py-4 text-muted">
                Nobody has an employment type recorded yet.
              </p>
            )}
          </LedgerSection>

          {waiting.length > 0 && (
            <LedgerSection title="Waiting now">
              <Facts>
                {waiting.map((row) => (
                  <Fact key={row.label} label={row.label}>
                    <TextLink href={row.href}>
                      {row.value.toLocaleString()}
                    </TextLink>
                  </Fact>
                ))}
              </Facts>
            </LedgerSection>
          )}
        </div>
      </PageBody>
    </>
  );
}

function Unavailable({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <>
      <PageHeader title="Reports" />
      <PageBody className="flex flex-col items-start gap-4">
        <p role="alert" className="text-ink">
          {message}
        </p>
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * What a money chart shows when there is no run.
 *
 * Deliberately not a zeroed chart. A cost breakdown of ₦0.00 across every
 * department reads as "this company spent nothing on salaries", which is a
 * claim, and a false one.
 */
function NoRunYet() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <span className="text-body-sm text-muted">
        No payroll for this month yet.
      </span>
      <ButtonLink href="/payroll/runs/new" variant="outline" size="sm">
        Run payroll
      </ButtonLink>
    </p>
  );
}

/**
 * Months as something a person says out loud.
 *
 * "31 months" is arithmetic; "2 yr 7 mo" is how long somebody has been here.
 * Under a year stays in months, because "0 yr 7 mo" reads as a rounding error.
 */
function tenure(months: number): string {
  if (months < 12) return `${String(months)} mo`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest === 0
    ? `${String(years)} yr`
    : `${String(years)} yr ${String(rest)} mo`;
}
