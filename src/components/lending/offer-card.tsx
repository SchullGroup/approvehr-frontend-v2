"use client";

import { useState } from "react";
import { ConfirmDialog, Disclosure } from "@/components/ui";
import { FactStrip } from "@/components/ui/ledger";
import { ApiError } from "@/lib/api/client";
import { aprPercent, lendingApi, type ApiOffer } from "@/lib/api/lending";
import { monthsText, nairaText, ratePercent } from "@/lib/lending/words";

/** What the loan costs, under the figure she would receive. */
export function OfferCard({
  offer,
  lender,
}: {
  offer: ApiOffer;
  lender: string;
}) {
  const first = offer.schedule[0] ?? null;
  return (
    <section
      aria-label={`Offer from ${lender}`}
      className="flex flex-col gap-8"
    >
      <FactStrip
        facts={[
          first && {
            label: `For ${monthsText(offer.termMonths)}`,
            value: `${nairaText(first.amountKobo)} a month`,
          },
          {
            label: "Total you repay",
            value: nairaText(offer.totalRepayableKobo),
          },
          { label: "Loan fee", value: nairaText(offer.loanFeeKobo) },
          {
            label: "Interest a month",
            value: ratePercent(offer.monthlyRateBp),
          },
          { label: "Yearly rate (APR)", value: aprPercent(offer.apr) },
        ]}
      />

      <Disclosure title="Every repayment" level={3} dense>
        <ol className="divide-y divide-line">
          {offer.schedule.map((slot, index) => (
            <li
              key={slot.sequence}
              className="flex items-baseline justify-between gap-3 py-2 text-body-sm"
            >
              <span className="text-muted">
                {index + 1} of {offer.schedule.length}
              </span>
              <span className="tabular text-ink">
                {nairaText(slot.amountKobo)}
              </span>
            </li>
          ))}
        </ol>
      </Disclosure>
    </section>
  );
}

/** What accepting is, in one sentence. Kept here so the screen and its tests say the same. */
export function acceptLine(lender: string): string {
  return `Accepting is an agreement with ${lender}, and repayments come off your payslip from the month after ${lender} pays you.`;
}

/**
 * The confirmation before a loan is accepted. The API's `consentText` is handed back
 * unchanged for the screen to keep in view.
 */
export function AcceptOfferDialog({
  open,
  onClose,
  offer,
  lender,
  onAccepted,
}: {
  open: boolean;
  onClose: () => void;
  offer: ApiOffer;
  lender: string;
  onAccepted: (consentText: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setProblem(null);
    try {
      const result = await lendingApi.acceptOffer(offer.id);
      onClose();
      onAccepted(result.consentText);
    } catch (caught) {
      setProblem(
        caught instanceof ApiError
          ? caught.message
          : "Could not accept the offer.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onClose={busy ? () => {} : onClose}
      onConfirm={() => void accept()}
      title={`Accept ${nairaText(offer.principalKobo)} from ${lender}?`}
      body={acceptLine(lender)}
      confirmLabel="Accept this loan"
      tone="primary"
      loading={busy}
      notice={problem}
    />
  );
}
