"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarClock, ShieldAlert } from "lucide-react";
import {
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ColumnChart,
  ConfirmDialog,
  EmptyState,
  Money,
  Skeleton,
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
import { PageBody, PageHeader } from "@/components/portal/shell";
import { RunCostRing } from "@/components/payroll/run-changes";
import { RunHero } from "@/components/payroll/run-hero";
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
  focusOf,
  isOpenRun,
  nextPeriod,
  runStage,
} from "@/lib/payroll/run-stage";
import { STAGE_TONE, trackFor, trackNotStarted } from "@/lib/payroll/run-track";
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
import { useStartPayroll } from "./runs/new/use-start-payroll";

/**
 * The payroll home: the one payroll that needs somebody, and the ones before.
 *
 * `focusOf` picks it, and the card at the top says how much, whose turn it is
 * and what to press, with the same words and the same rule as the page it opens
 * (`runStage`).
 *
 * `GET /payroll/runs` requires `VIEW_SALARIES`, so this asks for it first. The
 * demo has no API to refuse anybody, and this is what gates it there.
 */
export function PayrollScreen() {
  const router = useRouter();
  const canView = useCan("VIEW_SALARIES");
  const canPrepare = useCan("RUN_PAYROLL");
  const { runs, loading, error, connected, reload } = usePayrollRuns();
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
        title: `${periodLabel(cancelling.period)} cancelled`,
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
  const others = runs.filter(
    (run) =>
      run.id !== focus.run?.id && (isOpenRun(run) || run.status === "APPROVED"),
  );
  const past = runs.filter(
    (run) => run.id !== focus.run?.id && !isOpenRun(run),
  );
  const months = useMemo(() => netByMonth(runs), [runs]);
  /* What the last finished payroll cost. A payroll still open can change. */
  const latest =
    runs.find((run) => run.status === "PAID" || run.status === "APPROVED") ??
    null;

  if (!canView) {
    return (
      <>
        <PageHeader title="Payroll" />
        <PageBody>
          <EmptyState
            plain
            icon={<ShieldAlert aria-hidden="true" />}
            title="You cannot view payroll"
            description={
              "Seeing what the company pays needs the “View salaries” " +
              "permission. Ask somebody who holds it."
            }
            action={<BackHome />}
          />
        </PageBody>
      </>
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
    <>
      <PageHeader
        title="Payroll"
        {...(menu.length > 0
          ? { action: <OverflowMenu label="More for payroll" items={menu} /> }
          : {})}
      />

      <PageBody className="flex flex-col gap-5">
        <SourceBadge connected={connected} loading={false} error={null} />
        {error && <LoadFailure subject="payroll" error={error} />}

        {loading && runs.length === 0 ? (
          <>
            <Skeleton className="h-52 w-full" />
            <span className="sr-only">Loading payroll</span>
          </>
        ) : error && runs.length === 0 ? null : focus.run ? (
          <FocusCard run={focus.run} />
        ) : (
          <NextMonthCard period={focus.period} canPrepare={canPrepare} />
        )}

        {others.length > 0 && (
          <OtherRuns
            runs={others}
            canPrepare={canPrepare}
            onCancel={setCancelling}
          />
        )}

        {(months.length > 1 || latest) && (
          <div className="grid gap-5 lg:grid-cols-2">
            {months.length > 1 && (
              <Card>
                <CardHeader title="Net pay" />
                <CardBody>
                  <ColumnChart
                    height={150}
                    points={months}
                    shape="pill"
                    format={(n) => formatMoney(n, "NGN", { compact: true })}
                    caption="Net pay by month, for payrolls that were approved or paid"
                  />
                </CardBody>
              </Card>
            )}
            {latest && <RunCostRing run={latest} />}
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
    </>
  );
}

/** How many unfinished payrolls get a row before the rest are only counted. */
const OTHERS_SHOWN = 3;

/** Everything else that still needs somebody, beside the card above. */
function OtherRuns({
  runs: rows,
  canPrepare,
  onCancel,
}: {
  runs: readonly PayrollRun[];
  canPrepare: boolean;
  onCancel: (run: PayrollRun) => void;
}) {
  const shown = rows.slice(0, OTHERS_SHOWN);
  const hidden = rows.length - shown.length;
  return (
    <Card>
      <CardHeader title="Not finished" />
      <ul className="divide-y divide-line">
        {shown.map((run) => {
          const extra = extraRunLabel(run);
          return (
            <li
              key={run.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-medium text-ink">
                  {periodLabel(run.period)}
                  {extra ? ` (${extra})` : ""}
                </p>
                <p className="tabular text-meta text-muted">
                  {formatKobo(run.netKobo)}, {paidPeopleLabel(run)}
                </p>
              </div>
              <RunStatusBadge status={run.status} />
              <ButtonLink href={runHref(run)} size="sm" variant="secondary">
                {run.status === "APPROVED" ? "Pay" : "Open"}
              </ButtonLink>
              {canPrepare && isOpenRun(run) && (
                <OverflowMenu
                  label={`More actions for ${periodLabel(run.period)}`}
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
        <p className="border-t border-line px-5 py-3 text-meta text-muted">
          {hidden === 1
            ? "1 more below is not marked as paid."
            : `${String(hidden)} more below are not marked as paid.`}
        </p>
      )}
    </Card>
  );
}

/** The payroll that needs somebody now, and the one button for this reader. */
function FocusCard({ run }: { run: PayrollRun }) {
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

  return (
    <RunHero
      tone={STAGE_TONE[stage]}
      title={`${month} payroll${extra ? ` (${extra})` : ""}`}
      amountKobo={run.netKobo}
      facts={[paidPeopleLabel(run)]}
      payDay={stage === "paid" ? undefined : formatDay(run.payDate)}
      track={trackFor(detail ?? run, stage, timeZone)}
      action={
        loading && !detail && isOpenRun(run) ? (
          <Skeleton className="h-10 w-32" />
        ) : (
          <div className="flex flex-wrap gap-2">
            {/* Paid is not the end of the road: the next month is one press away. */}
            {stage === "paid" && canPrepare && (
              <Button
                variant="accent"
                loading={starting}
                onClick={() =>
                  void start({ period: next, payDate: defaultPayDate(next) })
                }
              >
                Run {periodLabel(next)}
              </Button>
            )}
            <ButtonLink
              href={runHref(run)}
              variant={button.main ? "accent" : "secondary"}
            >
              {button.label}
            </ButtonLink>
          </div>
        )
      }
    />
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
    <RunHero
      title={`${periodLabel(period)} payroll`}
      amountKobo={null}
      facts={["Not started"]}
      track={trackNotStarted()}
      action={
        canPrepare ? (
          <Button
            variant="accent"
            loading={starting}
            onClick={() =>
              void start({ period, payDate: defaultPayDate(period) })
            }
          >
            Run payroll
          </Button>
        ) : null
      }
    />
  );
}

function PastRuns({
  runs,
  onOpen,
}: {
  runs: readonly PayrollRun[];
  onOpen: (run: PayrollRun) => void;
}) {
  const people = (run: PayrollRun) =>
    run.excludedCount > 0
      ? `${String(run.employeeCount)} of ${String(run.employeeCount + run.excludedCount)}`
      : String(run.employeeCount);
  return (
    <Card>
      <CardHeader title="Past payrolls" />
      <div className="hidden sm:block">
        <TableWrap className="rounded-none border-0">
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
                    <TextLink href={runHref(run)}>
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
      <ul className="divide-y divide-line sm:hidden">
        {runs.map((run) => (
          <li
            key={run.id}
            onClick={rowClick(() => onOpen(run))}
            className="flex items-center justify-between gap-3 px-4 py-3.5"
          >
            <div className="min-w-0">
              <TextLink href={runHref(run)}>{periodLabel(run.period)}</TextLink>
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
    </Card>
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
