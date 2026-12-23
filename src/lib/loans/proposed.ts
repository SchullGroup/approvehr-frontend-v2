import type { ApiLoan } from "@/lib/api/loans";
import { priceLoan, type Schedule } from "./schedule";

/**
 * The schedule approving a request would create, before anybody approves it.
 *
 * Worked out the way the API does it: what was asked for, less what was repaid
 * before it was entered, plus whatever is still owed on the loan they already
 * have, because one person has one loan. A monthly amount that was chosen is
 * kept and the months follow; a month asked for and since paid moves on.
 *
 * The one place this is worked out, so the list, the loan's page and the
 * person's own card cannot say three different things about one request.
 */
export function proposedLoan(loan: ApiLoan, first: string): Schedule | null {
  const carriedKobo = loan.combinesWith?.owedKobo ?? 0;
  return priceLoan({
    principalKobo:
      loan.principalKobo - (loan.alreadyRepaidKobo ?? 0) + carriedKobo,
    carriedKobo,
    termMonths: loan.termMonths,
    interestRate: loan.interestRate,
    startPeriod:
      loan.startPeriod && loan.startPeriod > first ? loan.startPeriod : first,
    ...(loan.fixedInstalment
      ? { fixedInstalmentKobo: loan.monthlyRepaymentKobo }
      : {}),
  });
}
