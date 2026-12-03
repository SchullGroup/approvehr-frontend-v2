"use client";

import { useCallback } from "react";
import type { ApiError } from "@/lib/api/client";
import { performanceApi, type ApiReview } from "@/lib/api/performance";
import { useFetched } from "@/lib/use-fetched";
import { useSession } from "./session";

/**
 * Every appraisal form written about one person in one period: their own, each
 * manager's and the peer feedback, as the API lists them for this reader.
 *
 * Its own read and its own failure. The person's score and this list are two
 * requests that can fail apart (the list is narrowed to what the reader may open,
 * the score has its own rule), so a failed list must not blank the score above it.
 *
 * A person has a handful of forms in a period, so one page of fifty is the whole
 * answer and nothing here pages.
 */
export function usePersonReviews(
  cycleId: string | null,
  employeeId: string | null,
  enabled: boolean,
): {
  reviews: ApiReview[] | null;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
} {
  const { isConnected } = useSession();
  const active =
    cycleId !== null && employeeId !== null && enabled && isConnected;

  const load = useCallback(
    async (signal: AbortSignal) => {
      const answer = await performanceApi.reviews(
        {
          cycleId: cycleId ?? "",
          subjectId: employeeId ?? "",
          pageSize: 50,
        },
        signal,
      );
      return answer.data;
    },
    [cycleId, employeeId],
  );

  const fetched = useFetched<ApiReview[]>(
    `person-reviews|${cycleId ?? "none"}|${employeeId ?? "none"}`,
    active,
    load,
  );

  return {
    reviews: isConnected ? fetched.data : null,
    loading: isConnected ? fetched.loading : false,
    error: isConnected ? fetched.error : null,
    reload: fetched.reload,
  };
}
