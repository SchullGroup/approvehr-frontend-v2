"use client";

import { useEffect, useState } from "react";
import { Button, Disclosure } from "@/components/ui";
import {
  EVENT_LABEL,
  RECEIPT_IS_NOT_AGREEMENT,
  type ApiQueryDetail,
} from "@/lib/api/queries";
import { useQueryActions } from "@/lib/store/queries";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateTime } from "@/lib/time";
import { actionMessage } from "@/lib/use-action";

/** The current time, to the minute, for "2 days 4 hours left". An elapsed gap, never a calendar day. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date()); // reads-the-clock: elapsed time to an instant (hours left), not a day or a wall time
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000); // reads-the-clock: refreshes the hours-left figure each minute
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * The person's receipt, under the letter.
 *
 * ## Receipt is not agreement
 *
 * Opening is recorded by the server the first time the person reads it. Confirming receipt is a
 * separate act, a button, and **nothing waits on it**: a reply and an outcome are never blocked by
 * a missing confirmation, and the sentence beside the button says so before it is pressed.
 */
export function Receipt({
  detail,
  publish,
}: {
  detail: ApiQueryDetail;
  publish: (detail: ApiQueryDetail) => void;
}) {
  const actions = useQueryActions();
  const timeZone = useOrgTimezone();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!detail.can.confirmReceipt) {
    return detail.receiptConfirmedAt ? (
      <p className="text-body-sm text-muted">
        You confirmed receipt on{" "}
        {formatDateTime(detail.receiptConfirmedAt, timeZone)}. Receipt is not
        agreement.
      </p>
    ) : null;
  }

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      publish(await actions.confirmReceipt(detail.id));
    } catch (error) {
      setProblem(actionMessage(error, "the confirmation"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => void confirm()}
        loading={busy}
      >
        I received this query
      </Button>
      <p className="text-body-sm text-muted">{RECEIPT_IS_NOT_AGREEMENT}</p>
      {problem && (
        <p role="alert" className="text-body-sm text-ink">
          {problem}
        </p>
      )}
    </div>
  );
}

/**
 * What happened to the query, oldest first, behind a closed line.
 *
 * The server's list carries ids and counts and never a word of the letter, so there is nothing
 * here that could. A kind this build does not know is left out (a server a deploy ahead may add
 * some), and the person is not shown that a draft was started.
 */
export function Timeline({
  detail,
  isSubject,
}: {
  detail: ApiQueryDetail;
  isSubject: boolean;
}) {
  const timeZone = useOrgTimezone();
  const events = historyEvents(detail, isSubject);
  if (events.length === 0) return null;
  return (
    <Disclosure title="History" level={2}>
      <ol className="flex flex-col gap-2">
        {events.map((event, index) => (
          <li
            key={`${event.kind}-${event.at}-${String(index)}`}
            className="flex flex-wrap items-baseline justify-between gap-x-6 text-body-sm"
          >
            <span className="text-ink">{EVENT_LABEL[event.kind]}</span>
            <span className="tabular-nums text-muted">
              {formatDateTime(event.at, timeZone)}
            </span>
          </li>
        ))}
      </ol>
    </Disclosure>
  );
}

/** The events this reader may see, in words: unknown kinds are left out, and the person is not shown a draft was started. */
export function historyEvents(detail: ApiQueryDetail, isSubject: boolean) {
  return detail.events.filter(
    (event) =>
      EVENT_LABEL[event.kind] !== undefined &&
      !(isSubject && event.kind === "DRAFTED"),
  );
}
