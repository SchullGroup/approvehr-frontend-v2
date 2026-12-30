import type { ApiGoal } from "@/lib/api/performance";
import {
  COMPANY_KEY,
  departmentKeyOf,
  NO_DEPARTMENT_KEY,
  type OwnerDepartments,
} from "@/lib/performance/objectives-by-department";
import { approvalWords } from "@/lib/performance/objective-queue";
import type { StatusTone } from "@/components/ui/ledger";
import { goalFacts, shownStatus } from "../goal-facts";

/**
 * Where an objective stands, in one word. Until it is agreed that is the
 * agreement; after, it is how the work is going. Two badges side by side made
 * the reader put the two together.
 */
export type Standing =
  | "draft"
  | "declined"
  | "refused"
  | "waiting"
  | "agreed"
  | "on-track"
  | "at-risk"
  | "off-track"
  | "done";

const TONE: Record<Standing, StatusTone> = {
  draft: "quiet",
  declined: "waiting",
  refused: "quiet",
  waiting: "waiting",
  agreed: "quiet",
  "on-track": "moving",
  "at-risk": "waiting",
  "off-track": "waiting",
  done: "good",
};

/** What needs somebody first, then what is moving, then what is finished. */
const ORDER: readonly Standing[] = [
  "off-track",
  "at-risk",
  "declined",
  "draft",
  "waiting",
  "agreed",
  "on-track",
  "done",
  "refused",
];

export function standingOf(goal: ApiGoal): Standing {
  if (goal.status === "DONE") return "done";
  if (goal.approval === "DRAFT") return "draft";
  if (goal.approval === "NEEDS_REVISION") return "declined";
  if (goal.approval === "REJECTED") return "refused";
  if (goal.approval === "AWAITING_APPROVAL") return "waiting";
  const shown = shownStatus(goal);
  if (shown === "OFF_TRACK") return "off-track";
  if (shown === "AT_RISK") return "at-risk";
  if (shown === "ON_TRACK") return "on-track";
  return "agreed";
}

export function standingWords(goal: ApiGoal): {
  words: string;
  tone: StatusTone;
} {
  const standing = standingOf(goal);
  const words =
    standing === "done"
      ? "Done"
      : standing === "on-track"
        ? "On track"
        : standing === "at-risk"
          ? "At risk"
          : standing === "off-track"
            ? "Off track"
            : approvalWords(goal);
  return { words, tone: TONE[standing] };
}

/* ------------------------------------------------------ the line of facts -- */

/** The readings somebody narrows to. "Behind" is at risk and off track together. */
export type Narrow =
  "on-track" | "behind" | "done" | "agreed" | "waiting" | "declined" | "draft";

export const NARROW_LABEL: Record<Narrow, string> = {
  "on-track": "On track",
  behind: "Behind",
  done: "Done",
  agreed: "Agreed, nothing recorded",
  waiting: "Waiting to be agreed",
  declined: "Declined",
  draft: "Draft",
};

export function matchesNarrow(goal: ApiGoal, narrow: Narrow): boolean {
  const standing = standingOf(goal);
  if (narrow === "behind") {
    return standing === "at-risk" || standing === "off-track";
  }
  if (narrow === "declined") {
    return standing === "declined" || standing === "refused";
  }
  return standing === narrow;
}

export type ListFact = { narrow: Narrow | null; words: string };

/**
 * How many, and how they are going. A reading nobody is in is left out, so a
 * new list says one thing and a finished one says two.
 */
export function listFacts(goals: readonly ApiGoal[]): ListFact[] {
  if (goals.length === 0) return [];
  const count = (narrow: Narrow) =>
    goals.filter((goal) => matchesNarrow(goal, narrow)).length;
  const said: [Narrow, string][] = [
    ["on-track", "on track"],
    ["behind", "behind"],
    ["done", "done"],
    ["waiting", "waiting to be agreed"],
    ["declined", "declined"],
  ];
  const drafts = count("draft");
  return [
    {
      narrow: null,
      words:
        goals.length === 1
          ? "1 objective"
          : `${String(goals.length)} objectives`,
    },
    ...said.flatMap(([narrow, words]) => {
      const many = count(narrow);
      return many === 0 ? [] : [{ narrow, words: `${String(many)} ${words}` }];
    }),
    ...(drafts === 0
      ? []
      : [
          {
            narrow: "draft" as const,
            words: drafts === 1 ? "1 draft" : `${String(drafts)} drafts`,
          },
        ]),
  ];
}

/* ------------------------------------------------------ order and headings -- */

export type SortKey = "title" | "owner" | "progress" | "status" | "updated";
export type Sort = { by: SortKey; order: "asc" | "desc" };

export const ownerWords = (goal: ApiGoal): string =>
  goal.ownerName ??
  goal.departmentName ??
  (goal.companyWide ? "Whole company" : "No owner");

/** Unread sorts as below zero: nothing recorded is not the same as 0%. */
const progressOf = (goal: ApiGoal): number => {
  const { progress, reads } = goalFacts(goal);
  return reads?.read === 0 ? -1 : progress;
};

export function sortObjectives(
  goals: readonly ApiGoal[],
  sort: Sort,
): ApiGoal[] {
  const way = sort.order === "asc" ? 1 : -1;
  const compare = (a: ApiGoal, b: ApiGoal): number => {
    switch (sort.by) {
      case "title":
        return a.title.localeCompare(b.title);
      case "owner":
        return ownerWords(a).localeCompare(ownerWords(b));
      case "progress":
        return progressOf(a) - progressOf(b);
      case "status":
        return ORDER.indexOf(standingOf(a)) - ORDER.indexOf(standingOf(b));
      case "updated":
        return a.updatedAt.localeCompare(b.updatedAt);
    }
  };
  return [...goals].sort(
    (a, b) => way * compare(a, b) || a.title.localeCompare(b.title),
  );
}

export type ObjectiveGroup = { key: string; name: string; goals: ApiGoal[] };

/**
 * The list as it opens: the reader's own first (when it is not a whole-company
 * list), the company's, then each department by name. Inside a department its
 * own objectives come before its people's.
 */
export function groupObjectives(
  goals: readonly ApiGoal[],
  {
    owners,
    departments,
    meId,
  }: {
    owners: OwnerDepartments;
    departments: readonly { id: string; name: string }[];
    /** Set to put this person's own objectives in a group of their own. */
    meId: string | null;
  },
): ObjectiveGroup[] {
  const names = new Map(departments.map((one) => [one.id, one.name]));
  for (const goal of goals) {
    if (goal.departmentId && goal.departmentName) {
      names.set(goal.departmentId, goal.departmentName);
    }
  }
  const groups = new Map<string, ObjectiveGroup>();
  const rung = (goal: ApiGoal) => (goal.ownerId === null ? 0 : 1);
  const sorted = [...goals].sort(
    (a, b) => rung(a) - rung(b) || a.title.localeCompare(b.title),
  );
  for (const goal of sorted) {
    const mine = meId !== null && goal.ownerId === meId;
    const key = mine ? "mine" : departmentKeyOf(goal, owners);
    const name = mine
      ? "Yours"
      : key === COMPANY_KEY
        ? "Whole company"
        : key === NO_DEPARTMENT_KEY
          ? "No department"
          : (names.get(key) ?? "A department no longer listed");
    const group = groups.get(key) ?? { key, name, goals: [] };
    group.goals.push(goal);
    groups.set(key, group);
  }
  const place = (key: string) =>
    key === "mine"
      ? 0
      : key === COMPANY_KEY
        ? 1
        : key === NO_DEPARTMENT_KEY
          ? 3
          : 2;
  return [...groups.values()].sort(
    (a, b) => place(a.key) - place(b.key) || a.name.localeCompare(b.name),
  );
}

/** Every department that has an objective in this list, for the filter. */
export function departmentChoices(
  goals: readonly ApiGoal[],
  owners: OwnerDepartments,
  departments: readonly { id: string; name: string }[],
): { key: string; name: string }[] {
  return groupObjectives(goals, { owners, departments, meId: null }).map(
    ({ key, name }) => ({ key, name }),
  );
}
