import { describe, expect, it } from "vitest";
import type { PayrollRun, Payslip, RunApproval } from "@/lib/api/payroll";
import {
  approverNames,
  changesSince,
  extrasBeside,
  focusOf,
  mainFirst,
  openElsewhere,
  periodToRun,
  previousRun,
  runStage,
} from "@/lib/payroll/run-stage";
import { railFor } from "@/lib/payroll/run-rail";
import { costParts } from "@/components/payroll/run-changes";

const approval = (over: Partial<RunApproval> = {}): RunApproval => ({
  approvers: [{ id: "tunde", name: "Tunde Bakare" }],
  sentAt: null,
  sentByName: null,
  ...over,
});
const open = {
  status: "IN_REVIEW" as const,
  preparedAt: "2026-12-20T09:00:00.000Z",
  payDate: "2026-12-28",
  approvedAt: null,
  paidAt: null,
  approval: approval(),
};
const base = { blockers: 0, canPrepare: true, canApprove: true, me: "amara" };

describe("whose turn it is", () => {
  it("never offers Approve to the person who prepared it while another can", () => {
    expect(runStage({ ...base, run: open })).toBe("send");
  });
  it("offers it to a named approver, and to a lone one", () => {
    expect(runStage({ ...base, run: open, me: "tunde" })).toBe("approve");
    expect(
      runStage({
        ...base,
        run: {
          ...open,
          approval: approval({ approvers: [{ id: "amara", name: "Amara" }] }),
        },
      }),
    ).toBe("approve");
  });
  it("offers it to an administrator who prepared it, whom the API names too", () => {
    const run = {
      ...open,
      approval: approval({
        approvers: [
          { id: "amara", name: "Amara Nwachukwu" },
          { id: "tunde", name: "Tunde Bakare" },
        ],
      }),
    };
    expect(runStage({ ...base, run })).toBe("approve");
    expect(runStage({ ...base, run, me: "tunde" })).toBe("approve");
    expect(runStage({ ...base, run, me: "grace", canApprove: false })).toBe(
      "send",
    );
  });
  it("waits once sent, and asks to send again after a change", () => {
    const sent = (sentAt: string) => ({
      ...open,
      approval: approval({ sentAt }),
    });
    expect(runStage({ ...base, run: sent("2026-12-20T10:00:00.000Z") })).toBe(
      "waiting",
    );
    expect(runStage({ ...base, run: sent("2026-12-20T08:00:00.000Z") })).toBe(
      "send",
    );
  });
  it("puts what has to be fixed first, for everybody", () => {
    expect(runStage({ ...base, run: open, me: "tunde", blockers: 1 })).toBe(
      "fix",
    );
  });
  it("goes by the permission when the API does not say who", () => {
    const { approval: _gone, ...older } = open;
    void _gone;
    expect(runStage({ ...base, run: older })).toBe("approve");
    expect(runStage({ ...base, run: older, canApprove: false })).toBe("send");
  });
  it("is over once approved and paid", () => {
    expect(runStage({ ...base, run: { ...open, status: "APPROVED" } })).toBe(
      "pay",
    );
    expect(runStage({ ...base, run: { ...open, status: "PAID" } })).toBe(
      "paid",
    );
  });
  it("names the approver beside the step", () => {
    const point = railFor(
      { ...open, id: "r1", employeeCount: 3, payeKobo: 0, payslips: [] },
      "waiting",
      { toFix: 0, timeZone: "Africa/Lagos", canPrepare: true, paye: null },
    )[1];
    expect(point).toMatchObject({
      state: "now",
      detail: "Waiting for Tunde Bakare",
    });
    expect(
      approverNames(
        approval({
          approvers: ["A", "B", "C"].map((name) => ({ id: name, name })),
        }),
      ),
    ).toBe("one of 3 approvers");
  });
});

const run = (
  period: string,
  status: PayrollRun["status"],
  sequence = 1,
): PayrollRun =>
  ({ id: `${period}-${String(sequence)}`, period, status, sequence }) as never;

describe("which month", () => {
  it("runs the month after the last one, across a year end", () => {
    expect(periodToRun([run("2026-12", "PAID")], "2026-12")).toBe("2027-01");
    expect(periodToRun([], "2026-12")).toBe("2026-12");
  });
  it("does not ask for a month skipped long ago", () => {
    expect(periodToRun([run("2026-08", "PAID")], "2026-12")).toBe("2026-12");
    expect(periodToRun([run("2026-10", "PAID")], "2026-12")).toBe("2026-11");
  });
  it("counts a cancelled month as not run", () => {
    expect(
      periodToRun(
        [run("2026-12", "CANCELLED"), run("2026-11", "PAID")],
        "2026-12",
      ),
    ).toBe("2026-12");
  });
  it("focuses on this month once it is paid, not on the next", () => {
    expect(focusOf([run("2026-12", "PAID")], "2026-12").run?.period).toBe(
      "2026-12",
    );
  });
  it("is the month's main payroll, whatever state an extra one is in", () => {
    for (const status of ["IN_REVIEW", "APPROVED", "PAID"] as const) {
      const runs = [run("2026-12", status, 2), run("2026-12", "PAID")];
      expect(focusOf(runs, "2026-12").run?.id).toBe("2026-12-1");
      expect(
        extrasBeside(focusOf(runs, "2026-12").run!, runs).map((r) => r.id),
      ).toEqual(["2026-12-2"]);
    }
  });
  it("is a main payroll waiting before an older extra one", () => {
    const runs = [
      run("2026-12", "IN_REVIEW"),
      run("2026-11", "DRAFT", 2),
      run("2026-11", "PAID"),
    ];
    expect(focusOf(runs, "2026-12").run?.id).toBe("2026-12-1");
  });
  it("is the extra one where the month has no main payroll", () => {
    const runs = [
      run("2026-12", "IN_REVIEW", 2),
      run("2026-12", "CANCELLED"),
      run("2026-11", "PAID"),
    ];
    expect(focusOf(runs, "2026-12").run?.id).toBe("2026-12-2");
  });
  it("lists each month's main payroll before its extra ones", () => {
    expect(
      mainFirst([
        run("2026-11", "PAID"),
        run("2026-12", "PAID", 3),
        run("2026-12", "PAID", 2),
        run("2026-12", "PAID"),
      ]).map((r) => r.id),
    ).toEqual(["2026-12-1", "2026-12-2", "2026-12-3", "2026-11-1"]);
  });
  it("finds the open month that blocks another", () => {
    const runs = [run("2026-11", "IN_REVIEW"), run("2026-10", "PAID")];
    expect(openElsewhere(runs, "2026-12")?.period).toBe("2026-11");
    expect(openElsewhere(runs, "2026-11")).toBeNull();
  });
  it("compares with the last regular month, never an extra run", () => {
    expect(
      previousRun(
        [run("2026-11", "PAID", 2), run("2026-10", "PAID")],
        "2026-12",
      )?.period,
    ).toBe("2026-10");
  });
});

describe("what changed", () => {
  const slip = (employeeId: string, netKobo: number): Payslip =>
    ({ employeeId, name: employeeId, netKobo }) as never;
  it("names who joined, who left and whose pay moved", () => {
    const changes = changesSince(
      [slip("ada", 100), slip("bola", 250), slip("new", 50)],
      [slip("ada", 100), slip("bola", 200), slip("gone", 75)],
    );
    expect(changes.joined.map((row) => row.name)).toEqual(["new"]);
    expect(changes.left.map((row) => row.name)).toEqual(["gone"]);
    expect(changes.changed).toEqual([
      { employeeId: "bola", name: "bola", beforeKobo: 200, afterKobo: 250 },
    ]);
    expect(changes.netDeltaKobo).toBe(25);
  });
});

describe("where the cost goes", () => {
  it("adds up to the whole cost and leaves out what is not there", () => {
    const parts = costParts({
      grossKobo: 1000,
      netKobo: 700,
      payeKobo: 100,
      pensionEmployeeKobo: 80,
      pensionEmployerKobo: 100,
      nhfKobo: 0,
    });
    expect(parts.map((part) => part.label)).toEqual([
      "Staff",
      "PAYE",
      "Pension",
      "Other deductions",
    ]);
    expect(parts.reduce((sum, part) => sum + part.value, 0)).toBe(1100);
  });
});
