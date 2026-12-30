"use client";

import { useMemo, useState } from "react";
import {
  ApprovedScene,
  Button,
  ButtonLink,
  EmptyState,
  LedgerHead,
  LoadState,
  Money,
  Select,
  Skeleton,
  SuccessDialog,
  Tabs,
  useHasAnswered,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import {
  hoursLabel,
  monthLabel,
  naira,
  recentPeriods,
} from "@/lib/api/overtime";
import { sourceNote } from "@/lib/demo";
import type { OvertimePolicy, OvertimeStatus } from "@/lib/overtime/derive";
import { workedOutLine } from "@/lib/overtime/worked-out";
import { usePermissions } from "@/lib/permissions";
import {
  currentPeriod,
  useOvertime,
  useOvertimePolicy,
  type OvertimeRow,
} from "@/lib/store/overtime";
import { useToday } from "@/lib/use-today";
import { PageMenu } from "../attendance/page-menu";
import { useOpened } from "../attendance/use-opened";
import { DeclineOvertimeModal } from "./decline-overtime";
import { MyOvertime } from "./my-overtime";
import { OnPayroll } from "./on-payroll";
import { OvertimeList } from "./overtime-list";
import { OvertimeSheet } from "./overtime-sheet";

/**
 * Overtime.
 *
 * ## There is no "submit a claim" button, and that is the whole design
 *
 * Every row here came from a clock-out later than a shift end, or, where the
 * company does it that way, from the head of a department typing the month's
 * hours. The clock's way is one button that reads attendance and writes what it
 * finds, because a figure somebody types about themselves is a figure somebody
 * can round up.
 *
 * ## One route, three readers
 *
 * `VIEW_SALARIES` sees everybody's and can act on it. The head of a department
 * who enters hours gets the sheet. Anybody else sees their own, on the same URL,
 * because a link a colleague sends should open for them too.
 *
 * ## What leads
 *
 * What is waiting, in money: waiting is not paid, and the moment to notice it is
 * before the payroll run rather than in the run's list of problems.
 */
export function OvertimeScreen({
  startWith = null,
}: {
  startWith?: string | null;
}) {
  const { permissions, loading } = usePermissions();
  const {
    policy,
    loading: policyLoading,
    error: policyError,
  } = useOvertimePolicy();
  const today = useToday();
  const [period, setPeriod] = useState(() => startWith ?? currentPeriod(today));

  if (
    loading ||
    (policyLoading && !policyError && !permissions.has("VIEW_SALARIES"))
  ) {
    return (
      <LedgerPage>
        <PageHeader title="Overtime" />
        <PageBody className="flex flex-col gap-10">
          <span role="status" className="sr-only">
            Loading overtime
          </span>
          <Skeleton className="h-24 w-56" />
          <Skeleton className="h-64 w-full" />
        </PageBody>
      </LedgerPage>
    );
  }

  if (permissions.has("VIEW_SALARIES")) {
    return <AllOvertime period={period} onPeriod={setPeriod} />;
  }
  return (
    <LedgerPage>
      <PageHeader
        title="Overtime"
        action={
          policy.mayEnter && <MonthSelect value={period} onChange={setPeriod} />
        }
      />
      <PageBody>
        {policy.mayEnter ? (
          /* The head of a department: the month's hours for their people.
             Another month is another sheet, so nothing typed carries over. */
          <OvertimeSheet key={period} period={period} policy={policy} />
        ) : (
          <MyOvertime />
        )}
      </PageBody>
    </LedgerPage>
  );
}

/* -------------------------------------------------------------------------- */

type Filter = OvertimeStatus | "ALL";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "PENDING", label: "Waiting" },
  { id: "APPROVED", label: "Approved" },
  { id: "DECLINED", label: "Declined" },
  { id: "PAID", label: "On a payslip" },
];

function MonthSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (period: string) => void;
}) {
  const today = useToday();
  const periods = useMemo(() => recentPeriods(today, 12), [today]);
  return (
    <div className="w-40 sm:w-44">
      <Select
        aria-label="Month"
        className="max-sm:pr-8 max-sm:pl-2.5"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {!periods.includes(value) && (
          <option value={value}>{monthLabel(value)}</option>
        )}
        {periods.map((option) => (
          <option key={option} value={option}>
            {monthLabel(option)}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** What some rows come to: the money, the hours and how many people. */
const sumOf = (rows: readonly OvertimeRow[]) => ({
  amountKobo: rows.reduce((sum, row) => sum + row.amountKobo, 0),
  minutes: rows.reduce((sum, row) => sum + row.minutes, 0),
  people: new Set(rows.map((row) => row.employeeId)).size,
});
type Sum = ReturnType<typeof sumOf>;

const peopleWords = (count: number) =>
  `${String(count)} ${count === 1 ? "person" : "people"}`;

const hoursFor = (sum: Sum) =>
  `${hoursLabel(sum.minutes)} for ${peopleWords(sum.people)}`;

const reasonOf = (caught: unknown): string =>
  caught instanceof ApiError ? caught.message : "That did not work. Try again.";

function AllOvertime({
  period,
  onPeriod,
}: {
  period: string;
  onPeriod: (period: string) => void;
}) {
  const { permissions } = usePermissions();
  const [status, setStatus] = useState<Filter>("ALL");
  const [working, setWorking] = useState(false);
  /** Typing the hours, where heads of department do that and this person may too. */
  const [entering, setEntering] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(
    null,
  );
  /** What the button at the top came to, where the list cannot show it. */
  const [said, setSaid] = useState<string | null>(null);
  const declining = useOpened<OvertimeRow>();
  /** The month just approved in one press, held while the moment is up. */
  const done = useOpened<Sum>();

  const overtime = useOvertime({ period, status });
  const { policy, rows, onPayroll } = overtime;
  const empty = rows.length === 0 && onPayroll.length === 0;
  const answered = useHasAnswered(overtime.loading);
  const month = monthLabel(period);
  /** "December": for a button, where the year is already on the page. */
  const monthName = month.split(" ")[0] ?? month;

  /*
   * Holding RUN_PAYROLL is not enough to be offered this: the company also has to
   * be running overtime at all, or `POST /overtime/detect` answers 422. While the
   * policy has not arrived, `enabled` is a default rather than an answer, and
   * hiding the button on a default would take it away from a company that does
   * run overtime for as long as the request is in flight.
   */
  const canWorkOut =
    permissions.has("RUN_PAYROLL") &&
    (!overtime.policyKnown || policy.enabled) &&
    !policy.manualEntry;
  const canDecide = permissions.has("APPROVE_LEAVE_ALL");
  const mayEnter = policy.mayEnter === true;
  const onSheet = entering && mayEnter;
  const off = overtime.policyKnown && !policy.enabled;

  /* Whatever this person may decide on this page, as one press. A day held at the most
     one day may count is left out: it is usually somebody who forgot to clock out, and
     approving a month should not pay that without anybody looking. */
  const waiting = rows.filter(
    (row) =>
      row.status === "PENDING" && row.employeeId !== overtime.ownEmployeeId,
  );
  const mine = waiting.filter((row) => !row.atCap);
  const toCheck = waiting.length - mine.length;
  const approvesAll = canDecide && mine.length > 0;

  const changeMonth = (next: string) => {
    setSaid(null);
    setRefused(null);
    onPeriod(next);
  };

  const approveAll = async () => {
    setWorking(true);
    setSaid(null);
    try {
      const why = await overtime.approveMany(mine.map((row) => row.id));
      if (why.length > 0) setSaid(`Some are still waiting. ${why.join(" ")}`);
      else done.show(sumOf(mine));
    } catch (caught) {
      setSaid(reasonOf(caught));
    } finally {
      setWorking(false);
    }
  };

  const approveOne = async (row: OvertimeRow) => {
    setBusy(row.id);
    setRefused(null);
    try {
      await overtime.approve(row.id);
    } catch (caught) {
      setRefused({ id: row.id, why: reasonOf(caught) });
    } finally {
      setBusy(null);
    }
  };

  const workOut = async () => {
    setWorking(true);
    setSaid(null);
    try {
      const result = await overtime.workOut(period);
      setSaid(
        workedOutLine(result, { month, graceMinutes: policy.graceMinutes }),
      );
    } catch (caught) {
      setSaid(reasonOf(caught));
    } finally {
      setWorking(false);
    }
  };

  /* One main button: decide what is waiting, or else fill the month in. */
  const main = onSheet ? (
    <Button variant="outline" onClick={() => setEntering(false)}>
      Back to the list
    </Button>
  ) : approvesAll ? (
    <Button
      variant="accent"
      loading={working}
      onClick={() => void approveAll()}
    >
      {`Approve ${hoursFor(sumOf(mine))}`}
    </Button>
  ) : canWorkOut ? (
    <Button variant="accent" loading={working} onClick={() => void workOut()}>
      {`Work out ${monthName}`}
    </Button>
  ) : mayEnter ? (
    <Button variant="accent" onClick={() => setEntering(true)}>
      Enter hours
    </Button>
  ) : null;

  if (off && answered && empty && status === "ALL") {
    return (
      <LedgerPage>
        <PageHeader title="Overtime" />
        <PageBody>
          <EmptyState
            plain
            title="Overtime is switched off"
            action={
              permissions.has("MANAGE_SETTINGS") ? (
                <ButtonLink variant="accent" href="/settings/overtime">
                  Turn on overtime
                </ButtonLink>
              ) : undefined
            }
          />
        </PageBody>
      </LedgerPage>
    );
  }

  return (
    <LedgerPage>
      <PageHeader
        title="Overtime"
        meta={
          sourceNote(overtime.connected) ? (
            <span className="text-meta text-muted">
              {sourceNote(overtime.connected)}
            </span>
          ) : undefined
        }
        action={
          <>
            <MonthSelect value={period} onChange={changeMonth} />
            {main}
            <PageMenu
              label="Overtime actions"
              items={[
                {
                  label: `Work out ${monthName} again`,
                  available: canWorkOut && approvesAll && !working,
                  onSelect: () => void workOut(),
                },
                {
                  label: "Enter hours",
                  available: mayEnter && approvesAll && !onSheet,
                  onSelect: () => setEntering(true),
                },
                { label: "Overtime settings", href: "/settings/overtime" },
                { label: "Monthly payroll", href: "/payroll" },
              ]}
            />
          </>
        }
        tabs={
          onSheet ? undefined : (
            <Tabs
              look="plain"
              items={FILTERS}
              value={status}
              onChange={(next) => {
                setRefused(null);
                setStatus(next as Filter);
              }}
            />
          )
        }
      />

      <PageBody className="flex flex-col gap-10">
        {said && (
          <p role="status" className="text-body-sm text-ink">
            {said}
          </p>
        )}

        {onSheet ? (
          <OvertimeSheet
            key={period}
            period={period}
            policy={policy}
            onSent={overtime.reload}
          />
        ) : (
          <LoadState
            loading={overtime.loading}
            error={overtime.error}
            subject={`the overtime for ${month}`}
            onRetry={overtime.reload}
            skeleton="table"
            hasData={!empty}
            className="flex flex-col gap-10"
          >
            {empty ? (
              <Nothing
                status={status}
                month={month}
                policy={policy}
                canWorkOut={canWorkOut}
              />
            ) : rows.length > 0 ? (
              <>
                <Lead rows={rows} status={status} month={month} />
                <OvertimeList
                  rows={rows}
                  policy={policy}
                  month={month}
                  ownEmployeeId={overtime.ownEmployeeId}
                  canDecide={canDecide}
                  busy={busy}
                  refused={refused}
                  onApprove={(row) => void approveOne(row)}
                  onDecline={declining.show}
                />
              </>
            ) : null}
            {/* A month past what is ever read in one go. Saying so beats a total
                that quietly disagrees with the rows under it. */}
            {overtime.total > rows.length && (
              <p className="text-body-sm text-muted">
                {`The first ${String(rows.length)} of ${String(overtime.total)} are shown and counted.`}
              </p>
            )}
            <OnPayroll rows={onPayroll} month={month} />
          </LoadState>
        )}
      </PageBody>

      {declining.value && (
        <DeclineOvertimeModal
          key={`decline-${String(declining.key)}`}
          open={declining.open}
          row={declining.value}
          onClose={declining.hide}
          onDecline={(reason) =>
            overtime.decline(declining.value?.id ?? "", reason)
          }
        />
      )}

      {done.value && (
        <SuccessDialog
          key={`done-${String(done.key)}`}
          open={done.open}
          onClose={done.hide}
          scene={<ApprovedScene />}
          tone="green"
          title={`${monthName} overtime approved`}
          /* The hours, not the money: the API prices typed hours again as they
             are approved, so the figure from before may not be what was
             approved. The list behind this has the real one. */
          figure={
            <span className="tabular text-h2 font-semibold tracking-[-0.03em]">
              {hoursLabel(done.value.minutes)}
            </span>
          }
          line={`${peopleWords(done.value.people)}, on ${monthName}'s payroll`}
          actions={
            <>
              {permissions.has("RUN_PAYROLL") && (
                <ButtonLink variant="accent" href="/payroll">
                  Go to payroll
                </ButtonLink>
              )}
              <Button
                variant={permissions.has("RUN_PAYROLL") ? "ghost" : "accent"}
                onClick={done.hide}
              >
                Done
              </Button>
            </>
          }
        >
          {toCheck > 0 && (
            <p className="mt-2 text-body-sm text-body">
              {toCheck === 1
                ? "1 long day is still waiting. Check its clock-out first."
                : `${String(toCheck)} long days are still waiting. Check their clock-outs first.`}
            </p>
          )}
        </SuccessDialog>
      )}
    </LedgerPage>
  );
}

/**
 * What is waiting, or what the month comes to once nothing is.
 *
 * Declined hours are never in the total: they are not paid.
 */
function Lead({
  rows,
  status,
  month,
}: {
  rows: readonly OvertimeRow[];
  status: Filter;
  month: string;
}) {
  const waiting = rows.filter((row) => row.status === "PENDING");
  const settled = rows.filter(
    (row) => row.status === "APPROVED" || row.status === "PAID",
  );
  const all = status === "ALL";
  const lead = all ? (waiting.length > 0 ? waiting : settled) : rows;
  if (lead.length === 0) return null;
  const sum = sumOf(lead);
  const label = FILTERS.find((filter) => filter.id === status)?.label;

  return (
    <LedgerHead
      title={
        all
          ? waiting.length > 0
            ? "Waiting for approval"
            : `Overtime in ${month}`
          : `${label ?? ""} in ${month}`
      }
      figure={
        <Money
          amount={naira(sum.amountKobo)}
          decimals
          quietKobo
          size="figure"
        />
      }
      subline={
        <>
          <span>{hoursFor(sum)}</span>
          {all && waiting.length > 0 && settled.length > 0 && (
            <span>
              <Money
                amount={naira(sumOf(settled).amountKobo)}
                decimals
                size="sm"
              />{" "}
              already approved
            </span>
          )}
        </>
      }
    />
  );
}

function Nothing({
  status,
  month,
  policy,
  canWorkOut,
}: {
  status: Filter;
  month: string;
  policy: OvertimePolicy;
  canWorkOut: boolean;
}) {
  if (status !== "ALL") {
    const label = FILTERS.find((filter) => filter.id === status)?.label ?? "";
    return (
      <EmptyState
        plain
        title={
          status === "PAID"
            ? `None of ${month} is on a payslip`
            : `Nothing ${label.toLowerCase()} in ${month}`
        }
      />
    );
  }
  return (
    <EmptyState
      plain
      title={`No overtime for ${month} yet`}
      description={
        policy.manualEntry
          ? "Heads of department enter it and send it here for approval."
          : canWorkOut
            ? undefined
            : "Whoever runs payroll works the month out from attendance."
      }
    />
  );
}
