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

/* ----------------------------------------------------------------- departments reach sub-departments */

export const REACH_LABEL =
  "A department's rule also covers the departments below it";

export const REACH_NOTE =
  "Off, a rule written for a department is for the people whose own department it is. On, it also covers its sub-departments, and the nearest department with a rule decides, so a sub-department with a rule of its own keeps it.";

export const REACH_ON_TITLE = "Let department rules reach sub-departments?";

export const REACH_ON_BODY =
  "A department's rule will also cover the departments below it that have no rule of their own. " +
  "It starts with the next period; one that is running keeps its appraisers.";

export const REACH_ON_CONFIRM = "Turn on";

/* ----------------------------------------------------------------------- which rule wins */

export const PRECEDENCE_LABEL =
  "When a team rule and a job role rule name different appraisers";

/** What is offered, in the order it is read. */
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

/** Who the choice is about today, or null when it is about nobody. */
export const precedencePeopleWords = (people: number | null): string | null =>
  people !== null && people > 0
    ? `${people === 1 ? "1 person is" : `${String(people)} people are`} in that position today.`
    : null;

/* ------------------------------------------------------------------------ the pointer from the rules */

/**
 * A line on the Rules card of Who appraises whom, because the two choices change what its list reads. The link
 * beside it says where, so the sentence does not.
 */
export const RULES_POINTER =
  "Whether a department's rule reaches its sub-departments, and which rule wins when a team rule and a job role rule disagree, are company settings.";

export const RULES_POINTER_LINK = "Open Appraisers";
