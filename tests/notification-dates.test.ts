import { describe, expect, it } from "vitest";
import { readableDates } from "@/app/(app)/notifications/inbox";

/** Sentences come written from the API with its own dates in them. */
describe("dates inside a notification", () => {
  it("writes a day and a month the way the rest of the app does", () => {
    expect(readableDates("Due 2026-12-08.")).toBe("Due 8 Dec 2026.");
    expect(readableDates("2026-11 payroll is ready")).toMatch(
      /^Nov(ember)? 2026 payroll is ready$/,
    );
  });

  it("leaves references and account numbers alone", () => {
    for (const text of ["REQ-2026016 is waiting", "PAY-202612-1 is approved"]) {
      expect(readableDates(text)).toBe(text);
    }
  });
});
