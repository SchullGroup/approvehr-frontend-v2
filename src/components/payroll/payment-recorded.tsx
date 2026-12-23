"use client";

import { useState } from "react";
import { Button, ButtonLink, FinishPage } from "@/components/ui";
import { formatKobo, longDate } from "@/lib/api/payroll";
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
 * The end of marking a payment as paid, on the payment's own page: what was
 * recorded, and sending the payslips next.
 *
 * The payroll page has its own (`run-moment.tsx`), and both draw `FinishPage`.
 */
export function PaymentRecordedMoment({
  recorded,
  about,
  payslipsHref,
  onClose,
}: {
  recorded: RecordedPayment | null;
  /** "December 2026 payment", across the top. */
  about: string;
  /** Where the payslips are sent from. Null when this reader cannot send them. */
  payslipsHref: string | null;
  onClose: () => void;
}) {
  /* Kept while it leaves, so it does not empty on the way out. */
  const [kept, setKept] = useState(recorded);
  if (recorded && recorded !== kept) setKept(recorded);
  if (!kept) return null;
  const copy = recordedPaymentCopy(kept);
  const sendNext = kept.settled > 0 && payslipsHref !== null;
  return (
    <FinishPage
      open={recorded !== null}
      onClose={onClose}
      about={about}
      title={copy.title}
      line={
        <>
          {copy.lead && <p>{copy.lead}</p>}
          {copy.details.map((detail) => (
            <p key={detail}>{detail}</p>
          ))}
        </>
      }
      actions={
        sendNext ? (
          <>
            <ButtonLink variant="accent" href={payslipsHref}>
              Send the payslips
            </ButtonLink>
            <Button variant="outline" onClick={onClose}>
              Not now
            </Button>
          </>
        ) : (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        )
      }
    />
  );
}
