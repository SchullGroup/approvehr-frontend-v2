import type { AppraiserRulePrecedence } from "@/lib/api/appraiser-rule-options";

/**
 * The words on the two company settings for the appraiser rules, and nothing that decides one.
 *
 * What a setting does *today*, and how many people it changes, is the server's sentence and the server's
 * count (`ApiAppraiserRuleOptions`), drawn as they came. What is written here is the name of a control,
 * what pressing it will do, and what it says afterwards: the words a person needs to choose, and no
 * claim about anybody's appraiser.
 *
 * One word per idea, as everywhere in Performance: **rule** for who appraises a whole group, **team** and
 * **job role** for the two kinds of group that can disagree, **department** and **sub-department** for the
 * tree, **appraiser** for the person who appraises.
 */

/** The tab. */
export const APPRAISERS_TAB = "Appraisers";

/** What somebody who may not change settings is told: the server refuses them the read, so there is nothing to draw. */
export const MANAGE_ONLY =
  "Only people who manage settings can see and change these choices.";

/** The card's one line above both settings, so a reader knows what they are about. */
export const APPRAISERS_INTRO =
  "Two choices about how an appraiser rule reaches people. A rule is written on Who appraises whom, for a team, a job role or a department.";

/* ----------------------------------------------------------------- departments reach sub-departments */

export const REACH_LABEL =
  "A department's rule also covers the departments below it";

export const REACH_NOTE =
  "Off, a rule written for a department is for the people whose own department it is. On, it also covers its sub-departments, and the nearest department with a rule decides, so a sub-department with a rule of its own keeps it.";

export const REACH_ON_TITLE = "Let department rules reach sub-departments?";

export const REACH_ON_BODY =
  "A rule written for a department will also give an appraiser to everybody in the departments below it, unless one of those has a rule of its own. A period reads this when it starts. One that is running keeps the appraisers it was given.";

export const REACH_ON_CONFIRM = "Turn on";

export const reachSavedTitle = (on: boolean): string =>
  on
    ? "Department rules now reach sub-departments"
    : "Department rules stay with their own department";

/* ----------------------------------------------------------------------- which rule wins */

export const PRECEDENCE_LABEL =
  "When a team rule and a job role rule name different appraisers";

export const PRECEDENCE_NOTE =
  "A person can be covered by a team rule and a job role rule at once. If they name different appraisers, this decides what happens. Two team rules that disagree, or two job role rules, are always listed for you to resolve, whatever is chosen here.";

/** What the select offers, in the order it is read. */
export const PRECEDENCE_OPTIONS: readonly {
  value: AppraiserRulePrecedence;
  label: string;
}[] = [
  { value: "CONFLICT", label: "Use neither, and list the person" },
  { value: "TEAM", label: "The team's rule wins" },
  { value: "JOB_ROLE", label: "The job role's rule wins" },
];

export const precedenceLabel = (value: AppraiserRulePrecedence): string =>
  PRECEDENCE_OPTIONS.find((one) => one.value === value)?.label ?? value;

/**
 * Whether choosing this asks first. Letting a level win changes whose rule is used for people who were
 * listed for you to resolve, so it asks. Going back to "use neither" is what every company had: one press.
 */
export const precedenceAsks = (value: AppraiserRulePrecedence): boolean =>
  value !== "CONFLICT";

export const precedenceConfirmTitle = (
  value: AppraiserRulePrecedence,
): string =>
  value === "TEAM"
    ? "Let the team's rule win?"
    : "Let the job role's rule win?";

export const precedenceConfirmBody = (
  value: AppraiserRulePrecedence,
): string => {
  const winner = value === "TEAM" ? "team's" : "job role's";
  const other = value === "TEAM" ? "job role's" : "team's";
  return `For a person covered by a team rule and a job role rule that name different appraisers, the ${winner} rule will be used and the ${other} set aside. A period reads this when it starts. One that is running keeps the appraisers it was given.`;
};

export const PRECEDENCE_CONFIRM = "Choose";

export const precedenceSavedTitle = (value: AppraiserRulePrecedence): string =>
  value === "CONFLICT"
    ? "Neither rule wins when they disagree"
    : value === "TEAM"
      ? "The team's rule wins when they disagree"
      : "The job role's rule wins when they disagree";

/* ------------------------------------------------------------------------ the pointer from the rules */

/**
 * A line on the Rules card of Who appraises whom, because the two choices change what its list reads. The link
 * beside it says where, so the sentence does not.
 */
export const RULES_POINTER =
  "Whether a department's rule reaches its sub-departments, and which rule wins when a team rule and a job role rule disagree, are company settings.";

export const RULES_POINTER_LINK = "Open Appraisers";
