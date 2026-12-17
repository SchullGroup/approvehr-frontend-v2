import { describe, expect, it } from "vitest";
import { PRECEDENCES } from "@/lib/api/appraiser-rule-options";
import * as words from "@/lib/performance/appraiser-rule-options";

/**
 * The words on the two company settings for the appraiser rules.
 *
 * What is asserted: every control name and every confirmation is written once and says what pressing it
 * does; one word per idea (the Performance vocabulary the rest of the module follows); a choice that
 * changes whose rule is used asks first and going back to "use neither" does not; and the select offers
 * exactly the ways a rule can win the server holds, in the order they are read.
 */

const strings = (): string[] =>
  Object.values(words).flatMap((value) =>
    typeof value === "string"
      ? [value]
      : Array.isArray(value)
        ? value.flatMap((one) =>
            typeof one === "object" && one !== null
              ? Object.values(one).filter(
                  (inner): inner is string => typeof inner === "string",
                )
              : [],
          )
        : [],
  );

describe("one word per idea", () => {
  it("uses none of the words Performance retired", () => {
    const all = [
      ...strings(),
      ...PRECEDENCES.flatMap((one) => [
        words.precedenceLabel(one),
        words.precedenceSavedTitle(one),
        ...(words.precedenceAsks(one)
          ? [
              words.precedenceConfirmTitle(one),
              words.precedenceConfirmBody(one),
            ]
          : []),
      ]),
      words.reachSavedTitle(true),
      words.reachSavedTitle(false),
    ].join("\n");
    expect(all).not.toMatch(/\bKPI\b|\bgoal\b|\bmeasure\b|\bskill\b|\bmark\b/i);
    expect(all).not.toMatch(/\bperson\b.*\bappraised of\b/);
  });
});

describe("which rule wins", () => {
  it("offers exactly the ways the server holds, using neither first", () => {
    expect(words.PRECEDENCE_OPTIONS.map((one) => one.value)).toEqual([
      "CONFLICT",
      "TEAM",
      "JOB_ROLE",
    ]);
    expect([...PRECEDENCES]).toEqual(
      words.PRECEDENCE_OPTIONS.map((one) => one.value),
    );
  });

  it("asks first when a level wins and not when it goes back to using neither", () => {
    expect(words.precedenceAsks("TEAM")).toBe(true);
    expect(words.precedenceAsks("JOB_ROLE")).toBe(true);
    expect(words.precedenceAsks("CONFLICT")).toBe(false);
  });

  it("names the level that wins, and the one set aside, in the right order", () => {
    expect(words.precedenceConfirmTitle("TEAM")).toBe(
      "Let the team's rule win?",
    );
    expect(words.precedenceConfirmBody("TEAM")).toContain(
      "the team's rule will be used and the job role's set aside",
    );
    expect(words.precedenceConfirmTitle("JOB_ROLE")).toBe(
      "Let the job role's rule win?",
    );
    expect(words.precedenceConfirmBody("JOB_ROLE")).toContain(
      "the job role's rule will be used and the team's set aside",
    );
  });

  it("says in the question that a period that is running keeps its appraisers", () => {
    for (const value of ["TEAM", "JOB_ROLE"] as const) {
      expect(words.precedenceConfirmBody(value)).toMatch(
        /One that is running keeps/,
      );
    }
    expect(words.REACH_ON_BODY).toMatch(/One that is running keeps/);
  });

  it("says what each choice did afterwards", () => {
    expect(words.precedenceSavedTitle("CONFLICT")).toBe(
      "Neither rule wins when they disagree",
    );
    expect(words.precedenceSavedTitle("TEAM")).toBe(
      "The team's rule wins when they disagree",
    );
    expect(words.precedenceSavedTitle("JOB_ROLE")).toBe(
      "The job role's rule wins when they disagree",
    );
  });
});

describe("departments reaching sub-departments", () => {
  it("says what it did afterwards, in both directions", () => {
    expect(words.reachSavedTitle(true)).toBe(
      "Department rules now reach sub-departments",
    );
    expect(words.reachSavedTitle(false)).toBe(
      "Department rules stay with their own department",
    );
  });

  it("explains the nearest-rule-decides rule behind the info icon", () => {
    expect(words.REACH_NOTE).toMatch(/nearest department with a rule decides/);
    expect(words.REACH_NOTE).toMatch(/keeps it/);
  });
});

describe("the pointer from Who appraises whom", () => {
  it("names the tab the choices are made on", () => {
    expect(words.APPRAISERS_TAB).toBe("Appraisers");
    expect(words.RULES_POINTER).toContain("company settings");
    /* The link says where, so the sentence does not name the tab again. */
    expect(words.RULES_POINTER).not.toContain("Appraisers");
    expect(words.RULES_POINTER_LINK).toBe("Open Appraisers");
  });
});
