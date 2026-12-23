import { formatMoney } from "@/components/ui/money-format";
import type { LedgerStep, StatusTone } from "@/components/ui/ledger";
import {
  naira,
  type ApiLoan,
  type ApiLoanDetail,
  type ApiRepayment,
} from "@/lib/api/loans";
import { formatDateShort } from "@/lib/time";
import { monthLabel, shortMonthLabel, type Schedule } from "./schedule";

/**
 * Where one loan stands, and every step it takes, in the words the loan's page
 * prints. Pure, so each line can be tested against the loan it is about.
 */

/** `January to June 2027`, `Nov 2026 to Jul 2027`, or the one month. */
export function monthSpan(from: string, to: string): string {
  if (from === to) return monthLabel(from);
  return from.slice(0, 4) === to.slice(0, 4)
    ? `${monthLabel(from).split(" ")[0] ?? ""} to ${monthLabel(to)}`
    : `${shortMonthLabel(from)} to ${shortMonthLabel(to)}`;
}

/** The first and last month a priced request would come off. */
export function spanOf(
  priced: Pick<Schedule, "lines"> | null | undefined,
): { from: string; to: string } | null {
  const from = priced?.lines[0]?.dueDate;
  const to = priced?.lines[priced.lines.length - 1]?.dueDate;
  return from && to ? { from, to } : null;
}

/** The dot and the words beside the figure. They say what the figure is. */
export function loanStatus(
  loan: Pick<ApiLoan, "status">,
  deciding = false,
): { tone: StatusTone; label: string } {
  switch (loan.status) {
    case "PENDING":
      return deciding
        ? { tone: "waiting", label: "Waiting on you" }
        : { tone: "moving", label: "Waiting for approval" };
    case "APPROVED":
    case "ACTIVE":
      return { tone: "moving", label: "Left to pay" };
    case "SETTLED":
      return { tone: "good", label: "Fully repaid" };
    case "DECLINED":
      return { tone: "quiet", label: "Declined" };
    case "CANCELLED":
      return { tone: "quiet", label: "Cancelled" };
    case "CONSOLIDATED":
      return { tone: "quiet", label: "Moved to another loan" };
  }
}

/** Exact, with the kobo left off only when there are none. */
const plain = (amountKobo: number): string =>
  formatMoney(naira(amountKobo), "NGN", { decimals: amountKobo % 100 !== 0 });

const step = (
  state: LedgerStep["state"],
  label: string,
  detail?: string | null,
): LedgerStep => ({ state, label, ...(detail ? { detail } : {}) });

/**
 * Every step of a loan, with the one it is on.
 *
 * A request's steps are what approving it would set going, which includes
 * handing the money over: nothing in the app does that, and it is the step
 * somebody forgets. It is left out where some was already repaid, because that
 * money went out long ago.
 */
export function loanRail({
  loan,
  priced,
  nextUp,
  own = false,
  deciding = false,
  timeZone,
}: {
  loan: ApiLoanDetail;
  /** For a request: what approving it now would create. */
  priced?: Schedule | null;
  /** The month payroll takes next, once shortfalls have moved on. */
  nextUp?: ApiRepayment | undefined;
  own?: boolean;
  deciding?: boolean;
  timeZone: string;
}): { title: string; steps: LedgerStep[] } {
  const on = (value: string | null | undefined): string | null =>
    value ? formatDateShort(value, timeZone) : null;
  const decided = [loan.decidedByName, on(loan.decidedAt)]
    .filter(Boolean)
    .join(", ");
  const asked = step("done", "Asked", on(loan.createdAt));

  if (loan.status === "PENDING") {
    const span = spanOf(priced);
    const amount = plain(loan.principalKobo);
    return {
      title: "What happens",
      steps: [
        asked,
        deciding
          ? step("now", "Approve", "Waiting on you")
          : step("now", "Approval"),
        ...((loan.alreadyRepaidKobo ?? 0) > 0
          ? []
          : [
              step(
                "next",
                own
                  ? `You get ${amount}`
                  : `Pay ${loan.employeeName.split(" ")[0] ?? ""} ${amount}`,
                "Straight after approval",
              ),
            ]),
        ...(span && span.from !== span.to
          ? [
              step(
                "next",
                "First deduction",
                `${monthLabel(span.from)} payroll`,
              ),
            ]
          : []),
        ...(span ? [step("next", "Paid off", monthLabel(span.to))] : []),
      ],
    };
  }

  if (loan.status === "DECLINED") {
    return {
      title: "What happened",
      steps: [asked, step("done", "Declined", decided)],
    };
  }

  const approved = step("done", "Approved", decided);
  const paid = loan.schedule.find((row) => row.paidAmountKobo > 0);
  /* Money handed in is not a deduction. */
  const firstLabel =
    paid && !paid.payslipId ? "First payment" : "First deduction";

  if (loan.status === "CANCELLED" || loan.status === "CONSOLIDATED") {
    return {
      title: "What happened",
      steps: [
        asked,
        approved,
        loan.status === "CANCELLED"
          ? step("done", "Cancelled", on(loan.cancelledAt))
          : step("done", "Moved to another loan", on(loan.consolidatedAt)),
      ],
    };
  }

  const last = loan.schedule[loan.schedule.length - 1];
  const onLast = nextUp !== undefined && nextUp.id === last?.id;
  const settled = loan.status === "SETTLED";
  const now = !nextUp
    ? null
    : onLast
      ? loan.schedule.length > 1
        ? "Last deduction"
        : "Deduction"
      : paid
        ? "Next deduction"
        : "First deduction";
  return {
    title: settled ? "What happened" : "Where this is",
    steps: [
      asked,
      approved,
      ...(paid ? [step("done", firstLabel, monthLabel(paid.dueDate))] : []),
      ...(now && nextUp
        ? [step("now", now, `${monthLabel(nextUp.dueDate)} payroll`)]
        : []),
      ...(settled
        ? [step("done", "Paid off", on(loan.completedAt))]
        : last
          ? [step("next", "Paid off", onLast ? null : monthLabel(last.dueDate))]
          : []),
    ],
  };
}
