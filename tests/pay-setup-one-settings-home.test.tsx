/**
 * U80 (PAY-26, NC-30): payroll settings lived in two places. /settings/payroll
 * ("Payroll settings", breadcrumbed "Pay setup") and Pay setup's Extras tab
 * rendered the same forms, Extras said "change it here or there", and the two
 * pages shared a name. Pay setup also showed internal component codes
 * (LEAVE_ALLOWANCE, THIRTEENTH_MONTH) under every name.
 *
 * Now there is one home: the first page of Pay setup. /settings/payroll leads
 * there, overtime keeps its own page instead of being repeated, and the codes
 * are not shown.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const redirect = vi.fn(() => {
  throw new Error("NEXT_REDIRECT");
});
vi.mock("next/navigation", () => ({ redirect }));

import { paySetupViewFrom } from "@/app/(app)/payroll/pay-setup/tabs";

const read = (path: string) => readFileSync(path, "utf8");

describe("one home for payroll settings", () => {
  it("opens every old link to a tab on the first page, which holds them all now", () => {
    for (const old of ["allowances", "deductions", "settings", "extras"])
      expect(paySetupViewFrom(old)).toBe("home");
    expect(paySetupViewFrom("nonsense")).toBe("home");
    expect(paySetupViewFrom(undefined)).toBe("home");
    expect(paySetupViewFrom("grades")).toBe("grades");
    expect(paySetupViewFrom("benefits")).toBe("benefits");
  });

  it("is where Settings › Payroll leads", async () => {
    const page = await import("@/app/(app)/settings/payroll/page");
    expect(() => page.default()).toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/payroll/pay-setup?tab=settings");
  });

  it("does not repeat the overtime form or say there are two doors", () => {
    const page = read("src/app/(app)/payroll/pay-setup/pay-home.tsx");
    expect(page).not.toContain("<OvertimePolicyFields");
    expect(page).not.toMatch(/here or there/);
    expect(page).toContain('href="/settings/overtime"');
  });

  it("does not show internal component codes", () => {
    const panel = read("src/app/(app)/payroll/pay-setup/components-panel.tsx");
    expect(panel).not.toContain("subtitle={row.code}");
    expect(panel).not.toContain("{row.code}</p>");
  });
});
