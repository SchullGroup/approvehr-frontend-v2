import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiReviewFlag } from "@/lib/api/performance";

/**
 * The Fairness tab of an appraisal, and the panel the fairness check shows for each
 * person. A source of evidence with no figure is left out, never written as a line
 * saying "none", and everything is on the 1 to 5 scale the rest of the page uses.
 */

vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useReviewFlag: () => ({ claims: null }),
}));
vi.mock("@/lib/store/ai", () => ({
  useAutoReviewNote: () => ({
    loading: false,
    outcome: null,
    error: null,
    retry: () => {},
  }),
}));

const { RecordCheck } = await import("@/components/performance/record-check");

afterEach(cleanup);

const flag = (
  evidence: Partial<ApiReviewFlag["evidence"]> = {},
  over: Partial<ApiReviewFlag> = {},
): ApiReviewFlag => ({
  employeeId: "e1",
  name: "Femi Balogun",
  firstName: "Femi",
  managerName: null,
  jobTitle: "Engineer",
  department: null,
  markBp: 6667,
  expectedBp: null,
  gapBp: null,
  status: "unclear",
  evidence: {
    objectives: { agreed: 0, measured: 0, scoreBp: null },
    peers: null,
    history: null,
    ...evidence,
  },
  patterns: [],
  resolution: null,
  managerReviewSubmitted: true,
  ...over,
});

const mount = (value: ApiReviewFlag) =>
  render(<RecordCheck cycleId="c1" flag={value} claims={null} />);

describe("the evidence behind a score", () => {
  it("is one line, and no section, when no source has a figure", () => {
    mount(flag());
    expect(
      screen.getByText("Not enough evidence to compare this score with"),
    ).toBeInTheDocument();
    expect(screen.queryByText("What the evidence says")).toBeNull();
    expect(screen.queryByText("Can't tell")).toBeNull();
    expect(screen.queryByRole("figure")).toBeNull();
  });

  it("lists only the sources that have a figure, out of 5", () => {
    const { container } = mount(
      flag(
        {
          objectives: { agreed: 3, measured: 2, scoreBp: 7000 },
          peers: { responses: 4, averageBp: 8000 },
        },
        { expectedBp: 7500, gapBp: -833, status: "below" },
      ),
    );
    expect(
      screen.getByRole("heading", { name: "0.3 below the evidence" }),
    ).toBeInTheDocument();
    expect(screen.getByText("3 agreed, 2 measured")).toBeInTheDocument();
    expect(screen.getByText("4 colleagues")).toBeInTheDocument();
    expect(screen.getByText("Objectives").nextSibling).toHaveTextContent("3.8");
    expect(screen.getByText("Peer feedback").nextSibling).toHaveTextContent(
      "4.2",
    );
    // History has no figure, so it is not a line and not a "none".
    expect(screen.queryByText("Earlier periods")).toBeNull();
    expect(container.textContent).not.toMatch(/%|pts|points/);
  });

  it("says a score that matches is in line, with nothing to look at", () => {
    mount(
      flag(
        { objectives: { agreed: 1, measured: 1, scoreBp: 6500 } },
        { expectedBp: 6500, gapBp: 167, status: "matches" },
      ),
    );
    expect(
      screen.getByRole("heading", { name: "In line with the evidence" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".bg-warning")).toBeNull();
  });
});

it("leaves out peer feedback that exists but has too few answers to average", () => {
  mount(
    flag(
      {
        objectives: { agreed: 2, measured: 1, scoreBp: 7000 },
        peers: { responses: 2, averageBp: null },
      },
      { expectedBp: 7000, gapBp: -333, status: "matches" },
    ),
  );
  expect(screen.getByText("2 agreed, 1 measured")).toBeInTheDocument();
  expect(screen.queryByText(/Peer feedback/)).toBeNull();
});

describe("why a manager kept their mark", () => {
  it("is on the page for HR, not folded away with what each side wrote", () => {
    render(
      <RecordCheck
        cycleId="c1"
        flag={flag()}
        claims={{
          manager: [
            {
              author: "Ada Obi",
              rating: "2 out of 5",
              summary: null,
              markReason: "Two of the four releases were rolled back.",
              answers: [],
            },
          ],
          employee: null,
        }}
      />,
    );
    expect(
      screen.getByText("Why Ada Obi kept their rating:"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Two of the four releases were rolled back\./),
    ).toBeInTheDocument();
  });
});
