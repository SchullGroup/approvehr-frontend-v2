import { describe, expect, it } from "vitest";
import type { ApiCompetency, ApiSection } from "@/lib/api/performance";
import type { ApiSectionRow } from "@/lib/api/section-rating";
import {
  ANSWERED_ON_FORM,
  blockedByReviewForm,
  nothingToRecordWords,
  recordablePicker,
  sectionIdOf,
  sectionRowAsRow,
  sectionValue,
} from "@/lib/performance/recordable-items";

/**
 * What Record a level offers once a section can be rated as a whole (Phase 4c).
 *
 * The server says, for the period, what each item is worked out from and whether the period asks it on
 * the review form. This decides only which options are drawn: a rating recorded for an item worked out
 * from its questions counts for nothing and is not offered, one the period asks on the form is listed
 * and greyed, and a server that says nothing leaves everything as it was.
 */

const competency = (over: Partial<ApiCompetency>): ApiCompetency => ({
  id: "c",
  name: "Subsection",
  sectionId: "s-core",
  sectionName: "Core competency",
  description: null,
  isCore: false,
  scaleMax: 5,
  active: true,
  archived: false,
  ratingCount: 0,
  ...over,
});

const section = (over: Partial<ApiSection>): ApiSection => ({
  id: "s-beh",
  name: "Behavioural competency",
  order: 1,
  competencyCount: 0,
  component: null,
  weightBp: null,
  ...over,
});

const PUNCT = competency({ id: "c-punct", name: "Punctuality" });
const SAFETY = competency({ id: "c-safety", name: "Safety" });
const GROUPS = [
  {
    sectionId: "s-core",
    sectionName: "Core competency",
    competencies: [PUNCT, SAFETY],
  },
];

const picker = (over: Partial<Parameters<typeof recordablePicker>[0]> = {}) =>
  recordablePicker({
    groups: GROUPS,
    sections: null,
    competencies: null,
    grouped: true,
    ...over,
  });

describe("a server that says nothing", () => {
  it("offers every competency exactly as before, under its section's heading", () => {
    const result = picker();
    expect(result.groups).toEqual([
      {
        key: "s-core",
        label: "Core competency",
        options: [
          { value: "c-punct", label: "Punctuality", disabled: false },
          { value: "c-safety", label: "Safety", disabled: false },
        ],
      },
    ]);
    expect(result.empty).toBe(false);
  });

  it("offers them as a flat list where subsections are not used", () => {
    expect(picker({ grouped: false }).flat.map((o) => o.label)).toEqual([
      "Punctuality",
      "Safety",
    ]);
  });

  it("offers no section: it has not been told that any is worked out from its overall rating", () => {
    expect(picker({ sections: [section({})] }).groups).toHaveLength(1);
  });

  it("offers nothing and says it is empty for a framework that has nothing", () => {
    const result = picker({ groups: [] });
    expect(result.empty).toBe(true);
    expect(result.groups).toEqual([]);
  });
});

describe("an item worked out from its questions", () => {
  it("is not offered: a rating recorded for it would count towards nothing", () => {
    const result = picker({
      competencies: [
        competency({ id: "c-punct", workedOutFrom: "QUESTIONS" }),
        competency({ id: "c-safety", workedOutFrom: "OVERALL_RATING" }),
      ],
    });
    expect(result.groups[0]!.options.map((o) => o.value)).toEqual(["c-safety"]);
  });

  it("takes its whole heading with it when nothing under it is left", () => {
    const result = picker({
      competencies: [
        competency({ id: "c-punct", workedOutFrom: "QUESTIONS" }),
        competency({ id: "c-safety", workedOutFrom: "QUESTIONS" }),
      ],
    });
    expect(result.groups).toEqual([]);
    expect(result.empty).toBe(true);
  });

  it("is not read from an item the server did not list", () => {
    const result = picker({
      competencies: [competency({ id: "c-other", workedOutFrom: "QUESTIONS" })],
    });
    expect(result.groups[0]!.options).toHaveLength(2);
  });
});

describe("decision 6, in the one place the web holds it", () => {
  it("blocks only where the server says the period asks the item on its review form", () => {
    expect(blockedByReviewForm(true)).toBe(true);
    expect(blockedByReviewForm(false)).toBe(false);
  });

  it("does not block where the server did not say, which is not the same as no", () => {
    expect(blockedByReviewForm(undefined)).toBe(false);
  });
});

describe("an item the period asks on its review form", () => {
  it("is listed and greyed, and said to be answered on the appraisal form", () => {
    const result = picker({
      competencies: [
        competency({
          id: "c-punct",
          workedOutFrom: "OVERALL_RATING",
          answeredOnForm: true,
        }),
      ],
    });
    expect(result.groups[0]!.options[0]).toEqual({
      value: "c-punct",
      label: `Punctuality, ${ANSWERED_ON_FORM}`,
      disabled: true,
    });
    expect(result.groups[0]!.options[1]).toMatchObject({ disabled: false });
    expect(ANSWERED_ON_FORM).toBe("Answered on the appraisal form");
  });

  it("is offered again when the server says the flag is false: nothing here holds the rule", () => {
    const result = picker({
      competencies: [
        competency({
          id: "c-punct",
          workedOutFrom: "OVERALL_RATING",
          answeredOnForm: false,
        }),
      ],
    });
    expect(result.groups[0]!.options[0]).toMatchObject({ disabled: false });
  });

  it("is not read as asked on the form when the server did not say", () => {
    const result = picker({
      competencies: [
        competency({ id: "c-punct", workedOutFrom: "OVERALL_RATING" }),
      ],
    });
    expect(result.groups[0]!.options[0]).toMatchObject({ disabled: false });
  });
});

describe("a section worked out from its own overall rating", () => {
  const BEH = section({ workedOutFrom: "OVERALL_RATING" });

  it("leads its own heading as the section's name and overall rating, with a prefixed value", () => {
    const result = picker({
      groups: [
        {
          sectionId: "s-beh",
          sectionName: "Behavioural competency",
          competencies: [competency({ id: "c-adapt", name: "Adaptability" })],
        },
      ],
      sections: [BEH],
    });
    /* Named in full: a closed select shows the chosen option alone, and "Overall rating" would not
       say whose. */
    expect(result.groups[0]!.options.map((o) => o.label)).toEqual([
      "Behavioural competency, overall rating",
      "Adaptability",
    ]);
    expect(result.groups[0]!.options[0]!.value).toBe(sectionValue("s-beh"));
    expect(sectionIdOf(result.groups[0]!.options[0]!.value)).toBe("s-beh");
    expect(sectionIdOf("c-adapt")).toBeNull();
  });

  it("gets a heading of its own when it holds no competency", () => {
    const result = picker({ sections: [BEH] });
    expect(result.groups.map((g) => g.label)).toEqual([
      "Core competency",
      "Behavioural competency",
    ]);
    expect(result.groups[1]!.options).toEqual([
      {
        value: "section:s-beh",
        label: "Behavioural competency, overall rating",
        disabled: false,
      },
    ]);
  });

  it("is named by its section in the flat list a company without subsections sees", () => {
    const result = picker({ sections: [BEH], grouped: false });
    expect(result.flat.map((o) => o.label)).toEqual([
      "Punctuality",
      "Safety",
      "Behavioural competency, overall rating",
    ]);
  });

  it("is not offered while the server says it is worked out from its questions", () => {
    const result = picker({
      sections: [section({ workedOutFrom: "QUESTIONS" })],
    });
    expect(result.groups).toHaveLength(1);
  });

  it("is not offered while the server does not say what it is worked out from", () => {
    expect(picker({ sections: [section({})] }).groups).toHaveLength(1);
  });

  it("is greyed, and said to be answered on the appraisal form, when the period asks it", () => {
    const result = picker({
      sections: [
        section({ workedOutFrom: "OVERALL_RATING", answeredOnForm: true }),
      ],
    });
    expect(result.groups[1]!.options[0]).toEqual({
      value: "section:s-beh",
      label: `Behavioural competency, overall rating, ${ANSWERED_ON_FORM}`,
      disabled: true,
    });
  });
});

describe("a person's own list", () => {
  const row = (over: Partial<ApiSectionRow> = {}): ApiSectionRow => ({
    sectionId: "s-beh",
    name: "Behavioural competency",
    order: 1,
    managersOnly: false,
    workedOutFrom: "OVERALL_RATING",
    scaleMax: 5,
    level: 4,
    note: null,
    ratedAt: "2026-10-20T10:00:00Z",
    ...over,
  });

  it("lists a section's recorded rating under its section's name, with no target and no gap", () => {
    expect(sectionRowAsRow(row())).toMatchObject({
      name: "Overall rating",
      sectionName: "Behavioural competency",
      level: 4,
      scaleMax: 5,
      target: null,
      gap: null,
      answerKind: "RATING",
    });
  });

  it("keeps an unrecorded one unrecorded, so the list can leave it out, and never makes it a nought", () => {
    const made = sectionRowAsRow(row({ level: null, ratedAt: null }));
    expect(made.ratedAt).toBeNull();
    expect(made.level).toBeNull();
  });
});

describe("what is said when nothing is left", () => {
  it("says where a rating comes from, and where to change it for somebody who may", () => {
    expect(nothingToRecordWords(true)).toMatch(/under Sections in Settings/);
    expect(nothingToRecordWords(false)).not.toMatch(/Settings/);
  });
});
