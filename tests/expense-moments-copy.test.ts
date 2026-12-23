import { describe, expect, it } from "vitest";
import {
  claimApprovedTitle,
  claimSentCopy,
  claimStatus,
  receiptText,
} from "@/app/(app)/payroll/expenses/expense-moments-copy";

/**
 * What is said about a claim has to be true of it. The easiest to get wrong are
 * saying "your claim" when somebody filed it for a colleague, and an approval
 * that reads as though the money had moved.
 */

const claim = { type: "Fuel", incurredOn: "2026-10-12" };

describe("a claim that was just sent", () => {
  it("says what happened, the kind and the day", () => {
    expect(claimSentCopy(claim)).toEqual({
      title: "Your claim is sent for approval",
      line: "Fuel, spent 12 Oct 2026",
    });
  });

  it("is about them when it was filed for somebody else", () => {
    const copy = claimSentCopy({ ...claim, forName: "Chidi Nwosu" });
    expect(copy.title).toBe("Chidi Nwosu's claim is sent for approval");
    expect(copy.title).not.toMatch(/\byour\b/i);
  });

  it("is the reader's own when no name is given", () => {
    for (const forName of ["  ", null]) {
      expect(claimSentCopy({ ...claim, forName }).title).toBe(
        "Your claim is sent for approval",
      );
    }
  });

  it("never says anybody has been told", () => {
    const { title, line } = claimSentCopy(claim);
    expect(`${title} ${line}`).not.toMatch(/told|notified|informed|alerted/i);
  });
});

describe("a claim an approver just approved", () => {
  it("names whose, and does not read as paid", () => {
    expect(claimApprovedTitle({ employeeName: "Chidi Nwosu" })).toBe(
      "Chidi Nwosu's claim is approved, not paid yet",
    );
  });
});

describe("where a claim stands", () => {
  it("calls an approved claim owed, not approved", () => {
    expect(claimStatus({ status: "APPROVED", settledThrough: null })).toEqual([
      "moving",
      "Owed",
    ]);
  });

  it("says how a paid one was paid", () => {
    expect(claimStatus({ status: "PAID", settledThrough: "payroll" })[1]).toBe(
      "Paid with payroll",
    );
    expect(claimStatus({ status: "PAID", settledThrough: "direct" })[1]).toBe(
      "Paid separately",
    );
  });

  it("only ever calls a paid claim done", () => {
    for (const status of ["SUBMITTED", "APPROVED", "DECLINED"] as const) {
      expect(claimStatus({ status, settledThrough: null })[0]).not.toBe("good");
    }
  });
});

describe("the receipt", () => {
  it("shows what somebody typed", () => {
    expect(receiptText({ receiptKey: "Total, no. 0912" }, true)).toBe(
      "Total, no. 0912",
    );
  });

  it("never shows a storage path", () => {
    expect(
      receiptText({ receiptKey: "receipts/AHR-0003/2026-10-12.pdf" }, true),
    ).toBe("Receipt attached");
  });

  it("says one is missing only when one was needed", () => {
    expect(receiptText({ receiptKey: null }, true)).toBe("No receipt");
    expect(receiptText({ receiptKey: null }, false)).toBeNull();
  });
});
