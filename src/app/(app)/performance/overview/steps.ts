import { dayOf, type ApiCycle, type ApiGoal } from "@/lib/api/performance";
import type { ApiCycleReport, ApiReview } from "@/lib/api/performance";
import { dueLabel } from "@/lib/performance/due-time";
import { countsFromReport } from "@/lib/performance/stage-fill";

/**
 * What is waiting for the person reading, in the order it should be done.
 *
 * Pure, so the order is one rule that can be read and tested: the first of
 * these is the one thing the Performance page opens on, and the rest are short
 * rows under it.
 */
export type NextStep = {
  id: string;
  /** What it belongs to, small above the line: "Q3 2026". */
  about?: string;
  /** What to do, as an instruction. */
  title: string;
  /** Small facts under it: the due date, how far along it is. */
  facts: string[];
  /** The button. */
  action: string;
  href: string;
  /** Why sending would be refused now, in the server's own words. */
  blocked?: string | null;
};

/** Who has still to write about the reader, in one period. */
export type Appraisers = { cycleId: string; names: readonly string[] };

type Round = {
  id: string;
  cycleName: string;
  reference: string;
  sentAt?: string | null;
};

const many = (count: number, one: string, more: string) =>
  `${String(count)} ${count === 1 ? one : more}`;

const byDueDate = (a: ApiReview, b: ApiReview) =>
  (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");

/** "Due 14 Jan 2027", or "Was due" once the day has gone. */
export function dueWords(
  row: { dueDate: string | null; dueTime?: string | null },
  today: string,
): string | null {
  const day = dueLabel(row);
  if (day === null || row.dueDate === null) return null;
  return row.dueDate.slice(0, 10) < today ? `Was due ${day}` : `Due ${day}`;
}

const dueFact = (
  row: { dueDate: string | null; dueTime?: string | null },
  today: string,
) => {
  const words = dueWords(row, today);
  return words === null ? [] : [words];
};

function namesOf(goals: readonly ApiGoal[]): string {
  const names = goals.slice(0, 2).map((goal) => goal.title);
  const rest = goals.length - names.length;
  return rest > 0
    ? `${names.join(", ")} and ${String(rest)} more`
    : names.join(", ");
}

/** The reader's own things to do. Their team's appraisals are the team list's. */
export function yourSteps({
  owed,
  toAnswer,
  rounds,
  toSend,
  toAgree,
  today,
  appraisers = null,
  answered = null,
}: {
  /** Forms this person has to write, unsent. */
  owed: readonly ApiReview[];
  /** Their own final scores, neither acknowledged nor disputed. */
  toAnswer: readonly ApiReview[];
  /** Questions HR has sent them. */
  rounds: readonly Round[];
  /** Their own objectives nobody has been asked to agree. */
  toSend: readonly ApiGoal[];
  /** Other people's objectives waiting for them. */
  toAgree: number;
  /** Today in the company's timezone, as YYYY-MM-DD. */
  today: string;
  /** Who will appraise them in the period in play. */
  appraisers?: Appraisers | null;
  /** How far their own self-appraisal has got in one period, in words. */
  answered?: { cycleId: string; words: string } | null;
}): NextStep[] {
  const own = owed.filter((review) => review.kind === "SELF").sort(byDueDate);
  const peers = owed.filter((review) => review.kind === "PEER").sort(byDueDate);
  return [
    ...own.map((review) => ({
      id: review.id,
      about: review.cycleName,
      title:
        review.answerCount > 0
          ? "Finish your self-appraisal"
          : "Write your self-appraisal",
      facts: [
        ...(answered?.cycleId === review.cycleId ? [answered.words] : []),
        ...dueFact(review, today),
        ...(appraisers?.cycleId === review.cycleId &&
        appraisers.names.length > 0
          ? [`Then ${appraisers.names.join(" and ")} appraises you`]
          : []),
      ],
      action: review.answerCount > 0 ? "Continue" : "Start",
      href: `/performance/reviews/${review.id}/answer`,
      blocked: review.sendBlockedBy ?? null,
    })),
    ...rounds.map((round) => ({
      id: round.id,
      about: round.cycleName,
      title: "Answer HR about your appraisal",
      facts: [
        `Reference ${round.reference}`,
        ...(round.sentAt ? [`Sent ${dayOf(round.sentAt)}`] : []),
      ],
      action: "Answer",
      href: `/performance/review-rounds/${round.id}`,
    })),
    ...toAnswer.map((review) => ({
      id: review.id,
      about: review.cycleName,
      title: "Your score is ready",
      facts: [
        ...(review.authorName ? [`From ${review.authorName}`] : []),
        ...(review.finalisedAt
          ? [`Final on ${dayOf(review.finalisedAt)}`]
          : []),
      ],
      action: "Read and answer",
      href: `/performance/reviews/${review.id}`,
    })),
    ...(toAgree > 0
      ? [
          {
            id: "to-agree",
            title: `Agree ${many(toAgree, "objective", "objectives")}`,
            facts: [],
            action: "Open",
            href: "/performance/kpis?tab=agree",
          },
        ]
      : []),
    ...peers.map((review) => ({
      id: review.id,
      about: review.cycleName,
      title: `Give feedback on ${review.subjectName}`,
      facts: dueFact(review, today),
      action: review.answerCount > 0 ? "Continue" : "Start",
      href: `/performance/reviews/${review.id}/answer`,
      blocked: review.sendBlockedBy ?? null,
    })),
    ...(toSend.length > 0
      ? [
          {
            id: "to-send",
            title: `Send your ${toSend.length === 1 ? "objective" : many(toSend.length, "objective", "objectives")} to be agreed`,
            facts: [namesOf(toSend)],
            action: "Open",
            href: "/performance/kpis",
          },
        ]
      : []),
  ];
}

/* -------------------------------------------------------------------------- */

export type TeamStanding =
  /** Not written yet, and waiting for the reader. */
  | "to-write"
  | "started"
  /** Their own self-appraisal has to come first. */
  | "locked"
  /** Sent; the score is not final. */
  | "sent"
  /** Sent, and the period has reached the point of making it final. */
  | "to-finalise"
  | "final"
  | "acknowledged"
  | "disputed";

export type TeamRow = {
  id: string;
  personId: string;
  name: string;
  standing: TeamStanding;
  /** "4 of 12 answered" while it is being written. */
  progress?: string | null;
  /** The server's own reason it cannot be sent or started yet. */
  why?: string | null;
  /** The reader's own mark on it, once sent. */
  rating: number | null;
  href: string;
};

/** What the reader still has to do comes first, in the order it can be done. */
const ORDER: Record<TeamStanding, number> = {
  started: 0,
  "to-write": 1,
  "to-finalise": 2,
  locked: 3,
  disputed: 4,
  sent: 5,
  final: 6,
  acknowledged: 7,
};

export const isWaiting = (row: TeamRow) =>
  row.standing === "started" ||
  row.standing === "to-write" ||
  row.standing === "to-finalise";

type TeamProgress = {
  employeeId: string;
  locked: boolean;
  lockedReason: string | null;
};

/** The people one reader appraises in one period, whatever state each is in. */
export function teamRows({
  period,
  owed,
  written,
  progress,
  answeredOf,
}: {
  period: Pick<ApiCycle, "id" | "stage">;
  owed: readonly ApiReview[];
  written: readonly ApiReview[];
  progress: readonly TeamProgress[] | null;
  /** How much of one person's form is answered, in words. */
  answeredOf: (personId: string) => string | null;
}): TeamRow[] {
  const waitingOn = new Map(
    progress?.map((row) => [row.employeeId, row]) ?? [],
  );
  const rows: TeamRow[] = [
    ...owed
      .filter(
        (review) => review.kind === "MANAGER" && review.cycleId === period.id,
      )
      .map((review) => {
        const locked = waitingOn.get(review.subjectId)?.locked === true;
        const started = review.answerCount > 0;
        return {
          id: review.id,
          personId: review.subjectId,
          name: review.subjectName,
          standing: (locked
            ? "locked"
            : started
              ? "started"
              : "to-write") as TeamStanding,
          progress: started ? answeredOf(review.subjectId) : null,
          why:
            waitingOn.get(review.subjectId)?.lockedReason ??
            review.sendBlockedBy ??
            null,
          rating: review.rating,
          href: `/performance/reviews/${review.id}/answer`,
        };
      }),
    ...written
      .filter((review) => review.cycleId === period.id)
      .map((review) => ({
        id: review.id,
        personId: review.subjectId,
        name: review.subjectName,
        standing: (review.disputed
          ? "disputed"
          : review.acknowledged
            ? "acknowledged"
            : review.finalised
              ? "final"
              : period.stage === "CALIBRATION"
                ? "to-finalise"
                : "sent") as TeamStanding,
        rating: review.rating,
        href: `/performance/reviews/${review.id}`,
      })),
  ];
  return rows.sort(
    (a, b) =>
      ORDER[a.standing] - ORDER[b.standing] || a.name.localeCompare(b.name),
  );
}

/** The one thing a manager does next about their team, or nothing. */
export function teamStep(
  period: Pick<ApiCycle, "name" | "dueDate" | "dueTime">,
  rows: readonly TeamRow[],
  today: string,
): NextStep | null {
  const toWrite = rows.filter(
    (row) => row.standing === "started" || row.standing === "to-write",
  );
  const first = toWrite[0];
  if (first) {
    return {
      id: `team-${first.id}`,
      about: period.name,
      title:
        toWrite.length === 1
          ? `Appraise ${first.name}`
          : `${String(toWrite.length)} people are waiting for your appraisal`,
      facts: dueFact(period, today),
      action:
        toWrite.length === 1
          ? first.standing === "started"
            ? "Continue"
            : "Start"
          : `${first.standing === "started" ? "Continue" : "Start"} with ${first.name.split(" ")[0] ?? first.name}`,
      href: first.href,
    };
  }
  const toFinish = rows.filter((row) => row.standing === "to-finalise");
  const next = toFinish[0];
  if (!next) return null;
  return {
    id: `final-${next.id}`,
    about: period.name,
    title:
      toFinish.length === 1
        ? `Make ${next.name}'s score final`
        : `Make ${String(toFinish.length)} scores final`,
    facts: [],
    action:
      toFinish.length === 1
        ? "Open"
        : `Start with ${next.name.split(" ")[0] ?? next.name}`,
    href: next.href,
  };
}

/* -------------------------------------------------------------------------- */

const isRunning = (period: ApiCycle) =>
  period.stage !== "DRAFT" && period.stage !== "PUBLISHED";

/**
 * The period HR should look at first: the running one due soonest, then a draft
 * nobody has started. A published period needs nothing.
 */
export function leadingPeriod(
  periods: readonly ApiCycle[],
): ApiCycle | undefined {
  return openInOrder(periods)[0];
}

/** Running periods first, the one due soonest on top, then the ones not started. */
export function openInOrder(periods: readonly ApiCycle[]): ApiCycle[] {
  return periods
    .filter((period) => period.stage !== "PUBLISHED")
    .sort(
      (a, b) =>
        Number(isRunning(b)) - Number(isRunning(a)) ||
        (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
    );
}

/** Appraisals nobody has sent yet, both sides together. */
export function stillToSend(report: ApiCycleReport | null): number | null {
  const counts = countsFromReport(report);
  if (!counts) return null;
  return (
    Math.max(0, counts.self.of - counts.self.done) +
    Math.max(0, counts.manager.of - counts.manager.done)
  );
}

/** Where one period stands and what HR does next, in one line. */
export function periodStep(
  period: ApiCycle,
  report: ApiCycleReport | null,
  today: string,
): NextStep {
  const base = {
    id: period.id,
    about: period.name,
    facts: dueFact(period, today),
    href: `/performance/periods/${period.id}`,
  };
  if (period.stage === "DRAFT") {
    return { ...base, title: "Get it ready to start", action: "Continue" };
  }
  const left = stillToSend(report);
  if (left !== null && left > 0) {
    return {
      ...base,
      title: `${many(left, "appraisal", "appraisals")} still to be sent`,
      action: "See who",
    };
  }
  if (period.stage === "CALIBRATION") {
    return {
      ...base,
      title: "Check the scores and publish them",
      action: "Open",
    };
  }
  return {
    ...base,
    title:
      left === 0
        ? "Everything is in. Move it on"
        : period.stage === "SELF"
          ? "People are writing about themselves"
          : "Managers are writing",
    action: "Open",
  };
}

/* -------------------------------------------------------------------------- */

/** One period of the reader's own, everything written about them in it together. */
export type OwnPeriod = {
  cycleId: string;
  name: string;
  /** What the row opens: the appraisal written about them, or their own. */
  href: string;
  main: ApiReview;
  own: ApiReview | null;
  written: ApiReview[];
  /** Who is writing about them and has not sent it. */
  waitingFor: string[];
};

/** The reader's own record, newest period first as the server lists it. */
export function ownPeriods(
  aboutMe: readonly ApiReview[],
  waiting: Appraisers | null,
): OwnPeriod[] {
  const byCycle = new Map<string, ApiReview[]>();
  for (const review of aboutMe) {
    if (!review.submitted) continue;
    byCycle.set(review.cycleId, [
      ...(byCycle.get(review.cycleId) ?? []),
      review,
    ]);
  }
  return [...byCycle.entries()].flatMap(([cycleId, reviews]) => {
    const own = reviews.find((review) => review.kind === "SELF") ?? null;
    const written = reviews.filter((review) => review.kind !== "SELF");
    const main =
      written.find((review) => review.finalised) ?? written[0] ?? own;
    if (!main) return [];
    return [
      {
        cycleId,
        name: main.cycleName,
        href: `/performance/reviews/${main.id}`,
        main,
        own,
        written,
        waitingFor:
          waiting?.cycleId === cycleId && written.length === 0
            ? [...waiting.names]
            : [],
      },
    ];
  });
}
