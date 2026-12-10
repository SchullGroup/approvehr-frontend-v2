import type {
  ApiApplication,
  ApiLenderOption,
  ApiLoan,
  ApiMyLending,
  ApiOffer,
} from "@/lib/api/lending";

/**
 * Where a person is in borrowing, worked out from what the API sent. One pure function, so the
 * screen opens on the right thing and every rule is a test.
 *
 * ## The rules
 *
 * 1. **Something open always wins over history.** An open loan (waiting to be paid out, repaying,
 *    behind) beats an open application (with the lender, offered), and both beat anything that
 *    ended. An offer with a loan already open should never happen; if it does, the loan is shown.
 * 2. **Several open loans:** the one that is behind comes first, then the newest by `paidOutAt`
 *    (a loan not yet paid out has no date and is the newest).
 * 3. **Several open applications:** an offer to read comes first, then the newest by `appliedAt`.
 * 4. **Nothing open, but something ended:** the most recent one is the stage: a repaid loan is
 *    `settled`, anything else (declined, expired, cancelled, written off) is `closed`. Recent
 *    means the newest `paidOutAt` for a loan and `appliedAt` for an application. An application
 *    that became a loan is the loan's, not a second entry.
 * 5. **Nothing ever happened:** `off` when the company has not switched lending on, else
 *    `no_partner`, `not_eligible` or `ready` by what the partners say.
 *
 * `off` only applies when nothing is open: a person with a loan running keeps seeing it, whatever
 * the company has done to the switch since.
 */

export type BorrowStage =
  | { kind: "off" }
  | { kind: "no_partner" }
  | { kind: "not_eligible"; partners: { name: string; reasons: string[] }[] }
  | { kind: "ready" }
  | { kind: "waiting"; application: ApiApplication }
  | { kind: "offer"; application: ApiApplication; offer: ApiOffer }
  | { kind: "payout"; loan: ApiLoan }
  | { kind: "repaying"; loan: ApiLoan }
  | { kind: "arrears"; loan: ApiLoan }
  | { kind: "settled"; loan: ApiLoan; canApply: boolean }
  | {
      kind: "closed";
      application: ApiApplication | null;
      loan: ApiLoan | null;
      canApply: boolean;
    };

export type BorrowStageKind = BorrowStage["kind"];

const OPEN_LOAN: ApiLoan["status"][] = [
  "AWAITING_PAYOUT",
  "ACTIVE",
  "IN_ARREARS",
];
const PENDING: ApiApplication["status"][] = [
  "SUBMITTED",
  "IN_REVIEW",
  "WITH_LENDER",
];
/** Ended without becoming a loan. ACCEPTED is not here: its loan is the record. */
const ENDED_APPLICATION: ApiApplication["status"][] = [
  "DECLINED",
  "EXPIRED",
  "FAILED",
  "WITHDRAWN",
];

const time = (iso: string | null | undefined): number => {
  if (!iso) return 0;
  const value = new Date(iso).getTime();
  return Number.isNaN(value) ? 0 : value;
};

/** A lender this person could send an application to right now. */
export function applyableLenders(data: ApiMyLending): ApiLenderOption[] {
  return data.lenders.filter(
    (lender) =>
      lender.eligibility.eligible &&
      lender.borrowerTerms !== null &&
      lender.borrowerTerms.trim() !== "",
  );
}

/** Newest first by `paidOutAt`; a loan with no date yet (awaiting payout) is the newest. */
function newestLoan(loans: ApiLoan[]): ApiLoan | undefined {
  return [...loans].sort((a, b) => {
    const left = a.paidOutAt === null ? Infinity : time(a.paidOutAt);
    const right = b.paidOutAt === null ? Infinity : time(b.paidOutAt);
    return right - left;
  })[0];
}

function newestApplication(
  applications: ApiApplication[],
): ApiApplication | undefined {
  return [...applications].sort(
    (a, b) => time(b.appliedAt) - time(a.appliedAt),
  )[0];
}

export function borrowStage(data: ApiMyLending): BorrowStage {
  const loans = data.loans;
  const open = loans.filter((loan) => OPEN_LOAN.includes(loan.status));

  if (open.length > 0) {
    const behind = open.filter((loan) => loan.status === "IN_ARREARS");
    const loan = newestLoan(behind.length > 0 ? behind : open) as ApiLoan;
    if (loan.status === "IN_ARREARS") return { kind: "arrears", loan };
    if (loan.status === "AWAITING_PAYOUT") return { kind: "payout", loan };
    return { kind: "repaying", loan };
  }

  const offered = data.applications.filter(
    (application) =>
      application.status === "OFFERED" && application.offers.length > 0,
  );
  const offeredApplication = newestApplication(offered);
  if (offeredApplication) {
    return {
      kind: "offer",
      application: offeredApplication,
      offer: offeredApplication.offers[0] as ApiOffer,
    };
  }

  /* An offer that arrived with no figures cannot be read; it is still the lender's move. */
  const waiting = newestApplication(
    data.applications.filter(
      (application) =>
        PENDING.includes(application.status) ||
        application.status === "OFFERED",
    ),
  );
  if (waiting) return { kind: "waiting", application: waiting };

  const canApply = data.available && applyableLenders(data).length > 0;

  const accepted = new Set(loans.map((loan) => loan.applicationId));
  const ended = data.applications.filter(
    (application) =>
      ENDED_APPLICATION.includes(application.status) &&
      !accepted.has(application.id),
  );
  const lastLoan = newestLoan(loans);
  const lastApplication = newestApplication(ended);

  if (lastLoan || lastApplication) {
    const loanTime = lastLoan
      ? time(lastLoan.paidOutAt ?? lastLoan.closedAt)
      : -1;
    const applicationTime = lastApplication
      ? time(lastApplication.appliedAt)
      : -1;
    if (lastLoan && loanTime >= applicationTime) {
      return lastLoan.status === "SETTLED"
        ? { kind: "settled", loan: lastLoan, canApply }
        : { kind: "closed", application: null, loan: lastLoan, canApply };
    }
    if (lastApplication) {
      return {
        kind: "closed",
        application: lastApplication,
        loan: null,
        canApply,
      };
    }
  }

  if (!data.available) return { kind: "off" };
  if (data.lenders.length === 0) return { kind: "no_partner" };
  if (data.lenders.every((lender) => !lender.eligibility.eligible)) {
    return {
      kind: "not_eligible",
      partners: data.lenders.map((lender) => ({
        name: lender.name,
        reasons: lender.eligibility.reasons,
      })),
    };
  }
  return canApply ? { kind: "ready" } : { kind: "no_partner" };
}

/** Stages where the person can start a new application from the primary button. */
export function canStartApplication(stage: BorrowStage): boolean {
  if (stage.kind === "ready") return true;
  if (stage.kind === "settled" || stage.kind === "closed") {
    return stage.canApply;
  }
  return false;
}
