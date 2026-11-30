"use client";

import { useState } from "react";
import { Callout, Tabs, type TabItem } from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useCan } from "@/lib/permissions";
import { useLendingMutations, useReviewQueue } from "@/lib/store/lending";
import { useSession } from "@/lib/store/session";
import { RemittancesTab } from "./remittances-tab";
import { ReviewTab } from "./review-tab";
import { SetupTab } from "./setup-tab";
import type { LendingTab } from "./tabs";

/**
 * Lender loans, from the company's side.
 *
 * Three jobs for three kinds of person, so each tab is shown only to the people
 * whose job it is: the one who sets it up, the one who sends the money, and in
 * a pilot the one who looks at each application before it goes out.
 *
 * It is not a window onto anybody's loan. Nothing on this page says who has
 * borrowed, what they were offered or why a lender said no: those belong to the
 * person and the lender. What the company sees is the deduction on a payslip
 * and what it owes the lender for it.
 */
export function LendingScreen({
  initialTab,
}: {
  initialTab: LendingTab | null;
}) {
  const { isConnected } = useSession();
  const mutations = useLendingMutations();
  const canSetUp = useCan("MANAGE_LENDING");
  const canReview = useCan("REVIEW_LOAN_APPLICATIONS");
  const canRun = useCan("RUN_PAYROLL");
  const canApprove = useCan("APPROVE_PAYROLL");
  const canPay = canRun || canApprove;
  const queue = useReviewQueue(canReview);

  const available: LendingTab[] = [
    ...(canPay ? (["remittances"] as const) : []),
    ...(canSetUp ? (["setup"] as const) : []),
    ...(canReview ? (["review"] as const) : []),
  ];
  const [chosen, setChosen] = useState<LendingTab | null>(initialTab);
  const tab: LendingTab | null =
    chosen !== null && available.includes(chosen)
      ? chosen
      : (available[0] ?? null);

  const items: TabItem[] = available.map((id) => ({
    id,
    label:
      id === "remittances"
        ? "What to send"
        : id === "setup"
          ? "Set up"
          : "To review",
    ...(id === "review" && queue.data && queue.data.length > 0
      ? { count: queue.data.length }
      : {}),
  }));

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/payroll", label: "Payroll" }]}
        title="Lender loans"
        meta={
          <span className="text-meta text-faint">
            Staff borrow from a licensed lender and repay from the payslip.
          </span>
        }
      />
      <PageBody>
        {!isConnected ? (
          <Callout tone="info" title="This needs the API">
            {mutations.refusal}
          </Callout>
        ) : tab === null ? (
          <Callout tone="info" title="Nothing here for you">
            Lender loans are set up by the people with that permission, and paid
            on by whoever runs payroll.
          </Callout>
        ) : (
          <Tabs
            items={items}
            value={tab}
            onChange={(next) => setChosen(next as LendingTab)}
          >
            {tab === "remittances" && <RemittancesTab />}
            {tab === "setup" && <SetupTab />}
            {tab === "review" && <ReviewTab read={queue} />}
          </Tabs>
        )}
      </PageBody>
    </>
  );
}
