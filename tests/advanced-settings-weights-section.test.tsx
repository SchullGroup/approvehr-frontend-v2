import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ApiCycle } from "@/lib/api/performance";
import { wireRead } from "./advanced-settings-fixtures";

/**
 * A period's own weights on its page, once the server has Advanced settings: only the three appraisal
 * weights as the period holds them, whose they are, and the button to the popup where they change. The
 * seven-part card stays for the cases the popup has nothing to show for.
 */

vi.mock("@/lib/store/performance", () => ({
  useScoringWeights: () => ({
    weights: {
      source: "saved",
      rows: [],
      totalBp: 10000,
      selfAssessmentNote: "",
    },
    loading: false,
    error: null,
    source: "api",
    editable: true,
    refusal: "",
    save: vi.fn(),
    reload: vi.fn(),
  }),
  useCycleMutations: () => ({ updateCycle: vi.fn() }),
}));
const origin = vi.fn<(enabled?: boolean) => null | "edited">(() => null);
vi.mock("@/lib/store/structure-origin", () => ({
  useStructureOrigin: (enabled?: boolean) => origin(enabled),
}));
vi.mock("@/components/ui", async (original) => ({
  ...(await original<typeof import("@/components/ui")>()),
  useToast: () => ({ push: vi.fn() }),
}));

const { PeriodWeightsSection } =
  await import("@/app/(app)/performance/periods/[id]/period-weights-section");

const period = (stage: ApiCycle["stage"]): ApiCycle =>
  ({
    id: "c-1",
    name: "H2 2026",
    stage,
    weights: {
      basis: "period",
      values: { OBJECTIVES: 4000, CORE_COMPETENCY: 6000 },
      parts: ["OBJECTIVES", "CORE_COMPETENCY"],
    },
  }) as unknown as ApiCycle;

const advanced = (read: ReturnType<typeof wireRead> | null) =>
  ({ read }) as never;

describe("the weights card with Advanced settings", () => {
  it("is the three weights and a button, not the seven-part editor", async () => {
    const open = vi.fn();
    render(
      <PeriodWeightsSection
        period={period("DRAFT")}
        onChanged={vi.fn()}
        advanced={advanced(wireRead())}
        onOpenAdvanced={open}
      />,
    );
    expect(screen.getByText("Results")).toBeInTheDocument();
    expect(screen.getByText("Manager appraisal")).toBeInTheDocument();
    expect(screen.getByText("Self appraisal")).toBeInTheDocument();
    /* Results and Manager appraisal are both 40%, Self appraisal 20%. */
    expect(screen.getAllByText("40%")).toHaveLength(2);
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Save the weights" }),
    ).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Advanced settings" }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("says whose weights they are as the server says it, and nothing where it does not", () => {
    const { unmount } = render(
      <PeriodWeightsSection
        period={period("DRAFT")}
        onChanged={vi.fn()}
        advanced={advanced(wireRead({ changed: { appraisalWeights: {} } }))}
        onOpenAdvanced={vi.fn()}
      />,
    );
    expect(screen.getByText("Changed for this period")).toBeInTheDocument();
    unmount();

    const unknown = wireRead();
    unknown.keys.find((one) => one.key === "appraisalWeights")!.source = null;
    render(
      <PeriodWeightsSection
        period={period("DRAFT")}
        onChanged={vi.fn()}
        advanced={advanced(unknown)}
        onOpenAdvanced={vi.fn()}
      />,
    );
    expect(screen.queryByText("Company setting")).toBeNull();
    expect(screen.queryByText("Changed for this period")).toBeNull();
  });

  it("shows the frozen weights of a started period the same way", () => {
    render(
      <PeriodWeightsSection
        period={period("SELF")}
        onChanged={vi.fn()}
        advanced={advanced(wireRead({ stage: "SELF" }))}
        onOpenAdvanced={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Advanced settings" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Fixed when this period started.")).toBeNull();
  });

  it("does not ask where the company's structure came from, because it is not needed", () => {
    origin.mockClear();
    render(
      <PeriodWeightsSection
        period={period("DRAFT")}
        onChanged={vi.fn()}
        advanced={advanced(wireRead())}
        onOpenAdvanced={vi.fn()}
      />,
    );
    expect(origin).toHaveBeenCalledWith(false);
  });

  it("keeps the seven-part card where the server has no Advanced settings", () => {
    render(
      <PeriodWeightsSection
        period={period("DRAFT")}
        onChanged={vi.fn()}
        advanced={advanced(null)}
        onOpenAdvanced={vi.fn()}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Advanced settings" }),
    ).toBeNull();
    expect(screen.getAllByRole("spinbutton").length).toBeGreaterThan(0);
  });

  it("keeps it when no advanced read was handed over at all", () => {
    render(
      <PeriodWeightsSection period={period("DRAFT")} onChanged={vi.fn()} />,
    );
    expect(screen.getAllByRole("spinbutton").length).toBeGreaterThan(0);
  });
});
