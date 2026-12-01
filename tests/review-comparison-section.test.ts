import { describe, expect, it } from "vitest";
import type { ApiFormQuestion } from "@/lib/api/performance";
import { comparisonRows } from "@/lib/performance/review-comparison";

/**
 * The two reviews side by side, with a section's own overall rating among the rows (Phase 4c).
 *
 * The server calls that question by its section's name, and the row sits under a heading of the same
 * name, so it is called **Overall rating** there. Matched by the question, as every row is, so the
 * rating asked of both reads on one row.
 */

const question = (over: Partial<ApiFormQuestion>): ApiFormQuestion => ({
  id: "q",
  competencyId: null,
  prompt: "Behavioural competency",
  kind: "RATING",
  required: true,
  options: [],
  allowCustom: false,
  order: 0,
  answer: null,
  ...over,
});

const overall = (over: Partial<ApiFormQuestion> = {}) =>
  question({
    id: "q-beh",
    answersSection: true,
    section: { id: "s-beh", name: "Behavioural competency", scaleMax: 5 },
    placement: {
      section: { id: "s-beh", name: "Behavioural competency", order: 1 },
      subsection: null,
    },
    ...over,
  });

describe("a section's overall rating in the comparison", () => {
  it("is one row, called Overall rating, with both reviews' answers on it", () => {
    const rows = comparisonRows([overall()], [overall()]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.prompt).toBe("Overall rating");
    expect(rows[0]!.manager).not.toBeNull();
    expect(rows[0]!.self).not.toBeNull();
  });

  it("is still a row, with nothing in the other column, when only one was asked it", () => {
    const rows = comparisonRows([overall()], []);
    expect(rows[0]!.prompt).toBe("Overall rating");
    expect(rows[0]!.self).toBeNull();
  });

  it("names the section as well where nothing above the row does", () => {
    const rows = comparisonRows([overall({ placement: undefined })], []);
    expect(rows[0]!.prompt).toBe("Behavioural competency, overall rating");
  });

  it("leaves an ordinary question's prompt alone", () => {
    const rows = comparisonRows(
      [question({ id: "q-1", prompt: "What went well?", kind: "TEXT" })],
      [],
    );
    expect(rows[0]!.prompt).toBe("What went well?");
  });
});
