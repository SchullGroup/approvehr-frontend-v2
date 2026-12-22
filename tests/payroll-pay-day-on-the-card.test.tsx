import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RunHero } from "@/components/payroll/run-hero";
import { trackFor, trackNotStarted } from "@/lib/payroll/run-track";

const run = {
  status: "APPROVED",
  payDate: "2027-01-29",
  preparedAt: null,
  paidAt: null,
} as const;

/* Twenty past midnight on 2 February in Lagos, still the 1st in UTC. */
const LAGOS = "Africa/Lagos";

describe("the payroll card", () => {
  it("says the pay day in words, with nothing to press", () => {
    render(
      <RunHero
        title="Net pay"
        amountKobo={100}
        facts={["11 people"]}
        payDay="29 Jan 2027"
        track={trackFor(run, "fix", LAGOS)}
      />,
    );
    expect(screen.getByText("Pay day 29 Jan 2027")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    /* What needs fixing is listed under the card, not counted on it. */
    expect(screen.queryByText(/to fix/)).toBeNull();
  });

  it("names whoever it is waiting for", () => {
    const approval = {
      approvers: [{ id: "t", name: "Tunde Bakare" }],
    } as never;
    render(
      <RunHero
        title="Net pay"
        amountKobo={100}
        facts={[]}
        track={trackFor(
          { ...run, status: "IN_REVIEW", approval },
          "waiting",
          LAGOS,
        )}
      />,
    );
    expect(screen.getByText("Waiting for Tunde Bakare")).toBeInTheDocument();
  });
});

describe("the date it was paid", () => {
  it("is the real day, and nothing before that", () => {
    expect(trackNotStarted()[2]?.detail).toBeUndefined();
    expect(trackFor(run, "pay", LAGOS)[2]?.detail).toBeUndefined();
    expect(
      trackFor(
        { ...run, status: "PAID", paidAt: "2027-02-01T23:20:00.000Z" },
        "paid",
        LAGOS,
      )[2]?.detail,
    ).toBe("Paid 2 Feb 2027");
  });
});
