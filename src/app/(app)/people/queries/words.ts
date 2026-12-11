import type { QueryStatus } from "@/lib/api/queries";

/**
 * The words the register and the person's list use for where a query stands: one name per state.
 *
 * Kept here, beside the screens that draw it, rather than in `src/lib/api/queries.ts` (which
 * says "Issued" for the same state the register's tab calls "Waiting for a reply"). An issued
 * query is a letter that is waiting for a reply, and that is what it is called wherever it is
 * listed. The detail page's own constants are not touched.
 */
export const STATUS_WORD: Record<QueryStatus, string> = {
  DRAFT: "Draft",
  ISSUED: "Waiting for a reply",
  REPLIED: "Replied",
  CLOSED: "Closed",
  WITHDRAWN: "Withdrawn",
};
