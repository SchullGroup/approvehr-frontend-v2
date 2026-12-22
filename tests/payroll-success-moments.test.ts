import { describe, expect, it } from "vitest";
import { settledLine } from "@/app/(app)/payroll/runs/new/settled-line";
import { recordedPaymentCopy } from "@/components/payroll/payment-recorded";
import type { RecordedPayment } from "@/components/payroll/record-paid-dialog";

/**
 * The words said when the two biggest money moments finish.
 *
 * These are tested because the whole point of them is that every sentence is
 * true of the thing that just happened: a count that is wrong, a "nobody has
 * been paid" said after somebody has, or a plural that does not agree is the
 * kind of defect nobody finds until it is on a customer's screen.
 */

describe("settledLine", () => {
  it("names what was settled, and only that", () => {
    expect(settledLine({ loans: 2, claims: 1, overtime: 0 })).toBe(
      "2 loan instalments and 1 expense claim were settled.",
    );
    expect(settledLine({ loans: 1, claims: 0, overtime: 0 })).toBe(
      "1 loan instalment was settled.",
    );
    expect(settledLine({ loans: 0, claims: 0, overtime: 3 })).toBe(
      "3 overtime entries were settled.",
    );
    expect(settledLine({ loans: 1, claims: 2, overtime: 1 })).toBe(
      "1 loan instalment, 2 expense claims and 1 overtime entry were settled.",
    );
  });

  it("says nothing when there was nothing to settle", () => {
    expect(settledLine({ loans: 0, claims: 0, overtime: 0 })).toBeNull();
  });
});

describe("recordedPaymentCopy", () => {
  const recorded: RecordedPayment = {
    batchId: "b",
    reference: "PAY-7",
    totalKobo: 1_842_000_000,
    settled: 42,
    people: "42 people",
    paidOn: "2026-05-29",
    bankReference: null,
  };

  it("states the amount, the people and the date that was typed", () => {
    const copy = recordedPaymentCopy(recorded);
    expect(copy.title).toBe("Marked as paid");
    expect(copy.lead).toBe("₦18,420,000.00 to 42 people, paid on 29 May 2026.");
    /* Recording writes a ledger line and closes the run. It does not touch the
       wallet, so nothing here says the wallet moved. */
    expect(copy.details).toEqual([]);
    expect(copy.lead).not.toMatch(/wallet/i);
  });

  it("says today when no date was typed, and keeps the bank's reference", () => {
    const copy = recordedPaymentCopy({
      ...recorded,
      paidOn: null,
      bankReference: "NIP-99887766",
    });
    expect(copy.lead).toBe("₦18,420,000.00 to 42 people, dated today.");
    expect(copy.details).toContain(
      "Your bank's reference, NIP-99887766, is saved on the ledger line.",
    );
  });

  it("does not describe a repeat press as a fresh recording", () => {
    const copy = recordedPaymentCopy({ ...recorded, settled: 0 });
    expect(copy.title).toBe("Already marked as paid");
    expect(copy.details).toEqual([]);
  });
});

describe("voice", () => {
  it("has no exclamation marks, congratulation or emoji anywhere", () => {
    const lines = [
      ...Object.values(
        recordedPaymentCopy({
          batchId: "b",
          reference: "PAY-7",
          totalKobo: 100,
          settled: 1,
          people: "1 person",
          paidOn: null,
          bankReference: "X",
        }),
      ).flat(),
    ];
    for (const line of lines) {
      expect(line).not.toMatch(/!|congratulat|well done|success/i);
      expect(line).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});
