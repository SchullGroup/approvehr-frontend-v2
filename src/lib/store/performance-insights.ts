"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import {
  insightsApi,
  type ApiCycleInsights,
  type ApiOverview,
  type ApiPersonInsights,
  type OverviewOf,
} from "@/lib/api/performance-insights";
import { useFetched } from "@/lib/use-fetched";
import { useSession } from "./session";

/**
 * The summed-up results of a period, and the written summary on top of them.
 *
 * Connected only: a score is the server's, so there is nothing to sum up in this
 * browser. A failed read is no summary rather than an error on the page, which
 * still has the scores and everything written underneath.
 */

export function useCycleInsights(
  cycleId: string | null,
  enabled: boolean,
): { insights: ApiCycleInsights | null; loading: boolean } {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) => insightsApi.cycle(cycleId ?? "", signal),
    [cycleId],
  );
  const { data, loading } = useFetched(
    `cycle-insights|${cycleId ?? "none"}`,
    cycleId !== null && enabled && isConnected,
    load,
  );
  return { insights: data, loading };
}

export function usePersonInsights(
  cycleId: string,
  employeeId: string,
  enabled: boolean,
): { insights: ApiPersonInsights | null; loading: boolean } {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) => insightsApi.person(cycleId, employeeId, signal),
    [cycleId, employeeId],
  );
  const { data, loading } = useFetched(
    `person-insights|${cycleId}|${employeeId}`,
    enabled && isConnected,
    load,
  );
  return { insights: data, loading };
}

/**
 * The saved summary, and writing one.
 *
 * `settled` is whether the results are finished with: then the first person to open
 * them has it written for them, and everybody after reads the same one. Until then it
 * waits to be asked, because the answers it is made of are still coming in.
 */
export function useOverview(
  cycleId: string,
  what: OverviewOf,
  settled: boolean,
) {
  const { isConnected } = useSession();
  const about = JSON.stringify(what);
  const load = useCallback(
    (signal: AbortSignal) =>
      insightsApi.overview(cycleId, JSON.parse(about) as OverviewOf, signal),
    [cycleId, about],
  );
  const { data } = useFetched(
    `overview|${cycleId}|${about}`,
    isConnected,
    load,
  );
  const [made, setMade] = useState<ApiOverview | null>(null);
  const [writing, setWriting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const asked = useRef(false);

  const write = useCallback(async () => {
    asked.current = true;
    setWriting(true);
    setProblem(null);
    try {
      setMade(
        await insightsApi.writeOverview(
          cycleId,
          JSON.parse(about) as OverviewOf,
        ),
      );
    } catch (caught) {
      setProblem(
        caught instanceof ApiError
          ? caught.message
          : "That did not work. Try again.",
      );
    } finally {
      setWriting(false);
    }
  }, [cycleId, about]);

  const overview = made ?? data;
  const due = settled && overview?.canWrite === true && !overview.written;
  useEffect(() => {
    if (!due || asked.current) return;
    /* A tick later, so nothing is set while the effect is running. */
    const soon = setTimeout(() => void write(), 0);
    return () => clearTimeout(soon);
  }, [due, write]);

  return { overview, writing: writing || (due && !problem), problem, write };
}
