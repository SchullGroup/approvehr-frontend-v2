"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ApprovalMark,
  Avatar,
  Button,
  Field,
  Input,
  Modal,
  Money,
  Picker,
  Skeleton,
  Working,
} from "@/components/ui";
import { AccountVerificationHint } from "@/components/payments/account-verification";
import { ApiError } from "@/lib/api/client";
import {
  naira,
  type ApiBatchDetail,
  type ApiBatchSentAgain,
} from "@/lib/api/payments";
import { NIGERIAN_BANKS } from "@/lib/reference/banks";
import { useEmployee, useEmployeeMutations } from "@/lib/store/employees-api";
import { usePaymentActions } from "@/lib/store/payments";
import { people as peopleOf } from "../format";
import { cash, type PersonToFix } from "./payment-copy";

const BANKS = NIGERIAN_BANKS.map((bank) => ({
  value: bank.label,
  label: bank.label,
}));

const said = (caught: unknown) =>
  caught instanceof ApiError ? caught.message : "That did not save. Try again.";

/**
 * Sorting out a payment that did not reach somebody.
 *
 * One person at a time: who, how much, what the bank said, and their bank
 * details ready to correct. Then the one thing that sends the money again, which
 * depends on how far the payment got:
 *
 * - **Nothing has gone out** (`can.cancel`): this one is stopped and a new one is
 *   prepared from the same payroll, which reads each person's details again.
 * - **Some of it has gone**: it cannot be stopped, so only the people who were
 *   turned down are sent again. Anybody the bank was actually asked to pay is
 *   left out (`canSendAgain`), because they may have the money already.
 */
export function SortOutPayment({
  open,
  batch,
  people: everybody,
  problem,
  canStop,
  canPrepare,
  onSend,
  onClose,
}: {
  open: boolean;
  batch: ApiBatchDetail;
  people: readonly PersonToFix[];
  /** Something wrong with the payment itself, in the check's own words. */
  problem: string | null;
  /** May stop a payment (`APPROVE_PAYROLL`). */
  canStop: boolean;
  /** May prepare one (`RUN_PAYROLL`). */
  canPrepare: boolean;
  /** Send these payments again. Throws with the reason when it was refused. */
  onSend: (instructionIds: string[]) => Promise<ApiBatchSentAgain>;
  onClose: () => void;
}) {
  /* As it was when this opened: sending reads the payment again, and the people who
     were just sent must not vanish from under the answer. */
  const [people] = useState(everybody);
  const [at, setAt] = useState(0);
  const [checked, setChecked] = useState<PersonToFix[]>([]);
  const person = people[at];
  const title =
    people.length === 0
      ? "Prepare it again"
      : people.length === 1
        ? "Sort out 1 payment"
        : `Sort out ${String(people.length)} payments`;

  if (person) {
    return (
      <PersonStep
        key={person.row.id}
        open={open}
        title={title}
        at={at}
        of={people.length}
        person={person}
        onClose={onClose}
        onSkip={() => setAt(at + 1)}
        onNext={() => {
          setChecked([...checked, person]);
          setAt(at + 1);
        }}
      />
    );
  }
  /* Part of it has gone, so it cannot be stopped and made again. */
  if (checked.length > 0 && !batch.can.cancel) {
    return (
      <SendAgainStep
        open={open}
        title={title}
        batch={batch}
        checked={checked}
        canSend={canStop}
        onSend={onSend}
        onClose={onClose}
      />
    );
  }
  return (
    <SendStep
      open={open}
      title={title}
      batch={batch}
      count={people.length}
      skipped={people.length - checked.length}
      problem={problem}
      canStop={canStop}
      canPrepare={canPrepare}
      onClose={onClose}
    />
  );
}

function PersonStep({
  open,
  title,
  at,
  of,
  person: { row, why },
  onClose,
  onSkip,
  onNext,
}: {
  open: boolean;
  title: string;
  at: number;
  of: number;
  person: PersonToFix;
  onClose: () => void;
  onSkip: () => void;
  onNext: () => void;
}) {
  const record = useEmployee(row.employeeId);
  const { update } = useEmployeeMutations();
  /* What was typed, or null while it still shows what is on record. */
  const [bankTyped, setBank] = useState<string | null>(null);
  const [accountTyped, setAccount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* Their record as it is now, which may have been put right since the payment
     was made. What the payment itself used stands in when it cannot be read. */
  const onRecord = {
    bank: record.employee?.bankName ?? row.bankName,
    account: record.employee?.bankAccount ?? row.accountNumber,
  };
  const bankName = bankTyped ?? onRecord.bank;
  const account = accountTyped ?? onRecord.account;
  const digits = account.replace(/[\s-]/g, "");
  const changed =
    bankName !== onRecord.bank ||
    digits !== onRecord.account.replace(/[\s-]/g, "");
  const ready = bankName !== "" && /^\d{10}$/.test(digits);
  /* A bank typed before there was a list stays choosable. */
  const banks =
    bankName && !BANKS.some((bank) => bank.value === bankName)
      ? [{ value: bankName, label: bankName }, ...BANKS]
      : BANKS;

  async function save() {
    if (!ready || busy) return;
    if (!changed) {
      onNext();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await update(row.employeeId, { bankName, bankAccount: digits });
      onNext();
    } catch (caught) {
      setError(said(caught));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      size="md"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onSkip}>
            Skip
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready || busy || record.loading}
            onClick={() => void save()}
          >
            {changed || !ready ? "Save and continue" : "These are right"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {of > 1 && (
          <div>
            <p className="sr-only">
              Person {at + 1} of {of}
            </p>
            <div aria-hidden="true" className="flex gap-1">
              {Array.from({ length: of }, (_, i) => (
                <span
                  key={i}
                  className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
                    i <= at ? "bg-accent" : "bg-line"
                  }`}
                />
              ))}
            </div>
          </div>
        )}
        <div className="motion-swap-in flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <Avatar
              name={row.payeeName}
              employeeId={row.employeeId}
              tone="accent"
            />
            <p className="min-w-0 flex-1 truncate text-body-md font-semibold text-ink">
              {row.payeeName}
            </p>
            <Money amount={naira(row.amountKobo)} decimals />
          </div>
          <p className="text-body-sm text-body">{why}</p>
          {record.loading ? (
            <Skeleton className="h-36 w-full" />
          ) : (
            <>
              <Field label="Bank">
                <Picker
                  value={bankName}
                  onChange={(value) => {
                    setBank(value);
                    setError(null);
                  }}
                  options={banks}
                  placeholder="Choose their bank"
                />
              </Field>
              <Field
                label="Account number"
                {...(digits.length > 0 && !/^\d+$/.test(digits)
                  ? { error: "Digits only." }
                  : {})}
              >
                <Input
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={12}
                  placeholder="10 digits"
                  value={account}
                  onChange={(event) => {
                    setAccount(event.target.value);
                    setError(null);
                  }}
                />
              </Field>
              <AccountVerificationHint
                bankName={bankName}
                accountNumber={digits}
              />
            </>
          )}
          {error && (
            <p role="alert" className="text-body-sm font-medium text-ink">
              {error}
            </p>
          )}
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/**
 * Sending the people who were turned down again, and nobody else.
 *
 * Money leaves here, so the button repeats the amount and the line above it names the
 * account it comes from. Somebody the bank was already asked to pay is never sent from
 * here: they may have been paid, and only a bank statement can say.
 */
function SendAgainStep({
  open,
  title,
  batch,
  checked,
  canSend,
  onSend,
  onClose,
}: {
  open: boolean;
  title: string;
  batch: ApiBatchDetail;
  /** The people whose bank details somebody has just looked at. */
  checked: readonly PersonToFix[];
  /** May release money (`APPROVE_PAYROLL`). */
  canSend: boolean;
  onSend: (instructionIds: string[]) => Promise<ApiBatchSentAgain>;
  onClose: () => void;
}) {
  /* Held as it was, for the reason `SortOutPayment` holds the people. */
  const [able] = useState(() =>
    checked.filter(({ row }) => batch.canSendAgain?.includes(row.id) ?? true),
  );
  const asked = checked.filter((person) => !able.includes(person));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<ApiBatchSentAgain | null>(null);
  const amount = cash(able.reduce((sum, { row }) => sum + row.amountKobo, 0));

  async function send() {
    setBusy(true);
    setError(null);
    try {
      setSent(await onSend(able.map(({ row }) => row.id)));
    } catch (caught) {
      setError(said(caught));
    } finally {
      setBusy(false);
    }
  }

  const mayHaveIt = asked.length > 0 && (
    <span className="mt-2 block first:mt-0">
      The bank may already have paid{" "}
      {asked.length === 1 ? asked[0]!.row.payeeName : peopleOf(asked.length)}.
      Check your bank statement. If the money did not leave, pay them from your
      bank, then mark this as paid.
    </span>
  );
  const ready = sent === null && able.length > 0 && canSend;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      size="md"
      footer={
        busy ? undefined : ready ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Not now
            </Button>
            <Button variant="accent" onClick={() => void send()}>
              Send {amount} again
            </Button>
          </>
        ) : (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        )
      }
    >
      {busy ? (
        <div className="flex min-h-56 flex-col items-center justify-center">
          <Working title="Sending the payment" size={104} />
        </div>
      ) : sent ? (
        <Said
          done={sent.refused === 0 && asked.length === 0}
          title={
            sent.refused === 0
              ? `Sent again to ${peopleOf(sent.accepted)}`
              : sent.accepted === 0
                ? "Turned down again"
                : `${String(sent.accepted)} sent, ${String(sent.refused)} turned down`
          }
          text={
            <>
              {sent.refused > 0
                ? "Why is written beside each name."
                : "They show as paid once the bank confirms it."}
              {mayHaveIt}
            </>
          }
        />
      ) : able.length === 0 ? (
        <Said title="Check your bank first" text={mayHaveIt} />
      ) : (
        <Said
          title="Bank details checked"
          text={
            <>
              {canSend
                ? `${amount} leaves ${batch.sourceBankName} ${batch.sourceAccountMasked} for ${peopleOf(able.length)}. This cannot be undone once the bank has taken it.`
                : "Ask somebody who approves payroll to send this again."}
              {mayHaveIt}
            </>
          }
          error={error}
        />
      )}
    </Modal>
  );
}

function SendStep({
  open,
  title,
  batch,
  count,
  skipped,
  problem,
  canStop,
  canPrepare,
  onClose,
}: {
  open: boolean;
  title: string;
  batch: ApiBatchDetail;
  count: number;
  /** Left as they were, so nothing here says their details were checked. */
  skipped: number;
  problem: string | null;
  canStop: boolean;
  canPrepare: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { cancel, createBatch } = usePaymentActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checked = count - skipped;
  const heading =
    skipped === 0
      ? "Bank details checked"
      : `${String(checked)} checked, ${String(skipped)} skipped`;

  /* Everybody was skipped, so there is nothing to send again yet. */
  if (count > 0 && checked === 0) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={title}
        size="md"
        footer={
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        }
      >
        <Said
          title="Nothing changed"
          text="They stay unpaid until their bank details are checked."
        />
      </Modal>
    );
  }

  const runId = batch.payrollRunId;
  const both = canStop && canPrepare && runId !== null;

  async function again() {
    if (!runId) return;
    setBusy(true);
    setError(null);
    try {
      await cancel(batch.id, "Prepared again with the bank details on record");
      const id = await createBatch(runId);
      router.push(`/payroll/payments/${id}`);
      onClose();
    } catch (caught) {
      setError(said(caught));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      size="md"
      footer={
        busy ? undefined : both ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Not now
            </Button>
            <Button variant="accent" onClick={() => void again()}>
              Prepare it again
            </Button>
          </>
        ) : (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        )
      }
    >
      {busy ? (
        <div className="flex min-h-56 flex-col items-center justify-center">
          <Working title="Preparing the payment" size={104} />
        </div>
      ) : (
        <Said
          title={count > 0 ? heading : "This has changed"}
          text={
            both ? (
              <>
                {problem && <span className="mb-2 block">{problem}</span>}
                This payment is stopped and a new one is made from the same
                payroll, with everybody&rsquo;s bank details as they are now.
              </>
            ) : canPrepare ? (
              "Ask somebody who approves payroll to stop this payment. Then prepare it again on the payroll."
            ) : (
              "Stop this payment, then ask whoever runs payroll to prepare it again."
            )
          }
          error={error}
        />
      )}
    </Modal>
  );
}

function Said({
  title,
  text,
  error,
  done = false,
}: {
  title: string;
  text: React.ReactNode;
  error?: string | null;
  /** It is finished, with nothing left over. */
  done?: boolean;
}) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center text-center">
      <ApprovalMark state={done ? "done" : "part"} size={104} />
      <p className="mt-6 text-h4 text-ink">{title}</p>
      <p className="mt-1.5 max-w-sm text-body-sm text-body">{text}</p>
      {error && (
        <p role="alert" className="mt-4 text-body-sm font-medium text-ink">
          {error}
        </p>
      )}
    </div>
  );
}
