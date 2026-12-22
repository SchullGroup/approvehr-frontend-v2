"use client";

import type { ReactNode } from "react";
import { SuccessMoment } from "@/components/ui";
import { formatKobo, longDate } from "@/lib/api/payroll";
import { MomentCard } from "./moment-card";
import type { RecordedPayment } from "./record-paid-dialog";

/**
 * What to say once somebody has recorded that their bank paid.
 *
 * Kept as a plain function beside the component for the reason
 * `record-paid-dialog.tsx` gives for sharing the form: two screens record a
 * payment, and a consequence described in two places is a consequence that
 * eventually gets described two ways. It is also why the words can be tested
 * without rendering anything.
 *
 * Every line is something the API's answer or the form already held. The
 * figure is the batch total the API returned, and the date is the one typed (or
 * "today", which is what the API stamps when it is left blank).
 *
 * None of it mentions the wallet. Recording writes the payment into the ledger
 * and closes the run (`markBatchPaid` on the API); it does not touch the
 * wallet, and an earlier line that said it had come down was false.
 */
export function recordedPaymentCopy(recorded: RecordedPayment): {
  title: string;
  lead: string;
  details: string[];
} {
  /* A second press on a batch that is already recorded. Saying "recorded as
     paid" again would read as though it had been recorded twice. */
  if (recorded.settled === 0) {
    return {
      title: "Already marked as paid",
      /* The title already says it; a lead would only repeat it. */
      lead: "",
      details: [],
    };
  }

  return {
    title: "Marked as paid",
    lead: `${formatKobo(recorded.totalKobo)} to ${recorded.people}, ${
      recorded.paidOn ? `paid on ${longDate(recorded.paidOn)}` : "dated today"
    }.`,
    details: recorded.bankReference
      ? [
          `Your bank's reference, ${recorded.bankReference}, is saved on the ledger line.`,
        ]
      : [],
  };
}

/**
 * The moment after "Mark as paid", on a payment's own page.
 *
 * Until this existed the dialog closed on nothing and the page quietly turned
 * into a sentence, so somebody who had just told the product that a month of
 * salaries left the account had to read the page again to learn whether it
 * had taken.
 *
 * Rendered by the caller in place of the release panel. The payroll page does not
 * use it: its own card turns to Paid, so this would say the same thing twice.
 */
export function PaymentRecordedMoment({
  recorded,
  actions,
}: {
  recorded: RecordedPayment;
  actions: ReactNode;
}) {
  const copy = recordedPaymentCopy(recorded);

  return (
    <MomentCard>
      <SuccessMoment
        title={copy.title}
        lead={copy.lead}
        details={copy.details}
        actions={actions}
        focusHeading
      />
    </MomentCard>
  );
}
