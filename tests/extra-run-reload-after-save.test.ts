/**
 * A save on an extra payroll said "Could not calculate this payroll: the
 * payroll is already approved".
 *
 * Every by-hand edit (days worked, a bonus, PAYE, who is paid) is followed by
 * `prepare()`. That asks the API to prepare the month, and the month's own run
 * is the approved one, so it refused, in a red toast, after a save that had
 * worked. The extra run is re-read instead; only making a new one prepares.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const wizard = readFileSync(
  "src/app/(app)/payroll/runs/new/wizard.tsx",
  "utf8",
);

describe("after a save on an extra payroll", () => {
  const body = wizard.slice(
    wizard.indexOf("async function prepare("),
    wizard.indexOf('setBusy("prepare")'),
  );

  it("re-reads the run and does not prepare the month again", () => {
    expect(body).toContain("(existing?.sequence ?? 1) > 1");
    expect(body).toContain("detail.reload()");
    expect(body).toContain("return true;");
  });

  it("still prepares when a new extra run is being made", () => {
    const extra = wizard.slice(
      wizard.indexOf("async function startExtra("),
      wizard.indexOf("async function sendForApproval("),
    );
    expect(extra).toContain("actions.prepare(");
    expect(extra).toContain("offCycle: true");
  });
});
