"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { payslipsZip } from "@/lib/api/exports";
import { useCan } from "@/lib/permissions";
import { useDownload } from "@/components/portal/export-button";
import { CalendarClock, Download, Mail } from "lucide-react";
import {
  ButtonLink,
  EmptyState,
  Field,
  FilterBar,
  LEDGER_TABLE,
  LedgerHead,
  LoadState,
  Money,
  Pagination,
  Select,
  Skeleton,
  SortableTH,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  THead,
  TR,
  TableWrap,
  TextLink,
  loadPhase,
  rowClick,
  type AppliedFilter,
  type StatusTone,
} from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import { SourceBadge } from "@/components/payroll/run-panels";
import {
  extraRunLabel,
  naira,
  periodLabel,
  type Payslip,
  type PayslipDelivery,
} from "@/lib/api/payroll";
import {
  deliveryOf,
  usePayrollRuns,
  useRunPayslips,
} from "@/lib/store/payroll";
import { mainFirst } from "@/lib/payroll/run-stage";
import { formatDay } from "@/lib/time";
import { useListQuery } from "@/lib/use-list-query";
import { SendPayslips } from "./send-panel";
import { usePermissions } from "@/lib/permissions";
import { MyPayslipIndex } from "./my-payslip-index";

/**
 * Payslips for one payroll, and whether each one reached the person.
 *
 * "Sent" is a mail provider taking it, "opened" is somebody opening it here. The
 * API keeps nothing finer, so nothing finer is shown. The counts come with the
 * page of rows, over the whole payroll and not only the rows on screen.
 */
function delivery(slip: Payslip): { tone: StatusTone; label: string } {
  switch (deliveryOf(slip)) {
    case "opened":
      return { tone: "good", label: `Opened ${dayOf(slip.viewedAt)}` };
    case "sent":
      return { tone: "moving", label: `Sent ${dayOf(slip.emailedAt)}` };
    case "not_sent":
      return { tone: "quiet", label: "Not sent" };
  }
}

const dayOf = (at: string | null) => (at ? formatDay(at.slice(0, 10)) : "");

/** What the delivery filter offers. `""` is "do not filter on it". */
const DELIVERY_FILTERS = [
  ["", "Everyone"],
  ["not_sent", "Not sent"],
  ["sent", "Sent, not opened"],
  ["opened", "Opened"],
] as const;

type Filters = { delivery: string };

/**
 * Routes to the company register or to "your payslips", by permission.
 *
 * `VIEW_SALARIES` is what the register's own endpoints require — see
 * `PayslipIndex` below — so it is the same test here, rather than a second
 * opinion the two could someday disagree with. Waits out `loading` first: a
 * payroll officer's screen deciding "not privileged" before their permissions
 * have arrived would flash the wrong page.
 */
export function PayslipRoute() {
  const { permissions, loading } = usePermissions();

  if (loading) {
    return (
      <LoadState loading error={null} subject="your payslips" skeleton="page">
        {null}
      </LoadState>
    );
  }

  return permissions.has("VIEW_SALARIES") ? (
    <PayslipIndex />
  ) : (
    <MyPayslipIndex />
  );
}

function PayslipIndex() {
  const router = useRouter();
  const runsState = usePayrollRuns();
  const { loading, error, connected } = runsState;
  const runs = useMemo(() => mainFirst(runsState.runs), [runsState.runs]);
  /* Both, matching the API's own gate exactly. `EXPORT_DATA` alone gets the
     staff register; a payslip file is money and needs the money permission
     too. */
  /* Two calls on their own lines, then combined. `useCan(a) && useCan(b)`
     short-circuits, which makes the second one a conditional hook — the rule
     exists because on the render where the first is false React sees a
     different hook order. Caught by eslint rather than by a symptom. */
  const mayExport = useCan("EXPORT_DATA");
  const maySeePay = useCan("VIEW_SALARIES");
  const mayExportPay = mayExport && maySeePay;
  const file = useDownload();
  const [chosen, setChosen] = useState<string | null>(null);

  const list = useListQuery<Filters>({
    filters: { delivery: "" },
    sort: "name",
    pageSize: 25,
  });

  /* Derived rather than stored: the newest month's main payroll until somebody
     picks another, which needs no effect and cannot go stale when the list reloads. */
  /* `?run=` is where a payslip sends you back to: the month you were looking at, not the newest. Ignored
     if it names a run this company does not have. */
  const fromAddress = useSearchParams().get("run");
  const named = runs.some((option) => option.id === fromAddress)
    ? fromAddress
    : null;
  const runId = chosen ?? named ?? runs[0]?.id ?? null;
  /* The run's headline figures come from the list, not from a second request.
     `PayrollRun` already carries the status, the totals, the pay date and the
     excluded count — everything the panel on the right renders. */
  const run = runs.find((option) => option.id === runId) ?? null;

  const page = useRunPayslips(runId, {
    page: list.page,
    pageSize: list.pageSize,
    ...(list.params.q ? { q: list.params.q } : {}),
    ...(list.filters.delivery
      ? { delivery: list.filters.delivery as PayslipDelivery }
      : {}),
    ...(list.sort
      ? {
          sort: list.sort as NonNullable<
            Parameters<typeof useRunPayslips>[1]
          >["sort"],
        }
      : {}),
    order: list.order,
  });

  const counts = page.counts;
  /* Every payslip on the run under the current search — the denominator the
     "Opened" card needs. Absent until the server has answered, because a
     confident "0 of 0" beside a request in flight is a claim. */
  const inRun =
    counts === undefined
      ? undefined
      : counts.notSent + counts.sent + counts.opened;

  const applied: AppliedFilter[] = [
    ...(list.filters.delivery
      ? [
          {
            label: "Delivery",
            value:
              DELIVERY_FILTERS.find(
                ([value]) => value === list.filters.delivery,
              )?.[1] ?? list.filters.delivery,
            onClear: () => list.setFilter("delivery", ""),
          },
        ]
      : []),
    ...(list.params.q
      ? [
          {
            label: "Search",
            value: list.params.q,
            onClear: () => list.setSearch(""),
          },
        ]
      : []),
  ];

  /* The read that says which months exist. Until it has answered there is no
     run to ask about, and `page` below is idle — so "nothing here" would be the
     answer to a question nobody had asked yet. After a failure the same
     emptiness would carry a Run payroll button. Neither is said. */
  const { reload } = runsState;
  const phase = loadPhase({ loading, error, hasData: runs.length > 0 });
  if (phase !== "ready") {
    return (
      <LoadState
        loading={loading}
        error={error}
        subject="the payslips"
        onRetry={reload}
        hasData={runs.length > 0}
      >
        {null}
      </LoadState>
    );
  }

  if (runs.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <SourceBadge connected={connected} loading={loading} error={error} />
        <EmptyState
          icon={<CalendarClock aria-hidden="true" />}
          title="No payslips yet"
          action={
            <ButtonLink href="/payroll/runs/new" variant="accent">
              Run payroll
            </ButtonLink>
          }
        />
      </div>
    );
  }

  const sent = counts === undefined ? undefined : counts.sent + counts.opened;
  const hrefOf = (slip: Payslip) =>
    `/payroll/payslips/${slip.id}${run ? `?run=${run.id}` : ""}`;

  return (
    <div className="flex flex-col gap-8">
      <SourceBadge connected={connected} loading={false} error={null} />

      {(error ?? page.error) && (
        <LoadFailure
          subject="payslips"
          error={(error ?? page.error)!}
          onRetry={page.error ? page.reload : reload}
        />
      )}

      {run && (
        <LedgerHead
          title={`${periodLabel(run.period)} payslips${
            extraRunLabel(run) ? ` (${extraRunLabel(run)!})` : ""
          }`}
          figure={
            sent === undefined || inRun === undefined ? (
              <Skeleton className="h-10 w-48" />
            ) : (
              <p className="tabular text-h1 text-ink">
                {inRun > 0 && sent === inRun
                  ? "All sent"
                  : `${String(sent)} of ${String(inRun)} sent`}
              </p>
            )
          }
          subline={
            counts && counts.opened > 0 ? (
              <span>{counts.opened} opened</span>
            ) : run.status === "APPROVED" || run.status === "PAID" ? null : (
              <StatusLine tone="waiting">
                Goes out once the payroll is approved
              </StatusLine>
            )
          }
          action={
            <>
              <div className="w-56 max-sm:basis-full!">
                <Select
                  aria-label="Which month"
                  value={runId ?? ""}
                  onChange={(event) => {
                    setChosen(event.target.value);
                    /* A different month is a different list. Page 4 of August is
                     not page 4 of September. */
                    list.setPage(1);
                  }}
                >
                  {runs.map((option) => (
                    <option key={option.id} value={option.id}>
                      {periodLabel(option.period)}
                      {extraRunLabel(option)
                        ? ` (${extraRunLabel(option)!})`
                        : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <SendPayslips
                runId={run.id}
                month={periodLabel(run.period)}
                approved={run.status === "APPROVED" || run.status === "PAID"}
                notSent={counts?.notSent}
                total={inRun}
                more={[
                  {
                    label: "Download all as PDF",
                    icon: <Download aria-hidden="true" />,
                    /* The API refuses a payslip file without both
                       permissions, so it is absent rather than refused. */
                    available: connected && mayExportPay,
                    disabled: file.busy,
                    onSelect: () =>
                      void file.run(() =>
                        payslipsZip(run.id, run.period.slice(0, 7)),
                      ),
                  },
                ]}
                onSent={page.reload}
              />
            </>
          }
        />
      )}

      <div>
        <FilterBar
          search={list.search}
          onSearchChange={list.setSearch}
          searchPlaceholder="Search a name or staff number"
          searchLabel="Search this month's payslips"
          applied={applied}
          onClearAll={list.clearFilters}
          count={page.total}
          noun={["payslip", "payslips"]}
        >
          <Field label="Delivery">
            <Select
              value={list.filters.delivery}
              onChange={(event) =>
                list.setFilter(
                  "delivery",
                  event.target.value as typeof list.filters.delivery,
                )
              }
            >
              {DELIVERY_FILTERS.map(([value, text]) => (
                <option key={value} value={value}>
                  {counts === undefined || value === ""
                    ? text
                    : `${text} (${counts[deliveryKey(value)]})`}
                </option>
              ))}
            </Select>
          </Field>
        </FilterBar>

        {page.error ? null : page.payslips.length === 0 && !page.loading ? (
          <EmptyState
            compact
            icon={<Mail aria-hidden="true" />}
            title={applied.length > 0 ? "Nothing matches" : "Nothing here"}
          />
        ) : (
          <>
            <div className="mt-3 hidden sm:block">
              <TableWrap className={LEDGER_TABLE}>
                <THead>
                  <SortableTH
                    column="name"
                    active={list.sort}
                    order={list.order}
                    onSort={list.toggleSort}
                  >
                    Employee
                  </SortableTH>
                  <SortableTH
                    column="gross"
                    active={list.sort}
                    order={list.order}
                    onSort={list.toggleSort}
                    align="right"
                    startDescending
                  >
                    Gross
                  </SortableTH>
                  <SortableTH
                    column="net"
                    active={list.sort}
                    order={list.order}
                    onSort={list.toggleSort}
                    align="right"
                    startDescending
                  >
                    Net pay
                  </SortableTH>
                  <SortableTH
                    column="emailedAt"
                    active={list.sort}
                    order={list.order}
                    onSort={list.toggleSort}
                  >
                    Payslip
                  </SortableTH>
                </THead>
                <TBody>
                  {page.payslips.map((slip) => {
                    const state = delivery(slip);
                    return (
                      <TR
                        key={slip.id}
                        interactive
                        onClick={rowClick(() => router.push(hrefOf(slip)))}
                      >
                        <TDPrimary
                          title={
                            <TextLink href={hrefOf(slip)} className="text-ink">
                              {slip.name}
                            </TextLink>
                          }
                          subtitle={slip.employeeNo}
                        />
                        <TD align="right">
                          <Money amount={naira(slip.grossKobo)} decimals />
                        </TD>
                        <TD align="right" className="font-semibold text-ink">
                          <Money amount={naira(slip.netKobo)} decimals />
                        </TD>
                        <TD>
                          <StatusLine tone={state.tone}>
                            {state.label}
                          </StatusLine>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </TableWrap>
            </div>

            <ul className="mt-3 divide-y divide-line border-y border-line sm:hidden">
              {page.payslips.map((slip) => {
                const state = delivery(slip);
                return (
                  <li
                    key={slip.id}
                    onClick={rowClick(() => router.push(hrefOf(slip)))}
                    className="flex items-center justify-between gap-3 py-3.5"
                  >
                    <TextLink
                      href={hrefOf(slip)}
                      className="min-w-0 truncate text-body-sm text-ink"
                    >
                      {slip.name}
                    </TextLink>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="tabular text-body-sm font-medium text-ink">
                        <Money amount={naira(slip.netKobo)} decimals />
                      </span>
                      <StatusLine tone={state.tone}>{state.label}</StatusLine>
                    </div>
                  </li>
                );
              })}
            </ul>

            <Pagination
              page={list.page}
              pageSize={list.pageSize}
              total={page.total}
              onPageChange={list.setPage}
              onPageSizeChange={list.setPageSize}
              noun={["payslip", "payslips"]}
              loading={page.loading}
            />
          </>
        )}
      </div>
    </div>
  );
}

/** The filter value, as the key its count lives under. */
const deliveryKey = (value: string): "notSent" | "sent" | "opened" =>
  value === "not_sent" ? "notSent" : value === "sent" ? "sent" : "opened";
