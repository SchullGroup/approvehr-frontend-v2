import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiReviewFlag } from "@/lib/api/performance";

/**
 * The HR tab of a review, after the evidence list was taken out.
 *
 * Three lines of "none agreed for this period", "fewer than 3 colleagues answered" and
 * "none on record" were the whole account of the figure for most companies, and a list
 * of absences read as filler. The sources that have a figure are bars now; a source
 * with none is left out, and when none has one there is no section at all, because the
 * headline above it already says "not enough evidence". And a review with nothing to
 * compare against no longer carries a "Can't tell" badge beside its title.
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

const { RecordCheck, StatusBadge } =
  await import("@/components/performance/record-check");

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
  it("is not drawn at all when no source has a figure, and says so in the headline", () => {
    mount(flag());
    expect(
      screen.getByText("not enough evidence", { exact: false }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("How the evidence figure is worked out"),
    ).toBeNull();
    expect(screen.queryByText(/none agreed for this period/)).toBeNull();
    expect(screen.queryByText(/fewer than 3 colleagues/)).toBeNull();
    expect(screen.queryByText(/none on record/)).toBeNull();
  });

  it("charts only the sources that have a figure", () => {
    mount(
      flag(
        {
          objectives: { agreed: 3, measured: 2, scoreBp: 7000 },
          peers: { responses: 4, averageBp: 8000 },
        },
        { expectedBp: 7500, gapBp: -833, status: "below" },
      ),
    );
    expect(
      screen.getByText("How the evidence figure is worked out"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Objectives, 3 agreed").length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getAllByText("Peer feedback, 4 colleagues").length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("70%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("80%").length).toBeGreaterThan(0);
    // History has no figure, so it is not a bar and not a "none".
    expect(screen.queryByText(/Previous periods/)).toBeNull();
    expect(screen.queryByText(/Nothing recorded/)).toBeNull();
  });

  it("draws a bar against a scale of 100%, so 30% is not drawn as 60%", () => {
    mount(
      flag(
        { objectives: { agreed: 1, measured: 1, scoreBp: 3000 } },
        {
          expectedBp: 3000,
          gapBp: 3667,
          status: "matches",
        },
      ),
    );
    const bar = document.querySelector<HTMLElement>("li span[style]");
    expect(bar?.style.width).toBe("30%");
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
  expect(screen.getAllByText("Objectives, 2 agreed").length).toBeGreaterThan(0);
  expect(screen.queryByText(/Peer feedback/)).toBeNull();
});

describe("the badge beside a review's title", () => {
  it("is not drawn when the evidence cannot say", () => {
    const { container } = render(<StatusBadge status="unclear" />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText("Can't tell")).toBeNull();
  });

  it("is still drawn for a mark that sits below, above or on the evidence", () => {
    for (const [status, label] of [
      ["below", "Below the evidence"],
      ["above", "Above the evidence"],
      ["matches", "Matches the evidence"],
    ] as const) {
      render(<StatusBadge status={status} />);
      expect(screen.getByText(label)).toBeInTheDocument();
      cleanup();
    }
  });
});

describe("the card that says a rating is final, on the person's Overview", () => {
  const source = readFileSync("src/app/(app)/performance/now.tsx", "utf8");

  it("has no title and no explanatory paragraph above the rows", () => {
    // The rows say what they are (the period, the score, who it is from and
    // "Read it and answer"), and the paragraph about acknowledging and disputes
    // was the part that read as written by a machine.
    expect(source).not.toContain("Your rating is final");
    expect(source).not.toContain("only they can record a formal dispute");
    expect(source).not.toContain("Acknowledging is not agreeing");
  });
});
