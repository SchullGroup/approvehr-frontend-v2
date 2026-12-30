import { quarterLabel, type ApiGoal } from "@/lib/api/performance";
import {
  COMPANY_KEY,
  NO_DEPARTMENT_KEY,
  departmentKeyOf,
  type OwnerDepartments,
} from "./objectives-by-department";

/** What the "To agree" queue says about an objective, and how it is grouped. */

/** The one word a person reads for where an objective is (owner, 24 Nov). */
export function approvalWords(
  goal: Pick<ApiGoal, "approval" | "approvalLabel">,
): string {
  /* The API calls it "Sent back". The owner's word is Declined, and it is the
     one the queue's button says. */
  if (goal.approval === "NEEDS_REVISION") return "Declined";
  return goal.approvalLabel;
}

/** The period an objective is agreed for, as a key and a name. */
export function periodOf(
  goal: Pick<ApiGoal, "reviewCycleId" | "reviewCycleName" | "dueQuarter">,
): { key: string; name: string } {
  if (goal.reviewCycleId) {
    return {
      key: goal.reviewCycleId,
      name: goal.reviewCycleName ?? "An appraisal period",
    };
  }
  return {
    key: `quarter:${goal.dueQuarter ?? "none"}`,
    name: quarterLabel(goal.dueQuarter),
  };
}

/** Whose it is, in a few words: a person, a department, or the company. */
export function whoseWords(
  goal: Pick<ApiGoal, "level" | "ownerName" | "departmentName">,
): string {
  if (goal.level === "company") return "The company";
  if (goal.level === "department") {
    return goal.departmentName
      ? `${goal.departmentName}, the department`
      : "A department";
  }
  return goal.ownerName ?? "Somebody";
}

export type QueueGroup = { key: string; name: string; goals: ApiGoal[] };

/**
 * The queue under its departments: the company's first, then A to Z, each in the
 * order it arrived. By name and not by who arrived first, or answering the
 * oldest one would move every department under the reader's hand.
 */
export function groupQueue(
  goals: readonly ApiGoal[],
  owners: OwnerDepartments,
  departmentNames: ReadonlyMap<string, string>,
): QueueGroup[] {
  const groups = new Map<string, QueueGroup>();
  for (const goal of goals) {
    const key = departmentKeyOf(goal, owners);
    const name =
      key === COMPANY_KEY
        ? "Whole company"
        : key === NO_DEPARTMENT_KEY
          ? "No department"
          : (departmentNames.get(key) ??
            goal.departmentName ??
            "A department no longer listed");
    const group = groups.get(key) ?? { key, name, goals: [] };
    group.goals.push(goal);
    groups.set(key, group);
  }
  const place = (key: string) =>
    key === COMPANY_KEY ? 0 : key === NO_DEPARTMENT_KEY ? 2 : 1;
  return [...groups.values()].sort(
    (a, b) => place(a.key) - place(b.key) || a.name.localeCompare(b.name),
  );
}
