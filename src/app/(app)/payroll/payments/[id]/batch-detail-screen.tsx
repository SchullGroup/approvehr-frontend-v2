"use client";

import { useState } from "react";
import { Banknote } from "lucide-react";
import {
  Badge,
  Button,
  ButtonLink,
  DescriptionList,
  EmptyState,
  LedgerColumns,
  LedgerSection,
  Money,
  RowActions,
  Skeleton,
  StatusLine,
  StepRail,
  TextLink,
  useToast,
  type RowActionItem,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { useStepUp } from "@/components/portal/step-up";
import { PaymentRecordedMoment } from "@/components/payroll/payment-recorded";
import {
  RecordPaidDialog,
  type RecordedPayment,
} from "@/components/payroll/record-paid-dialog";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import {
  naira,
  type ApiBatchDetail,
  type PaymentDiscrepancy,
} from "@/lib/api/payments";
import { downloadCsv } from "@/lib/csv";
import { sourceNote } from "@/lib/demo";
import { usePermissions } from "@/lib/permissions";
import {
  usePaymentActions,
  usePaymentBatch,
  usePaymentsSummary,
} from "@/lib/store/payments";
import { useOrgTimezone } from "@/lib/store/session";
import { longDate, people } from "../format";
import {
  PAYMENT_STATUS,
  notReceived,
  paymentSteps,
  paymentTitle,
  peopleToFix,
  whoLine,
  wholeProblem,
} from "./payment-copy";
import { ApprovePayment, ReleasePayment, StopPayment } from "./payment-dialogs";
import { PaymentPeople } from "./payment-people";
import { SortOutPayment } from "./sort-out-payment";

const BREADCRUMB = [
  { href: "/payroll/payments/history", label: "Payment history" },
];

/**
 * One payment: how much, who got it, who did not, and the one thing to do next.
 *
 * What can be done comes from the server (`batch.can`), never from the status:
 * a second copy of those rules here is a second copy that can disagree.
 *
 * **Nothing here says "Paid" over money that has not moved.** With no payment
 * provider the bank file is how people are paid, and a named person marks it as
 * paid afterwards.
 */
export function BatchDetailScreen({ id }: { id: string }) {
  const { can, loading: permissionsLoading } = usePermissions();
  const { batch, loading, error, live } = usePaymentBatch(id);
  const [recorded, setRecorded] = useState<RecordedPayment | null>(null);
  /* Every action reads the payment again. What was on the page stays while it
     does, so the page does not empty and a pop-up is not taken away with it. */
  const [kept, setKept] = useState<ApiBatchDetail | null>(null);
  if (batch && batch !== kept) setKept(batch);
  const shown = batch ?? (loading && kept?.id === id ? kept : null);

  /* RUN_PAYROLL **or** APPROVE_PAYROLL, matching the reads in
     `modules/payments/router.ts`: a finance approver holds only the second. */
  const allowed = can("RUN_PAYROLL") || can("APPROVE_PAYROLL");

  if (permissionsLoading || (loading && !shown)) {
    return (
      <LedgerPage>
        <PageHeader title="Payment" breadcrumb={BREADCRUMB} />
        <PageBody className="flex flex-col gap-6">
          <Skeleton className="h-24 w-full max-w-md" />
          <Skeleton className="h-72 w-full" />
          <span className="sr-only">Loading the payment</span>
        </PageBody>
      </LedgerPage>
    );
  }

  if (!allowed || !shown) {
    return (
      <LedgerPage>
        <PageHeader title="Payment" breadcrumb={BREADCRUMB} />
        <PageBody>
          <EmptyState
            plain
            icon={<Banknote aria-hidden="true" />}
            title={
              allowed
                ? "That payment is not here"
                : "Payments are not part of your access"
            }
            description={
              !allowed
                ? "They are for people who run or approve payroll."
                : error
                  ? error.message
                  : live || !DEMO_ENABLED
                    ? "It may belong to another company."
                    : "Demo data stays in the browser that made it."
            }
            action={
              allowed ? (
                <ButtonLink href="/payroll/payments/history">
                  See all payments
                </ButtonLink>
              ) : (
                <ButtonLink href="/dashboard">Back to home</ButtonLink>
              )
            }
          />
        </PageBody>
      </LedgerPage>
    );
  }

  return (
    <>
      <Payment batch={shown} live={live} onRecorded={setRecorded} />
      {/* Kept here because marking it as paid reads the payment again. */}
      <PaymentRecordedMoment
        recorded={recorded}
        about={paymentTitle(shown)}
        payslipsHref={
          can("RUN_PAYROLL") && shown.payrollRunId
            ? `/payroll/payslips?run=${shown.payrollRunId}`
            : null
        }
        onClose={() => setRecorded(null)}
      />
    </>
  );
}

function Payment({
  batch,
  live,
  onRecorded,
}: {
  batch: ApiBatchDetail;
  live: boolean;
  onRecorded: (recorded: RecordedPayment) => void;
}) {
  const { can } = usePermissions();
  const summary = usePaymentsSummary().summary;
  const actions = usePaymentActions();
  /* A company can ask for a code each time money leaves. */
  const stepUp = useStepUp();
  const toast = useToast();
  const timeZone = useOrgTimezone();

  const approving = useOpened<true>();
  const releasing = useOpened<true>();
  const stopping = useOpened<true>();
  const marking = useOpened<true>();
  const sorting = useOpened<true>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /** The file was taken on this visit, so recording the payment comes next. */
  const [taken, setTaken] = useState(false);

  const canRun = can("RUN_PAYROLL");
  const canApprove = can("APPROVE_PAYROLL");
  const canEdit = can("EDIT_RECORDS") && live;
  const connected = summary?.provider.connected ?? false;

  const status = PAYMENT_STATUS[batch.status];
  const toFix = peopleToFix(batch);
  const problem = wholeProblem(batch);
  const missed = batch.instructions.filter(notReceived);
  const unpaid = missed.length;
  /* Some have their money, so what is left to pay from a bank is only the rest. */
  const partly = batch.status === "PARTIALLY_SETTLED" && batch.can.markPaid;
  const blocked = batch.can.approve && !batch.check.ok;
  const canSort =
    toFix.length > 0 ? canEdit : problem !== null && live && canApprove;
  const period = batch.period?.slice(0, 7) ?? null;

  /** Every action says its own outcome, and a refusal is said beside it. */
  async function run(action: () => Promise<unknown>, done?: () => void) {
    setBusy(true);
    setRefused(null);
    try {
      await action();
      done?.();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const download = () =>
    void run(async () => {
      const saved = await actions.downloadFile(batch.id);
      downloadCsv(saved.filename, saved.csv);
      setTaken(true);
      toast.push({ title: `${saved.filename} saved`, tone: "success" });
    });
  const show = (to: { show: (about: true) => void }) => () => {
    setRefused(null);
    to.show(true);
  };

  const mark = (variant: "accent" | "outline") => (
    <Button variant={variant} onClick={show(marking)}>
      Mark as paid
    </Button>
  );
  const file = (variant: "accent" | "outline") => (
    <Button variant={variant} loading={busy} onClick={download}>
      Download payment file
    </Button>
  );
  const primary =
    partly && taken && canApprove ? (
      mark("accent")
    ) : canSort ? (
      <Button variant="accent" onClick={show(sorting)}>
        {toFix.length === 0
          ? "Prepare it again"
          : toFix.length === 1
            ? "Sort out 1 payment"
            : `Sort out ${String(toFix.length)} payments`}
      </Button>
    ) : batch.can.approve && !blocked ? (
      canApprove ? (
        <Button variant="accent" onClick={show(approving)}>
          Approve payment
        </Button>
      ) : batch.status === "DRAFT" && canRun ? (
        /* The check is what moves it to an approver and tells them. */
        <Button
          variant="accent"
          loading={busy}
          onClick={() => void run(() => actions.check(batch.id))}
        >
          Send for approval
        </Button>
      ) : null
    ) : batch.can.submit ? (
      connected && canApprove ? (
        <Button variant="accent" onClick={show(releasing)}>
          Pay {people(batch.itemCount)}
        </Button>
      ) : (
        /* The one to press now is on the right, and it moves on once the file has
         been taken. */
        <>
          {taken ? (
            <>
              {file("outline")}
              {canApprove && mark("accent")}
            </>
          ) : (
            <>
              {canApprove && mark(canRun ? "outline" : "accent")}
              {canRun && file("accent")}
            </>
          )}
        </>
      )
    ) : null;

  const more: RowActionItem[] = [
    {
      label: partly ? "Mark the rest as paid" : "Mark as paid",
      onSelect: show(marking),
      available:
        canApprove && ((batch.can.submit && connected) || partly === true),
    },
    {
      label: partly
        ? `Payment file for ${people(unpaid)}`
        : "Download payment file",
      onSelect: download,
      available:
        batch.can.downloadFile && canRun && (!batch.can.submit || connected),
    },
    {
      label: "Check again",
      onSelect: () =>
        void run(() =>
          actions.check(batch.id).then((result) => {
            if (result.ok)
              toast.push({ title: "Everything adds up", tone: "success" });
          }),
        ),
      available: batch.can.check && canRun,
    },
    {
      label: "Open the payroll",
      href: `/payroll/runs/new?period=${period ?? ""}`,
      available: period !== null,
    },
    {
      label: "Payslips",
      href: `/payroll/payslips?run=${batch.payrollRunId ?? ""}`,
      available: batch.payrollRunId !== null,
    },
    "separator",
    {
      label: "Stop this payment",
      onSelect: show(stopping),
      available: batch.can.cancel && canApprove,
    },
  ];

  /* A pop-up says its own refusal. */
  const asking = approving.open || releasing.open || stopping.open;
  const next = nextLine({
    batch,
    canApprove,
    canSort,
    blocked,
    unpaid,
    problem,
    taken: taken && (partly === true || (batch.can.submit && !connected)),
  });
  const agree =
    batch.expectedTotalKobo === batch.computedTotalKobo &&
    batch.computedTotalKobo === batch.check.instructionTotalKobo;

  return (
    <LedgerPage>
      <PageHeader
        breadcrumb={BREADCRUMB}
        title={paymentTitle(batch)}
        meta={
          sourceNote(live) && (
            <Badge tone="warning" size="sm" dot>
              {sourceNote(live)}
            </Badge>
          )
        }
        figure={
          <Money
            amount={naira(batch.computedTotalKobo)}
            decimals
            quietKobo
            size="figure"
          />
        }
        subline={
          <>
            <StatusLine tone={blocked ? "waiting" : status.tone} strong>
              {blocked ? "Cannot be paid yet" : status.label}
            </StatusLine>
            <span>{whoLine(batch)}</span>
          </>
        }
        action={
          <>
            <RowActions label="More for this payment" items={more} />
            {primary}
          </>
        }
      />
      <PageBody className="flex flex-col gap-8">
        {((refused && !asking) || next) && (
          <div className="-my-3 flex flex-col gap-1.5">
            {refused && !asking && (
              <p
                role="alert"
                className="text-body-sm font-medium text-ink sm:text-right"
              >
                {refused}
              </p>
            )}
            {next && <p className="text-body-sm text-body">{next}</p>}
          </div>
        )}

        <LedgerColumns
          rail={
            <StepRail
              title="Where this is"
              steps={paymentSteps(batch, timeZone)}
            />
          }
        >
          <div className="flex flex-col gap-10 [&>section:first-child]:-mt-1.5">
            {(batch.can.approve || batch.can.submit) && (
              <SharedAccounts batch={batch} />
            )}
            <PaymentPeople batch={batch} />
            <LedgerSection title="Details">
              <DescriptionList
                layout="rows"
                className="border-t border-line pt-2"
                items={[
                  {
                    term: "Paid from",
                    value: (
                      <>
                        {batch.sourceBankName}{" "}
                        <span className="tabular">
                          {batch.sourceAccountMasked}
                        </span>
                        {(batch.can.approve || batch.can.submit) && (
                          <TextLink
                            href="/settings/bank-accounts"
                            className="ml-2"
                          >
                            Change
                          </TextLink>
                        )}
                      </>
                    ),
                  },
                  ...(batch.payDate
                    ? [{ term: "Pay date", value: longDate(batch.payDate) }]
                    : []),
                  /* The three totals that have to be the same: this one, the
                     payroll's and the people's. Always shown, because "it adds
                     up" on its own is a claim. */
                  {
                    term: "The payroll comes to",
                    value: (
                      <Money amount={naira(batch.expectedTotalKobo)} decimals />
                    ),
                  },
                  {
                    term: `${people(batch.instructions.length)} add up to`,
                    value: (
                      <Money
                        amount={naira(batch.check.instructionTotalKobo)}
                        decimals
                      />
                    ),
                  },
                  ...(agree
                    ? []
                    : [
                        {
                          term: "This payment says",
                          value: (
                            <Money
                              amount={naira(batch.computedTotalKobo)}
                              decimals
                            />
                          ),
                        },
                      ]),
                  { term: "Reference", value: batch.reference },
                  ...(batch.providerRef
                    ? [
                        {
                          term: `${batch.providerName ?? "Bank"} reference`,
                          value: batch.providerRef,
                        },
                      ]
                    : []),
                ]}
              />
            </LedgerSection>
          </div>
        </LedgerColumns>
      </PageBody>

      {approving.about && (
        <ApprovePayment
          key={`approve-${String(approving.key)}`}
          open={approving.open}
          batch={batch}
          busy={busy}
          error={refused}
          onClose={approving.close}
          onConfirm={() =>
            void run(() => actions.approve(batch.id), approving.close)
          }
        />
      )}
      {releasing.about && (
        <ReleasePayment
          key={`release-${String(releasing.key)}`}
          open={releasing.open}
          batch={batch}
          busy={busy}
          error={refused}
          onClose={releasing.close}
          onConfirm={() =>
            void run(
              () =>
                stepUp.run(() => actions.release(batch.id), {
                  action: "PAYMENT_SUBMIT",
                  subjectId: batch.id,
                }),
              releasing.close,
            )
          }
        />
      )}
      {stopping.about && (
        <StopPayment
          key={`stop-${String(stopping.key)}`}
          open={stopping.open}
          busy={busy}
          error={refused}
          onClose={stopping.close}
          onStop={(reason) =>
            void run(() => actions.cancel(batch.id, reason), stopping.close)
          }
        />
      )}
      {marking.about && (
        <RecordPaidDialog
          key={`mark-${String(marking.key)}`}
          open={marking.open}
          batchId={batch.id}
          amountKobo={
            partly
              ? missed.reduce((sum, row) => sum + row.amountKobo, 0)
              : batch.computedTotalKobo
          }
          people={people(partly ? unpaid : batch.itemCount)}
          onClose={marking.close}
          onRecorded={(result) => {
            marking.close();
            onRecorded(result);
          }}
        />
      )}
      {sorting.about && (
        <SortOutPayment
          key={`sort-${String(sorting.key)}`}
          open={sorting.open}
          batch={batch}
          people={toFix}
          problem={problem}
          canStop={canApprove}
          canPrepare={canRun}
          onSend={(instructionIds) =>
            stepUp.run(() => actions.sendAgain(batch.id, instructionIds), {
              action: "PAYMENT_SUBMIT",
              subjectId: batch.id,
            })
          }
          onClose={sorting.close}
        />
      )}
      {stepUp.dialog}
    </LedgerPage>
  );
}

/**
 * The one thing worth saying about where this payment is, or nothing.
 *
 * Never an explanation of the page: only what somebody has to do elsewhere, or
 * must not do.
 */
function nextLine({
  batch,
  canApprove,
  canSort,
  blocked,
  unpaid,
  problem,
  taken,
}: {
  batch: ApiBatchDetail;
  canApprove: boolean;
  canSort: boolean;
  blocked: boolean;
  unpaid: number;
  problem: string | null;
  taken: boolean;
}): string | null {
  if (batch.status === "CANCELLED") return batch.failureReason;
  if (taken) return "Upload the file at your bank, then mark it as paid.";
  if (batch.status === "SUBMITTED" && unpaid < batch.instructions.length)
    return "Do not pay these people again until the bank has answered.";
  if (problem) return problem;
  if ((blocked || unpaid > 0) && !canSort)
    return "Somebody who can change staff records has to correct their bank details.";
  if (batch.status === "FAILED") return batch.failureReason;
  if (batch.can.approve && !canApprove && batch.status !== "DRAFT")
    return "Somebody who approves payroll has to sign this off.";
  return null;
}

/**
 * Two people paid into one account. Named rather than refused, because it is
 * occasionally right, and said before the money goes rather than after.
 */
function SharedAccounts({ batch }: { batch: ApiBatchDetail }) {
  const [all, setAll] = useState(false);
  const found: PaymentDiscrepancy[] = batch.check.discrepancies.filter(
    (item) => item.severity === "WARNING",
  );
  if (found.length === 0) return null;
  const rows = all ? found : found.slice(0, 1);
  return (
    <LedgerSection title="Worth a look first">
      <ul className="border-t border-line">
        {rows.map((item, i) => {
          const row = batch.instructions.find(
            (person) => person.id === item.instructionId,
          );
          return (
            <li
              key={`${item.code}-${item.instructionId ?? String(i)}`}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line py-3"
            >
              <span className="text-body-sm text-body">{item.message}</span>
              {row?.employeeId && (
                <TextLink
                  href={`/people/${row.employeeId}?tab=pay&field=bankAccount`}
                >
                  Open record
                </TextLink>
              )}
            </li>
          );
        })}
      </ul>
      {!all && found.length > 1 && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => setAll(true)}
        >
          Show all {found.length}
        </Button>
      )}
    </LedgerSection>
  );
}
