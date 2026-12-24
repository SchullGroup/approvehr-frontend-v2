import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ReportTabs } from "@/app/(app)/performance/periods/[id]/report/report-screen";
import type { ApiCycleReport } from "@/lib/api/performance";

/**
 * A card that says the news is good is a card nobody needed (owner, 27 Nov
 * 2026): the follow-up lists render nothing when empty, and the tab is absent
 * when all four are.
 */

const person = (id: string, name: string) => ({
  employeeId: id,
  employeeName: name,
  jobTitle: "Analyst",
  departmentName: "Finance",
  note: "Nothing recorded.",
  reviewId: null,
  employeeComment: null,
});

const report = (over: Partial<ApiCycleReport> = {}) =>
  ({
    marks: { people: 2 },
    published: false,
    distribution: { bands: [], scored: 0, unscored: 0 },
    components: [],
    unscored: [],
    unfinalised: [],
    awaitingAcknowledgement: [],
    disputed: [],
    ...over,
  }) as unknown as ApiCycleReport;

describe("the period report's follow-up", () => {
  it("has no To follow up tab when everybody is accounted for", () => {
    render(
      <ReportTabs
        report={report()}
        register={null}
        tab="marks"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(screen.getByRole("tab", { name: /Scores/ })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /To follow up/ })).toBeNull();
    expect(screen.queryByText(/Nothing outstanding/)).toBeNull();
  });

  it("falls back to Scores when a link names the missing tab", () => {
    render(
      <ReportTabs
        report={report()}
        register={null}
        tab="follow-up"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(screen.getByRole("tab", { name: /Scores/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("shows only the lists that have somebody on them", () => {
    render(
      <ReportTabs
        report={report({ unfinalised: [person("e1", "Ada")] as never })}
        register={null}
        tab="follow-up"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(
      screen.getByRole("tab", { name: /To follow up/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Written, not final (1)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /No score/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: /Disputed/ })).toBeNull();
    expect(screen.queryByText(/Nobody has disputed/)).toBeNull();
  });

  it("says a reason once where it is everybody's, and quotes somebody who disputed", () => {
    render(
      <ReportTabs
        report={report({
          unfinalised: [
            {
              ...person("e1", "Ada Obi"),
              note: "Ada Obi's review has been written but not finalised.",
            },
            {
              ...person("e2", "Bola Ade"),
              note: "Bola Ade's review has been written but not finalised.",
            },
          ] as never,
          disputed: [
            {
              ...person("e3", "Chidi Eze"),
              note: "Chidi Eze formally disputed their rating.",
              reviewId: "r3",
              employeeComment: "I finished the audit in June.",
            },
          ] as never,
        })}
        register={null}
        tab="follow-up"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(
      screen.getAllByText(
        "Their appraisal has been written but not finalised.",
      ),
    ).toHaveLength(1);
    expect(
      screen.getAllByText("I finished the audit in June.").length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Chidi Eze" })).toHaveAttribute(
      "href",
      "/performance/reviews/r3",
    );
    expect(screen.getAllByRole("link", { name: "Past scores" })).toHaveLength(
      3,
    );
  });

  it("has no Forms and sign-off tab", () => {
    render(
      <ReportTabs
        report={report({ disputed: [person("e2", "Chidi")] as never })}
        register={null}
        tab="marks"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(
      screen.queryByRole("tab", { name: /Forms and sign-off/ }),
    ).toBeNull();
  });
});
