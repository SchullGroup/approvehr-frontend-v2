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

/** One department's card: its name and how many objectives are under it. */
export type DepartmentTally = { key: string; name: string; count: number };

/**
 * The cards: the company's own first, then every department by name (one with
 * no objectives says so rather than being left out), then "No department" when
 * anything is under it.
 */
export function departmentTallies(
  goals: readonly ApiGoal[],
  departments: readonly { id: string; name: string }[],
  owners: OwnerDepartments,
): DepartmentTally[] {
  const counts = new Map<string, number>();
  /* A department the list does not carry (archived since, say) keeps its
     objectives on a card under the name they were filed with. */
  const names = new Map(departments.map((one) => [one.id, one.name]));
  for (const goal of goals) {
    const key = departmentKeyOf(goal, owners);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (key === COMPANY_KEY || key === NO_DEPARTMENT_KEY || names.has(key)) {
      continue;
    }
    names.set(key, goal.departmentName ?? "A department no longer listed");
  }
  const loose = counts.get(NO_DEPARTMENT_KEY) ?? 0;
  return [
    {
      key: COMPANY_KEY,
      name: "Whole company",
      count: counts.get(COMPANY_KEY) ?? 0,
    },
    ...[...names]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([key, name]) => ({ key, name, count: counts.get(key) ?? 0 })),
    ...(loose > 0
      ? [{ key: NO_DEPARTMENT_KEY, name: "No department", count: loose }]
      : []),
  ];
}
