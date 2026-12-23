"use client";

import { useMemo, useState } from "react";
import {
  ApprovedScene,
  Button,
  ButtonLink,
  Callout,
  Disclosure,
  Field,
  FieldRow,
  Input,
  Modal,
  Money,
  SearchPicker,
  SentScene,
  SuccessDialog,
  Switch,
  formatMoney,
  type PickerOption,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { kobo, naira, type ApiLoanDetail } from "@/lib/api/loans";
import { groupAmount } from "@/lib/loans/amount-text";
import { addMonths, monthLabel, priceLoan } from "@/lib/loans/schedule";
import { useLoanActions, useLoanStartMonth } from "@/lib/store/loans";
import { useEmployeeSearch } from "@/lib/store/employees-api";
import { usePayPreview } from "@/lib/store/pay-components";
import { usePermissions } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import {
  loanAddedCopy,
  loanRequestedCopy,
  newMoneyKobo,
} from "./loan-moments-copy";
import { StartMonthSelect, useStartMonths } from "./start-months";

/**
 * One form for a staff loan, from either side.
 *
 * - **Somebody asking for their own** gives an amount, the months, when it
 *   starts and what it is for, and sends it for approval.
 * - **HR adding one for somebody** picks the person first. If they may approve
 *   loans too, adding it is the approval: they were always allowed to do both,
 *   one after the other, and the second step only asked the same person the same
 *   question. Their own loan still goes to somebody else, which the API insists
 *   on.
 *
 * ## The number they are deciding on
 *
 * Not the amount borrowed, which they typed, but what comes off each month and
 * what that leaves. The take-home is the person's own, from the API's payslip
 * preview; a repayment comes off after tax, so take-home falls by exactly its
 * own amount. When there is no pay figure the line is left out: a guess here is
 * a number somebody borrows against.
 */

/* ------------------------------------------------------------------ parsing */

/** `"₦500,000.50"`, `"500000"` and `"500,000"` all mean the same thing. */
function parseNaira(text: string): number | null {
  const cleaned = text.replace(/[^0-9.]/g, "");
  if (cleaned === "" || cleaned === ".") return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

function parseWhole(text: string): number | null {
  const value = Number(text.replace(/[^0-9]/g, ""));
  return Number.isInteger(value) && value > 0 ? value : null;
}

/**
 * The shortest term that brings the instalment inside a third of take-home.
 *
 * A third is a judgement, not a statute: it is roughly where a deduction stops
 * being an inconvenience and starts being the reason somebody borrows again next
 * month. Used only to make the suggestion button say a real number.
 */
function comfortableTerm(
  principalKobo: number,
  carriedKobo: number,
  interestRate: number,
  netKobo: number,
  from: number,
  startPeriod: string,
): number | null {
  const ceiling = Math.round(netKobo / 3);
  if (ceiling <= 0) return null;
  for (let term = from + 1; term <= 60; term += 1) {
    const priced = priceLoan({
      principalKobo,
      carriedKobo,
      termMonths: term,
      interestRate,
      startPeriod,
    });
    if (priced && priced.instalmentKobo <= ceiling) return term;
  }
  return null;
}

/* ----------------------------------------------------------------- the form */

/** What was just saved. While it is set the form has done its job. */
type Done = { loan: ApiLoanDetail; added: boolean; startPeriod: string };

/** Mounted when opened, so every field starts empty. */
export function ApplyLoanModal({
  onClose,
  onApplied,
  forEmployeeId,
  canApplyForOthers = false,
}: {
  onClose: () => void;
  onApplied?: (loan: ApiLoanDetail) => void;
  /** Fixes the person. Used by `MyLoans`, where the answer is never in doubt. */
  forEmployeeId?: string | null;
  canApplyForOthers?: boolean;
}) {
  const { employeeId: selfId } = useSession();
  const { can } = usePermissions();
  const { apply, approve } = useLoanActions();
  const first = useLoanStartMonth();
  const people = useEmployeeSearch();

  const [person, setPerson] = useState<PickerOption | null>(null);
  const [amount, setAmount] = useState("");
  const [term, setTerm] = useState("6");
  const [byMonthly, setByMonthly] = useState(false);
  const [monthlyText, setMonthlyText] = useState("");
  const [startsIn, setStartsIn] = useState("0");
  const [reason, setReason] = useState("");
  const [repaidText, setRepaidText] = useState("");
  const [charging, setCharging] = useState(false);
  const [rate, setRate] = useState("5");
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const applicantId = canApplyForOthers
    ? (person?.value ?? null)
    : (forEmployeeId ?? selfId ?? null);
  const own =
    !canApplyForOthers || (applicantId !== null && applicantId === selfId);
  /* Adding it is the approval, for somebody who may do both. */
  const approves = !own && can("APPROVE_LOANS");

  const pay = usePayPreview(applicantId);
  const netKobo = pay.data?.payslip.netKobo ?? null;

  const principal = parseNaira(amount);
  /* Repaid before it was entered here. The loan keeps its original amount; only
     what is left is scheduled. */
  const alreadyRepaid = parseNaira(repaidText) ?? 0;
  const owedKobo =
    principal !== null && alreadyRepaid < principal
      ? kobo(principal) - kobo(alreadyRepaid)
      : null;
  const interestRate =
    charging && !byMonthly ? (parseNaira(rate) ?? 0) / 100 : 0;
  const monthly = byMonthly ? parseNaira(monthlyText) : null;
  const monthlyKobo = monthly !== null ? kobo(monthly) : null;
  const startPeriod = addMonths(first, Number(startsIn));
  const startMonths = useStartMonths({
    first,
    employeeId: applicantId,
    scope: canApplyForOthers ? "all" : "mine",
  });
  /* One person, one loan: what they still owe goes into this one, so the figure
     shown is the whole of what will come off. */
  const carriedKobo = startMonths.owedKobo;
  const totalKobo = owedKobo !== null ? owedKobo + carriedKobo : null;
  const months = byMonthly
    ? monthlyKobo !== null && totalKobo !== null
      ? Math.max(1, Math.ceil(totalKobo / monthlyKobo))
      : null
    : parseWhole(term);

  const priced = useMemo(
    () =>
      totalKobo !== null && months !== null
        ? priceLoan({
            principalKobo: totalKobo,
            carriedKobo,
            termMonths: months,
            interestRate,
            startPeriod,
            ...(monthlyKobo !== null
              ? { fixedInstalmentKobo: monthlyKobo }
              : {}),
          })
        : null,
    [totalKobo, carriedKobo, months, interestRate, startPeriod, monthlyKobo],
  );

  const ready = priced !== null && applicantId !== null;

  async function submit() {
    if (!priced || !months || principal === null) return;
    setSubmitting(true);
    setFailure(null);
    try {
      const asked = await apply({
        /* Always named when it was chosen here: a login with no employee record
           of its own has nobody for the API to fall back to. */
        ...(canApplyForOthers && applicantId
          ? { employeeId: applicantId }
          : {}),
        principalKobo: kobo(principal),
        ...(alreadyRepaid > 0
          ? { alreadyRepaidKobo: kobo(alreadyRepaid) }
          : {}),
        ...(monthlyKobo !== null ? { monthlyKobo } : { termMonths: months }),
        ...(interestRate > 0 ? { interestRate } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
        startPeriod,
      });
      /* If only the approval fails the loan is saved and waiting, so what is
         shown is a request that was sent, which is what is true. */
      const loan = approves
        ? await approve(asked.id).catch(() => asked)
        : asked;
      setDone({ loan, added: loan.status !== "PENDING", startPeriod });
      onApplied?.(loan);
    } catch (error) {
      setFailure(
        error instanceof ApiError
          ? error
          : new ApiError(0, "unknown", "Something went wrong. Try again."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    const copy = done.added
      ? loanAddedCopy(done.loan, done.startPeriod)
      : loanRequestedCopy({
          loan: done.loan,
          own,
          startPeriod: done.startPeriod,
          forName: own ? null : done.loan.employeeName,
        });
    return (
      <SuccessDialog
        open
        onClose={onClose}
        scene={done.added ? <ApprovedScene /> : <SentScene />}
        title={copy.title}
        figure={
          <Money amount={naira(newMoneyKobo(done.loan))} decimals size="hero" />
        }
        line={copy.line}
        actions={
          <>
            <Button variant="accent" onClick={onClose}>
              Done
            </Button>
            <ButtonLink variant="ghost" href={`/payroll/loans/${done.loan.id}`}>
              See the loan
            </ButtonLink>
          </>
        }
      />
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={canApplyForOthers ? "Add a loan" : "Ask for a loan"}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void submit()}
            disabled={!ready}
            loading={submitting}
          >
            {approves ? "Add loan" : "Send for approval"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {failure && (
          <Callout tone="danger" title="That did not go through">
            {failure.message}
          </Callout>
        )}

        {canApplyForOthers && (
          <Field label="Who is it for?" required>
            <SearchPicker
              selected={person}
              onSelect={setPerson}
              onQueryChange={people.search}
              options={people.options}
              pending={people.pending}
              failed={people.failed}
              onRetry={people.retry}
              more={people.more}
              placeholder="Search for somebody"
              aria-label="Who is it for?"
            />
          </Field>
        )}

        <div className="flex flex-col gap-1.5">
          <FieldRow phone="pair">
            <Field
              label="Amount"
              required
              error={failure?.messageFor("principalKobo")}
            >
              <Input
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                onBlur={() => setAmount(groupAmount)}
                inputMode="decimal"
                autoComplete="off"
                placeholder="500,000"
              />
            </Field>
            {byMonthly ? (
              <Field
                label="Each month"
                required
                error={failure?.messageFor("monthlyKobo")}
              >
                <Input
                  value={monthlyText}
                  onChange={(event) => setMonthlyText(event.target.value)}
                  onBlur={() => setMonthlyText(groupAmount)}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="50,000"
                />
              </Field>
            ) : (
              <Field
                label="Months"
                required
                error={failure?.messageFor("termMonths")}
              >
                <Input
                  value={term}
                  onChange={(event) => setTerm(event.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                />
              </Field>
            )}
          </FieldRow>
          <button
            type="button"
            onClick={() => setByMonthly((was) => !was)}
            className="inline-flex min-h-11 items-center self-end text-meta font-medium text-accent-text underline-offset-2 hover:underline sm:min-h-0"
          >
            {byMonthly
              ? "Set the number of months instead"
              : "Set the monthly amount instead"}
          </button>
        </div>

        <Field
          label="First deduction"
          error={failure?.messageFor("startPeriod")}
        >
          <StartMonthSelect
            value={startsIn}
            onChange={setStartsIn}
            months={startMonths}
          />
        </Field>

        <Field
          label="What is it for?"
          optional
          error={failure?.messageFor("reason")}
        >
          <Input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="School fees"
          />
        </Field>

        {/* HR's alone: nobody asking for their own loan sets its interest. */}
        {canApplyForOthers && (
          <Disclosure
            title="Already part repaid, or charging interest"
            dense
            keepMounted
          >
            <div className="flex flex-col gap-4 pt-1">
              <Field
                label="Already repaid"
                error={failure?.messageFor("alreadyRepaidKobo")}
              >
                <Input
                  value={repaidText}
                  onChange={(event) => setRepaidText(event.target.value)}
                  onBlur={() => setRepaidText(groupAmount)}
                  inputMode="decimal"
                  placeholder="0"
                />
              </Field>
              {!byMonthly && (
                <Switch
                  label="Charge interest"
                  checked={charging}
                  onChange={(event) => setCharging(event.target.checked)}
                />
              )}
              {charging && !byMonthly && (
                <Field
                  label="Percent a year"
                  error={failure?.messageFor("interestRate")}
                >
                  <Input
                    value={rate}
                    onChange={(event) => setRate(event.target.value)}
                    inputMode="decimal"
                  />
                </Field>
              )}
            </div>
          </Disclosure>
        )}

        {priced && months !== null && (
          <WhatItCosts
            priced={priced}
            months={months}
            netKobo={netKobo}
            interestRate={interestRate}
            partRepaid={alreadyRepaid > 0}
            carriedKobo={carriedKobo}
            own={own}
            first={first}
            onSpread={(longer) => {
              setByMonthly(false);
              setTerm(String(longer));
            }}
          />
        )}
      </div>
    </Modal>
  );
}

const money = (amountKobo: number) =>
  formatMoney(naira(amountKobo), "NGN", { decimals: true });

/** What comes off each month, until when, and what it leaves. */
function WhatItCosts({
  priced,
  months,
  netKobo,
  interestRate,
  partRepaid,
  carriedKobo,
  own,
  first,
  onSpread,
}: {
  priced: NonNullable<ReturnType<typeof priceLoan>>;
  months: number;
  netKobo: number | null;
  interestRate: number;
  partRepaid: boolean;
  /** Still owed on the loan they already have, and part of this one's figures. */
  carriedKobo: number;
  own: boolean;
  /** The next payroll a loan can come off. */
  first: string;
  onSpread: (months: number) => void;
}) {
  const firstMonth = priced.lines[0]?.dueDate;
  const lastMonth = priced.lines[priced.lines.length - 1]?.dueDate;
  const net = netKobo !== null && netKobo > 0 ? netKobo : null;
  const left = net !== null ? net - priced.instalmentKobo : null;
  const heavy = net !== null && priced.instalmentKobo > net / 3;
  const longer =
    heavy && net !== null && firstMonth
      ? comfortableTerm(
          priced.principalKobo,
          carriedKobo,
          interestRate,
          net,
          months,
          firstMonth,
        )
      : null;

  return (
    <section
      aria-label="What it costs"
      aria-live="polite"
      className="rounded-lg bg-well-peri-soft px-4 py-3.5"
    >
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span>
          <Money amount={naira(priced.instalmentKobo)} decimals size="lg" />{" "}
          <span className="text-body-sm text-body">a month</span>
        </span>
        {firstMonth && lastMonth && (
          <span className="text-body-sm text-body">
            {months === 1
              ? monthLabel(firstMonth)
              : `${monthLabel(firstMonth)} to ${monthLabel(lastMonth)}`}
          </span>
        )}
      </p>
      {carriedKobo > 0 && (
        <p className="mt-1 text-body-sm text-body">
          Includes {money(carriedKobo)} {own ? "you" : "they"} still owe
          {firstMonth && firstMonth > first
            ? `. Nothing comes off before ${monthLabel(firstMonth)}`
            : ""}
        </p>
      )}
      {left !== null && left > 0 && (
        <p className="mt-1 text-body-sm text-body">
          Take-home {money(net!)} becomes {money(left)}
        </p>
      )}
      {priced.interestKobo > 0 && (
        <p className="mt-1 text-body-sm text-body">
          {money(priced.interestKobo)} interest, {money(priced.totalKobo)} in
          all
        </p>
      )}
      {partRepaid && (
        <p className="mt-1 text-body-sm text-body">
          {money(priced.principalKobo - carriedKobo)} left to repay
        </p>
      )}
      {heavy && (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 text-body-sm font-medium text-ink">
          {left !== null && left <= 0
            ? `More than the whole take-home of ${money(net!)}`
            : "More than a third of take-home"}
          {longer !== null && (
            <button
              type="button"
              onClick={() => onSpread(longer)}
              className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-2 sm:min-h-0"
            >
              Spread over {longer} months
            </button>
          )}
        </p>
      )}
    </section>
  );
}
