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

/* ------------------------------------------------------------------ the Owner and the HR manager */

/**
 * The two people a period leaves out of its own appraisal unless it is told otherwise, and the words for
 * the choice, written once for the draft's Settings tab and the Start dialog.
 *
 * The Start dialog carries them because a round for the HR team is the case that needs one: the HR
 * manager is the one person such a round would otherwise skip, and a dialog that offered the job role
 * and not the switch made a period nobody could start.
 */
export const APPRAISE_OWNER_LABEL = "Appraise the Owner in this period";
export const APPRAISE_HR_MANAGER_LABEL =
  "Appraise the HR manager in this period";
export const LEFT_OUT_HELP =
  "Off for both by default. Whoever is left out still appraises their own team. They just do not get a form of their own, so they are not left with no score.";

/* ------------------------------------------------------------------ who a period covers, before it starts */

/** The sentence under Start, saying who gets a form. A count of nobody never reaches it: Start is shut. */
export function startQuestion(
  people: number | null,
  narrowed: boolean,
): string {
  const rest =
    "their form today, and the questions cannot be changed once it starts, so add any more first.";
  if (people !== null && people > 0) {
    return `${people === 1 ? "1 person gets" : `${String(people)} people get`} ${rest}`;
  }
  /* The count is not known to this reader (or the server). A period that narrows must not say "everyone". */
  return narrowed ? `Everyone it covers gets ${rest}` : `Everyone gets ${rest}`;
}

/**
 * The "Who appraises whom" line of the Get ready list: how many people the period would give a form to,
 * then the line it always had.
 *
 * `people` is the appraiser map's own count (`counts.people`): the whole group the period covers, not the
 * rows with something wrong. `null` is "not known" (a reader without the map, a server that sends none),
 * and the line is then exactly what it was: a count that was never read is not a count of nobody.
 * `narrowed` is whether departments, a group or either switch limit the period, so the count says where
 * the limit is set.
 *
 * **Nobody is not done.** The server refuses to start a period that covers nobody, so the step says so
 * here, before Start, and names the one thing that most often does it: the HR manager and the Owner are
 * left out unless a switch says otherwise.
 */
export function appraisersStep(
  people: number | null,
  narrowed: boolean,
  base: string,
): { done: boolean; detail: string } {
  if (people === null) return { done: true, detail: base };
  if (people === 0) {
    return {
      done: false,
      detail:
        "Nobody would get a form. Nobody matches who this period is for. The HR manager and the Owner are left out unless you switch them on, under Who is appraised on the Settings tab.",
    };
  }
  const gets = `${people === 1 ? "1 person gets" : `${String(people)} people get`} a form`;
  return {
    done: true,
    detail: narrowed
      ? `${gets}, as limited under Who is appraised on the Settings tab. ${base}`
      : `${gets}. ${base}`,
  };
}
