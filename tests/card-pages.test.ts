import { describe, expect, it } from "vitest";
import { isCardPage } from "@/components/portal/card-pages";

/**
 * Which pages are white cards on the grey ground. Home, Performance's card
 * pages and Pay setup are the owner's own design; everything else is one white sheet.
 */
describe("pages drawn as cards", () => {
  it.each([
    "/dashboard",
    "/payroll/pay-setup",
    "/performance",
    "/performance/kpis",
    "/performance/periods/01a20d6a",
    "/performance/history/01a20d6a",
  ])("%s is", (path) => {
    expect(isCardPage(path)).toBe(true);
  });

  it.each([
    "/people",
    "/payroll",
    "/performance/periods/new",
    "/performance/kpis/01a20d6a",
    "/performance/results",
  ])("%s is not", (path) => {
    expect(isCardPage(path)).toBe(false);
  });
});
