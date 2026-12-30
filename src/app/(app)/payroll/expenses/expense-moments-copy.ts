import type { StatusTone } from "@/components/ui";
import { formatDay } from "@/lib/time";
import type { Claim } from "@/lib/store/reimbursements";

/**
 * What is said about a claim: where it stands, and what has just happened to it.
 *
 * Kept apart from the components so every sentence can be tested as true. Two
 * things it is careful about: nobody is said to have been told, because nothing
 * in the answer says so, and approved is not paid.
 */

export const claimCount = (n: number): string =>
  `${String(n)} ${n === 1 ? "claim" : "claims"}`;

/** "Fuel, spent 12 Oct 2026". */
export const claimLine = (claim: {
  type: string;
  incurredOn: string;
}): string => `${claim.type}, spent ${formatDay(claim.incurredOn)}`;

/**
 * A claim that has just been sent. `forName` is set only when it was filed for
 * somebody else, whose claim it then is.
 */
export function claimSentCopy(claim: {
  type: string;
  incurredOn: string;
  forName?: string | null;
}): { title: string; line: string } {
  const forName = claim.forName?.trim();
  return {
    title: forName
      ? `${forName}'s claim is sent for approval`
      : "Your claim is sent for approval",
    line: claimLine(claim),
  };
}

/** It has left the queue it was approved from, so the small message says so. */
export const claimApprovedTitle = (claim: { employeeName: string }): string =>
  `${claim.employeeName}'s claim is approved, not paid yet`;

/**
 * A dot and a word for each state. An approved claim nobody has paid is owed to
 * a named person, so it says that. A paid one says how, because whoever is
 * matching a bank statement has to tell the two apart.
 */
export function claimStatus(
  claim: Pick<Claim, "status" | "settledThrough">,
): [StatusTone, string] {
  switch (claim.status) {
    case "SUBMITTED":
      return ["waiting", "Waiting"];
    case "APPROVED":
      return ["moving", "Owed"];
    case "DECLINED":
      return ["quiet", "Declined"];
    case "PAID":
      return [
        "good",
        claim.settledThrough === "payroll"
          ? "Paid with payroll"
          : claim.settledThrough === "direct"
            ? "Paid separately"
            : "Paid",
      ];
  }
}

/**
 * What stands behind a claim. A receipt is a reference somebody typed; one filed
 * as a storage path is only said to be there, since the path means nothing to
 * whoever is deciding. `null` when none was given and none was needed.
 */
export function receiptText(
  claim: Pick<Claim, "receiptKey">,
  required: boolean,
): string | null {
  const reference = claim.receiptKey?.trim();
  if (!reference) return required ? "No receipt" : null;
  return reference.includes("/") ? "Receipt attached" : reference;
}
