import type { StatusTone } from "@/components/ui";
import type { QueryReplyState, QueryStatus } from "@/lib/api/queries";
import { queryHref } from "@/lib/api/query-ties";

/**
 * The words the list, the person's own letters and the counts use for where a query stands: one
 * name per state.
 *
 * Kept here, beside the screens that draw it, rather than in `src/lib/api/queries.ts` (which
 * says "Issued" for the same state the list's tab calls "Waiting for a reply"). An issued
 * query is a letter that is waiting for a reply, and that is what it is called wherever it is
 * listed.
 */
export const STATUS_WORD: Record<QueryStatus, string> = {
  DRAFT: "Draft",
  ISSUED: "Waiting for a reply",
  REPLIED: "Replied",
  CLOSED: "Closed",
  WITHDRAWN: "Withdrawn",
};

/**
 * Where a row of a list opens: the reply itself once there is one, because that is what somebody
 * opening it has come to read, and the top of the letter until then.
 */
export function queryRowHref(query: {
  id: string;
  replyState: QueryReplyState;
}): string {
  const replied =
    query.replyState === "replied_on_time" ||
    query.replyState === "replied_late";
  return queryHref(query.id) + (replied ? "#reply" : "");
}

/**
 * One dot and one word for where a query stands.
 *
 * "No reply in time" is a label about a clock and never a finding (a missing reply can be a missed
 * notification, leave, or a phone with no data), so it is in the same ochre as anything else that
 * is waiting for somebody here, and never red.
 */
export function queryStanding(
  query: { status: QueryStatus; replyState: QueryReplyState | null },
  /** The reader is the person it was sent to, so what waits is the other way round. */
  mine = false,
): { word: string; tone: StatusTone } {
  if (query.status === "ISSUED") {
    if (query.replyState === "no_reply_by_deadline")
      return { word: "No reply in time", tone: "waiting" };
    return mine
      ? { word: "Waiting for your reply", tone: "waiting" }
      : { word: STATUS_WORD.ISSUED, tone: "moving" };
  }
  return {
    word: STATUS_WORD[query.status],
    tone: query.status !== "REPLIED" ? "quiet" : mine ? "moving" : "waiting",
  };
}
