"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  Card,
  CardBody,
  ConfirmDialog,
  EmptyState,
  Skeleton,
  useToast,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  DiscrepancyPanel,
  ExcludedList,
  SourceBadge,
} from "@/components/payroll/run-panels";
import { RunHero } from "@/components/payroll/run-hero";
import { RunChangesCard, RunCostCard } from "@/components/payroll/run-changes";
import { BankAccountDialog } from "@/components/payroll/bank-account-dialog";
import { ChoosePaidDialog } from "@/components/payroll/choose-paid-dialog";
import { ExcludeFromPayrollDialog } from "@/components/payroll/exclude-dialog";
import { useStepUp } from "@/components/portal/step-up";
import { ApiError } from "@/lib/api/client";
import {
  extraRunLabel,
  formatKobo,
  paidPeopleLabel,
  payrollApi,
  periodLabel,
  pickRun,
  type PayrollRunDetail,
  type PreparedRun,
  type RunException,
  type RunExclusion,
} from "@/lib/api/payroll";
import { paysFromWallet } from "@/lib/pay/wallet-payout";
import { periodToRun, previousRun, runStage } from "@/lib/payroll/run-stage";
import { STAGE_TONE, trackFor } from "@/lib/payroll/run-track";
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
import { formatDay } from "@/lib/time";
import { workingToday } from "@/lib/today";
import { ApproveSummary } from "./approve-summary";
import { settledLine } from "./settled-line";
import { useBankSchedule } from "./bank-schedule";
import { blockerPerson } from "./blocker-person";
import { RUN_BREADCRUMB } from "./breadcrumb";
import { DetailsDialog } from "./details-dialog";
import { ManyLinesDialog } from "./many-lines-dialog";
import { MissingPayDialog, MissingTaxStateDialog } from "./missing-details";
import { NextAction, sendLabel, sentForApprovalDetail } from "./next-action";
import { offCycleApplies } from "./off-cycle";
import { OverflowMenu, type OverflowItem } from "./overflow-menu";
import { defaultPayDate } from "./pay-date";
import { PayPanel, WalletStrip } from "./pay-panel";
import { periodFromParam } from "./period-param";
import { DEFAULT_REVIEW_VIEW, type ReviewView } from "./review-model";
import { ReviewStep } from "./review-step";
import { BlockerRows, IssueList, IssueRow } from "./run-issues";
import { ScheduledNote } from "./scheduled-note";
import { RunMomentDialog, type RunMoment } from "./run-moment";
import { StartMonth } from "./start-month";

/**
 * One payroll, on one page: read it, get it approved, pay it.
 *
 * The card at the top says how much, whose turn it is, and carries the one
 * button for whoever is looking. `runStage` decides which button that is, from
 * the API's own answer to who may approve, so nobody is offered an approval
 * that would be refused.
 *
 * **Preparing settles nothing** and can be repeated: every correction works the
 * month out again. **Approving is the one-way door**: it freezes the settings
 * onto the run and settles the loan instalments and claims it took.
 */

/** The blocker whose fix is a dialog over the run, not a link out of it (U84). */
const BANK_IN_PLACE: ReadonlySet<string> = new Set(["missing_bank_account"]);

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
    | "missing-pay"
    | "tax-state"
    | "choose-paid"
    | "many-lines"
    | null
  >(null);
  const close = () => setDialog(null);
  /* Kept after it closes, so the words are still there while it fades. */
  const [moment, setMoment] = useState<RunMoment | null>(null);
  const [momentOpen, setMomentOpen] = useState(false);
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

  /** The kind of problem being fixed, and its list open. */
  const [fixing, setFixing] = useState<string | null>(null);
  const [excluding, setExcluding] = useState<{
    employeeId: string;
    name: string;
  } | null>(null);
  const [excludeError, setExcludeError] = useState<string | null>(null);
  const [excludeBusy, setExcludeBusy] = useState(false);
  const [puttingBack, setPuttingBack] = useState<string | null>(null);
  const [addingBank, setAddingBank] = useState<{
    employeeId: string;
    name: string;
  } | null>(null);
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

  const allExceptions = useMemo(() => shown?.exceptions ?? [], [shown]);
  const blockers = useMemo(
    () => allExceptions.filter((e) => e.severity === "BLOCKER"),
    [allExceptions],
  );
  const discrepancies =
    prepared && prepared.runId === shown?.id ? prepared.discrepancies : [];
  const toFix = countBySeverity(allExceptions).blockers + discrepancies.length;

  /* Names for people with no pay or no PAYE state: the exception carries only
     an id. 200 is the API's own cap on a list request. */
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const employeeWrites = useEmployeeMutations();
  const bankInPlace = canEditRecords && connected;
  const peopleWith = useMemo(() => {
    const rows = (code: string) =>
      allExceptions.flatMap((exception) => {
        if (exception.code !== code || !exception.employeeId) return [];
        const person = blockerPerson(
          exception.employeeId,
          directory.employees,
          directory.people,
        );
        return person ? [{ employeeId: exception.employeeId, ...person }] : [];
      });
    return { noPay: rows("missing_pay"), noState: rows("missing_tax_state") };
  }, [allExceptions, directory.employees, directory.people]);
  const names = useMemo(
    () => new Map((shown?.payslips ?? []).map((s) => [s.employeeId, s.name])),
    [shown],
  );

  const stage = shown
    ? runStage({ run: shown, blockers: toFix, canPrepare, canApprove, me })
    : null;

  /* ------------------------------------------------------------- the acts */

  /** Work the month out again, keeping its pay day and name unless told otherwise. */
  async function prepare(next?: {
    payDate: string;
    label: string;
  }): Promise<boolean> {
    /* An extra run the edit has just rebuilt is re-read, not prepared again.
       Preparing is by month, and the month's own run is the approved one, so it
       refused with "already approved" over a save that had worked. */
    if ((existing?.sequence ?? 1) > 1) {
      reloadRuns();
      detail.reload();
      return true;
    }
    setBusy("prepare");
    try {
      const label = next?.label ?? existing?.label ?? "";
      const result = await actions.prepare({
        period,
        payDate: next?.payDate ?? existing?.payDate ?? defaultPayDate(period),
        ...(label ? { label } : {}),
      });
      setPrepared(result);
      reloadRuns();
      detail.reload();
      if (result.discrepancies.length > 0) {
        toast.push({ title: "The figures do not add up", tone: "danger" });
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

  /** A second payroll beside an approved month, for the people it left out. */
  async function startExtra(input: {
    payDate: string;
    label: string;
  }): Promise<boolean> {
    try {
      const result = await actions.prepare({
        period,
        payDate: input.payDate,
        ...(input.label ? { label: input.label } : {}),
        offCycle: true,
      });
      setPrepared(result);
      reloadRuns();
      router.replace(
        `/payroll/runs/new?${new URLSearchParams({ period, run: result.runId }).toString()}`,
      );
      /* It starts with everybody on it, and the reason to make one is a few. */
      setChooseFor(result.runId);
      return true;
    } catch (caught) {
      toast.push({
        title: "Could not start another payroll",
        tone: "danger",
        detail: failure(caught),
      });
      return false;
    }
  }
  const [chooseFor, setChooseFor] = useState<string | null>(null);
  if (chooseFor !== null && run?.id === chooseFor) {
    setChooseFor(null);
    setDialog("choose-paid");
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

  /**
   * A name for an employee id, from the run's own rows.
   *
   * The blocker knows the id; the payslip knows the name. Somebody who has
   * already been excluded has no payslip, so their name comes off the exclusion
   * instead — which is the reason those records are on the run rather than only
   * being sentences in the exception list.
   */
  function nameOf(employeeId: string): string {
    return (
      shown?.payslips.find((slip) => slip.employeeId === employeeId)?.name ??
      shown?.exclusions.find((row) => row.employeeId === employeeId)?.name ??
      "this person"
    );
  }

  async function exclude(reason: string) {
    if (!runId || !excluding) return;
    setExcludeBusy(true);
    setExcludeError(null);
    try {
      const result = await actions.exclude(runId, {
        employeeId: excluding.employeeId,
        /* Omitted rather than sent empty. The field is optional now, and an
           empty string would fail the API's own floor — which exists to
           refuse a token answer, not an absent one. */
        ...(reason ? { reason } : {}),
      });
      setPrepared(result.run);
      setExcluding(null);
      reloadRuns();
      detail.reload();
    } catch (caught) {
      /* On the field rather than in a toast: the refusal is almost always about
         the reason, and a toast disappears while the form is still open. */
      setExcludeError(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setExcludeBusy(false);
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

  /**
   * The decision beside the problem.
   *
   * Only where a decision is what clears the row. A missing account number gets
   * both: the link that goes and adds one, and this — because ninety-nine
   * salaries should not wait on one person answering their phone. An exclusion
   * gets the way back out of it. Everything else gets nothing, because there is
   * no decision to offer and a button that only navigates is already `fixFor`'s
   * job.
   */
  function actionFor(exception: RunException): React.ReactNode {
    if (!exception.employeeId || !editable) return null;
    const employeeId = exception.employeeId;

    if (exception.code === "missing_bank_account") {
      return (
        <>
          {bankInPlace && (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy !== null || excludeBusy}
              onClick={() =>
                setAddingBank({ employeeId, name: nameOf(employeeId) })
              }
            >
              Add account number
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={busy !== null || excludeBusy}
            onClick={() => {
              setExcludeError(null);
              setExcluding({ employeeId, name: nameOf(employeeId) });
            }}
          >
            Leave off
          </Button>
        </>
      );
    }

    if (exception.code === "excluded_from_payroll") {
      const exclusion = shown?.exclusions.find(
        (row) => row.employeeId === employeeId,
      );
      if (!exclusion) return null;
      return (
        <Button
          variant="secondary"
          size="sm"
          loading={puttingBack === employeeId}
          disabled={puttingBack !== null || busy !== null}
          onClick={() => void putBack(exclusion)}
        >
          Put back on this payroll
        </Button>
      );
    }

    return null;
  }

  async function approve() {
    if (!runId) return;
    setRefused(null);
    setBusy("approve");
    try {
      /* `run` acts first and asks for a code only if the API refuses, so this
         screen carries no copy of the rule about who requires what. */
      const result = await stepUp.run(() => actions.approve(runId), {
        action: "PAYROLL_APPROVE",
        subjectId: runId,
      });
      close();
      setBatchProblem(result.batchProblem);
      reloadRuns();
      detail.reload();
      celebrate({ kind: "approved", settled: settledLine(result.settled) });
      hero.current?.scrollIntoView({ block: "center" });
    } catch (caught) {
      close();
      refuse("Not approved", caught);
    } finally {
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
        title: `${periodLabel(period)} cancelled`,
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
  const heroGone = useOutOfView(hero, shown !== null);

  /* No month named: somebody came to start one. */
  if (!periodParam) {
    return (
      <>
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
      </>
    );
  }

  const month = periodLabel(period);
  const extra = shown ? extraRunLabel(shown) : null;

  if (!shown || !stage) {
    const waiting = loading || runId !== null;
    return (
      <>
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
                <Skeleton className="h-52 w-full" />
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
      </>
    );
  }

  const open = !existingApproved;
  const others = (shown.approval?.approvers ?? []).filter(
    (person) => person.id !== me,
  );
  const menu: OverflowItem[] = [
    ...(editable && (shown.sequence ?? 1) === 1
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

  const action =
    stage === "pay" || stage === "paid" ? null : (
      <NextAction
        stage={stage}
        approval={shown.approval}
        netKobo={shown.netKobo}
        blockers={toFix}
        canPrepare={canPrepare}
        canSend={connected}
        busy={busy === "approve" || busy === "send" ? busy : null}
        disabled={refreshing || busy === "prepare"}
        onFix={() => {
          /* Straight to the people it is about. Figures that do not add up have
             no list, only the panel. */
          if (blockers[0]) setFixing(blockers[0].code);
          else issues.current?.scrollIntoView({ block: "center" });
        }}
        onSend={() => void sendForApproval()}
        onApprove={() => setDialog("approve")}
      />
    );

  return (
    <>
      <PageHeader
        breadcrumb={RUN_BREADCRUMB}
        title={`${month} payroll`}
        {...(extra ? { subline: extra } : {})}
        action={
          <OverflowMenu label="More actions for this payroll" items={menu} />
        }
      />
      <PageBody className="flex flex-col gap-5">
        <SourceBadge connected={connected} loading={false} error={error} />

        <div ref={hero}>
          <RunHero
            tone={STAGE_TONE[stage]}
            title={stage === "paid" ? "Paid" : "Net pay"}
            amountKobo={shown.netKobo}
            facts={[paidPeopleLabel(shown)]}
            payDay={stage === "paid" ? undefined : formatDay(shown.payDate)}
            track={trackFor(shown, stage, timeZone)}
            action={action}
          />
        </div>

        {shown.status === "APPROVED" && existingApproved && (
          <PayPanel
            run={shown}
            problem={batchProblem}
            onChanged={() => {
              reloadRuns();
              detail.reload();
            }}
            onRecorded={(recorded) => {
              if (recorded.settled > 0) celebrate({ kind: "paid", recorded });
            }}
          />
        )}

        {refused && (
          <Callout tone="danger" title={refused.title}>
            {refused.detail}
          </Callout>
        )}

        <DiscrepancyPanel discrepancies={discrepancies} />

        {open &&
          (blockers.length > 0 ||
            (editable &&
              peopleWith.noPay.length + peopleWith.noState.length > 0)) && (
            <div ref={issues}>
              <IssueList>
                <BlockerRows
                  nameOf={nameOf}
                  exceptions={blockers}
                  openCode={fixing}
                  onOpen={setFixing}
                  actionFor={actionFor}
                  replaceFixFor={bankInPlace ? BANK_IN_PLACE : undefined}
                />
                {editable && peopleWith.noPay.length > 0 && (
                  <IssueRow
                    title={`${peopleLabel(peopleWith.noPay.length)} no pay set`}
                    action={
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setDialog("missing-pay")}
                      >
                        Set pay
                      </Button>
                    }
                  />
                )}
                {editable && peopleWith.noState.length > 0 && (
                  <IssueRow
                    title={`${peopleLabel(peopleWith.noState.length)} no PAYE state`}
                    action={
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setDialog("tax-state")}
                      >
                        Set state
                      </Button>
                    }
                  />
                )}
              </IssueList>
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

        <div className="grid gap-5 lg:grid-cols-2">
          {before && beforeDetail && (
            <RunChangesCard
              payslips={shown.payslips}
              before={beforeDetail.payslips}
              beforePeriod={before.period}
            />
          )}
          <RunCostCard run={shown} />
        </div>

        <ReviewStep
          run={shown}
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
          {...(connected ? { onAddMany: () => setDialog("many-lines") } : {})}
          view={reviewView}
          onViewChange={setReviewView}
          onSaved={() => void prepare()}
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
        <ExcludedList
          exclusions={shown.exclusions}
          {...(editable ? { onPutBack: putBack } : {})}
          busyFor={puttingBack}
        />

        {/* The same button again once the card has scrolled away, so somebody at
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

        <RunMomentDialog
          open={momentOpen}
          moment={moment}
          run={shown}
          canPrepare={canPrepare}
          onClose={() => setMomentOpen(false)}
        />

        {/* Renders only while a code is being asked for, after a refusal. */}
        {stepUp.dialog}

        <BankAccountDialog
          open={addingBank !== null}
          name={addingBank?.name ?? ""}
          onClose={() => setAddingBank(null)}
          onSave={async (input) => {
            if (!addingBank) return;
            /* The same write the Pay tab makes, then the run again, so the
               blocker clears where it was raised. */
            await employeeWrites.update(addingBank.employeeId, input);
            setAddingBank(null);
            await prepare();
          }}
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
              void prepare();
            }}
          />
        )}

        {dialog === "missing-pay" && (
          <MissingPayDialog
            open
            onClose={close}
            runId={shown.id}
            rows={peopleWith.noPay}
            disabled={busy !== null}
            onSaved={() => void prepare()}
          />
        )}
        {dialog === "tax-state" && (
          <MissingTaxStateDialog
            open
            onClose={close}
            rows={peopleWith.noState}
            disabled={busy !== null}
            onSaved={() => void prepare()}
          />
        )}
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
        {dialog === "extra" && (
          <DetailsDialog
            title="Pay somebody outside this payroll"
            confirmLabel="Choose who"
            payDate={today > shown.payDate ? today : shown.payDate}
            name=""
            onClose={close}
            onSave={startExtra}
          />
        )}
        {dialog === "choose-paid" && run && (run.sequence ?? 1) > 1 && (
          <ChoosePaidDialog
            open
            onClose={close}
            people={run.payslips.map((slip) => ({
              employeeId: slip.employeeId,
              name: slip.name,
              employeeNo: slip.employeeNo,
            }))}
            leaveOff={(employeeId) => actions.exclude(run.id, { employeeId })}
            onDone={({ leftOff, failed }) => {
              /* Open while anybody is still to try: the dialog says who. */
              if (failed === 0) close();
              if (leftOff === 0) return;
              reloadRuns();
              detail.reload();
            }}
          />
        )}
        {excluding && (
          <ExcludeFromPayrollDialog
            open
            name={excluding.name}
            periodLabel={month}
            onClose={() => {
              setExcluding(null);
              setExcludeError(null);
            }}
            onConfirm={(reason) => void exclude(reason)}
            loading={excludeBusy}
            error={excludeError}
          />
        )}
        <ConfirmDialog
          open={dialog === "approve"}
          onClose={close}
          onConfirm={() => void approve()}
          tone="primary"
          confirmLabel={`Approve ${formatKobo(shown.netKobo)}`}
          loading={busy === "approve"}
          confirmDisabled={refreshing}
          title={`Approve ${month} payroll?`}
          body={<ApproveSummary run={shown} />}
        />
        <ConfirmDialog
          open={dialog === "cancel"}
          onClose={close}
          onConfirm={() => void cancelRun()}
          tone="danger"
          confirmLabel="Cancel this payroll"
          cancelLabel="Keep it"
          loading={busy === "cancel"}
          title={`Cancel ${month} payroll?`}
          body={<p>You can run this month again from scratch.</p>}
        />
      </PageBody>
    </>
  );
}

const peopleLabel = (n: number) =>
  n === 1 ? "1 person has" : `${String(n)} people have`;

function NotStarted({ period }: { period: string | null }) {
  return (
    <Card>
      <CardBody>
        <EmptyState
          plain
          title={
            period
              ? `${periodLabel(period)} payroll has not been run yet`
              : "You cannot run payroll"
          }
          description="Somebody who runs payroll starts it."
        />
      </CardBody>
    </Card>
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
