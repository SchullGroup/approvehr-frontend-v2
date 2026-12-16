"use client";

import { Button, EmptyState } from "@/components/ui";
import type { ApiLenderOption } from "@/lib/api/lending";
import { monthsText, nairaText, ratePercent } from "@/lib/lending/words";

/**
 * The lending partners open to this person, each as a quiet card: what it lends, over how long,
 * the most it can charge, and this person's own limit. A partner that cannot lend to them says
 * why, plainly, with no button. The lender's own terms are read inside the apply dialog.
 */
export function PartnersView({
  lenders,
  canApply,
  onApply,
}: {
  lenders: ApiLenderOption[];
  /** The page is in a state where a new application may start. */
  canApply: boolean;
  onApply: (lenderId: string) => void;
}) {
  if (lenders.length === 0) {
    return (
      <EmptyState
        title="No lending partner is open to you yet"
        description="When your company makes a partner available, it appears here with its terms."
      />
    );
  }
  return (
    <ul aria-label="Lending partners" className="flex flex-col gap-4">
      {lenders.map((lender) => (
        <PartnerCard
          key={lender.lenderId}
          lender={lender}
          /* With one partner the next step is the only door in. */
          canApply={canApply && lenders.length > 1}
          onApply={onApply}
        />
      ))}
    </ul>
  );
}

function PartnerCard({
  lender,
  canApply,
  onApply,
}: {
  lender: ApiLenderOption;
  canApply: boolean;
  onApply: (lenderId: string) => void;
}) {
  const { terms, eligibility } = lender;
  const published =
    lender.borrowerTerms !== null && lender.borrowerTerms.trim() !== "";
  const rows: [string, string][] = [
    [
      "You can borrow",
      `${nairaText(terms.minAmountKobo)} to ${nairaText(terms.maxAmountKobo)}`,
    ],
    [
      "Repay over",
      `${terms.minTermMonths} to ${monthsText(terms.maxTermMonths)}`,
    ],
    ["Interest, at most", `${ratePercent(terms.maxMonthlyRateBp)} a month`],
    ["Loan fee, at most", ratePercent(terms.maxLoanFeeBp)],
    ...(eligibility.eligible
      ? ([["Your limit", nairaText(eligibility.limit.limitKobo)]] as [
          string,
          string,
        ][])
      : []),
  ];

  return (
    <li className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-body-md font-semibold text-ink">{lender.name}</h3>
        {canApply && eligibility.eligible && published ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onApply(lender.lenderId)}
          >
            Apply with {lender.name}
          </Button>
        ) : null}
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {rows.map(([term, value]) => (
          <div key={term} className="flex flex-wrap justify-between gap-2">
            <dt className="text-meta text-muted">{term}</dt>
            <dd className="tabular text-body-sm text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      {!eligibility.eligible && eligibility.reasons.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-1 text-body-sm text-muted">
          {eligibility.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}

      {eligibility.eligible && !published ? (
        <p className="mt-3 text-body-sm text-muted">
          {lender.name} has not published its terms yet, so you cannot apply
          with it for now.
        </p>
      ) : null}
    </li>
  );
}
