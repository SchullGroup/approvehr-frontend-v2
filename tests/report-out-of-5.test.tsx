import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import userEvent from "@testing-library/user-event";
import {
  Spread,
  TopPerformers,
} from "@/app/(app)/performance/periods/[id]/report/report-screen";
import { DepartmentTable } from "@/app/(app)/performance/results/average-tables";
import { departmentResults } from "@/lib/performance/results";
import type {
  ApiCycleReport,
  ApiScoreRegister,
  ApiScoreRow,
} from "@/lib/api/performance";

/**
 * The period report reads scores out of 5 beside the band word (UAT 23 Nov,
 * U88 / PERF-17): "Average mark 59.96%" made a straight 3 look like a bare
 * pass. No percentage is left for a person's score or an average.
 */

const row = (
  name: string,
  department: string,
  scoreBp: number | null,
  scoreOutOf5: number | null,
  bandLabel: string | null,
): ApiScoreRow =>
  ({
    employeeId: name,
    employeeName: name,
    jobTitle: "Analyst",
    departmentId: department,
    departmentName: department,
    scoreBp,
    scoreOutOf5,
    bandLabel,
  }) as unknown as ApiScoreRow;

const register = {
  rows: [
    row("Ada", "Finance", 7750, 4.1, "Exceeds Expectations"),
    row("Chidi", "Finance", 5000, 3, "Meets Expectations"),
    row("Halima", "Sales", null, null, null),
  ],
} as unknown as ApiScoreRegister;

const report = {
  marks: { people: 3 },
  distribution: {
    bands: [],
    scored: 2,
    unscored: 1,
    meanBp: 6375,
    meanOutOf5: 3.6,
  },
  weightsFrom: "frozen",
} as unknown as ApiCycleReport;

describe("the period report, out of 5", () => {
  it("names each of the highest scores by its band word and figure", () => {
    render(<TopPerformers register={register} />);
    expect(
      screen.getAllByText(/^Exceeds Expectations.·.4\.1$/).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/^Meets Expectations.·.3\.0$/).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/77\.5%|50%/)).toBeNull();
  });

  it("gives a department's average out of 5, and none for a department nobody scored", () => {
    render(<DepartmentTable departments={departmentResults(register, [])} />);
    /* Finance: (7750 + 5000) / 2 = 6375, which is 3.6 out of 5. */
    expect(screen.getAllByText("3.6").length).toBeGreaterThan(0);
    expect(screen.getByText("No scores yet: Sales")).toBeInTheDocument();
    expect(screen.queryByText(/63\.75%/)).toBeNull();
  });
});

/* U96 / PERF-16: a published period is a record, and no card explains itself. */
describe("the report's cards", () => {
  it("carry a title and no sentence about what they show", () => {
    render(<TopPerformers register={register} />);
    expect(screen.getByText("Highest scores")).toBeInTheDocument();
    expect(screen.queryByText("The highest scores in this period.")).toBeNull();
    expect(screen.queryByText(/so far/)).toBeNull();
  });
});

describe("the spread of scores", () => {
  const band = (
    id: string,
    label: string,
    fromBp: number,
    toBp: number,
    names: string[],
  ) => ({
    band: id,
    label,
    meaning: `${label}, in the company's words.`,
    fromBp,
    toBp,
    people: names.length,
    names,
  });
  const spread = {
    ...report,
    cycleId: "c1",
    distribution: {
      ...report.distribution,
      bands: [
        band("EXCEEDS", "Exceeds Expectations", 6250, 8750, ["Ada"]),
        band("MEETS", "Meets Expectations", 3750, 6250, ["Chidi"]),
        band("BELOW", "Below Expectations", 1250, 3750, []),
      ],
    },
  } as unknown as ApiCycleReport;

  it("counts scores, not marks, over everybody in the period", () => {
    render(<Spread report={spread} register={null} />);
    expect(screen.getByText("2 of 3 people have a score")).toBeInTheDocument();
    expect(screen.queryByText(/\bmarks?\b/)).toBeNull();
  });

  it("gives each rating its range out of 5, never as percentages", () => {
    render(<Spread report={spread} register={null} />);
    expect(screen.getByText("3.5 to 4.5")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("draws a rating's bar as its share of everybody with a score", () => {
    const { container } = render(<Spread report={spread} register={null} />);
    expect(
      [...container.querySelectorAll<HTMLElement>("[data-band-bar]")].map(
        (bar) => bar.style.width,
      ),
    ).toEqual(["50%", "50%", "0%"]);
  });

  it("opens the people behind a rating, and has nothing to open where there are none", async () => {
    const user = userEvent.setup();
    const named = {
      rows: register.rows.map((one) => ({
        ...one,
        band: one.scoreBp === 7750 ? "EXCEEDS" : "MEETS",
      })),
    } as unknown as ApiScoreRegister;
    render(<Spread report={spread} register={named} />);
    expect(screen.queryByRole("link", { name: "Ada" })).toBeNull();
    await user.click(
      screen.getByRole("button", { name: /Exceeds Expectations/ }),
    );
    expect(screen.getByRole("link", { name: "Ada" })).toHaveAttribute(
      "href",
      "/performance/periods/c1/people/Ada",
    );
    expect(
      within(
        screen.getByRole("link", { name: "Ada" }).closest("li")!,
      ).getByText("4.1"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Below Expectations/ }),
    ).toBeNull();
  });
});
