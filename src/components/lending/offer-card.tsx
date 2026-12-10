"use client";

import { useState } from "react";
import { ConfirmDialog, Disclosure, Money, useToast } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import {
  aprPercent,
  lendingApi,
  nairaOf,
  type ApiOffer,
} from "@/lib/api/lending";
import { monthsText, nairaText, ratePercent } from "@/lib/lending/words";

/**
 * The lender's offer, led by the two numbers a person decides on: what they receive, and what
 * comes off the payslip each month. The rest is four plain rows and the schedule behind a click.
 * The button that accepts it is the page's next step, not part of this card.
 */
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
      className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5"
    >
      <div className="flex flex-col gap-3">
        <div>
          <p className="text-meta text-muted">You receive</p>
          <Money amount={nairaOf(offer.netPayoutKobo)} size="xl" decimals />
        </div>
        {first ? (
          <p className="text-body-sm text-ink">
            You repay{" "}
            <span className="tabular font-medium">
              {nairaText(first.amountKobo)} a month
            </span>{" "}
            for {monthsText(offer.termMonths)}
          </p>
        ) : null}
      </div>

      <dl className="divide-y divide-line">
        <Row
          term="Total you repay"
          value={nairaText(offer.totalRepayableKobo)}
        />
        <Row term="Loan fee" value={nairaText(offer.loanFeeKobo)} />
        <Row term="Interest a month" value={ratePercent(offer.monthlyRateBp)} />
        <Row
          term={
            <span className="inline-flex items-center gap-1">
              Yearly rate (APR)
              <InfoTooltip text="The yearly cost of the loan, with the fee and interest counted together." />
            </span>
          }
          value={aprPercent(offer.apr)}
        />
      </dl>

      <Disclosure title="Repayment schedule" level={3} dense>
        <ol className="flex flex-col gap-1.5">
          {offer.schedule.map((slot, index) => (
            <li
              key={slot.sequence}
              className="flex items-baseline justify-between gap-3 text-body-sm"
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

function Row({ term, value }: { term: React.ReactNode; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
      <dt className="text-meta text-muted">{term}</dt>
      <dd className="tabular text-right text-body-sm text-ink">{value}</dd>
    </div>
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
  const toast = useToast();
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
      const message =
        caught instanceof ApiError
          ? caught.message
          : "Could not accept the offer.";
      setProblem(message);
      toast.push({ tone: "danger", title: message });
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
