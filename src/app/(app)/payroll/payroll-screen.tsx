"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarClock, ShieldAlert } from "lucide-react";
import {
  Button,
  ButtonLink,
  ColumnChart,
  ConfirmDialog,
  EmptyState,
  LEDGER_TABLE,
  LedgerHead,
  LedgerSection,
  Money,
  Skeleton,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
  useToast,
  type Point,
} from "@/components/ui";
import { formatMoney } from "@/components/ui/money-format";
import { LoadFailure } from "@/components/portal/load-failure";
import { BackHome } from "@/components/portal/require-permission";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { RunCostRing, monthName } from "@/components/payroll/run-changes";
import { RunStatusBadge, SourceBadge } from "@/components/payroll/run-panels";
import { ApiError } from "@/lib/api/client";
import {
  extraRunLabel,
  formatKobo,
  naira,
  paidPeopleLabel,
  periodLabel,
  runHref,
  type PayrollRun,
} from "@/lib/api/payroll";
import {
  extrasBeside,
  focusOf,
  isMainRun,
  isOpenRun,
  mainFirst,
  nextPeriod,
  runStage,
} from "@/lib/payroll/run-stage";
import { statusFor } from "@/lib/payroll/run-rail";
import { useCan } from "@/lib/permissions";
import {
  countBySeverity,
  usePayrollActions,
  usePayrollRun,
  usePayrollRuns,
} from "@/lib/store/payroll";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDay, formatMonth } from "@/lib/time";
import { workingToday } from "@/lib/today";
import { OverflowMenu, type OverflowItem } from "./runs/new/overflow-menu";
import { defaultPayDate } from "./runs/new/pay-date";
import { StartingPage } from "./runs/new/starting-page";
import { useStartPayroll } from "./runs/new/use-start-payroll";

/**
 * The payroll home: the one payroll that needs somebody, and the ones before.
 *
 * `focusOf` picks it, and the card at the top says how much, whose turn it is
 * and what to press, with the same words and the same rule as the page it opens
 * (`runStage`). It is a month's main payroll; the extra ones beside it, a bonus or
 * a settlement for a few people, are listed straight under it.
 *
 * `GET /payroll/runs` requires `VIEW_SALARIES`, so this asks for it first. The
 * demo has no API to refuse anybody, and this is what gates it there.
 */
export function PayrollScreen() {
  const router = useRouter();
  const canView = useCan("VIEW_SALARIES");
  const canPrepare = useCan("RUN_PAYROLL");
  const list = usePayrollRuns();
  const { loading, error, connected, reload } = list;
  const runs = useMemo(() => mainFirst(list.runs), [list.runs]);
  const today = workingToday(connected, useOrgTimezone());
  const toast = useToast();
  const actions = usePayrollActions();

  /* A payroll nobody has approved can be cancelled from the list. Nothing was
     paid or settled, and running the month again starts it over. */
  const [cancelling, setCancelling] = useState<PayrollRun | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  async function cancelRun() {
    if (!cancelling) return;
    setCancelBusy(true);
    try {
      await actions.cancel(cancelling.id);
      toast.push({
        title: `${extraRunLabel(cancelling) ?? periodLabel(cancelling.period)} cancelled`,
        tone: "info",
      });
      reload();
    } catch (caught) {
      toast.push({
        title: "Could not cancel this payroll",
        tone: "danger",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setCancelling(null);
      setCancelBusy(false);
    }
  }

  const focus = useMemo(() => focusOf(runs, today.slice(0, 7)), [runs, today]);
  const extras = useMemo(
    () => (focus.run ? extrasBeside(focus.run, runs) : []),
    [focus, runs],
  );
  const shownAbove = new Set([focus.run?.id, ...extras.map((run) => run.id)]);
  const others = runs.filter(
    (run) =>
      !shownAbove.has(run.id) && (isOpenRun(run) || run.status === "APPROVED"),
  );
  const past = runs.filter((run) => !shownAbove.has(run.id) && !isOpenRun(run));
  const months = useMemo(() => netByMonth(runs), [runs]);
  /* What the last finished month cost, extra payrolls included. One still open can change. */
  const latest = useMemo(() => lastFinishedMonth(runs), [runs]);

  if (!canView) {
    return (
      <LedgerPage>
        <PageHeader title="Payroll" />
        <PageBody>
          <EmptyState
            plain
            icon={<ShieldAlert aria-hidden="true" />}
            title="You cannot view payroll"
            description="Ask for the “View salaries” permission."
            action={<BackHome />}
          />
        </PageBody>
      </LedgerPage>
    );
  }

  const menu: OverflowItem[] = canPrepare
    ? [
        {
          key: "month",
          label: "Run another month",
          icon: <CalendarClock />,
          onSelect: () => router.push("/payroll/runs/new"),
        },
      ]
    : [];

  return (
    <LedgerPage>
      <PageHeader
        title="Payroll"
        {...(menu.length > 0
          ? { action: <OverflowMenu label="More for payroll" items={menu} /> }
          : {})}
      />

      <PageBody className="flex flex-col gap-10">
        <SourceBadge connected={connected} loading={false} error={null} />
        {error && <LoadFailure subject="payroll" error={error} />}

        {loading && runs.length === 0 ? (
          <>
            <Skeleton className="h-24 w-full max-w-md" />
            <span className="sr-only">Loading payroll</span>
          </>
        ) : error && runs.length === 0 ? null : focus.run ? (
          <FocusCard run={focus.run} extras={extras} />
        ) : (
          <NextMonthCard period={focus.period} canPrepare={canPrepare} />
        )}

        {focus.run && extras.length > 0 && (
          <RunRows
            title={`Extra payrolls for ${periodLabel(focus.run.period)}`}
            sameMonth
            runs={extras}
            /* Nothing is left to do on the main one, so this is the thing to do. */
            lead={focus.run.status === "PAID"}
            canPrepare={canPrepare}
            onCancel={setCancelling}
          />
        )}

        {others.length > 0 && (
          <RunRows
            title="Not finished"
            runs={others}
            canPrepare={canPrepare}
            onCancel={setCancelling}
          />
        )}

        {(months.length > 1 || latest) && (
          <div className="grid gap-x-16 gap-y-10 border-t border-line pt-7 lg:grid-cols-2">
            {months.length > 1 && (
              <LedgerSection title="Net pay">
                <ColumnChart
                  height={150}
                  points={months}
                  shape="pill"
                  format={(n) => formatMoney(n, "NGN", { compact: true })}
                  caption="Net pay by month, for payrolls that were approved or paid"
                />
              </LedgerSection>
            )}
            {latest && (
              <LedgerSection
                title={`Where ${monthName(periodLabel(latest.period))} went`}
              >
                <RunCostRing run={latest} />
              </LedgerSection>
            )}
          </div>
        )}

        {past.length > 0 && (
          <PastRuns runs={past} onOpen={(run) => router.push(runHref(run))} />
        )}

        <ConfirmDialog
          open={cancelling !== null}
          onClose={() => setCancelling(null)}
          onConfirm={() => void cancelRun()}
          tone="danger"
          confirmLabel="Cancel this payroll"
          cancelLabel="Keep it"
          loading={cancelBusy}
          title={`Cancel ${cancelling ? periodLabel(cancelling.period) : "this"} payroll?`}
          body={<p>You can run this month again from scratch.</p>}
        />
      </PageBody>
    </LedgerPage>
  );
}

/** How many unfinished payrolls get a row before the rest are only counted. */
const OTHERS_SHOWN = 3;

/** Payrolls listed under the card above, each with the way into it. */
function RunRows({
  title,
  runs: rows,
  sameMonth = false,
  lead = false,
  canPrepare,
  onCancel,
}: {
  title: string;
  runs: readonly PayrollRun[];
  /** The heading names their month, so a row is only what it was for. */
  sameMonth?: boolean;
  /** Whether the first one that needs somebody has the page's main button. */
  lead?: boolean;
  canPrepare: boolean;
  onCancel: (run: PayrollRun) => void;
}) {
  const shown = rows.slice(0, OTHERS_SHOWN);
  const hidden = rows.length - shown.length;
  const leading = lead ? shown.find((run) => run.status !== "PAID") : undefined;
  return (
    <LedgerSection title={title}>
      <ul className="divide-y divide-line border-y border-line">
        {shown.map((run) => {
          const month = periodLabel(run.period);
          const extra =
            extraRunLabel(run) ?? (isMainRun(run) ? null : "Extra payroll");
          return (
            <li
              key={run.id}
              className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-medium text-ink">
                  {!extra ? month : sameMonth ? extra : `${month} (${extra})`}
                </p>
                <p className="tabular text-meta text-muted">
                  {formatKobo(run.netKobo)}, {paidPeopleLabel(run)}
                </p>
              </div>
              <RunStatusBadge status={run.status} />
              <ButtonLink
                href={runHref(run)}
                size="sm"
                variant={run === leading ? "accent" : "secondary"}
              >
                {run.status === "APPROVED" ? "Pay" : "Open"}
              </ButtonLink>
              {canPrepare && isOpenRun(run) && (
                <OverflowMenu
                  label={`More actions for ${sameMonth && extra ? extra : month}`}
                  items={[
                    {
                      key: "cancel",
                      label: "Cancel this payroll",
                      icon: <Ban />,
                      tone: "danger",
                      onSelect: () => onCancel(run),
                    },
                  ]}
                />
              )}
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <p className="pt-3 text-meta text-muted">{hidden} more below</p>
      )}
    </LedgerSection>
  );
}

/** The payroll that needs somebody now, and the one button for this reader. */
function FocusCard({
  run,
  extras,
}: {
  run: PayrollRun;
  /** The month's extra payrolls, listed under this one. */
  extras: readonly PayrollRun[];
}) {
  const timeZone = useOrgTimezone();
  const canPrepare = useCan("RUN_PAYROLL");
  const canApprove = useCan("APPROVE_PAYROLL");
  const session = useSession();
  /* Only the detail knows what blocks it and who can approve it. */
  const { run: detail, loading } = usePayrollRun(run.id);
  const blockers = detail ? countBySeverity(detail.exceptions).blockers : 0;
  const stage = runStage({
    run: detail ?? run,
    blockers,
    canPrepare,
    canApprove,
    me: session.employeeId ?? session.user?.id ?? null,
  });
  const month = periodLabel(run.period);
  const extra = extraRunLabel(run);
  const { start, starting } = useStartPayroll();
  const next = nextPeriod(run.period);
  const extraWaiting = extras.some((other) => other.status !== "PAID");

  const button = {
    fix: { label: "Review", main: true },
    send: { label: "Review", main: true },
    waiting: { label: "Open", main: false },
    approve: { label: "Review and approve", main: true },
    pay: {
      label: `Pay ${paidPeopleLabel(run)}`,
      main: canApprove || canPrepare,
    },
    paid: { label: "Open", main: false },
  }[stage];

  /* Whether it is ready or waiting comes with the detail, so the status waits
     for it rather than changing under the reader. */
  const settling = loading && !detail && isOpenRun(run);
  const status = statusFor(detail ?? run, stage, timeZone);

  return (
    <>
      <LedgerHead
        title={`${month} payroll${extra ? ` (${extra})` : ""}`}
        figure={
          <Money amount={naira(run.netKobo)} decimals quietKobo size="figure" />
        }
        subline={
          <>
            {settling ? (
              <Skeleton className="h-5 w-32" />
            ) : (
              <StatusLine tone={status.tone} strong>
                {status.label}
              </StatusLine>
            )}
            <span>{paidPeopleLabel(run)}</span>
            {stage !== "paid" && <span>Pay day {formatDay(run.payDate)}</span>}
          </>
        }
        action={
          settling ? (
            <Skeleton className="h-10 w-32" />
          ) : (
            <>
              <ButtonLink
                href={runHref(run)}
                variant={button.main ? "accent" : "outline"}
              >
                {button.label}
              </ButtonLink>
              {/* Paid is not the end of the road: the next month is one press away,
                  once the month's extra payrolls are paid too. */}
              {stage === "paid" && canPrepare && !extraWaiting && (
                <Button
                  variant="accent"
                  disabled={starting !== null}
                  onClick={() =>
                    void start({ period: next, payDate: defaultPayDate(next) })
                  }
                >
                  Run {periodLabel(next)}
                </Button>
              )}
            </>
          )
        }
      />
      <StartingPage period={starting} />
    </>
  );
}

/** A month nobody has run: one press works it out and opens it. */
function NextMonthCard({
  period,
  canPrepare,
}: {
  period: string;
  canPrepare: boolean;
}) {
  const { start, starting } = useStartPayroll();
  return (
    <>
      <LedgerHead
        title={`${periodLabel(period)} payroll`}
        figure={<p className="text-h2 text-ink">Not started</p>}
        action={
          canPrepare ? (
            <Button
              variant="accent"
              disabled={starting !== null}
              onClick={() =>
                void start({ period, payDate: defaultPayDate(period) })
              }
            >
              Run payroll
            </Button>
          ) : null
        }
      />
      <StartingPage period={starting} />
    </>
  );
}

function PastRuns({
  runs,
  onOpen,
}: {
  runs: readonly PayrollRun[];
  onOpen: (run: PayrollRun) => void;
}) {
  /* An extra payroll is for a few on purpose, so "of 68" says nothing there. */
  const people = (run: PayrollRun) =>
    run.excludedCount > 0 && (run.sequence ?? 1) === 1
      ? `${String(run.employeeCount)} of ${String(run.employeeCount + run.excludedCount)}`
      : String(run.employeeCount);
  return (
    <LedgerSection title="Past payrolls">
      <div className="hidden sm:block">
        <TableWrap className={LEDGER_TABLE}>
          <THead>
            <TH>Month</TH>
            <TH align="right">People</TH>
            <TH align="right">Net pay</TH>
            <TH>Pay day</TH>
            <TH>Status</TH>
          </THead>
          <TBody>
            {runs.map((run) => (
              <TR
                key={run.id}
                interactive
                onClick={rowClick(() => onOpen(run))}
              >
                <TDPrimary
                  title={
                    <TextLink href={runHref(run)} className="text-ink">
                      {periodLabel(run.period)}
                    </TextLink>
                  }
                  subtitle={extraRunLabel(run) ?? undefined}
                />
                <TD align="right" className="tabular">
                  {people(run)}
                </TD>
                <TD align="right">
                  <Money amount={naira(run.netKobo)} decimals />
                </TD>
                <TD className="tabular text-muted">{formatDay(run.payDate)}</TD>
                <TD>
                  <RunStatusBadge status={run.status} />
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </div>
      <ul className="divide-y divide-line border-y border-line sm:hidden">
        {runs.map((run) => (
          <li
            key={run.id}
            onClick={rowClick(() => onOpen(run))}
            className="flex items-center justify-between gap-3 py-3.5"
          >
            <div className="min-w-0">
              <TextLink href={runHref(run)} className="text-ink">
                {periodLabel(run.period)}
              </TextLink>
              <p className="text-meta text-muted">
                {extraRunLabel(run) ?? `${people(run)} people`}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Money amount={naira(run.netKobo)} decimals />
              <RunStatusBadge status={run.status} />
            </div>
          </li>
        ))}
      </ul>
    </LedgerSection>
  );
}

/**
 * The last month with a finished payroll, as one: the regular one and every extra one beside it.
 * Reading the newest run alone showed ₦100,000 for a month that cost ₦31 million, because the
 * newest was a bonus for one person.
 */
export function lastFinishedMonth(
  runs: readonly PayrollRun[],
): PayrollRun | null {
  const done = runs.filter(
    (run) => run.status === "PAID" || run.status === "APPROVED",
  );
  const period = done
    .map((run) => run.period)
    .sort()
    .at(-1);
  const [first, ...rest] = done.filter((run) => run.period === period);
  if (!first) return null;
  return rest.reduce(
    (sum, run) => ({
      ...sum,
      grossKobo: sum.grossKobo + run.grossKobo,
      netKobo: sum.netKobo + run.netKobo,
      payeKobo: sum.payeKobo + run.payeKobo,
      pensionEmployeeKobo: sum.pensionEmployeeKobo + run.pensionEmployeeKobo,
      pensionEmployerKobo: sum.pensionEmployerKobo + run.pensionEmployerKobo,
      nhfKobo: sum.nhfKobo + run.nhfKobo,
      totalCostKobo: sum.totalCostKobo + run.totalCostKobo,
    }),
    first,
  );
}

/**
 * Net pay for the last six months that could have one, with a hole where a
 * month was never run. Only approved and paid payrolls: a draft can change, and
 * a cancelled one moved no money.
 */
function netByMonth(runs: readonly PayrollRun[]): Point[] {
  const done = new Map<string, number>();
  for (const run of runs) {
    if (run.status !== "APPROVED" && run.status !== "PAID") continue;
    done.set(run.period, (done.get(run.period) ?? 0) + naira(run.netKobo));
  }
  const months = [...done.keys()].sort();
  const first = months[0];
  let at = months.at(-1);
  if (!first || !at) return [];
  const points: Point[] = [];
  while (points.length < 6 && at >= first) {
    points.unshift({
      label: formatMonth(at).split(" ")[0] ?? at,
      value: done.get(at) ?? null,
    });
    const [year = 0, month = 1]: number[] = at.split("-").map(Number);
    at =
      month === 1
        ? `${String(year - 1)}-12`
        : `${String(year)}-${String(month - 1).padStart(2, "0")}`;
  }
  return points;
}
