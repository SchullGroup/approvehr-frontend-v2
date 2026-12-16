import { describe, expect, it } from "vitest";
import { borrowStage } from "@/lib/lending/stage";
import { application, lender, loan, my, offer } from "./borrow-fixtures";

const ineligible = lender({
  eligibility: {
    ...lender().eligibility,
    eligible: false,
    reasons: ["Too new"],
  },
});

describe("borrowStage", () => {
  it("off when lending is not switched on and nothing is open", () => {
    expect(borrowStage(my({ available: false })).kind).toBe("off");
  });
  it("still shows a running loan when lending was switched off", () => {
    expect(borrowStage(my({ available: false, loans: [loan()] })).kind).toBe(
      "repaying",
    );
  });
  it("no_partner with no lenders, or none that published terms", () => {
    expect(borrowStage(my({ lenders: [] })).kind).toBe("no_partner");
    expect(
      borrowStage(my({ lenders: [lender({ borrowerTerms: null })] })).kind,
    ).toBe("no_partner");
  });
  it("not_eligible carries each reason", () => {
    const stage = borrowStage(my({ lenders: [ineligible] }));
    expect(stage).toEqual({
      kind: "not_eligible",
      partners: [{ name: "Acme Credit", reasons: ["Too new"] }],
    });
  });
  it("ready when eligible and nothing open", () => {
    expect(borrowStage(my()).kind).toBe("ready");
  });
  it.each(["SUBMITTED", "IN_REVIEW", "WITH_LENDER"] as const)(
    "waiting for %s",
    (status) => {
      expect(
        borrowStage(my({ applications: [application({ status })] })).kind,
      ).toBe("waiting");
    },
  );
  it("offer when an application is offered", () => {
    const stage = borrowStage(
      my({
        applications: [application({ status: "OFFERED", offers: [offer()] })],
      }),
    );
    expect(stage.kind).toBe("offer");
  });
  it("an open application beats eligibility even when the lender says not eligible", () => {
    expect(
      borrowStage(my({ lenders: [ineligible], applications: [application()] }))
        .kind,
    ).toBe("waiting");
  });
  it("payout, repaying and arrears by loan status", () => {
    const of = (status: "AWAITING_PAYOUT" | "ACTIVE" | "IN_ARREARS") =>
      borrowStage(my({ lenders: [ineligible], loans: [loan({ status })] }))
        .kind;
    expect(of("AWAITING_PAYOUT")).toBe("payout");
    expect(of("ACTIVE")).toBe("repaying");
    expect(of("IN_ARREARS")).toBe("arrears");
  });
  it("settled, and apply again only if a partner allows it", () => {
    const settled = loan({
      status: "SETTLED",
      closedAt: "2026-12-01T00:00:00Z",
    });
    expect(borrowStage(my({ loans: [settled] }))).toMatchObject({
      kind: "settled",
      canApply: true,
    });
    expect(
      borrowStage(my({ lenders: [ineligible], loans: [settled] })),
    ).toMatchObject({ kind: "settled", canApply: false });
  });
  it.each(["DECLINED", "EXPIRED", "FAILED", "WITHDRAWN"] as const)(
    "closed after a %s application",
    (status) => {
      expect(
        borrowStage(my({ applications: [application({ status })] })).kind,
      ).toBe("closed");
    },
  );
  it.each(["OFF_PAYROLL", "WRITTEN_OFF", "CANCELLED"] as const)(
    "closed after a %s loan",
    (status) => {
      expect(borrowStage(my({ loans: [loan({ status })] }))).toMatchObject({
        kind: "closed",
        loan: { status },
      });
    },
  );

  it("an old declined application plus a current active loan is repaying", () => {
    const stage = borrowStage(
      my({
        applications: [
          application({
            id: "a-old",
            status: "DECLINED",
            appliedAt: "2026-01-01T00:00:00Z",
          }),
          application({ id: "a-1", status: "ACCEPTED" }),
        ],
        loans: [loan()],
      }),
    );
    expect(stage.kind).toBe("repaying");
  });
  it("two loans: the one that is behind, else the newest paid out", () => {
    const older = loan({ id: "old", paidOutAt: "2026-01-01T00:00:00Z" });
    const newer = loan({ id: "new", paidOutAt: "2026-06-01T00:00:00Z" });
    expect(borrowStage(my({ loans: [older, newer] }))).toMatchObject({
      kind: "repaying",
      loan: { id: "new" },
    });
    const behind = loan({
      id: "late",
      status: "IN_ARREARS",
      paidOutAt: "2025-01-01T00:00:00Z",
    });
    expect(borrowStage(my({ loans: [newer, behind] }))).toMatchObject({
      kind: "arrears",
      loan: { id: "late" },
    });
  });
  it("two ended things: the most recent wins", () => {
    const settled = loan({
      status: "SETTLED",
      paidOutAt: "2026-03-01T00:00:00Z",
    });
    const declined = application({
      id: "a-2",
      status: "DECLINED",
      appliedAt: "2026-09-01T00:00:00Z",
    });
    expect(
      borrowStage(my({ applications: [declined], loans: [settled] })).kind,
    ).toBe("closed");
    const earlier = application({
      id: "a-2",
      status: "DECLINED",
      appliedAt: "2026-01-01T00:00:00Z",
    });
    expect(
      borrowStage(my({ applications: [earlier], loans: [settled] })).kind,
    ).toBe("settled");
  });
  it("an offer with a loan open does not crash and the loan wins", () => {
    const stage = borrowStage(
      my({
        applications: [application({ status: "OFFERED", offers: [offer()] })],
        loans: [loan()],
      }),
    );
    expect(stage.kind).toBe("repaying");
  });
  it("an offer with no figures reads as waiting", () => {
    expect(
      borrowStage(my({ applications: [application({ status: "OFFERED" })] }))
        .kind,
    ).toBe("waiting");
  });
  it("of several open applications an offer comes first", () => {
    const stage = borrowStage(
      my({
        applications: [
          application({ id: "a-2", appliedAt: "2026-12-01T00:00:00Z" }),
          application({ id: "a-1", status: "OFFERED", offers: [offer()] }),
        ],
      }),
    );
    expect(stage.kind).toBe("offer");
  });
});
