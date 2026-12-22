/**
 * Pay day is not a fixed date (Kene, 22 Dec 2026): companies pay near the end of
 * the month, on a day that moves. The date only has to start somewhere sensible,
 * so it starts at the last working day of the month and is changed from there.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  defaultPayDate,
  payDateForMonth,
} from "@/app/(app)/payroll/runs/new/pay-date";

describe("the default pay date", () => {
  it("is the last day of the month on a weekday", () => {
    expect(defaultPayDate("2026-11")).toBe("2026-11-30"); // Monday
  });

  it("moves a Saturday back to the Friday", () => {
    expect(defaultPayDate("2026-10")).toBe("2026-10-30");
  });

  it("moves a Sunday back to the Friday", () => {
    expect(defaultPayDate("2027-02")).toBe("2027-02-26"); // 28 Feb 2027 is a Sunday
  });

  it("is what a new month starts with, and never replaces one already set", () => {
    const read = (file: string) =>
      readFileSync(`src/app/(app)/payroll/runs/new/${file}`, "utf8");
    expect(read("start-month.tsx")).toContain("defaultPayDate(startWith)");
    /* Saving a payslip works the month out again. It used to send the default
       day with it, and quietly moved a pay day somebody had chosen. */
    expect(read("wizard.tsx")).toContain(
      "next?.payDate ?? existing?.payDate ?? defaultPayDate(period)",
    );
  });
});

describe("moving to another month", () => {
  it("gives the new month its own default when the date was left alone", () => {
    expect(payDateForMonth("2026-11-30", "2026-11", "2026-12")).toBe(
      "2026-12-31",
    );
  });

  it("keeps a day somebody chose, clamped to the month", () => {
    expect(payDateForMonth("2027-01-30", "2027-01", "2027-02")).toBe(
      "2027-02-28",
    );
    expect(payDateForMonth("2026-10-25", "2026-10", "2026-11")).toBe(
      "2026-11-25",
    );
  });
});
