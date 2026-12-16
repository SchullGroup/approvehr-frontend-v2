import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  request,
}));

import { payrollApi } from "@/lib/api/payroll";

/**
 * A payroll run no longer says "Pension is switched off for this payroll".
 *
 * The API raises one WARNING per statutory deduction a company has switched off
 * (PAYE, pension, National Housing Fund). Each said again, on every run, what the
 * company chose in Settings, and offered to undo it. They are dropped where the
 * run is read, so no screen that lists a run's exceptions shows them. Every other
 * warning, and every blocker, is untouched.
 */

const exception = (id: string, code: string, severity = "WARNING") => ({
  id,
  employeeId: null,
  severity,
  code,
  message: `message for ${code}`,
});

const run = (exceptions: ReturnType<typeof exception>[]) => ({
  id: "run-1",
  period: "2026-12-01T00:00:00.000Z",
  payDate: "2026-12-25T00:00:00.000Z",
  status: "DRAFT",
  label: null,
  employeeCount: 0,
  excludedCount: 0,
  totalGross: "0",
  totalNet: "0",
  totalPaye: "0",
  totalPensionEmployee: "0",
  totalPensionEmployer: "0",
  totalNhf: "0",
  preparedAt: null,
  approvedAt: null,
  paidAt: null,
  settingsSnapshot: null,
  payslips: [],
  exceptions,
  exclusions: [],
  taxOverrides: [],
});

describe("payrollApi.run", () => {
  beforeEach(() => request.mockReset());

  it("drops the three statutory-switch warnings", async () => {
    request.mockResolvedValue(
      run([
        exception("1", "paye_not_deducted"),
        exception("2", "pension_not_operated"),
        exception("3", "nhf_not_deducted"),
      ]),
    );

    const result = await payrollApi.run("run-1");

    expect(result.exceptions).toEqual([]);
  });

  it("keeps every other warning and every blocker", async () => {
    request.mockResolvedValue(
      run([
        exception("1", "pension_not_operated"),
        exception("2", "missing_pension_pin"),
        exception("3", "missing_bank_account", "BLOCKER"),
      ]),
    );

    const result = await payrollApi.run("run-1");

    expect(result.exceptions.map((e) => e.code)).toEqual([
      "missing_pension_pin",
      "missing_bank_account",
    ]);
  });
});
