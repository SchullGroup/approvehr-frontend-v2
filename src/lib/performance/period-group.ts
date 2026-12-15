import type { ApiCycle } from "@/lib/api/performance";

/**
 * Which group of people a period appraises, beside its departments: only the people who lead
 * others, chosen job roles, chosen teams. The words and the small rules, written once, so the Start
 * dialog, the draft's controls and the started period's summary cannot describe different things.
 *
 * Nothing here decides who is in the group. That is the API's (`periodSubjectsWhere`), read when
 * the period starts; this file only says what was chosen.
 */

/** What was chosen, with every list as ids. */
export type PeriodGroup = {
  managersOnly: boolean;
  jobRoleIds: readonly string[];
  teamIds: readonly string[];
};

/**
 * The group a period reports, or `null` when the server said nothing about it.
 *
 * Absent is not "everybody": a server that predates the setting sends none of the three, and a screen
 * that drew a control for it would look saved and move nobody. A server that sends any one of them has
 * all three (they travel together), and an absent one inside it reads as "no limit".
 */
export function groupOf(
  period: Pick<ApiCycle, "appraiseManagersOnly" | "jobRoleIds" | "teamIds">,
): PeriodGroup | null {
  if (
    period.appraiseManagersOnly === undefined &&
    period.jobRoleIds === undefined &&
    period.teamIds === undefined
  ) {
    return null;
  }
  return {
    managersOnly: period.appraiseManagersOnly === true,
    jobRoleIds: period.jobRoleIds ?? [],
    teamIds: period.teamIds ?? [],
  };
}

/** Whether the group narrows anything. */
export function hasGroup(group: PeriodGroup): boolean {
  return (
    group.managersOnly ||
    group.jobRoleIds.length > 0 ||
    group.teamIds.length > 0
  );
}

/** The sentence beside the switch: what "leads others" means, in the product's own words. */
export const MANAGERS_ONLY_HELP =
  "A manager is anybody somebody reports to, who leads a team, or who heads a department. Everybody else gets no form in this period.";

/** One line saying how the choices combine, said where more than one can be set. */
export const GROUP_COMBINES =
  "Each choice narrows the others: a person has to match every one that is set. Within a list, matching any one is enough.";

/** Why a started period reads and does not change. */
export const GROUP_FIXED =
  "Who a period appraises was fixed when it started, because forms were written for the people it covered. Start another period to appraise a different group.";

/**
 * A list with one id switched on or off, in the order it was in. Not a set: the order is what the
 * period holds, and a re-save of the same choice must send what is stored.
 */
export function toggled(
  list: readonly string[],
  id: string,
  on: boolean,
): string[] {
  const without = list.filter((one) => one !== id);
  return on ? [...without, id] : without;
}

/** The count in a closed section's header: nothing chosen reads as the default, not as zero. */
export function listMeta(count: number, any: string): string {
  return count === 0 ? any : `${String(count)} chosen`;
}

/**
 * What the period appraises, in words, for a started period's page: "Only people who lead others,
 * job roles Engineer and Analyst, team Platform". `null` when nothing narrows, which the page says
 * nothing about (its departments row already says "The whole company").
 *
 * An id the catalogue does not list (archived, or gone) is named as such and never dropped, so the
 * sentence never claims a smaller group than the period holds.
 */
export function groupSentence(
  group: PeriodGroup,
  names: {
    jobRole: (id: string) => string | undefined;
    team: (id: string) => string | undefined;
  },
): string | null {
  if (!hasGroup(group)) return null;
  const list = (items: string[]): string =>
    items.length <= 1
      ? (items[0] ?? "")
      : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1] ?? ""}`;
  const parts: string[] = [];
  if (group.managersOnly) parts.push("Only people who lead others");
  if (group.jobRoleIds.length > 0) {
    const named = group.jobRoleIds.map(
      (id) => names.jobRole(id) ?? "a job role that is not listed",
    );
    parts.push(
      `${group.jobRoleIds.length === 1 ? "job role" : "job roles"} ${list(named)}`,
    );
  }
  if (group.teamIds.length > 0) {
    const named = group.teamIds.map(
      (id) => names.team(id) ?? "a team that is not listed",
    );
    parts.push(
      `${group.teamIds.length === 1 ? "team" : "teams"} ${list(named)}`,
    );
  }
  return parts.join(", ");
}
