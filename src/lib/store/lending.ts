"use client";

import { useCallback } from "react";
import { ApiError } from "@/lib/api/client";
import { lendingApi, type ApiLendingPolicy } from "@/lib/api/lending";
import { useFetched } from "@/lib/use-fetched";
import { useSession } from "./session";

/**
 * Lender loans, connected only.
 *
 * No demo mode, for the same reason Pay early has none and worse: a demo would
 * show somebody an invented limit, an invented lender and an offer to lend them
 * money. There is no version of that which is not a promise about money.
 *
 * Each read takes `active`, because the API refuses a read the caller has no
 * permission for, and a screen that asks anyway shows a refusal it caused. The
 * screens pass what they already know about the person.
 */

const OFFLINE =
  "Borrowing needs the API. There is no demo version: it would mean showing " +
  "somebody an invented limit and offering to lend them money that does not exist.";

/** What somebody has, can borrow and has been offered. Their own; no permission. */
export function useMyLending() {
  const { isConnected } = useSession();
  const load = useCallback((signal: AbortSignal) => lendingApi.me(signal), []);
  return useFetched("lending-me", isConnected, load);
}

/** The company's side: policy and the lenders it has been offered. `MANAGE_LENDING`. */
export function useCompanyLending(active: boolean) {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) => lendingApi.company(signal),
    [],
  );
  return useFetched("lending-company", isConnected && active, load);
}

/** Applications waiting on the pilot reviewer. `REVIEW_LOAN_APPLICATIONS`. */
export function useReviewQueue(active: boolean) {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) => lendingApi.reviewQueue(signal),
    [],
  );
  return useFetched("lending-review", isConnected && active, load);
}

/** What each run owes each lender. Payroll. */
export function useRemittances(active: boolean) {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) => lendingApi.remittances(signal),
    [],
  );
  return useFetched("lending-remittances", isConnected && active, load);
}

export function useRemittance(id: string | null) {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) => lendingApi.remittance(id ?? "", signal),
    [id],
  );
  return useFetched(
    `lending-remittance|${id ?? ""}`,
    isConnected && id !== null,
    load,
  );
}

export function useLendingMutations() {
  const { isConnected } = useSession();
  const guard = useCallback(() => {
    if (!isConnected) throw new ApiError(0, "offline", OFFLINE);
  }, [isConnected]);

  return {
    available: isConnected,
    refusal: OFFLINE,
    consent: useCallback(
      async (bvn: string, consentVersion: string) => {
        guard();
        return lendingApi.consent({ bvn, consentVersion });
      },
      [guard],
    ),
    apply: useCallback(
      async (body: Parameters<typeof lendingApi.apply>[0]) => {
        guard();
        return lendingApi.apply(body);
      },
      [guard],
    ),
    acceptOffer: useCallback(
      async (offerId: string) => {
        guard();
        return lendingApi.acceptOffer(offerId);
      },
      [guard],
    ),
    setPolicy: useCallback(
      async (patch: Partial<ApiLendingPolicy>) => {
        guard();
        return lendingApi.setPolicy(patch);
      },
      [guard],
    ),
    acceptAgreement: useCallback(
      async (
        lenderId: string,
        body: { agreementVersion: string; employerGuarantee?: boolean },
      ) => {
        guard();
        return lendingApi.acceptAgreement(lenderId, body);
      },
      [guard],
    ),
    review: useCallback(
      async (id: string, decision: "approve" | "decline", note?: string) => {
        guard();
        return lendingApi.review(id, {
          decision,
          ...(note ? { note } : {}),
        });
      },
      [guard],
    ),
    adviceCsv: useCallback(
      async (id: string) => {
        guard();
        return lendingApi.adviceCsv(id);
      },
      [guard],
    ),
  };
}
