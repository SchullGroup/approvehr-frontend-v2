import { describe, expect, it } from "vitest";
import { PRECEDENCES } from "@/lib/api/appraiser-rule-options";
import * as words from "@/lib/performance/appraiser-rule-options";

/**
 * The words on the two company settings for the appraiser rules.
 *
 * What is asserted: one word per idea (the Performance vocabulary the rest of the module follows); a running
 * period keeps its appraisers, said before the change; and the form offers exactly the ways a rule can win
 * the server holds, in the order they are read.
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
    const all = [...strings(), ...PRECEDENCES.map(words.precedenceLabel)].join(
      "\n",
    );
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

  it("says how many people it is about today, and nothing where it is nobody or not known", () => {
    expect(words.precedencePeopleWords(1)).toBe(
      "1 person is in that position today.",
    );
    expect(words.precedencePeopleWords(4)).toBe(
      "4 people are in that position today.",
    );
    expect(words.precedencePeopleWords(0)).toBeNull();
    expect(words.precedencePeopleWords(null)).toBeNull();
  });
});

describe("departments reaching sub-departments", () => {
  it("says before it is turned on that a period that is running keeps its appraisers", () => {
    expect(words.REACH_ON_BODY).toMatch(/one that is running keeps/);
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
