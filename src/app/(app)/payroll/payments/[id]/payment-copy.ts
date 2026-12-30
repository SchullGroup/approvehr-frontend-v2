import {
  naira,
  paymentOutcome,
  type ApiBatchDetail,
  type ApiPaymentBatch,
  type ApiPaymentInstruction,
  type PaymentBatchStatus,
} from "@/lib/api/payments";
import { formatMoney, type LedgerStep, type StatusTone } from "@/components/ui";
import { dayIn, formatDay } from "@/lib/time";
import { monthLabel, people } from "../format";

export const cash = (kobo: number) =>
  formatMoney(naira(kobo), "NGN", { decimals: true });

/** "December 2026 payment", or its reference when it pays no month. */
export const paymentTitle = (
  batch: Pick<ApiPaymentBatch, "period" | "reference">,
): string =>
  batch.period
    ? `${monthLabel(batch.period)} payment`
    : `Payment ${batch.reference}`;

/**
 * One payment's state, in a few words.
 *
 * Nothing here says "Paid" over money that has not moved: approved is approved,
 * and sent is sent, until the bank or a named person says otherwise.
 */
export const PAYMENT_STATUS: Record<
  PaymentBatchStatus,
  { tone: StatusTone; label: string }
> = {
  DRAFT: { tone: "waiting", label: "Not approved yet" },
  AWAITING_APPROVAL: { tone: "waiting", label: "Waiting for approval" },
  APPROVED: { tone: "moving", label: "Approved, not paid" },
  SUBMITTED: { tone: "waiting", label: "Sent to the bank" },
  COMPLETED: { tone: "good", label: "Paid" },
  PARTIALLY_SETTLED: { tone: "waiting", label: "Partly paid" },
  FAILED: { tone: "waiting", label: "Not paid" },
  CANCELLED: { tone: "quiet", label: "Stopped" },
};

/** Tried and not received: refused by the bank, or sent back afterwards. */
export const notReceived = (
  row: Pick<ApiPaymentInstruction, "status">,
): boolean => row.status === "FAILED" || row.status === "REVERSED";

/** Bank details that would stop somebody being paid, by the check's own codes. */
const BANK_DETAIL_CODES = new Set([
  "missing_bank_name",
  "invalid_account_number",
]);

export type PersonToFix = {
  row: ApiPaymentInstruction;
  /** What the bank, or the check, found. */
  why: string;
};

/** What the bank said, or what was missing when the payment was made. */
function whyNot(row: ApiPaymentInstruction, code: string | undefined): string {
  const digits = row.accountNumber.replace(/\D/g, "").length;
  if (code === "missing_bank_name")
    return digits === 0
      ? "No bank details were on their record."
      : "No bank was on their record.";
  if (code === "invalid_account_number") {
    return digits === 0
      ? "No account number was on their record."
      : `Their account number has ${String(digits)} digits and needs ten.`;
  }
  return (
    row.failureReason ??
    (row.status === "REVERSED"
      ? "The bank sent the money back."
      : "The bank did not say why.")
  );
}

/** Everybody somebody has to look at, one at a time. */
export function peopleToFix(batch: ApiBatchDetail): PersonToFix[] {
  const found = new Map<string, string>();
  if (batch.can.approve) {
    for (const item of batch.check.discrepancies) {
      if (item.severity !== "BLOCKER" || !item.instructionId) continue;
      if (BANK_DETAIL_CODES.has(item.code) && !found.has(item.instructionId))
        found.set(item.instructionId, item.code);
    }
  }
  return batch.instructions
    .filter((row) => found.has(row.id) || notReceived(row))
    .map((row) => ({ row, why: whyNot(row, found.get(row.id)) }));
}

export type PeopleGroup = {
  key: "unpaid" | "waiting" | "paid";
  label: string;
  rows: ApiPaymentInstruction[];
};

/** Who was not paid or cannot be, who is waiting to hear, and who was paid. */
export function groupPeople(batch: ApiBatchDetail): PeopleGroup[] {
  const unpaid = peopleToFix(batch).map((person) => person.row);
  const held = new Set(unpaid.map((row) => row.id));
  const paid: ApiPaymentInstruction[] = [];
  const waiting = new Map<string, ApiPaymentInstruction[]>();
  for (const row of batch.instructions) {
    if (held.has(row.id)) continue;
    const outcome = paymentOutcome({
      status: row.status,
      batchStatus: batch.status,
      failureReason: row.failureReason,
    });
    if (outcome.moved === "yes") paid.push(row);
    else
      waiting.set(outcome.label, [...(waiting.get(outcome.label) ?? []), row]);
  }
  return [
    {
      key: "unpaid" as const,
      label: batch.can.approve ? "Cannot be paid yet" : "Not paid",
      rows: unpaid,
    },
    ...[...waiting].map(([label, rows]) => ({
      key: "waiting" as const,
      label,
      rows,
    })),
    { key: "paid" as const, label: "Paid", rows: paid },
  ].filter((group) => group.rows.length > 0);
}

/** "59 people paid, 3 not paid". Only the parts that are true of it. */
export function whoLine(batch: ApiBatchDetail): string {
  const groups = groupPeople(batch);
  const count = (key: PeopleGroup["key"]) =>
    groups
      .filter((group) => group.key === key)
      .reduce((sum, group) => sum + group.rows.length, 0);
  const paid = count("paid");
  const unpaid = count("unpaid");
  /* Before it is approved nobody has been paid, and nobody has been missed. */
  if (batch.can.approve || (unpaid === 0 && paid === 0))
    return people(batch.itemCount);
  if (paid === batch.instructions.length) return people(paid);
  return [
    paid > 0 && `${people(paid)} paid`,
    unpaid > 0 && `${String(unpaid)} not paid`,
    count("waiting") > 0 && `${String(count("waiting"))} waiting`,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * What stops the whole payment rather than one person in it: totals that do not
 * agree, a payroll that changed. The first is enough, because three totals that
 * disagree are one problem said three ways, and preparing it again answers all
 * of them.
 */
export function wholeProblem(batch: ApiBatchDetail): string | null {
  if (!batch.can.approve) return null;
  return (
    batch.check.discrepancies.find(
      (item) =>
        item.severity === "BLOCKER" && !BANK_DETAIL_CODES.has(item.code),
    )?.message ?? null
  );
}

/** Where the payment has got to, with who and when. */
export function paymentSteps(
  batch: ApiPaymentBatch,
  timeZone: string,
): LedgerStep[] {
  const day = (at: string | null) =>
    at ? formatDay(dayIn(at, timeZone)) : undefined;
  const approved = [batch.approvedByName, day(batch.approvedAt)]
    .filter(Boolean)
    .join(", ");
  const prepared: LedgerStep = {
    label: "Prepared",
    detail: day(batch.createdAt),
    state: "done",
  };
  if (batch.status === "CANCELLED") {
    return [
      prepared,
      ...(batch.approvedAt
        ? [{ label: "Approved", detail: approved, state: "done" as const }]
        : []),
      { label: "Stopped", state: "now" },
    ];
  }
  const paid = batch.status === "COMPLETED";
  const isApproved = batch.approvedAt !== null || paid;
  return [
    prepared,
    {
      label: isApproved ? "Approved" : "Approval",
      detail: approved || undefined,
      state: isApproved ? "done" : "now",
    },
    ...(batch.submittedAt
      ? [
          {
            label: "Sent to the bank",
            detail: day(batch.submittedAt),
            state: "done" as const,
          },
        ]
      : []),
    {
      label: paid ? "Paid" : "Payment",
      detail: paid
        ? day(batch.completedAt)
        : batch.payDate && !batch.submittedAt
          ? `Due ${formatDay(batch.payDate.slice(0, 10))}`
          : undefined,
      state: paid ? "done" : isApproved ? "now" : "next",
    },
  ];
}
