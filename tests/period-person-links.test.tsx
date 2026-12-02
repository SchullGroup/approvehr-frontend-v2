import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RegisterRow } from "@/app/(app)/performance/periods/[id]/period-screen";
import type { ApiScoreRow } from "@/lib/api/performance";

/**
 * A person's name on the Scores table leads to their appraisal in this period. It led to their
 * history across every period, which answers a different question.
 */
const row = {
  employeeId: "e-1",
  employeeName: "Ada Obi",
  jobTitle: "Analyst",
  departmentName: "Finance",
  scoreBp: 7500,
  scoreOutOf5: 4,
  bandLabel: "Exceeds Expectations",
  components: [],
  calibration: null,
  signOff: {
    reviewId: "r-1",
    submitted: true,
    finalised: true,
    finalisedAt: null,
    acknowledged: false,
    acknowledgedAt: null,
    disputed: false,
    disputedAt: null,
    employeeComment: null,
  },
} as unknown as ApiScoreRow;

describe("the Scores table's names", () => {
  it("lead to the person in this period", () => {
    render(
      <table>
        <tbody>
          <RegisterRow
            row={row}
            cycleId="cycle-9"
            canAskPeers={false}
            canCalibrate={false}
            canRequestRevision={false}
            existingRevision={undefined}
            onAsked={() => {}}
          />
        </tbody>
      </table>,
    );
    expect(screen.getByRole("link", { name: "Ada Obi" })).toHaveAttribute(
      "href",
      "/performance/periods/cycle-9/people/e-1",
    );
  });
});
