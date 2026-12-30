"use client";

import { useMemo } from "react";
import type { ApiInterview } from "@/lib/api/recruitment";
import { candidateHref } from "@/lib/hiring/candidate-href";
import { demoPlan, demoRoster } from "@/lib/hiring/interviews/demo-gateway";
import { viewOf } from "@/lib/hiring/interviews/demo-ops";
import { useDemoInterviews } from "@/lib/hiring/interviews/demo-store";
import type { InterviewView } from "@/lib/hiring/interviews/model";
import { splitScheduled } from "@/lib/hiring/interviews/timing";
import { useInterviewsGateway } from "@/lib/hiring/interviews/use-interviews";
import { cardById } from "@/lib/mock/hiring";
import { useInterviews, useRequisitions } from "@/lib/store/recruitment";
import { useSession } from "@/lib/store/session";

/**
 * Every interview in the company, sorted by what has to be done about it.
 *
 * ## Sorted by the clock, not by the word on it
 *
 * The API calls an interview SCHEDULED until somebody says how it went, so one from last
 * month is still "scheduled". What is coming up is what has not ended yet; the rest of
 * them need closing (U91 / PERF-11).
 *
 * ## "No scorecard yet" is what the API can say
 *
 * It holds a scorecard only once somebody hands one in, so nobody is ever listed as
 * owing one. An interview that took place with none in is the nearest true thing.
 */

export type DiaryRow = {
  view: InterviewView;
  /** The candidate's page. */
  href: string;
  jobHref: string | null;
  /** How many scorecards are in. */
  scorecards: number;
};

const HOUR = 3_600_000;
/** The longest an interview can be: one that started this long ago may not be over. */
const LONGEST = 8 * HOUR;
const LIMIT = 100;

const iso = (time: number): string => new Date(time).toISOString();

/** The hour it is, so asking again only happens when the answer could differ. */
const useHour = (): number => {
  const gateway = useInterviewsGateway();
  return Math.floor(Date.parse(gateway.now()) / HOUR) * HOUR;
};

/** The API's list has no job title, only the job's id: the titles are read once. */
function useRow(): (interview: ApiInterview) => DiaryRow {
  const { requisitions } = useRequisitions({ pageSize: 200 });
  const titles = useMemo(
    () => new Map(requisitions.map((job) => [job.id, job.jobTitle])),
    [requisitions],
  );
  return (interview) => ({
    view: {
      id: interview.id,
      applicationId: interview.applicationId,
      candidateName: interview.candidateName,
      role: titles.get(interview.requisitionId) ?? null,
      kind: interview.kind,
      scheduledFor: interview.scheduledFor,
      durationMins: interview.durationMins,
      status: interview.status,
      location: interview.location,
      joinUrl: interview.joinUrl ?? null,
      timeZone: interview.timeZone ?? null,
      stageName: null,
      panelists: [],
      sequence: interview.calendarSequence ?? 0,
      notices: null,
      cancelReason: null,
    },
    href: candidateHref(interview.applicationId, "application"),
    jobHref: `/hiring/requisitions/${interview.requisitionId}`,
    scorecards: interview.scorecardsSubmitted,
  });
}

/** The practice book: whatever was booked in this browser, in the same shape. */
function useDemoRows(): DiaryRow[] {
  const book = useDemoInterviews();
  return book.interviews.flatMap((interview) => {
    const card = cardById(interview.applicationId);
    if (!card) return [];
    const view = viewOf(interview, demoRoster(), demoPlan());
    return [
      {
        view,
        href: candidateHref(card.id, "application"),
        jobHref: `/hiring/requisitions/${card.requisitionId}`,
        scorecards: view.panelists.filter((person) => person.submitted).length,
      },
    ];
  });
}

const bySoonest = (a: DiaryRow, b: DiaryRow): number =>
  Date.parse(a.view.scheduledFor) - Date.parse(b.view.scheduledFor);
const byLatest = (a: DiaryRow, b: DiaryRow): number => bySoonest(b, a);

const byClock = (rows: readonly DiaryRow[], now: number) => {
  const split = splitScheduled(
    rows.map((row) => ({
      row,
      scheduledFor: row.view.scheduledFor,
      durationMins: row.view.durationMins,
    })),
    now,
  );
  return {
    upcoming: split.upcoming.map((one) => one.row),
    toClose: split.toClose.map((one) => one.row),
  };
};

/** What is coming up, and what is waiting for somebody to finish it. */
export function useDiary() {
  const { isConnected } = useSession();
  const gateway = useInterviewsGateway();
  const now = Date.parse(gateway.now());
  const hour = useHour();
  const toRow = useRow();
  const demo = useDemoRows();
  const newestFirst = { sort: "scheduledFor", order: "desc" } as const;

  const soon = useInterviews({
    status: "SCHEDULED",
    from: iso(hour - LONGEST),
    pageSize: LIMIT,
  });
  const late = useInterviews({
    status: "SCHEDULED",
    to: iso(hour + HOUR),
    pageSize: LIMIT,
    ...newestFirst,
  });
  const done = useInterviews({
    status: "COMPLETED",
    pageSize: LIMIT,
    ...newestFirst,
  });

  const scheduled = isConnected
    ? null
    : demo.filter((row) => row.view.status === "SCHEDULED");
  const upcoming = byClock(scheduled ?? soon.interviews.map(toRow), now);
  const overdue = byClock(scheduled ?? late.interviews.map(toRow), now);
  const unscored = (
    isConnected
      ? done.interviews.map(toRow)
      : demo.filter((row) => row.view.status === "COMPLETED")
  ).filter((row) => row.scorecards === 0);

  return {
    comingUp: upcoming.upcoming.sort(bySoonest),
    toFinish: [...overdue.toClose, ...unscored].sort(byLatest),
    loading: soon.loading || late.loading || done.loading,
    error: soon.error ?? late.error ?? done.error,
    reload: () => {
      soon.reload();
      late.reload();
      done.reload();
    },
  };
}

/** What is over and finished with: it took place and was scored, was called off, or nobody came. */
export function usePastInterviews(size: number) {
  const { isConnected } = useSession();
  const toRow = useRow();
  const demo = useDemoRows();
  const params = {
    pageSize: Math.min(size, 200),
    sort: "scheduledFor",
    order: "desc",
  } as const;
  const done = useInterviews({ status: "COMPLETED", ...params });
  const off = useInterviews({ status: "CANCELLED", ...params });
  const missed = useInterviews({ status: "NO_SHOW", ...params });
  const lists = [done, off, missed];

  const rows = (
    isConnected
      ? lists.flatMap((list) => list.interviews.map(toRow))
      : demo.filter((row) => row.view.status !== "SCHEDULED")
  )
    .filter((row) => row.view.status !== "COMPLETED" || row.scorecards > 0)
    .sort(byLatest);

  return {
    rows,
    /** The server holds more than was asked for. */
    more: lists.some((list) => list.total > list.interviews.length),
    loading: lists.some((list) => list.loading),
    error: lists.find((list) => list.error)?.error ?? null,
    reload: () => lists.forEach((list) => list.reload()),
  };
}
