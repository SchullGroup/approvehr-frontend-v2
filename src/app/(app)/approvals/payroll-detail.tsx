"use client";

import { useState } from "react";
import {
  ConfirmDialog,
  LoadState,
  Skeleton,
  StatusLine,
  Working,
  useToast,
} from "@/components/ui";
import {
  PayChangesTable,
  changeRows,
  monthName,
} from "@/components/payroll/run-changes";
import { useStepUp } from "@/components/portal/step-up";
import { ApiError } from "@/lib/api/client";
import {
  extraRunLabel,
  formatKobo,
  naira,
  paidPeopleLabel,
  periodLabel,
  runHref,
  wasDeducted,
  type PayrollRunDetail,
} from "@/lib/api/payroll";
import { statusFor } from "@/lib/payroll/run-rail";
import { changesSince, previousRun, runStage } from "@/lib/payroll/run-stage";
import { useCan } from "@/lib/permissions";
import {
  countBySeverity,
  usePayrollActions,
  usePayrollRun,
  usePayrollRuns,
} from "@/lib/store/payroll";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { ApproveSummary } from "../payroll/runs/new/approve-summary";
import {
  DecisionBar,
  DetailFrame,
  Fact,
  FactMoney,
  Facts,
  OpenBar,
  type DetailProps,
} from "./detail-parts";

/** Rows shown before "See all": enough to spot the odd one. */
const FEW = 4;

/** The one thing to do once the queue is empty. */
export type NextStep = { label: string; href: string };

/**
 * A payroll, decided here only when the run page would offer the same button:
 * `runStage` is the one rule both read. Anything else opens the payroll.
 */
export function PayrollDetail({
  item,
  onApproved,
  ...frame
}: DetailProps & { onApproved: (next: NextStep | null) => void }) {
  const { run, loading, error, reload } = usePayrollRun(item.subjectId ?? null);
  const { runs } = usePayrollRuns();
  const actions = usePayrollActions();
  const stepUp = useStepUp();
  const toast = useToast();
  const timeZone = useOrgTimezone();
  const session = useSession();
  const canPrepare = useCan("RUN_PAYROLL");
  const canApprove = useCan("APPROVE_PAYROLL");

  const [confirming, setConfirming] = useState(false);
  const [approving, setApproving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const stage = run
    ? runStage({
        run,
        blockers: countBySeverity(run.exceptions).blockers,
        canPrepare,
        canApprove,
        me: session.employeeId ?? session.user?.id ?? null,
      })
    : null;
  const month = run ? monthName(periodLabel(run.period)) : "";

  async function approve(shown: PayrollRunDetail) {
    setConfirming(false);
    setRefused(null);
    setApproving(true);
    try {
      /* It acts first and asks for a code only if the API wants one. */
      const result = await stepUp.run(() => actions.approve(shown.id), {
        action: "PAYROLL_APPROVE",
        subjectId: shown.id,
      });
      if (result.batchProblem) {
        toast.push({ title: result.batchProblem, tone: "info" });
      }
      onApproved(
        canPrepare
          ? { label: `Pay ${paidPeopleLabel(shown)}`, href: runHref(shown) }
          : null,
      );
    } catch (failure) {
      setApproving(false);
      setRefused(
        failure instanceof ApiError
          ? failure.message
          : "Something went wrong. Try again.",
      );
      if (
        failure instanceof ApiError &&
        (failure.status === 409 || failure.status === 404)
      ) {
        reload();
      }
    }
  }

  const status = run && stage ? statusFor(run, stage, timeZone) : null;
  const extra = run ? extraRunLabel(run) : null;

  return (
    <>
      <DetailFrame
        {...frame}
        what={
          run
            ? `${periodLabel(run.period)} payroll${extra ? ` (${extra})` : ""}, ${paidPeopleLabel(run)}`
            : item.title
        }
        amount={run ? naira(run.netKobo) : item.amount}
        bar={
          run && stage === "approve" ? (
            <DecisionBar
              busy={approving}
              refused={refused}
              onApprove={() => setConfirming(true)}
            />
          ) : loading ? null : (
            <OpenBar
              href={run ? runHref(run) : item.href}
              label="Open payroll"
              why={
                status && (
                  <StatusLine tone={status.tone}>{status.label}</StatusLine>
                )
              }
            />
          )
        }
      >
        {approving ? (
          <Working title={`Approving ${month} payroll`} className="py-8" />
        ) : (
          <LoadState
            loading={loading}
            error={error}
            subject="this payroll"
            onRetry={reload}
            hasData={run !== null}
            skeleton={<RowsLoading />}
          >
            {run && <RunFacts run={run} runs={runs} />}
          </LoadState>
        )}
      </DetailFrame>
      {run && (
        <ConfirmDialog
          open={confirming}
          onClose={() => setConfirming(false)}
          onConfirm={() => void approve(run)}
          tone="primary"
          confirmLabel={`Approve ${formatKobo(run.netKobo)}`}
          title={`Approve ${month} payroll?`}
          body={<ApproveSummary run={run} />}
        />
      )}
      {stepUp.dialog}
    </>
  );
}

export function RowsLoading() {
  return (
    <div className="flex flex-col gap-3">
      {[0, 1, 2, 3].map((row) => (
        <Skeleton key={row} className="h-9 w-full" />
      ))}
    </div>
  );
}

function RunFacts({
  run,
  runs,
}: {
  run: PayrollRunDetail;
  runs: Parameters<typeof previousRun>[0];
}) {
  const [all, setAll] = useState(false);
  /* Never for an extra run, which is not a month's payroll and would read as
     everybody having left. */
  const before =
    (run.sequence ?? 1) === 1
      ? previousRun(runs, run.period.slice(0, 7))
      : null;
  const old = usePayrollRun(before?.id ?? null).run;
  const changes = old ? changesSince(run.payslips, old.payslips) : null;
  const rows = changes ? changeRows(changes) : [];
  const pension = run.pensionEmployeeKobo + run.pensionEmployerKobo;

  return (
    <>
      <Facts>
        <Fact label="Total cost">
          <FactMoney amount={naira(run.totalCostKobo)} />
        </Fact>
        {wasDeducted(run.operates, "paye") && (
          <Fact label="PAYE">
            <FactMoney amount={naira(run.payeKobo)} />
          </Fact>
        )}
        {pension > 0 && (
          <Fact label="Pension">
            <FactMoney amount={naira(pension)} />
          </Fact>
        )}
        {old && changes && (
          <Fact label={`Take-home vs ${monthName(periodLabel(old.period))}`}>
            {changes.netDeltaKobo === 0 ? (
              "No change"
            ) : (
              <FactMoney amount={naira(changes.netDeltaKobo)} signed />
            )}
          </Fact>
        )}
      </Facts>
      {old && rows.length > 0 && (
        <section>
          <div className="mb-1 flex min-h-9 items-center justify-between gap-3">
            <h3 className="text-body-md font-semibold text-ink">
              {rows.length === 1
                ? "1 person's pay changed"
                : `${String(rows.length)} people's pay changed`}
            </h3>
            {rows.length > FEW && (
              <button
                type="button"
                aria-expanded={all}
                onClick={() => setAll((was) => !was)}
                className="min-h-9 text-body-sm font-medium text-accent-text underline-offset-4 hover:underline"
              >
                {all ? "Show fewer" : "See all"}
              </button>
            )}
          </div>
          <PayChangesTable
            rows={all ? rows : rows.slice(0, FEW)}
            before={periodLabel(old.period)}
            now={periodLabel(run.period)}
          />
        </section>
      )}
    </>
  );
}
