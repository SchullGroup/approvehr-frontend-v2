import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { SCORING_TABS } from "@/app/(app)/settings/performance/tabs";

/**
 * The Sections tab of Appraisal scoring: between Parts of the score and Rating names, and mounted only
 * while it is the open one, so the framework is not read for somebody who came for the weights.
 */

const panel = vi.hoisted(() => ({ mounted: vi.fn() }));

vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/demo", () => ({ sourceNote: () => null }));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useScoringParts: () => ({
    parts: { parts: [], sources: [], totalBp: 0, selfAssessmentNote: "" },
    loading: false,
    error: null,
    source: "api",
    editable: true,
    refusal: "",
    add: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    reload: vi.fn(),
  }),
  useScoringWeights: () => ({
    weights: null,
    loading: false,
    error: null,
    source: "api",
    editable: true,
    refusal: "",
    save: vi.fn(),
    reload: vi.fn(),
  }),
}));
vi.mock("@/app/(app)/settings/performance/sections-panel", () => ({
  SectionsPanel: () => {
    panel.mounted();
    return <p>THE SECTIONS PANEL</p>;
  },
}));
vi.mock("@/app/(app)/settings/performance/overall-mark-card", () => ({
  OverallMarkCard: () => null,
}));
vi.mock("@/app/(app)/settings/performance/work-record-card", () => ({
  WorkRecordCard: () => null,
}));
vi.mock("@/app/(app)/settings/performance/work-in-answers-card", () => ({
  WorkInAnswersCard: () => null,
}));
vi.mock("@/app/(app)/settings/performance/work-assists-card", () => ({
  WorkAssistsCard: () => null,
}));

import { ScoringWeightsForm } from "@/app/(app)/settings/performance/weights-form";

const mount = (tab: "weights" | "sections" = "weights") =>
  render(
    <ToastProvider>
      <ScoringWeightsForm scale={<p>THE SCALE FORM</p>} initialTab={tab} />
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/settings/performance");
});

describe("the tab", () => {
  it("sits between the parts and the rating names, with the departments and the appraisers after it", () => {
    expect([...SCORING_TABS]).toEqual([
      "weights",
      "sections",
      "departments",
      "appraisers",
      "marks",
      "records",
    ]);
    mount();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Parts of the score",
      "Sections",
      "Departments",
      "Appraisers",
      "Rating names",
      "Records",
    ]);
  });

  it("does not mount the panel for somebody who came for the weights", () => {
    mount("weights");
    expect(panel.mounted).not.toHaveBeenCalled();
    expect(screen.queryByText("THE SECTIONS PANEL")).toBeNull();
  });

  it("mounts it when the tab is opened, from a link or a click", async () => {
    mount("sections");
    expect(screen.getByText("THE SECTIONS PANEL")).toBeInTheDocument();
  });

  it("mounts it on a click, and drops it again on the way out", async () => {
    const user = userEvent.setup();
    mount("weights");
    await user.click(screen.getByRole("tab", { name: "Sections" }));
    expect(screen.getByText("THE SECTIONS PANEL")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Rating names" }));
    expect(screen.queryByText("THE SECTIONS PANEL")).toBeNull();
  });
});
