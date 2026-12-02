import { describe, expect, it } from "vitest";
import type { ApiSection } from "@/lib/api/performance";
import {
  GENERAL_PAGE,
  createQuestionBody,
  defaultWhoFor,
  listedQuestions,
  managersOnlyFromParents,
  pageOfQuestion,
  pagesOf,
  parentAudience,
  whoChoicesFor,
  whoWithin,
} from "@/lib/performance/section-pages";

const section = (over: Partial<ApiSection> & { id: string }): ApiSection =>
  ({ name: over.id, order: 0, ...over }) as ApiSection;

describe("what a draft lists while Use subsections is on or off", () => {
  type Row = { id: string; answersSubsection?: boolean };
  const written: Row = { id: "q1", answersSubsection: false };
  const absent: Row = { id: "q2" };
  const asked: Row = { id: "q3", answersSubsection: true };

  it("lists every question while the company uses subsections", () => {
    expect(listedQuestions([written, absent, asked], true)).toEqual([
      written,
      absent,
      asked,
    ]);
  });

  it("leaves out only a question that asks a subsection once it does not", () => {
    expect(listedQuestions([written, absent, asked], false)).toEqual([
      written,
      absent,
    ]);
  });

  it("reads a question that does not say as an ordinary one, never as a competency", () => {
    expect(listedQuestions([absent], false)).toEqual([absent]);
  });

  it("hands back a list of its own, so a caller never changes the one it was given", () => {
    const given = [written, asked];
    expect(listedQuestions(given, true)).not.toBe(given);
    expect(given).toHaveLength(2);
  });
});

describe("the pages", () => {
  it("is a general page first, then each section by its own order and then its name", () => {
    const pages = pagesOf([
      section({ id: "b", name: "Beta", order: 1 }),
      section({ id: "z", name: "Zed", order: 0 }),
      section({ id: "a", name: "Alpha", order: 1 }),
    ]);
    expect(pages.map((p) => p.key)).toEqual([GENERAL_PAGE, "z", "a", "b"]);
    expect(pages[0]).toMatchObject({
      title: "General questions",
      section: null,
    });
  });
});

describe("which page a question is on", () => {
  const sections = [{ id: "s1" }, { id: "s2" }];
  const competencies = [{ id: "k1", sectionId: "s2" }];
  it("is its own section, else its subsection's, else general", () => {
    expect(
      pageOfQuestion(
        { competencyId: null, sectionId: "s1" },
        competencies,
        sections,
      ),
    ).toBe("s1");
    expect(
      pageOfQuestion(
        { competencyId: "k1", sectionId: null },
        competencies,
        sections,
      ),
    ).toBe("s2");
    expect(
      pageOfQuestion(
        { competencyId: null, sectionId: null },
        competencies,
        sections,
      ),
    ).toBe(GENERAL_PAGE);
  });
  it("is general for a section the company no longer has, so a question is never on no page", () => {
    expect(
      pageOfQuestion(
        { competencyId: null, sectionId: "gone" },
        competencies,
        sections,
      ),
    ).toBe(GENERAL_PAGE);
  });
  it("reads a question from a server that sends no section by its subsection alone", () => {
    expect(pageOfQuestion({ competencyId: "k1" }, competencies, sections)).toBe(
      "s2",
    );
    expect(pageOfQuestion({ competencyId: null }, competencies, sections)).toBe(
      GENERAL_PAGE,
    );
  });
});

describe("who answers", () => {
  it("offers all three under no parent, or one asked of both, or one the server did not say anything about", () => {
    expect(whoChoicesFor(null, null)).toEqual(["EMPLOYEE", "MANAGER", "BOTH"]);
    expect(whoChoicesFor({ askedOf: ["SELF", "MANAGER"] }, null)).toEqual([
      "EMPLOYEE",
      "MANAGER",
      "BOTH",
    ]);
    expect(whoChoicesFor({}, null)).toEqual(["EMPLOYEE", "MANAGER", "BOTH"]);
  });
  it("offers only the audience a section is asked of, and the narrowest parent wins", () => {
    expect(whoChoicesFor({ askedOf: ["MANAGER"] }, null)).toEqual(["MANAGER"]);
    expect(
      whoChoicesFor({ askedOf: ["SELF", "MANAGER"] }, { askedOf: ["SELF"] }),
    ).toEqual(["EMPLOYEE"]);
    expect(
      parentAudience({ askedOf: ["SELF", "MANAGER"] }, { askedOf: ["SELF"] }),
    ).toBe("person");
  });
  it("starts on both where that is open, else the one audience left, and keeps a choice that is still open", () => {
    expect(defaultWhoFor(["EMPLOYEE", "MANAGER", "BOTH"])).toBe("BOTH");
    expect(defaultWhoFor(["MANAGER"])).toBe("MANAGER");
    expect(whoWithin("EMPLOYEE", ["EMPLOYEE", "BOTH"])).toBe("EMPLOYEE");
    expect(whoWithin("EMPLOYEE", ["MANAGER"])).toBe("MANAGER");
  });
});

describe("managers only", () => {
  it("is so whenever the section or the subsection is, and not when neither says so", () => {
    expect(managersOnlyFromParents({ managersOnly: true }, null)).toBe(true);
    expect(
      managersOnlyFromParents({ managersOnly: false }, { managersOnly: true }),
    ).toBe(true);
    expect(
      managersOnlyFromParents({ managersOnly: false }, { managersOnly: false }),
    ).toBe(false);
    expect(managersOnlyFromParents({}, null)).toBe(false);
    expect(managersOnlyFromParents(null, null)).toBe(false);
  });
});

describe("what a new question sends", () => {
  const base = {
    prompt: "  How did it go?  ",
    answer: "TEXT" as const,
    who: "BOTH" as const,
    required: true,
    sectionId: null,
    competencyId: null,
    managersOnly: false,
    departmentIds: null,
  };
  it("sends only what was chosen, so a server that does not know a field never hears it", () => {
    expect(createQuestionBody(base)).toEqual({
      prompt: "How did it go?",
      kind: "TEXT",
      askedOf: ["SELF", "MANAGER"],
      required: true,
    });
  });
  it("adds the section, the subsection, managers only and a narrowed department list when they were chosen, and never an empty list", () => {
    expect(
      createQuestionBody({
        ...base,
        sectionId: "s1",
        competencyId: "k1",
        managersOnly: true,
        departmentIds: ["d1"],
      }),
    ).toMatchObject({
      sectionId: "s1",
      competencyId: "k1",
      managersOnly: true,
      departmentIds: ["d1"],
    });
    expect(
      createQuestionBody({ ...base, departmentIds: [] }),
    ).not.toHaveProperty("departmentIds");
  });
});
