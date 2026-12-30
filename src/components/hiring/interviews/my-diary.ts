"use client";

import type { MyInterviewRow } from "@/lib/hiring/comms/model";
import { scorecardDue, stillToCome } from "@/lib/hiring/interviews/due";
import { useInterviewsGateway } from "@/lib/hiring/interviews/use-interviews";
import { usePipelineGateway } from "@/lib/hiring/pipeline/use-pipeline";
import { useLoaded } from "@/lib/use-loaded";

/**
 * The interviews somebody was asked to run, sorted by what they have to do.
 *
 * Which are theirs is the API's answer, never this screen's. A scorecard is due once the
 * interview is over: it took place, or its time has passed.
 */
export function useMyDiary() {
  const gateway = usePipelineGateway();
  const clock = useInterviewsGateway();
  const now = Date.parse(clock.now());
  const mine = useLoaded(`my-interviews:${gateway.mode}:all`, true, (signal) =>
    gateway.mine.interviews(
      { awaitingMyScorecard: false, page: 1, pageSize: 100 },
      signal,
    ),
  );
  const rows = [...(mine.data?.rows ?? [])].sort(
    (a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor),
  );
  const owes = (row: MyInterviewRow): boolean =>
    !row.scorecardIn && scorecardDue(row, now);
  const comingUp = rows.filter((row) => stillToCome(row, now));
  const toScore = rows.filter(owes);
  return {
    comingUp,
    toScore,
    past: rows
      .filter((row) => !comingUp.includes(row) && !toScore.includes(row))
      .reverse(),
    loading: mine.loading,
    error: mine.error,
    reload: mine.reload,
  };
}
