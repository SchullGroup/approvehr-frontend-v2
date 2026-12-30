"use client";

import { paysFromWallet } from "@/lib/pay/wallet-payout";
import { useState } from "react";
import {
  ArrowDownToLine,
  Banknote,
  Check,
  CheckCircle2,
  Landmark,
} from "lucide-react";
import {
  Badge,
  Button,
  ButtonLink,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Spinner,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { formatKobo, paidPeopleLabel, runHref } from "@/lib/api/payroll";
import type { PayrollRunDetail } from "@/lib/api/payroll";
import { availableFigure } from "@/lib/api/payments";
import type { PaymentDiscrepancy } from "@/lib/api/payments";
import { useCan } from "@/lib/permissions";
import { useStepUp } from "@/components/portal/step-up";
import { usePaymentActions, usePaymentsSummary } from "@/lib/store/payments";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import {
  RecordPaidDialog,
  type RecordedPayment,
} from "@/components/payroll/record-paid-dialog";
import { DEMO_NO_BATCH_REASON } from "@/lib/store/payroll";
import { cn } from "@/lib/cn";
import { downloadCsv } from "@/lib/csv";
import { useBankSchedule } from "./bank-schedule";

/**
 * Where the product actually stands on moving money, said before the click.
 *
 * `NO_PROVIDER_REASON` in `store/payments.ts` is the refusal *after* somebody
 * presses Pay, and it is the API's own sentence. This is the same fact stated
 * in advance, which is a different job: a refusal explains what just happened,
 * and this stops somebody expecting the wrong thing. Both are one copy each,
 * for the same reason — a consequence written twice drifts, and one of the two
 * ends up sounding like a temporary fault rather than how the product works.
 */
export const WALLET_PAYOUT_STATE =
  "Paying from the wallet needs a payment provider connected to this account. " +
  "Until one is, use the bank file.";

/**
 * Paying the people on a payroll that has just been approved.
 *
 * ## Why this is here and not on a payments screen
 *
 * It used to be somewhere else, and that is what made payments feel like a
 * second product. A run reached APPROVED and then somebody had to find
 * `/payroll/payments`, know that a "batch" was a thing, build one, check it,
 * approve it and only then download a file. Six steps, five of which are
 * bookkeeping, between deciding to pay people and paying them.
 *
 * The money is the point of the payroll. So approval builds the batch (see
 * `payroll/service.ts#approve`) and this panel offers the only two things
 * anybody actually wants next:
 *
 * - **Pay them from the wallet**, or
 * - **Download the bank file** and send it to the bank yourself.
 *
 * Both are one press. The batch gate runs inside whichever one is pressed,
 * because it is a machine check — does the batch total match the run, do two
 * people share an account number — and not a decision anybody makes. What it
 * finds is shown; what it does not find needs no ceremony.
 *
 * ## Approving is not paying, and this panel is why that stays true
 *
 * Approval is already the one-way door: loans settled, claims settled, figures
 * frozen. Putting "and the money leaves" on the same click would make the door
 * one nobody could stand at and think. Money moves when somebody presses the
 * button that names the amount and the headcount, which is the button below.
 */
export function PayPanel({
  run,
  problem,
  onChanged,
  onRecorded,
}: {
  run: PayrollRunDetail;
  /**
   * Why approving produced no payment, in the API's own words.
   *
   * Taken as a prop rather than guessed at from `run.batch === null`, because
   * those are different facts: null says there is none, and this says what
   * stopped it. It is also why there is one card here and not a card plus a
   * callout — the first version rendered both, and they disagreed: the callout
   * said the API was needed and the card said no bank account was on file.
   * Two explanations for one absence, and offline only one of them was true.
   */
  problem?: string | null;
  /** Re-read the run, so the batch's new state is the one on screen. */
  onChanged: () => void;
  /** The bank paid it. The page says so, because this card goes away. */
  onRecorded: (recorded: RecordedPayment) => void;
}) {
  const actions = usePaymentActions();
  /* A company can ask for a code each time money leaves. */
  const stepUp = useStepUp();
  const { push } = useToast();
  /** How many the bank turned down, from the payment made on this visit. */
  const [turnedDown, setTurnedDown] = useState(0);
  /* A company that pays from its own bank account is offered the bank file and
     nothing else: no wallet button, no explanation of a wallet it does not use. */
  const { settings: paySettings } = usePayrollSettings();
  /* The wallet only where a payout can actually run: with no provider or
     funding account the Pay button did nothing (U30). */
  const walletPayout = paysFromWallet(paySettings.payout.wallet, run);
  /* Saying that money left the company is a finance act, so it is the approver's
     permission and not the preparer's: the same gate the API puts on
     `mark-paid`, and the same one `release-panel.tsx` reads as `canApprove`. */
  const canRecord = useCan("APPROVE_PAYROLL");
  /* The bank file holds every account number, so the API gives it only to whoever
     runs payroll. An approver used to be shown the button and refused. */
  const canTakeFile = useCan("RUN_PAYROLL");

  const [busy, setBusy] = useState<"pay" | "file" | "record" | null>(null);
  const [recording, setRecording] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [problems, setProblems] = useState<readonly PaymentDiscrepancy[]>([]);
  /** The bank file or the schedule was downloaded on this visit. */
  const [taken, setTaken] = useState(false);
  const schedule = useBankSchedule(run);

  const batch = run.batch;

  /**
   * Get the batch to a state a payment can leave from, and say what stopped it.
   *
   * Returns false rather than throwing, because both callers want to stop
   * quietly and leave the reason on screen. Every refusal here is the API's own
   * sentence — a batch that does not add up is the one thing on this screen
   * nobody should read a local paraphrase of.
   */
  async function ready(id: string): Promise<boolean> {
    setRefused(null);
    setProblems([]);

    const gate = await actions.check(id);
    if (!gate.ok) {
      const blockers = gate.discrepancies.filter(
        (d) => d.severity === "BLOCKER",
      );
      setProblems(blockers.length > 0 ? blockers : gate.discrepancies);
      setRefused(
        "This payment does not add up against the payroll it came from, so " +
          "nothing was sent and no file was produced.",
      );
      return false;
    }

    /* Approved here rather than on its own screen. The batch carries no
       decision the run did not already carry — same figures, same people, same
       permission (`APPROVE_PAYROLL` gates both) — so asking somebody to approve
       it a second time is a click that can only ever be yes. An already
       approved batch is left alone; walking one backwards would discard a
       decision somebody signed. */
    if (batch?.status === "DRAFT" || batch?.status === "AWAITING_APPROVAL") {
      await actions.approve(id);
    }
    return true;
  }

  async function pay() {
    if (!batch) return;
    setBusy("pay");
    try {
      if (!(await ready(batch.id))) return;
      const sent = await stepUp.run(() => actions.release(batch.id), {
        action: "PAYMENT_SUBMIT",
        subjectId: batch.id,
      });
      setTurnedDown(sent.rejected);
      if (sent.rejected === 0)
        push({
          tone: "success",
          title: `${formatKobo(run.netKobo)} sent`,
        });
    } catch (error) {
      setRefused(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Nothing was sent.",
      );
    } finally {
      setBusy(null);
      onChanged();
    }
  }

  async function file() {
    if (!batch) return;
    setBusy("file");
    try {
      if (!(await ready(batch.id))) return;
      const download = await actions.downloadFile(batch.id);
      downloadCsv(download.filename, download.csv);
      /* The row ticks, which is the answer. */
      setTaken(true);
    } catch (error) {
      setRefused(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. No file was produced.",
      );
    } finally {
      setBusy(null);
      /* Either way. Both paths run the gate, which can move the batch from
         DRAFT to AWAITING_APPROVAL and then to APPROVED — so the status this
         panel is rendering from is stale by the time either finishes, whether
         or not the file was produced. */
      onChanged();
    }
  }

  /**
   * Open the "your bank paid this" form, with the batch in a state the API will
   * take it in.
   *
   * `mark-paid` accepts an approved batch and nothing else, and this panel only
   * approves one when somebody presses Download (or Pay). A company that took
   * its file from the bank payment schedule card below never pressed either, so
   * its batch is still waiting for approval and the form would open on a
   * refusal. The approval here is the same one `file()` makes and for the same
   * reason: it carries no decision the run did not already carry, and the person
   * who may record a payment is the person who may approve its batch.
   */
  async function startRecording() {
    if (!batch) return;
    if (batch.status === "APPROVED") {
      setRecording(true);
      return;
    }
    setBusy("record");
    try {
      if (await ready(batch.id)) setRecording(true);
    } catch (error) {
      setRefused(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Nothing was recorded.",
      );
    } finally {
      setBusy(null);
    }
  }

  const downloadButton = (variant: "accent" | "secondary" | "ghost") => (
    <Button
      variant={variant}
      loading={busy === "file"}
      disabled={busy !== null}
      onClick={() => void file()}
    >
      {busy !== "file" && (
        <ArrowDownToLine aria-hidden="true" className="size-4" />
      )}
      Download bank file
    </Button>
  );
  const paidButton = (variant: "accent" | "secondary" | "ghost") => (
    <Button
      variant={variant}
      loading={busy === "record"}
      disabled={busy !== null}
      onClick={() => void startRecording()}
    >
      {busy !== "record" && (
        <CheckCircle2 aria-hidden="true" className="size-4" />
      )}
      Mark as paid
    </Button>
  );

  /* A run approved before this existed, or one whose batch could not be built —
     a company with no bank account on file is the ordinary cause. Offering to
     build one is the whole fix, and it is the same call approval makes. */
  if (!batch) {
    return (
      <NoPaymentYet
        run={run}
        problem={problem ?? null}
        walletPayout={walletPayout}
        onChanged={onChanged}
      />
    );
  }

  const settled = batch.status === "SETTLED" || batch.status === "SUBMITTED";
  const cancelled = batch.status === "CANCELLED";
  /* COMPLETED is what recording a bank payment leaves behind. Kept apart from
     `settled` above, which is the provider path — the two arrive at the same
     place and got there differently, and the sentence a reader needs is
     different for each. */
  const recorded = batch.status === "COMPLETED";
  /* Paying everybody again is not the way out of this one: some have their money.
     The payment's own page names who was missed and sends only them. */
  const missed =
    batch.status === "FAILED"
      ? "Nobody was paid."
      : batch.status === "PARTIALLY_SETTLED"
        ? "Some people were not paid."
        : batch.status === "SUBMITTED" && turnedDown > 0
          ? `The bank turned down ${turnedDown === 1 ? "1 person" : `${String(turnedDown)} people`}. The rest are on their way.`
          : null;

  return (
    <Card>
      <CardHeader
        title={`Pay ${paidPeopleLabel(run)}`}
        action={<Badge tone="neutral">{batch.reference}</Badge>}
      />
      <CardBody className="flex flex-col gap-4">
        {cancelled ? (
          <Callout tone="warning" title="This payment was cancelled">
            Prepare a new payment if these people still need paying.
          </Callout>
        ) : missed ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-body-sm text-body">{missed}</p>
            <ButtonLink variant="accent" href={`/payroll/payments/${batch.id}`}>
              Sort it out
            </ButtonLink>
          </div>
        ) : recorded ? (
          <p className="text-body-sm text-body">
            Recorded as paid by your bank: {formatKobo(run.netKobo)} to{" "}
            {paidPeopleLabel(run)}, against{" "}
            <span className="font-medium text-ink">{batch.reference}</span>.
          </p>
        ) : settled ? (
          <p className="text-body-sm text-body">
            {formatKobo(run.netKobo)} to {paidPeopleLabel(run)}, sent as{" "}
            <span className="font-medium text-ink">{batch.reference}</span>.
          </p>
        ) : (
          <>
            {refused && (
              <Callout tone="danger" title="Nothing was sent">
                <p>{refused}</p>
                {problems.length > 0 && (
                  <ul className="mt-2 flex flex-col gap-1">
                    {problems.map((problem, at) => (
                      <li key={`${problem.code}-${String(at)}`}>
                        {problem.message}
                      </li>
                    ))}
                  </ul>
                )}
              </Callout>
            )}

            {walletPayout ? (
              <>
                <div>
                  <Button
                    variant="accent"
                    loading={busy === "pay"}
                    disabled={busy !== null}
                    onClick={() => void pay()}
                  >
                    {busy !== "pay" && (
                      <Banknote aria-hidden="true" className="size-4" />
                    )}
                    Pay {formatKobo(run.netKobo)} to {paidPeopleLabel(run)}
                  </Button>
                </div>
                {/* Shown unless the API says a payout could actually run. An
                    older API does not send the field, and then the bank file is
                    still the path that is certain to work. */}
                {run.payoutAvailable !== true && (
                  <p className="text-meta text-muted">{WALLET_PAYOUT_STATE}</p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <p className="text-body-sm text-muted">Or pay by bank file</p>
                  <div className="flex flex-wrap gap-2">
                    {canTakeFile && downloadButton("ghost")}
                    {canRecord && paidButton("ghost")}
                  </div>
                </div>
              </>
            ) : (
              /* Two rows, in order. Nothing here can see the bank, so the file
                 is one act and saying it was paid is another. The accent moves
                 to the second row once the file has been taken. */
              <ol className="divide-y divide-line">
                <PayRow number={1} done={taken} title="Pay from your bank">
                  {canTakeFile ? (
                    <>
                      {schedule.available && (
                        <Button
                          variant="ghost"
                          loading={schedule.busy}
                          disabled={busy !== null || schedule.busy}
                          onClick={() => {
                            void schedule.download().then((done) => {
                              if (done) setTaken(true);
                            });
                          }}
                        >
                          Excel schedule
                        </Button>
                      )}
                      {downloadButton(taken ? "secondary" : "accent")}
                    </>
                  ) : (
                    <span className="text-body-sm text-muted">
                      {run.preparedByName ?? "Whoever runs payroll"} takes the
                      bank file.
                    </span>
                  )}
                </PayRow>
                <PayRow number={2} title="Mark it as paid">
                  {canRecord ? (
                    paidButton(taken || !canTakeFile ? "accent" : "secondary")
                  ) : (
                    <span className="text-body-sm text-muted">
                      {run.approvedByName ?? "Your payroll approver"} does this.
                    </span>
                  )}
                </PayRow>
              </ol>
            )}
          </>
        )}
      </CardBody>

      <RecordPaidDialog
        open={recording}
        batchId={batch.id}
        amountKobo={run.netKobo}
        people={paidPeopleLabel(run)}
        onClose={() => {
          setRecording(false);
        }}
        onRecorded={(result) => {
          setRecording(false);
          onRecorded(result);
          onChanged();
        }}
      />
      {stepUp.dialog}
    </Card>
  );
}

function PayRow({
  number,
  title,
  done = false,
  children,
}: {
  number: number;
  title: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
      <span
        aria-hidden="true"
        className={cn(
          "tabular flex size-7 shrink-0 items-center justify-center rounded-full text-meta font-semibold",
          done ? "bg-accent text-white" : "bg-sunken text-ink",
        )}
      >
        {done ? <Check className="size-3.5" /> : number}
      </span>
      <p className="min-w-0 flex-1 text-body-sm font-medium text-ink">
        {title}
      </p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </li>
  );
}

/**
 * An approved run with no payment behind it.
 *
 * Its own component rather than a branch of `PayPanel`, for one reason: the only
 * thing worth asking the API here is whether the company has an account to pay
 * from, and a hook cannot be called inside a branch. Kept apart, the request is
 * made by the screens that need it and not by every pay card on every run.
 *
 * ## Why the account is checked and not assumed
 *
 * `problem` is the API's sentence and lives in the wizard's state, so a later
 * visit to the same run has none. The old fallback therefore said "most often
 * because no bank account was on file", which is a guess. For a company that
 * pays by bank file it is also the whole path: with no payment there is no file
 * to download and nothing to record, so the run can never reach Paid. That is
 * worth saying plainly, but only when it is known, so it is said when the
 * payments summary reports no primary account and not otherwise. A company that
 * has one gets the generic sentence, and an unanswered request gets it too.
 */
function NoPaymentYet({
  run,
  problem,
  walletPayout,
  onChanged,
}: {
  run: PayrollRunDetail;
  problem: string | null;
  walletPayout: boolean;
  onChanged: () => void;
}) {
  const actions = usePaymentActions();
  const { summary } = usePaymentsSummary();
  /* Where an account is added. `MANAGE_SETTINGS` on the API, which is not what
     an approver holds, so a link they cannot use is replaced by who can. */
  const canManageSettings = useCan("MANAGE_SETTINGS");
  const [preparing, setPreparing] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const noAccount =
    !walletPayout && summary !== null && summary.primaryAccount === null;

  return (
    <Card>
      <CardHeader title="No payment prepared yet" />
      <CardBody className="flex flex-col gap-4">
        {/* The reason, and never a cause this cannot know.
            -----------------------------------------------------------
            `problem` is the API's own sentence and arrives with the
            approval — but it lives in the wizard's state, so a later load of
            the same run has none. The offline branch is derived rather than
            remembered for exactly that: on a reload the generic fallback
            would have claimed "no bank account was on file", which is false
            here and is the sort of confident wrong cause that sends somebody
            to fix a setting that was never the problem. */}
        <p className="text-body-sm text-body">
          {noAccount
            ? "No bank account is set up for salaries to be paid from. Add it " +
              "first, then prepare the payment."
            : (problem ??
              (actions.live
                ? "No payment was prepared, most often because no bank " +
                  "account was on file to pay it from at the time."
                : DEMO_NO_BATCH_REASON))}
        </p>
        {noAccount && !canManageSettings && (
          <p className="text-body-sm text-muted">
            Ask somebody who manages settings to add it.
          </p>
        )}
        {refused && <Callout tone="danger">{refused}</Callout>}
        {/* Offered only where it could work.
            -----------------------------------------------------------
            `createBatch` refuses outright with no API — it draws on a real
            bank account, and one assembled in browser storage is a payment
            instruction that can never reach a bank. A button whose only
            possible outcome is a refusal is a control that teaches somebody
            the product is broken, so offline there is no button and the
            sentence above is the whole answer. Adding an account works
            offline, so that link does not wait for the API. */}
        {((noAccount && canManageSettings) || actions.live) && (
          <div className="flex flex-wrap gap-2">
            {noAccount && canManageSettings && (
              <ButtonLink
                variant="accent"
                size="sm"
                href={`/settings/bank-accounts?from=${encodeURIComponent(
                  runHref(run, "approve"),
                )}`}
              >
                <Landmark aria-hidden="true" className="size-4" />
                Add a bank account
              </ButtonLink>
            )}
            {actions.live && (
              <Button
                variant={noAccount ? "secondary" : "accent"}
                size="sm"
                loading={preparing}
                onClick={() => {
                  setPreparing(true);
                  setRefused(null);
                  void actions
                    .createBatch(run.id)
                    .then(() => {
                      onChanged();
                    })
                    .catch((error: unknown) => {
                      setRefused(
                        error instanceof ApiError
                          ? error.message
                          : "The payment could not be prepared.",
                      );
                    })
                    .finally(() => {
                      setPreparing(false);
                    });
                }}
              >
                Prepare the payment
              </Button>
            )}
            {actions.live && !noAccount && (
              <ButtonLink
                variant="ghost"
                size="sm"
                href="/settings/bank-accounts"
              >
                Bank accounts
              </ButtonLink>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

/**
 * What the wallet holds, against what this payroll costs.
 *
 * ## It never blocks the approval
 *
 * Approving a payroll is a decision about the *figures* — are these the right
 * people and the right amounts. Funding is a decision about the *money*, and
 * they are made by different people on different days. A company that approves
 * on the 25th and funds on the 28th is doing something completely ordinary, and
 * a product that refused the approval would be telling them their payroll is
 * wrong when their bank balance is merely early.
 *
 * So this states the position and gets out of the way. The one thing it must do
 * is state it *before* the click rather than after, because "there was not
 * enough money" discovered at the provider is discovered after the run is
 * approved, the loans are settled and the figures are frozen.
 *
 * ## Absent, never zeroed
 *
 * `funds` is optional on the run, and absent for two reasons: the caller may not
 * see salaries, or there is no ledger at all (demo mode). Both render nothing.
 * A ₦0.00 wallet is a claim about a company's money and it would be false in
 * both cases.
 */
export function WalletStrip({ run }: { run: PayrollRunDetail }) {
  const funds = run.funds;
  if (!funds) return null;

  const { wallet } = funds;
  const short = !funds.enough;
  const promised = wallet.committedKobo > 0;

  return (
    <Card>
      <CardHeader
        title={
          short
            ? "The wallet does not cover this payroll yet"
            : "The wallet covers this payroll"
        }
      />
      <CardBody className="flex flex-col gap-4">
        {/* The sum, as a sum.
            ----------------------------------------------------------------
            This used to open on "Available now ₦-9,400,272.00": a negative
            amount of money available, which is the reader's job to decode. The
            API returns `availableKobo` negative on purpose, because "you are
            ₦X short" is a figure somebody can take to whoever funds the
            account. So the position is laid out as the arithmetic it is, from
            what the account holds to what would be left, and no line is ever a
            negative balance. `afterKobo` is the API's own answer, and it is
            exactly the last line: held, less promised, less this payroll. */}
        <dl className="flex flex-col gap-2.5">
          <WalletLine
            label="In the wallet"
            value={formatKobo(wallet.balanceKobo)}
          />
          {promised && (
            <WalletLine
              label="Already promised to payments that have not gone out"
              value={`\u2212${formatKobo(wallet.committedKobo)}`}
            />
          )}
          <WalletLine
            label="This payroll"
            value={`\u2212${formatKobo(funds.neededKobo)}`}
          />
          <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-line pt-3">
            <dt
              className={
                short
                  ? "text-body-sm font-semibold text-warning-text"
                  : "text-body-sm font-semibold text-accent-text"
              }
            >
              {short ? "Short by" : "Left after"}
            </dt>
            <dd
              className={
                short
                  ? "tabular text-h4 text-warning-text"
                  : "tabular text-h4 text-accent-text"
              }
            >
              {formatKobo(Math.abs(funds.afterKobo))}
            </dd>
          </div>
        </dl>

        {/* Said once, and only when it matters. Approving never waits for the
            money: a company that approves on the 25th and funds on the 28th is
            doing something ordinary, and this exists so nobody meets the figure
            for the first time on the far side of the one-way door. */}
        {short && (
          <p className="text-body-sm leading-relaxed text-body">
            Approve now and fund the wallet before you pay, or take the bank
            register to your bank instead.{" "}
            <ButtonLink
              href="/payroll/payments"
              variant="ghost"
              size="sm"
              className="h-auto p-0 font-medium text-accent-text underline underline-offset-2 max-sm:min-h-11"
            >
              Fund the wallet
            </ButtonLink>
          </p>
        )}
      </CardBody>
    </Card>
  );
}

function WalletLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="min-w-0 text-body-sm text-body">{label}</dt>
      <dd className="tabular shrink-0 text-body-sm text-ink">{value}</dd>
    </div>
  );
}

function Figure({
  label,
  kobo,
  tone,
}: {
  label: string;
  kobo: number;
  tone?: "danger" | "success";
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-meta text-muted">{label}</dt>
      <dd
        className={
          tone === "danger"
            ? "font-medium text-warning-text"
            : tone === "success"
              ? "font-medium text-accent-text"
              : "font-medium text-ink"
        }
      >
        {formatKobo(kobo)}
      </dd>
    </div>
  );
}

/** The wallet's four figures, for a screen that is about the wallet itself. */
export function WalletFigures({
  wallet,
  loading,
}: {
  wallet: {
    balanceKobo: number;
    committedKobo: number;
    availableKobo: number;
    fundedKobo: number;
  } | null;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 text-body-sm text-muted">
        <Spinner size="sm" />
        Reading the ledger
      </div>
    );
  }
  if (!wallet) return null;

  return (
    <dl className="grid gap-4 sm:grid-cols-3">
      <Figure
        label={availableFigure(wallet.availableKobo).label}
        kobo={availableFigure(wallet.availableKobo).kobo}
      />
      <Figure label="In the account" kobo={wallet.balanceKobo} />
      <Figure label="Already promised" kobo={wallet.committedKobo} />
    </dl>
  );
}
