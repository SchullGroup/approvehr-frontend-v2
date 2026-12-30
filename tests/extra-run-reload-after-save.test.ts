/**
 * A save on an extra payroll said "Could not calculate this payroll: the
 * payroll is already approved".
 *
 * Every by-hand edit (days worked, a bonus, PAYE, who is paid) was followed by a
 * request to prepare the month, and the month's own run is the approved one, so
 * it refused, in a red toast, after a save that had worked. The extra run is
 * read again instead, and when somebody asks for its figures to be updated the
 * request names the run and not only the month.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const wizard = readFileSync(
  "src/app/(app)/payroll/runs/new/wizard.tsx",
  "utf8",
);

describe("after a save on an extra payroll", () => {
  const body = wizard.slice(
    wizard.indexOf("async function saved("),
    wizard.indexOf("async function prepare("),
  );

  it("reads the run again and does not prepare the month", () => {
    expect(body).toContain("(existing?.sequence ?? 1) > 1");
    expect(body.indexOf("detail.reload()")).toBeLessThan(
      body.indexOf("await prepare()"),
    );
    /* Every edit goes through it, never straight to `prepare`. */
    expect(wizard).toContain("onSaved={() => void saved()}");
    expect(wizard).not.toContain("onSaved={() => void prepare()}");
  });

  it("names the run when its figures are worked out again", () => {
    const prepare = wizard.slice(
      wizard.indexOf("async function prepare("),
      wizard.indexOf("async function startExtra("),
    );
    expect(prepare).toContain("runSequence: sequence");
  });

  it("still prepares when a new extra run is being made", () => {
    const extra = wizard.slice(
      wizard.indexOf("async function startExtra("),
      wizard.indexOf("async function sendForApproval("),
    );
    expect(extra).toContain("actions.prepare(");
    expect(extra).toContain("offCycle: true");
    /* For the people chosen, never for everybody. */
    expect(extra).toContain("employeeIds: input.employeeIds");
  });
});
