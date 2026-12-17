"use client";

import { request } from "@/lib/api/client";

/**
 * The two company settings for the appraiser rules, over the wire.
 *
 * `GET` and `PUT` on `/performance/appraiser-rule-options`.
 *
 * ## What the two settings decide
 *
 * - **Departments reach sub-departments.** Off (every company until it chooses): a department's rule is
 *   for the people whose own department it is. On: it also covers the departments below it, and the
 *   nearest department with a rule decides, so a sub-department with a rule of its own keeps it.
 * - **Which rule wins.** When a team rule and a job role rule name different appraisers for the same
 *   person: `CONFLICT` (every company until it chooses) uses neither and lists the person as an
 *   exception, `TEAM` or `JOB_ROLE` uses that level's rule and sets the other aside. Two rules at the
 *   same level that disagree stay a conflict whatever is chosen.
 *
 * A period reads both when it starts. One that is running keeps the appraisers it was given.
 *
 * ## Every sentence is the server's
 *
 * `reach.sentence`, `precedence.sentence` and `when` are drawn **as they came**, with the count of the
 * people each setting changes today. Nothing on this side works out who a rule reaches, who wins, or
 * how many people a setting touches.
 *
 * ## Absent is not off
 *
 * A server that has no such route answers 404, and the page says it does not offer this yet. An answer
 * whose two settings this side cannot read is a failed read and never "both are at their defaults":
 * a switch drawn over a value nobody sent would look saved and decide nothing. A missing sentence draws
 * no sentence, and a missing count draws no count, never a nought.
 */

export type AppraiserRulePrecedence = "CONFLICT" | "TEAM" | "JOB_ROLE";

export const PRECEDENCES: readonly AppraiserRulePrecedence[] = [
  "CONFLICT",
  "TEAM",
  "JOB_ROLE",
];

export type ApiRuleOptionNote = {
  /** The server's sentence for what this setting does now. `null` when it sent none. */
  sentence: string | null;
  /** The people this setting changes today. `null` when the server did not say: never a nought. */
  people: number | null;
};

export type ApiAppraiserRuleOptions = {
  departmentRulesReachSubDepartments: boolean;
  appraiserRulePrecedence: AppraiserRulePrecedence;
  reach: ApiRuleOptionNote;
  precedence: ApiRuleOptionNote;
  /** When a change takes effect, in the server's words, or `null`. */
  when: string | null;
};

/** What a change sends: only the setting that changed, because a body that restates the other would record an edit nobody made. */
export type ApiAppraiserRuleOptionsBody =
  | { departmentRulesReachSubDepartments: boolean }
  | { appraiserRulePrecedence: AppraiserRulePrecedence };

type Raw = Record<string, unknown>;

const obj = (value: unknown): Raw =>
  value && typeof value === "object" ? (value as Raw) : {};
const str = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

function noteOf(raw: unknown): ApiRuleOptionNote {
  const row = obj(raw);
  const people = row["people"];
  return {
    sentence: str(row["sentence"]),
    people:
      typeof people === "number" && Number.isInteger(people) && people >= 0
        ? people
        : null,
  };
}

/** The answer as this side can read it, or `null` when either setting is not one it knows. */
export function toRuleOptions(raw: unknown): ApiAppraiserRuleOptions | null {
  const row = obj(raw);
  const reach = row["departmentRulesReachSubDepartments"];
  const precedence = row["appraiserRulePrecedence"];
  if (typeof reach !== "boolean") return null;
  if (
    precedence !== "CONFLICT" &&
    precedence !== "TEAM" &&
    precedence !== "JOB_ROLE"
  ) {
    return null;
  }
  return {
    departmentRulesReachSubDepartments: reach,
    appraiserRulePrecedence: precedence,
    reach: noteOf(row["reach"]),
    precedence: noteOf(row["precedence"]),
    when: str(row["when"]),
  };
}

export const appraiserRuleOptionsApi = {
  /** Both settings with their sentences and counts. A 404 is a server that predates them. `null` for an answer this side cannot read. */
  read: async (signal?: AbortSignal): Promise<ApiAppraiserRuleOptions | null> =>
    toRuleOptions(
      await request<unknown>("/performance/appraiser-rule-options", {
        ...(signal ? { signal } : {}),
      }),
    ),

  /** Changes one setting and answers the new state of both. A 403 is the guard: it says who may not and why. */
  save: async (
    body: ApiAppraiserRuleOptionsBody,
  ): Promise<ApiAppraiserRuleOptions | null> =>
    toRuleOptions(
      await request<unknown>("/performance/appraiser-rule-options", {
        method: "PUT",
        body,
      }),
    ),
};
