import { useCallback } from "react";
import { useCan } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";

/**
 * Whether this person may open somebody's staff record.
 *
 * The API's own rule for reading one: `VIEW_SALARIES`, or it is yours. A record
 * carries pay, so a line manager reads their team's days and requests without being
 * able to open anybody, and every name on those pages was a link to "You cannot
 * open this record". Ask here before making a name a link.
 */
export function useOpensRecord(): (employeeId: string) => boolean {
  const { employeeId: own } = useSession();
  const any = useCan("VIEW_SALARIES");
  return useCallback((id: string) => any || id === own, [any, own]);
}
