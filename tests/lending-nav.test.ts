import { describe, expect, it } from "vitest";
import {
  NAV,
  NOTHING_ANSWERED_YET,
  visibleNav,
  type NavFacts,
} from "@/components/portal/nav";
import type { PermissionKey } from "@/lib/permission-keys";

/**
 * Two rows for lender loans, for two kinds of person.
 *
 * "Borrow" is the staff member's own and has no permission, but it is not there
 * until the company has switched lending on: a row for a thing that is off leads
 * to a screen that can only say no. "Lender loans" is the company's side, for the
 * people whose job it is, and is there as soon as ApproveHR allows it so it can be
 * set up before it is on.
 */

const NOBODY = new Set<PermissionKey>([]);
const SET_UP = new Set<PermissionKey>(["MANAGE_LENDING"]);
const REVIEWER = new Set<PermissionKey>(["REVIEW_LOAN_APPLICATIONS"]);
const PAYROLL = new Set<PermissionKey>(["RUN_PAYROLL"]);

const facts = (lending: boolean, lendingOn: boolean): NavFacts => ({
  ...NOTHING_ANSWERED_YET,
  assistantWired: true,
  earlyPay: true,
  lending,
  lendingOn,
});

const labels = (permissions: ReadonlySet<PermissionKey>, answered: NavFacts) =>
  visibleNav(NAV, permissions, {}, answered).flatMap((group) =>
    group.items.map((item) => item.label),
  );

describe("the Borrow row", () => {
  it("is there for any employee once the company has switched lending on", () => {
    expect(labels(NOBODY, facts(true, true))).toContain("Borrow");
  });

  it("is gone while lending is allowed but not switched on", () => {
    expect(labels(NOBODY, facts(true, false))).not.toContain("Borrow");
  });

  it("is gone when ApproveHR has not allowed it, whatever the company did", () => {
    expect(labels(NOBODY, facts(false, true))).not.toContain("Borrow");
  });

  it("is absent until the answer has arrived", () => {
    expect(labels(NOBODY, NOTHING_ANSWERED_YET)).not.toContain("Borrow");
  });

  it("is not bought by a permission", () => {
    expect(labels(SET_UP, facts(false, false))).not.toContain("Borrow");
  });
});

describe("the Lender loans row", () => {
  it("is there for each of the three jobs once ApproveHR allows it", () => {
    for (const person of [SET_UP, REVIEWER, PAYROLL]) {
      expect(labels(person, facts(true, false))).toContain("Lender loans");
    }
  });

  it("is not there for an employee with none of them", () => {
    expect(labels(NOBODY, facts(true, true))).not.toContain("Lender loans");
  });

  it("is gone for everybody while ApproveHR has not allowed it", () => {
    expect(labels(SET_UP, facts(false, false))).not.toContain("Lender loans");
  });
});
