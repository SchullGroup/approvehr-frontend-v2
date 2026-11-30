import { describe, expect, it } from "vitest";
import {
  ALL_DEPARTMENTS,
  AUDIENCE_CHOICES,
  allowedUnder,
  askedOfDepartmentsWords,
  audienceChoiceOf,
  audienceOf,
  departmentNames,
  departmentScopeLabel,
  departmentScopeOf,
  limitedBy,
  limitedByDepartments,
  offeredDepartments,
  sameDepartments,
  sectionSentences,
  whoAnswersSentence,
} from "@/lib/performance/section-audience";

/**
 * Who a section is asked of, and which departments. A decision about values, not about the product's
 * rules: the API holds those and refuses a wider child in its own sentence.
 */

const known = [
  { id: "d-sales", name: "Sales" },
  { id: "d-support", name: "Support" },
  { id: "d-eng", name: "Engineering" },
];

describe("the audience", () => {
  it("names the three choices Employee, Manager and Both, and the value underneath is unchanged", () => {
    expect(AUDIENCE_CHOICES.map((choice) => choice.label)).toEqual([
      "Employee",
      "Manager",
      "Both",
    ]);
    expect(AUDIENCE_CHOICES.map((choice) => choice.value)).toEqual([
      "person",
      "manager",
      "both",
    ]);
  });

  it("reads what the API holds as one of three words, and a server that did not say as none of them", () => {
    expect(audienceChoiceOf(["SELF", "MANAGER"])).toBe("both");
    expect(audienceChoiceOf(["MANAGER"])).toBe("manager");
    expect(audienceChoiceOf(["SELF"])).toBe("person");
    expect(audienceChoiceOf(undefined)).toBeNull();
    expect(audienceChoiceOf(null)).toBeNull();
    expect(audienceChoiceOf([])).toBeNull();
  });
  it("sends the employee before their manager, the order the API stores", () => {
    expect(audienceOf("both")).toEqual(["SELF", "MANAGER"]);
    expect(audienceOf("person")).toEqual(["SELF"]);
  });
  it("lets a child narrow its parent and never widen it, and says why", () => {
    expect(allowedUnder("person")).toEqual(["person"]);
    expect(allowedUnder("manager")).toEqual(["manager"]);
    expect(allowedUnder("both")).toEqual(["person", "manager", "both"]);
    expect(allowedUnder(null)).toEqual(["person", "manager", "both"]);
    expect(limitedBy("Core", "person")).toBe(
      "Core is asked of the employee only.",
    );
    expect(limitedBy("Core", "both")).toBeNull();
  });
});

describe("the departments a thing is asked of", () => {
  it("keeps absent apart from empty: absent is no claim, empty is every department", () => {
    expect(departmentScopeOf(undefined)).toBeNull();
    expect(departmentScopeOf(null)).toBeNull();
    expect(departmentScopeOf([])).toEqual([]);
    expect(departmentScopeLabel(undefined, known)).toBeNull();
    expect(departmentScopeLabel([], known)).toBe(ALL_DEPARTMENTS);
  });
  it("names the departments from the company's own list, in the order given", () => {
    expect(departmentScopeLabel(["d-support", "d-sales"], known)).toBe(
      "Support and Sales",
    );
    expect(departmentScopeLabel(["d-sales", "d-support", "d-eng"], known)).toBe(
      "Sales, Support and Engineering",
    );
  });
  it("counts an id the list does not hold, and never drops it or shows an empty name", () => {
    expect(departmentNames(["d-sales", "gone"], known)).toEqual([
      "Sales",
      "a department that is not listed",
    ]);
    expect(departmentNames(["a", "b", "d-sales"], known)).toEqual([
      "Sales",
      "2 departments that are not listed",
    ]);
  });
  it("says a count, and never 'all', while the company's list is not in", () => {
    expect(departmentNames(["d-sales"], null)).toBeNull();
    expect(departmentScopeLabel(["d-sales", "d-eng"], null)).toBe(
      "2 departments",
    );
    expect(departmentScopeLabel(["d-sales"], null)).toBe("1 department");
  });
  it("says 'Asked of …' only for a narrowed list", () => {
    expect(askedOfDepartmentsWords(["d-sales", "d-support"], known)).toBe(
      "Asked of Sales and Support",
    );
    expect(askedOfDepartmentsWords([], known)).toBeNull();
    expect(askedOfDepartmentsWords(undefined, known)).toBeNull();
  });
  it("compares two lists as sets, so an unchanged choice is not a write", () => {
    expect(sameDepartments(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameDepartments(["a"], ["a", "b"])).toBe(false);
    expect(sameDepartments([], [])).toBe(true);
  });
  it("offers a child only its parent's departments, and every department where the parent is open or did not say", () => {
    expect(offeredDepartments(known, ["d-sales"]).map((d) => d.id)).toEqual([
      "d-sales",
    ]);
    expect(offeredDepartments(known, []).map((d) => d.id)).toHaveLength(3);
    expect(offeredDepartments(known, undefined)).toHaveLength(3);
  });
  it("gives the reason beside a child's narrower list, and none where the parent leaves every department open", () => {
    expect(limitedByDepartments("Sales targets", ["d-sales"], known)).toBe(
      "Sales targets is asked of Sales only.",
    );
    expect(limitedByDepartments("Core", [], known)).toBeNull();
    expect(limitedByDepartments("Core", undefined, known)).toBeNull();
    expect(limitedByDepartments("Core", ["d-sales"], null)).toBe(
      "Core is asked of some departments only.",
    );
  });
});

describe("a section in sentences, from what the server sent", () => {
  it("says who answers it in the employee's and the manager's words", () => {
    expect(whoAnswersSentence(["SELF", "MANAGER"])).toBe(
      "The employee and the manager answer it.",
    );
    expect(whoAnswersSentence(["MANAGER"])).toBe(
      "Only the manager answers it.",
    );
    expect(whoAnswersSentence(["SELF"])).toBe("Only the employee answers it.");
    expect(whoAnswersSentence(undefined)).toBeNull();
  });
  it("adds managers only and a narrowed department list, and says nothing for what was not sent", () => {
    expect(
      sectionSentences(
        {
          askedOf: ["MANAGER"],
          managersOnly: true,
          departmentIds: ["d-sales"],
        },
        known,
      ),
    ).toEqual([
      "Only the manager answers it.",
      "Only people who lead others are asked it.",
      "Asked of Sales only.",
    ]);
    expect(sectionSentences({}, known)).toEqual([]);
    expect(
      sectionSentences({ managersOnly: false, departmentIds: [] }, known),
    ).toEqual([]);
  });
});
