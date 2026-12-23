import type { Metadata } from "next";
import { ApprovalInbox } from "./inbox";

export const metadata: Metadata = {
  title: "My approvals",
  description:
    "Everything waiting on a decision from you, across every module.",
};

/**
 * The list and the decision, side by side, so it draws its own heading instead
 * of `PageHeader`.
 *
 * It used to carry "Start an appraisal period" as well, a company-wide act
 * with nothing to do with what is waiting here. Starting a period belongs to
 * Performance (L23).
 */
export default function ApprovalsPage() {
  return <ApprovalInbox />;
}
