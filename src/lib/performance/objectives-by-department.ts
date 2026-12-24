import type { ApiGoal } from "@/lib/api/performance";

/**
 * Which department an objective belongs to.
 *
 * A department objective names its department (`departmentId`). A personal
 * objective usually does not: the API sets `departmentId` only on a
 * department's shared target, so a personal one belongs to the department its
 * **owner** is in, read from the staff list. A company objective (nobody's,
 * no department) is the company's. An objective whose department cannot be told
 * (no department, or an owner the staff list does not have) is under "No
 * department", so every objective is in exactly one group.
 */

/** The company's own objectives. */
export const COMPANY_KEY = "company";
/** Objectives with no department. */
export const NO_DEPARTMENT_KEY = "none";

/** What the staff list says about each person: their department's id, or null. */
export type OwnerDepartments = ReadonlyMap<string, string | null | undefined>;

/** The group an objective is in. */
export function departmentKeyOf(
  goal: Pick<ApiGoal, "level" | "departmentId" | "ownerId">,
  owners: OwnerDepartments,
): string {
  if (goal.level === "company") return COMPANY_KEY;
  if (goal.departmentId) return goal.departmentId;
  const owned = goal.ownerId ? owners.get(goal.ownerId) : null;
  return owned ?? NO_DEPARTMENT_KEY;
}
