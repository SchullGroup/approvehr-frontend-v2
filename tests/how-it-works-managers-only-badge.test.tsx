import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

/**
 * The framework on How appraisals work marks a section Managers only from the section's own flag, never
 * from its name. A company that renamed Leadership still has the flag, one whose Leadership is open to
 * everybody has none, and one that points another section at managers sees it there too.
 */

vi.mock("@/lib/store/performance", () => ({
  useScoringWeights: () => ({ weights: null, loading: false, source: "api" }),
  useSections: () => ({
    sections: [
      { id: "s-values", name: "Values", managersOnly: true },
      { id: "s-lead", name: "Leadership", managersOnly: false },
    ],
    loading: false,
    reload: () => {},
  }),
  useFramework: () => ({
    loading: false,
    error: null,
    source: "api",
    reload: () => {},
    competencies: [],
    groups: [
      {
        sectionId: "s-values",
        sectionName: "Values",
        competencies: [{ id: "a", name: "Integrity" }],
      },
      {
        sectionId: "s-lead",
        sectionName: "Leadership",
        competencies: [{ id: "b", name: "Coaching" }],
      },
    ],
  }),
}));

const { FrameworkDisclosure } =
  await import("@/app/(app)/performance/how-it-works");

describe("Managers only on the framework", () => {
  it("follows the section's flag, so a renamed section keeps it and one named Leadership does not get it by name", async () => {
    render(<FrameworkDisclosure />);
    await userEvent.click(
      screen.getByRole("button", { name: /What an appraisal is made of/ }),
    );
    const values = screen.getByText("Values").closest("div") as HTMLElement;
    const lead = screen.getByText("Leadership").closest("div") as HTMLElement;
    expect(within(values).getByText("Managers only")).toBeInTheDocument();
    expect(within(lead).queryByText("Managers only")).toBeNull();
  });
});
