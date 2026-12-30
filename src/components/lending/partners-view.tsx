"use client";

import { Button, EmptyState } from "@/components/ui";
import { FactStrip } from "@/components/ui/ledger";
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
    return <EmptyState plain title="No lending partner is open to you yet" />;
  }
  return (
    <ul aria-label="Lending partners" className="flex flex-col gap-10">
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
  return (
    <li className="flex flex-col gap-3">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h3 className="text-body-md font-semibold text-ink">{lender.name}</h3>
        {canApply && eligibility.eligible && published ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onApply(lender.lenderId)}
          >
            Apply with {lender.name}
          </Button>
        ) : null}
      </div>

      <FactStrip
        facts={[
          eligibility.eligible && {
            label: "Your limit",
            value: nairaText(eligibility.limit.limitKobo),
          },
          {
            label: "You can borrow",
            value: `${nairaText(terms.minAmountKobo)} to ${nairaText(terms.maxAmountKobo)}`,
          },
          {
            label: "Repay over",
            value: `${terms.minTermMonths} to ${monthsText(terms.maxTermMonths)}`,
          },
          {
            label: "Interest, at most",
            value: `${ratePercent(terms.maxMonthlyRateBp)} a month`,
          },
          {
            label: "Loan fee, at most",
            value: ratePercent(terms.maxLoanFeeBp),
          },
        ]}
      />

      {!eligibility.eligible && eligibility.reasons.length > 0 ? (
        <ul className="flex flex-col gap-1 text-body-sm text-ink">
          {eligibility.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}

      {eligibility.eligible && !published ? (
        <p className="text-body-sm text-muted">
          You cannot apply yet: {lender.name} has not published its terms.
        </p>
      ) : null}
    </li>
  );
}
