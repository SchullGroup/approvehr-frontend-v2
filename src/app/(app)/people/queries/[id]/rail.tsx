import type { LedgerStep } from "@/components/ui";
import {
  OUTCOME_LABEL,
  timeLeft,
  type ApiQueryDetail,
} from "@/lib/api/queries";

/**
 * Where the query stands, as the steps every query goes through.
 *
 * ## The clock, said by the API
 *
 * The reply step carries `replyStateLabel`, the server's own sentence ("No reply by 14 Nov 2026,
 * 5:00 pm."), as it came: **silence is not a finding**, so a reply-by time that has passed is a
 * date on a finished step and never a failure. What is left ("2 days 4 hours left") is worked out
 * from the instants, only while the letter is waiting.
 *
 * Opening and confirming receipt are drawn only once they happened. Nothing waits on either, so
 * neither is ever a step somebody has still to take.
 */
export function querySteps({
  detail,
  isSubject,
  now,
  at,
}: {
  detail: ApiQueryDetail;
  isSubject: boolean;
  now: Date;
  /** An instant in the company's own time. */
  at: (instant: string) => string;
}): LedgerStep[] {
  const { status, reply, outcome } = detail;
  const draft = status === "DRAFT";
  const sent = reply?.sent === true;
  const silent =
    detail.replyState === "no_reply_by_deadline" ||
    detail.replyState === "closed_without_reply";
  const withdrawn = status === "WITHDRAWN";

  const steps: LedgerStep[] = [];
  if (!isSubject && (draft || detail.draftedByName)) {
    steps.push({
      label: "Letter",
      state: draft ? "now" : "done",
      detail: detail.draftedByName
        ? `Drafted by ${detail.draftedByName}`
        : undefined,
    });
  }
  if (!(withdrawn && detail.issuedAt === null)) {
    steps.push({
      label: isSubject ? "Sent to you" : "Sent",
      state: draft ? "next" : "done",
      detail: detail.issuedAt ? at(detail.issuedAt) : undefined,
    });
  }
  if (detail.openedAt) {
    steps.push({
      label: isSubject ? "You opened it" : "Opened by the person",
      state: "done",
      detail: at(detail.openedAt),
    });
  }
  if (detail.receiptConfirmedAt) {
    steps.push({
      label: "Receipt confirmed",
      state: "done",
      detail: at(detail.receiptConfirmedAt),
    });
  }
  if (!withdrawn || sent) {
    const waiting = status === "ISSUED" && !sent && !silent;
    steps.push({
      label: isSubject ? "Your reply" : "Reply",
      state: draft ? "next" : waiting ? "now" : "done",
      detail: draft
        ? undefined
        : withdrawn
          ? reply?.sentAt
            ? at(reply.sentAt)
            : undefined
          : /* The letter beside it has the date; the step has what is left of it. */
            ((waiting ? timeLeft(detail.replyBy, now) : null) ??
            detail.replyStateLabel ??
            undefined),
    });
  }
  if (withdrawn) {
    steps.push({
      label: "Withdrawn",
      state: "done",
      detail: detail.withdrawn?.at ? at(detail.withdrawn.at) : undefined,
    });
  } else {
    steps.push({
      label: "Outcome",
      state: outcome
        ? "done"
        : status === "REPLIED" || (status === "ISSUED" && silent)
          ? "now"
          : "next",
      detail: outcome
        ? (OUTCOME_LABEL[outcome.outcome] ?? outcome.outcome)
        : undefined,
    });
  }
  return steps;
}
