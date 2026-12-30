import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ApiCycleReport } from "@/lib/api/performance";

const seen = vi.hoisted(() => ({ props: null as unknown }));
vi.mock("@/app/(app)/performance/periods/[id]/report/appraisers-tab", () => ({
  AppraisersTab: (props: unknown) => {
    seen.props = props;
    return <p>the appraisers table</p>;
  },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ReportTabs } from "@/app/(app)/performance/periods/[id]/report/report-screen";

/** The report has an Appraisers tab, after Parts of the score, that gets the period and the register. */
const report = {
  marks: { people: 2 },
  published: false,
  distribution: { bands: [], scored: 0, unscored: 0 },
  components: [],
  unscored: [],
  unfinalised: [],
  awaitingAcknowledgement: [],
  disputed: [],
} as unknown as ApiCycleReport;

const mount = (tab: "marks" | "appraisers") =>
  render(
    <ReportTabs
      report={report}
      register={null}
      tab={tab}
      onTab={() => {}}
      cycleId="cycle-7"
      periodName="H2 2026 Appraisal"
      canExport
    />,
  );

describe("the report's Appraisers tab", () => {
  it("is a tab, after Parts of the score", () => {
    mount("marks");
    const names = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(names.slice(0, 3)).toEqual([
      "Scores",
      "Parts of the score",
      "Appraisers",
    ]);
  });

  it("shows the appraisers table, told which period and whether the reader may export", () => {
    mount("appraisers");
    expect(screen.getByText("the appraisers table")).toBeInTheDocument();
    expect(seen.props).toMatchObject({
      cycleId: "cycle-7",
      periodName: "H2 2026 Appraisal",
      canExport: true,
    });
  });
});
