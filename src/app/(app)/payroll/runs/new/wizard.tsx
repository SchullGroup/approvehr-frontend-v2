"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Ban,
  FileSpreadsheet,
  Pencil,
  Receipt,
  RefreshCw,
  Send,
  UserPlus,
  Wallet,
} from "lucide-react";
import {
  Button,
  Callout,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  FactStrip,
  LedgerColumns,
  Modal,
  Money,
  Skeleton,
  StatusLine,
  StepRail,
  useToast,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import {
  DiscrepancyPanel,
  ExcludedList,
  SourceBadge,
} from "@/components/payroll/run-panels";
import { monthName } from "@/components/payroll/run-changes";
import { ChoosePaidDialog } from "@/components/payroll/choose-paid-dialog";
import { useStepUp } from "@/components/portal/step-up";
import { ApiError } from "@/lib/api/client";
import {
  extraRunLabel,
  formatKobo,
  naira,
  paidPeopleLabel,
  payrollApi,
  periodLabel,
  pickRun,
  runHref,
  wasDeducted,
  type PayrollRunDetail,
  type PreparedRun,
  type RunExclusion,
} from "@/lib/api/payroll";
import { paysFromWallet } from "@/lib/pay/wallet-payout";
import { payslipsSent, railFor, statusFor } from "@/lib/payroll/run-rail";
import {
  changesSince,
  openElsewhere,
  periodToRun,
  previousRun,
  runStage,
} from "@/lib/payroll/run-stage";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { useCan } from "@/lib/permissions";
import {
  useEmployeeDirectory,
  useEmployeeMutations,
} from "@/lib/store/employees-api";
import {
  countBySeverity,
  usePayrollActions,
  usePayrollRun,
  usePayrollRuns,
} from "@/lib/store/payroll";
import { useScheduledAllowances } from "@/lib/store/scheduled-allowances";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { useRunPaye } from "@/lib/store/statutory";
import { formatDay } from "@/lib/time";
import { fullName, type Employee } from "@/lib/types";
import { workingToday } from "@/lib/today";
import { ApproveSummary } from "./approve-summary";
import { settledLine } from "./settled-line";
import { useBankSchedule } from "./bank-schedule";
import { blockerPerson } from "./blocker-person";
import { RUN_BREADCRUMB } from "./breadcrumb";
import { DetailsDialog } from "./details-dialog";
import { ManyLinesDialog } from "./many-lines-dialog";
import { NextAction, sendLabel, sentForApprovalDetail } from "./next-action";
import { offCycleApplies } from "./off-cycle";
import { OverflowMenu, type OverflowItem } from "./overflow-menu";
import { CheckPeopleDialog, peopleToCheck } from "./check-people";
import { defaultPayDate } from "./pay-date";
import { PayPanel, WalletStrip } from "./pay-panel";
import { periodFromParam } from "./period-param";
import { DEFAULT_REVIEW_VIEW, type ReviewView } from "./review-model";
import { ReviewStep } from "./review-step";
import { ScheduledNote } from "./scheduled-note";
import { RunMomentPage, type RunMoment } from "./run-moment";
import { SortOutDialog, type Need, type PersonToSort } from "./sort-out";
import { StartExtraDialog, type ExtraPayroll } from "./start-extra";
import { StartMonth } from "./start-month";

/**
 * One payroll, on one page: read it, get it approved, pay it.
 *
 * The top says how much and whose turn it is, and carries the one button for
 * whoever is looking; the list beside it says everything still to come. `runStage` decides which button that is, from
 * the API's own answer to who may approve, so nobody is offered an approval
 * that would be refused.
 *
 * **Preparing settles nothing** and can be repeated: every correction works the
 * month out again. **Approving is the one-way door**: it freezes the settings
 * onto the run and settles the loan instalments and claims it took.
 */

/** What a person is missing, by the name the API gives it, in the order asked. */
const NEEDS: readonly (readonly [string, Need])[] = [
  ["missing_bank_account", "bank"],
  ["missing_pay", "pay"],
  ["missing_days", "days"],
  ["missing_tax_state", "state"],
];

const failure = (caught: unknown) =>
  caught instanceof ApiError
    ? caught.message
    : "Something went wrong. Try again.";

/** While the bar is up, small messages sit above it. See `toast.tsx`. */
function LiftMessages() {
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--message-lift", "5rem");
    return () => {
      root.removeProperty("--message-lift");
    };
  }, []);
  return null;
}

export function PayrollRunWizard() {
  const router = useRouter();
  const toast = useToast();
  const stepUp = useStepUp();
  const params = useSearchParams();
  const periodParam = periodFromParam(params.get("period"));
  /** One run in that month, when the link names it (an extra run beside the regular one). */
  const runParam = params.get("run");

  const canPrepare = useCan("RUN_PAYROLL");
  const canApprove = useCan("APPROVE_PAYROLL");
  /* Saving an account number is a record edit (U84), so the in-run dialog is
     for somebody who may make one; anybody else keeps the link to the record. */
  const canEditRecords = useCan("EDIT_RECORDS");
  const session = useSession();
  const me = session.employeeId ?? session.user?.id ?? null;

  const {
    runs,
    connected,
    loading,
    error,
    reload: reloadRuns,
  } = usePayrollRuns();
  const actions = usePayrollActions();
  const timeZone = useOrgTimezone();
  const today = workingToday(connected, timeZone);
  const period = periodParam ?? today.slice(0, 7);

  const [prepared, setPrepared] = useState<PreparedRun | null>(null);
  const [busy, setBusy] = useState<
    "prepare" | "approve" | "cancel" | "send" | null
  >(null);
  /** Why approving produced no payment. A null batch only says there is none. */
  const [batchProblem, setBatchProblem] = useState<string | null>(null);
  const [dialog, setDialog] = useState<
    | "approve"
    | "cancel"
    | "details"
    | "extra"
    | "sort-out"
    | "choose-paid"
    | "many-lines"
    | "check"
    | null
  >(null);
  const close = () => setDialog(null);
  /* Kept after it closes, so the words are still there while it fades. */
  const [moment, setMoment] = useState<RunMoment | null>(null);
  const [momentOpen, setMomentOpen] = useState(false);
  /** Approving, with the page given over to it until it answers. */
  const [approving, setApproving] = useState(false);
  const celebrate = (next: RunMoment) => {
    setMoment(next);
    setMomentOpen(true);
  };
  /* What was refused, said on the page and left there until the next try. */
  const [refused, setRefused] = useState<{
    title: string;
    detail: string;
  } | null>(null);
  const refuse = (title: string, caught: unknown) => {
    setRefused({ title, detail: failure(caught) });
    hero.current?.scrollIntoView({ block: "center" });
  };

  const [puttingBack, setPuttingBack] = useState<string | null>(null);
  /* Held here so a save, which rebuilds the run, keeps the reader's place. */
  const [reviewView, setReviewView] = useState<ReviewView>(DEFAULT_REVIEW_VIEW);

  const existing = periodParam ? pickRun(runs, period, runParam) : null;
  const runId = existing?.id ?? null;
  const detail = usePayrollRun(runId);
  const run = detail.run;

  /* The run stays on screen while it is worked out again: `usePayrollRun` hands
     back nothing while it re-reads. Matched on the month, not the id, because
     the list of runs reloads at the same moment and `runId` is briefly null. */
  const [lastRun, setLastRun] = useState<PayrollRunDetail | null>(null);
  if (run && run !== lastRun) setLastRun(run);
  const shown =
    run ??
    (lastRun !== null &&
    lastRun.period.slice(0, 7) === period &&
    (runParam === null || lastRun.id === runParam)
      ? lastRun
      : null);
  const refreshing = run === null && shown !== null;

  const existingApproved =
    shown?.status === "APPROVED" || shown?.status === "PAID";
  const editable = canPrepare && !existingApproved;
  const scheduled = useScheduledAllowances(
    shown?.id ?? null,
    shown?.preparedAt ?? null,
  );
  const schedule = useBankSchedule(shown);
  const { settings: paySettings } = usePayrollSettings();

  /* The month before, for what changed. Never for an extra run, which is not a
     month's payroll and would read as everybody having left. */
  const before =
    shown && (shown.sequence ?? 1) === 1
      ? previousRun(runs, shown.period.slice(0, 7))
      : null;
  const beforeDetail = usePayrollRun(before?.id ?? null).run;
  const since = useMemo(
    () =>
      shown && beforeDetail
        ? {
            period: periodLabel(beforeDetail.period),
            changes: changesSince(shown.payslips, beforeDetail.payslips),
          }
        : null,
    [shown, beforeDetail],
  );
  const paye = useRunPaye(existingApproved ? (shown?.id ?? null) : null);

  const allExceptions = useMemo(() => shown?.exceptions ?? [], [shown]);
  const blockers = useMemo(
    () => allExceptions.filter((e) => e.severity === "BLOCKER"),
    [allExceptions],
  );
  const discrepancies =
    prepared && prepared.runId === shown?.id ? prepared.discrepancies : [];
  const toFix = countBySeverity(allExceptions).blockers + discrepancies.length;

  /* Names for people with no payslip yet: the exception carries only an id.
     200 is the API's own cap on a list request. */
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const employeeWrites = useEmployeeMutations();
  /** The people to ask about next, and what each is missing. */
  const toSort = useMemo(() => {
    const people = new Map<string, PersonToSort & { needs: Need[] }>();
    for (const [code, need] of NEEDS) {
      /* An account number is a record edit, so it is for somebody who may make
         one. Leaving a person off is not, and is offered either way. */
      for (const { code: raised, employeeId } of allExceptions) {
        if (raised !== code || !employeeId) continue;
        const known = people.get(employeeId);
        if (known) {
          if (!known.needs.includes(need)) known.needs.push(need);
          continue;
        }
        const person = blockerPerson(
          employeeId,
          directory.employees,
          directory.people,
        );
        const name =
          person?.name ??
          shown?.payslips.find((slip) => slip.employeeId === employeeId)?.name;
        if (!name) continue;
        people.set(employeeId, {
          employeeId,
          name,
          department: person?.department ?? "",
          salaryGradeId: person?.salaryGradeId ?? null,
          needs: [need],
        });
      }
    }
    /* Everybody, in one go: whoever holds it up, then who would not be paid, then
       the state, which only the filing needs. In instalments it said "That is
       everybody" and then found more. */
    return [...people.values()];
  }, [allExceptions, directory.employees, directory.people, shown]);
  const shownRunId = shown?.id;
  const daysOf = useCallback(
    (employeeId: string, signal: AbortSignal) =>
      payrollApi.dayRate(shownRunId ?? "", employeeId, signal),
    [shownRunId],
  );
  const [looked, setLooked] = useState<ReadonlySet<string>>(new Set());
  const toCheck = useMemo(
    () =>
      peopleToCheck(
        allExceptions,
        (id) => {
          const person = blockerPerson(
            id,
            directory.employees,
            directory.people,
          );
          const slip = shown?.payslips.find((row) => row.employeeId === id);
          /* Only somebody who is on it: a person left off has been dealt with. */
          return slip
            ? { name: slip.name, department: person?.department ?? "" }
            : null;
        },
        looked,
      ),
    [allExceptions, directory.employees, directory.people, looked, shown],
  );
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const names = useMemo(
    () => new Map((shown?.payslips ?? []).map((s) => [s.employeeId, s.name])),
    [shown],
  );

  const stage = shown
    ? runStage({ run: shown, blockers: toFix, canPrepare, canApprove, me })
    : null;

  /* ------------------------------------------------------------- the acts */

  /** An extra run the edit has just rebuilt is read again, not worked out twice. */
  async function saved(): Promise<void> {
    if ((existing?.sequence ?? 1) > 1) {
      reloadRuns();
      detail.reload();
      return;
    }
    await prepare();
  }

  /** Work the payroll out again, keeping its pay day and name unless told otherwise. */
  async function prepare(next?: {
    payDate: string;
    label: string;
  }): Promise<boolean> {
    setBusy("prepare");
    try {
      const label = next?.label ?? existing?.label ?? "";
      const sequence = existing?.sequence ?? 1;
      const result = await actions.prepare({
        period,
        payDate: next?.payDate ?? existing?.payDate ?? defaultPayDate(period),
        ...(label ? { label } : {}),
        /* By month alone means the month's own payroll, which beside an extra
           one is approved and refuses. */
        ...(sequence > 1 ? { runSequence: sequence } : {}),
      });
      setPrepared(result);
      reloadRuns();
      detail.reload();
      if (result.discrepancies.length > 0) {
        toast.push({ title: "The figures do not add up", tone: "warning" });
      }
      return true;
    } catch (caught) {
      toast.push({
        title: "Could not work out this payroll",
        tone: "danger",
        detail: failure(caught),
      });
      return false;
    } finally {
      setBusy(null);
    }
  }

  /** A second payroll beside an approved month, for the people chosen and nobody else. */
  async function startExtra(input: ExtraPayroll): Promise<string | null> {
    let started: PreparedRun;
    try {
      started = await actions.prepare({
        period,
        payDate: input.payDate,
        label: input.label,
        offCycle: true,
        employeeIds: input.employeeIds,
      });
    } catch (caught) {
      return failure(caught);
    }
    const paid = input.employeeIds.filter((id) => id !== session.employeeId);
    if (input.amountKobo !== null && paid.length > 0) {
      const amountKobo = input.amountKobo;
      try {
        await payrollApi.setLineType(started.runId, {
          kind: "bonus",
          name: input.label,
          amounts: paid.map((employeeId) => ({ employeeId, amountKobo })),
        });
      } catch (caught) {
        /* The payroll is there and empty, and its button is "Add an amount". */
        toast.push({
          title: "The amount was not added",
          tone: "danger",
          detail: failure(caught),
        });
      }
    }
    setPrepared(null);
    reloadRuns();
    router.replace(
      `/payroll/runs/new?${new URLSearchParams({ period, run: started.runId }).toString()}`,
    );
    /* The same page with another payroll on it, so the router leaves it where it was scrolled to. */
    window.scrollTo({ top: 0 });
    return null;
  }

  /* The approvers are told when the maker presses the button (U78), never by
     opening the page. The server refuses while anything blocks the run. */
  async function sendForApproval() {
    if (!run) return;
    setRefused(null);
    setBusy("send");
    try {
      const result = await payrollApi.submitForApproval(run.id);
      toast.push({
        title: stage === "waiting" ? "Reminder sent" : "Sent for approval",
        tone: "success",
        detail: sentForApprovalDetail(result.told),
      });
      detail.reload();
    } catch (caught) {
      refuse("Not sent for approval", caught);
    } finally {
      setBusy(null);
    }
  }

  async function putBack(exclusion: RunExclusion) {
    if (!runId) return;
    setPuttingBack(exclusion.employeeId);
    try {
      const result = await actions.putBack(runId, exclusion.employeeId);
      setPrepared(result.run);
      reloadRuns();
      detail.reload();
      toast.push({
        title: `${result.name} is back on ${periodLabel(period)} payroll`,
        tone: "success",
        detail:
          result.run.blockers > 0
            ? `${result.run.blockers} to fix before this can be approved.`
            : `${result.run.headcount} ${result.run.headcount === 1 ? "person" : "people"} to be paid.`,
      });
    } catch (caught) {
      refuse("Not put back on this payroll", caught);
    } finally {
      setPuttingBack(null);
    }
  }

  async function approve() {
    if (!runId) return;
    setRefused(null);
    setBusy("approve");
    close();
    setMoment({ kind: "approved", settled: null });
    setApproving(true);
    setMomentOpen(true);
    try {
      /* `run` acts first and asks for a code only if the API refuses, so this
         screen carries no copy of the rule about who requires what. */
      const seen = shown ? { netKobo: shown.netKobo } : {};
      const result = await stepUp.run(() => actions.approve(runId, seen), {
        action: "PAYROLL_APPROVE",
        subjectId: runId,
      });
      setBatchProblem(result.batchProblem);
      reloadRuns();
      detail.reload();
      celebrate({ kind: "approved", settled: settledLine(result.settled) });
    } catch (caught) {
      setMomentOpen(false);
      refuse("Not approved", caught);
      /* The usual refusal is that the figures moved, so the new ones have to be here. */
      detail.reload();
    } finally {
      setApproving(false);
      setBusy(null);
    }
  }

  /** Before approval only. It moves the status and keeps every figure, and
   *  running the month again reopens it. */
  async function cancelRun() {
    if (!runId) return;
    setBusy("cancel");
    try {
      await actions.cancel(runId);
      close();
      toast.push({
        title: `${(run && extraRunLabel(run)) ?? periodLabel(period)} cancelled`,
        tone: "info",
      });
      router.push("/payroll");
    } catch (caught) {
      close();
      refuse("Not cancelled", caught);
    } finally {
      setBusy(null);
    }
  }

  /* ------------------------------------------------------------- the page */

  const hero = useRef<HTMLDivElement>(null);
  const issues = useRef<HTMLDivElement>(null);
  const paying = useRef<HTMLDivElement>(null);
  const heroGone = useOutOfView(hero, shown !== null);

  /* No month named: somebody came to start one. */
  if (!periodParam) {
    return (
      <LedgerPage>
        <PageHeader breadcrumb={RUN_BREADCRUMB} title="Run payroll" />
        <PageBody>
          <SourceBadge connected={connected} loading={false} error={error} />
          {loading ? (
            <Skeleton className="h-48 w-full max-w-xl" />
          ) : canPrepare ? (
            <StartMonth
              runs={runs}
              startWith={periodToRun(runs, period)}
              onStarted={reloadRuns}
            />
          ) : (
            <NotStarted period={null} />
          )}
        </PageBody>
      </LedgerPage>
    );
  }

  const month = periodLabel(period);
  const extra = shown ? extraRunLabel(shown) : null;

  if (!shown || !stage) {
    const waiting = loading || runId !== null;
    return (
      <LedgerPage>
        <PageHeader breadcrumb={RUN_BREADCRUMB} title={`${month} payroll`} />
        <PageBody>
          <SourceBadge
            connected={connected}
            loading={false}
            error={error ?? detail.error}
          />
          {waiting ? (
            !detail.error && (
              <div className="flex flex-col gap-5">
                <Skeleton className="h-24 w-full max-w-md" />
                <Skeleton className="h-72 w-full" />
                <span className="sr-only">Loading {month} payroll</span>
              </div>
            )
          ) : canPrepare ? (
            <StartMonth
              key={period}
              runs={runs}
              startWith={period}
              onStarted={reloadRuns}
            />
          ) : (
            <NotStarted period={period} />
          )}
        </PageBody>
      </LedgerPage>
    );
  }

  const open = !existingApproved;
  const others = (shown.approval?.approvers ?? []).filter(
    (person) => person.id !== me,
  );
  /* The API opens one month at a time, an extra payroll included. */
  const elsewhere = openElsewhere(runs, period);
  const isExtra = (shown.sequence ?? 1) > 1;
  /** An extra payroll with nothing on it yet: there is nothing to approve. */
  const empty = editable && isExtra && shown.grossKobo === 0;
  const menu: OverflowItem[] = [
    ...(editable
      ? [
          {
            key: "details",
            label: "Change pay day or name",
            icon: <Pencil />,
            onSelect: () => setDialog("details"),
          },
          {
            key: "again",
            label: "Update the figures",
            icon: <RefreshCw />,
            disabled: busy !== null,
            onSelect: () => void prepare(),
          },
        ]
      : []),
    ...(schedule.available
      ? [
          {
            key: "schedule",
            label: "Download bank schedule",
            icon: <FileSpreadsheet />,
            disabled: schedule.busy,
            onSelect: () => void schedule.download(),
          },
        ]
      : []),
    {
      key: "payslips",
      label: "Open the payslips",
      icon: <Receipt />,
      onSelect: () => router.push(`/payroll/payslips?run=${shown.id}`),
    },
    ...(shown.batch
      ? [
          {
            key: "payment",
            label: "See the payment",
            icon: <Wallet />,
            onSelect: () =>
              router.push(`/payroll/payments/${shown.batch?.id ?? ""}`),
          },
        ]
      : []),
    ...(existingApproved && canPrepare && offCycleApplies(true, shown.status)
      ? [
          {
            key: "extra",
            label: "Pay somebody outside this payroll",
            icon: <UserPlus />,
            onSelect: () => setDialog("extra"),
          },
        ]
      : []),
    /* An administrator can approve their own work, and can still ask for a
       second pair of eyes. */
    ...(stage === "approve" && canPrepare && connected && others.length > 0
      ? [
          {
            key: "send",
            label: sendLabel({ approvers: others }),
            icon: <Send />,
            disabled: busy !== null,
            onSelect: () => void sendForApproval(),
          },
        ]
      : []),
    ...(open && canPrepare
      ? [
          {
            key: "cancel",
            label: "Cancel this payroll",
            icon: <Ban />,
            tone: "danger" as const,
            onSelect: () => setDialog("cancel"),
          },
        ]
      : []),
  ];

  /* One number for the button, the list of steps and the pop-up it opens, which goes on from
     whoever holds the payroll up to anybody else with something missing. */
  const toOpen = blockers.length > 0 ? toSort.length || toFix : toFix;
  const steps = railFor(shown, stage, {
    toFix: toOpen,
    timeZone,
    canPrepare,
    paye,
  });
  const status = statusFor(shown, stage, timeZone);
  const pension = shown.pensionEmployeeKobo + shown.pensionEmployerKobo;

  const action =
    stage === "pay" ? null : stage === "paid" ? (
      canPrepare && payslipsSent(shown.payslips) === 0 ? (
        <ButtonLink variant="accent" href={`/payroll/payslips?run=${shown.id}`}>
          Send payslips
        </ButtonLink>
      ) : null
    ) : empty ? (
      <Button
        variant="accent"
        disabled={refreshing || busy !== null}
        onClick={() => setDialog("many-lines")}
      >
        Add an amount
      </Button>
    ) : (
      <NextAction
        stage={stage}
        approval={shown.approval}
        people={toOpen}
        canPrepare={canPrepare}
        canSend={connected}
        busy={busy === "approve" || busy === "send" ? busy : null}
        disabled={refreshing || busy === "prepare"}
        onFix={() => {
          /* Figures that do not add up are not about a person: they have a
             panel on the page. */
          if (blockers.length > 0) setDialog("sort-out");
          else issues.current?.scrollIntoView({ block: "center" });
        }}
        onSend={() => void sendForApproval()}
        onApprove={() => setDialog("approve")}
      />
    );

  return (
    <LedgerPage>
      <div ref={hero}>
        <PageHeader
          breadcrumb={RUN_BREADCRUMB}
          title={`${month} payroll${extra ? ` (${extra})` : ""}`}
          figure={
            <Money
              amount={naira(shown.netKobo)}
              decimals
              quietKobo
              size="figure"
            />
          }
          subline={
            <>
              <StatusLine tone={status.tone} strong>
                {status.label}
              </StatusLine>
              <span>{paidPeopleLabel(shown)}</span>
              {stage !== "paid" && (
                <span>Pay day {formatDay(shown.payDate)}</span>
              )}
            </>
          }
          action={
            <>
              {action}
              {/* On a phone it sits in the corner, not on a row by itself. */}
              <div className="max-sm:absolute max-sm:top-5 max-sm:right-5">
                <OverflowMenu
                  label="More actions for this payroll"
                  items={menu}
                />
              </div>
            </>
          }
        />
      </div>
      <PageBody className="flex flex-col gap-8">
        <SourceBadge connected={connected} loading={false} error={error} />

        <FactStrip
          facts={[
            { label: "Total cost", value: money(shown.totalCostKobo) },
            wasDeducted(shown.operates, "paye") && {
              label: "PAYE",
              value: money(shown.payeKobo),
            },
            pension > 0 && { label: "Pension", value: money(pension) },
            shown.nhfKobo > 0 && { label: "NHF", value: money(shown.nhfKobo) },
            since && {
              label: `Take-home vs ${monthName(since.period)}`,
              value:
                since.changes.netDeltaKobo === 0 ? (
                  "No change"
                ) : (
                  <Money
                    amount={naira(since.changes.netDeltaKobo)}
                    decimals
                    quietKobo
                    signed
                    size="inherit"
                  />
                ),
            },
          ]}
        />

        <LedgerColumns rail={<StepRail title="Where this is" steps={steps} />}>
          <div className="flex flex-col gap-6">
            {shown.status === "APPROVED" && existingApproved && (
              <div ref={paying} className="scroll-mt-24">
                <PayPanel
                  run={shown}
                  problem={batchProblem}
                  onChanged={() => {
                    reloadRuns();
                    detail.reload();
                  }}
                  onRecorded={(recorded) => {
                    if (recorded.settled > 0)
                      celebrate({ kind: "paid", recorded });
                  }}
                />
              </div>
            )}

            {refused && (
              <Callout tone="danger" title={`${refused.title}.`}>
                {refused.detail}
              </Callout>
            )}

            {discrepancies.length > 0 && (
              <div ref={issues}>
                <DiscrepancyPanel discrepancies={discrepancies} />
              </div>
            )}

            {/* What holds the payroll up is the button at the top. The rest is
                one line, for when there is a minute. */}
            {open &&
              (shown.changedSince ||
                toCheck.length > 0 ||
                (editable && blockers.length === 0 && toSort.length > 0)) && (
                <div className="flex flex-col gap-2">
                  {shown.changedSince && (
                    <QuietLine
                      text={changedLine(shown.changedSince)}
                      {...(editable
                        ? {
                            action: "Update the figures",
                            busy: busy === "prepare" || refreshing,
                            onSelect: () => void prepare(),
                          }
                        : {})}
                    />
                  )}
                  {toCheck.length > 0 && (
                    <QuietLine
                      text={checkLine(toCheck.length)}
                      action={toCheck.length === 1 ? "Check them" : "Check"}
                      onSelect={() => setDialog("check")}
                    />
                  )}
                  {editable && blockers.length === 0 && toSort.length > 0 && (
                    <QuietLine
                      text={missingLine(toSort)}
                      action={
                        toSort.some((row) => row.needs.includes("pay"))
                          ? "Set their pay"
                          : toSort.some((row) => row.needs.includes("days"))
                            ? "Enter their days"
                            : "Add it"
                      }
                      onSelect={() => setDialog("sort-out")}
                    />
                  )}
                </div>
              )}

            {/* The position, stated before the decision. It never blocks one, and
            only where the payroll is paid from the wallet (U30). */}
            {open && paysFromWallet(paySettings.payout.wallet, shown) && (
              <WalletStrip run={shown} />
            )}
            {open && scheduled && (
              <ScheduledNote scheduled={scheduled} names={names} mode="due" />
            )}

            <ReviewStep
              run={shown}
              since={since}
              periodLabel={month}
              employees={directory.employees}
              editable={editable}
              readOnlyReason={
                existingApproved
                  ? "This payroll is approved."
                  : !canPrepare
                    ? "Adjusting a payslip needs the \u201cRun payroll\u201d permission."
                    : null
              }
              refreshing={refreshing}
              scheduled={scheduled}
              {...((shown.sequence ?? 1) > 1
                ? { onChoosePaid: () => setDialog("choose-paid") }
                : {})}
              {...(connected
                ? { onAddMany: () => setDialog("many-lines") }
                : {})}
              view={reviewView}
              onViewChange={setReviewView}
              adjustingId={adjustingId}
              onAdjust={setAdjustingId}
              onSaved={() => void saved()}
              onAdjusted={(summary) => {
                /* The toast, not a message inside the drawer: saving rebuilds the
               run, and this page is what survives that. */
                toast.push({
                  title: "Saved",
                  tone: "success",
                  detail: `${summary}.`,
                });
              }}
            />
            {/* On an extra payroll everybody else is not on it; "Choose who is
                paid" is where that changes. */}
            {!isExtra && (
              <ExcludedList
                exclusions={shown.exclusions}
                {...(editable ? { onPutBack: putBack } : {})}
                busyFor={puttingBack}
              />
            )}
          </div>
        </LedgerColumns>

        {/* The same button again once the top has scrolled away, so somebody at
            the end of fifty payslips does not go back up for it. */}
        {heroGone && action && (
          <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-5 py-3 shadow-lg sm:mr-20">
            <p className="tabular text-body-sm font-semibold text-ink">
              {formatKobo(shown.netKobo)}
              <span className="ml-2 font-normal text-muted">
                {paidPeopleLabel(shown)}
              </span>
            </p>
            {action}
            <LiftMessages />
          </div>
        )}

        <RunMomentPage
          open={momentOpen}
          working={approving}
          moment={moment}
          run={shown}
          steps={steps}
          canPrepare={canPrepare}
          onClose={() => setMomentOpen(false)}
          onPay={() => {
            setMomentOpen(false);
            paying.current?.scrollIntoView({ block: "center" });
          }}
        />

        {/* Renders only while a code is being asked for, after a refusal. */}
        {stepUp.dialog}

        <SortOutDialog
          open={dialog === "sort-out"}
          onClose={close}
          people={toSort}
          canEdit={canEditRecords && connected}
          period={shown.period}
          daysOf={daysOf}
          onSave={async (employeeId, details, days) => {
            if (Object.keys(details).length > 0) {
              await employeeWrites.update(employeeId, details);
            }
            if (days !== null) {
              await payrollApi.setDaysWorked(shown.id, { employeeId, days });
            }
          }}
          onLeaveOff={async (employeeId, reason) => {
            await actions.exclude(shown.id, { employeeId, reason });
          }}
          onChanged={() => void saved()}
          updating={busy === "prepare" || refreshing}
          next={
            stage === "approve"
              ? {
                  label: "Approve payroll",
                  onSelect: () => setDialog("approve"),
                }
              : null
          }
        />
        {dialog === "many-lines" && (
          <ManyLinesDialog
            runId={shown.id}
            people={shown.payslips.map((slip) => ({
              employeeId: slip.employeeId,
              name: slip.name,
            }))}
            me={session.employeeId ?? null}
            bonuses={paySettings.bonus.enabled}
            onClose={close}
            onSaved={(summary) => {
              toast.push({ title: summary, tone: "success" });
              void saved();
            }}
          />
        )}
        <CheckPeopleDialog
          open={dialog === "check"}
          onClose={close}
          people={toCheck}
          canEdit={editable}
          onLooked={(key) => setLooked((was) => new Set(was).add(key))}
          onChangePay={setAdjustingId}
          onLeaveOff={async (employeeId) => {
            await actions.exclude(shown.id, { employeeId });
          }}
          onChanged={() => void saved()}
        />

        {dialog === "details" && (
          <DetailsDialog
            title={`${month} payroll`}
            confirmLabel="Save"
            payDate={shown.payDate}
            name={extra ?? ""}
            onClose={close}
            onSave={(input) => prepare(input)}
          />
        )}
        {dialog === "extra" && elsewhere && (
          <Modal
            open
            onClose={close}
            title={`Finish ${periodLabel(elsewhere.period)} first`}
            size="md"
            footer={
              <>
                <Button variant="ghost" onClick={close}>
                  Cancel
                </Button>
                <ButtonLink
                  variant="accent"
                  href={runHref(elsewhere)}
                  onClick={close}
                >
                  Open {periodLabel(elsewhere.period)} payroll
                </ButtonLink>
              </>
            }
          >
            <p className="text-body-sm text-body">
              One month is open at a time. Approve or cancel{" "}
              {periodLabel(elsewhere.period)}, then pay them here.
            </p>
          </Modal>
        )}
        {dialog === "extra" && !elsewhere && (
          <StartExtraDialog
            people={everybodyFor(shown, directory.employees)}
            payDate={today > shown.payDate ? today : shown.payDate}
            me={session.employeeId ?? null}
            bonuses={paySettings.bonus.enabled}
            onClose={close}
            onStart={startExtra}
          />
        )}
        {dialog === "choose-paid" && run && isExtra && (
          <ChoosePaidDialog
            onClose={close}
            people={everybodyOn(run)}
            leaveOff={(employeeId) => actions.exclude(run.id, { employeeId })}
            putBack={(employeeId) => actions.putBack(run.id, employeeId)}
            onDone={() => void saved()}
          />
        )}
        <ConfirmDialog
          open={dialog === "approve"}
          onClose={close}
          onConfirm={() => void approve()}
          tone="primary"
          confirmLabel={`Approve ${formatKobo(shown.netKobo)}`}
          confirmDisabled={refreshing || busy === "approve"}
          title={`Approve ${extra ?? `${month} payroll`}?`}
          body={
            <ApproveSummary
              run={shown}
              notes={[
                ...(shown.changedSince
                  ? [changedLine(shown.changedSince)]
                  : []),
                ...(toCheck.length > 0 ? [checkLine(toCheck.length)] : []),
              ]}
            />
          }
        />
        <ConfirmDialog
          open={dialog === "cancel"}
          onClose={close}
          onConfirm={() => void cancelRun()}
          tone="danger"
          confirmLabel="Cancel this payroll"
          cancelLabel="Keep it"
          loading={busy === "cancel"}
          title={`Cancel ${extra ?? `${month} payroll`}?`}
          body={
            <p>
              {isExtra
                ? `Nobody is paid from it. ${month} payroll stays as it is.`
                : "You can run this month again from scratch."}
            </p>
          }
        />
      </PageBody>
    </LedgerPage>
  );
}

/** A figure under the one at the top, at whatever size it is set in. */
const money = (kobo: number) => (
  <Money amount={naira(kobo)} decimals quietKobo size="inherit" />
);

/**
 * The one line for what is missing and can wait. It says what happens if nobody does anything, so
 * a payroll that is ready does not read as though it were not.
 */
function missingLine(people: readonly PersonToSort[]): string {
  const count = (need: Need) =>
    people.filter((row) => row.needs.includes(need)).length;
  const noPay = count("pay");
  const noDays = noPay ? 0 : count("days");
  const n = noPay || noDays || people.length;
  const one = n === 1;
  if (noDays) {
    return `${one ? "1 person is" : `${String(n)} people are`} paid by the day and ${one ? "needs" : "need"} their days entered.`;
  }
  const who = one ? "1 person has" : `${String(n)} people have`;
  return noPay
    ? `${who} no pay set, so ${one ? "is" : "are"} not on this payroll.`
    : `${who} no PAYE state.`;
}

/** Whose record moved after the figures were worked out. */
function changedLine({ count, names }: { count: number; names: string[] }) {
  const [first] = names;
  const who =
    count === 1 && first
      ? `${first}'s record`
      : `${String(count)} people's records`;
  return `${who} changed after this was worked out.`;
}

const checkLine = (n: number) =>
  `${n === 1 ? "1 person" : `${String(n)} people`} to check before approving.`;

/** Everybody the month knows about: on this payroll, or left off it. */
const everybodyOn = (run: PayrollRunDetail) =>
  [
    ...run.payslips.map(({ employeeId, name, employeeNo }) => ({
      employeeId,
      name,
      employeeNo,
      on: true,
    })),
    ...run.exclusions.map(({ employeeId, name, employeeNo }) => ({
      employeeId,
      name,
      employeeNo,
      on: false,
    })),
  ].sort((a, b) => a.name.localeCompare(b.name));

/** The same, and anybody who joined after the month was worked out. */
function everybodyFor(run: PayrollRunDetail, employees: readonly Employee[]) {
  const month = everybodyOn(run);
  const known = new Set(month.map((person) => person.employeeId));
  const since = employees
    .filter((person) => !known.has(person.id))
    .map((person) => ({
      employeeId: person.id,
      name: fullName(person),
      employeeNo: person.employeeNo ?? "",
    }));
  return [...month, ...since].sort((a, b) => a.name.localeCompare(b.name));
}

/** One thing worth knowing, and the one button for it. */
function QuietLine({
  text,
  action,
  busy = false,
  onSelect,
}: {
  text: string;
  action?: string;
  busy?: boolean;
  onSelect?: () => void;
}) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-body">
      {text}
      {action && onSelect && (
        <button
          type="button"
          disabled={busy}
          className="rounded-sm font-medium text-accent-text underline-offset-4 hover:underline disabled:opacity-50"
          onClick={onSelect}
        >
          {action}
        </button>
      )}
    </p>
  );
}

function NotStarted({ period }: { period: string | null }) {
  return (
    <EmptyState
      plain
      title={
        period
          ? `${periodLabel(period)} payroll has not been run yet`
          : "You cannot run payroll"
      }
    />
  );
}

/** Whether an element has scrolled off the screen. */
function useOutOfView(
  ref: React.RefObject<HTMLElement | null>,
  ready: boolean,
): boolean {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!ready || !node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) =>
      setOut(entry ? !entry.isIntersecting : false),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, ready]);
  return out;
}
