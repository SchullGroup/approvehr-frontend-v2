import { describe, expect, it } from "vitest";
import type { ApiCompetency } from "@/lib/api/performance";
import { flatCompetencies } from "@/lib/performance/scored-groups";

const one = (id: string, name: string) => ({ id, name }) as ApiCompetency;

/** The list Record a level shows while the company does not use subsections: flat, with nothing deleted. */
describe("the flat list of competencies", () => {
  it("keeps every competency, in group order, with a unique name bare", () => {
    expect(
      flatCompetencies([
        {
          sectionId: "a",
          sectionName: "Core",
          competencies: [one("1", "Teamwork")],
        },
        {
          sectionId: "b",
          sectionName: "Lead",
          competencies: [one("2", "Coaching")],
        },
      ]),
    ).toEqual([
      { id: "1", label: "Teamwork" },
      { id: "2", label: "Coaching" },
    ]);
  });
  it("follows a name that appears twice with its section, so the two do not read as one choice", () => {
    expect(
      flatCompetencies([
        {
          sectionId: "a",
          sectionName: "Core",
          competencies: [one("1", "Delivery")],
        },
        {
          sectionId: "b",
          sectionName: "Lead",
          competencies: [one("2", "Delivery"), one("3", "Other")],
        },
      ]),
    ).toEqual([
      { id: "1", label: "Delivery, Core" },
      { id: "2", label: "Delivery, Lead" },
      { id: "3", label: "Other" },
    ]);
  });
});
