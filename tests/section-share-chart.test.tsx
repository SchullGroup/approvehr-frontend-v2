import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SectionShareChart } from "@/components/performance/section-share-chart";

/**
 * The ring of how the score is split between sections, on the Sections tab.
 *
 * It draws the weights the cards above already state, so what is pinned is what
 * it will not do: draw a slice for a section that is not in the score, stretch the
 * sections over a whole they do not fill, or sit there empty when nothing counts.
 */
const FOUR = [
  { name: "Behavioural competency", weightBp: 2000 },
  { name: "Core competency", weightBp: 2500 },
  { name: "Key result area", weightBp: 4000 },
  { name: "Leadership", weightBp: 1500 },
];

describe("how the score is split", () => {
  it("draws a ring with a name and a share for each section", () => {
    render(<SectionShareChart sections={FOUR} />);
    expect(
      screen.getByRole("heading", { name: "How the score is split" }),
    ).toBeInTheDocument();
    const img = screen.getByRole("img");
    expect(img.getAttribute("aria-label")).toBe(
      "How the score is split between the sections: Key result area 40%, Core competency 25%, Behavioural competency 20%, Leadership 15%",
    );
    const legend = screen.getAllByRole("list")[0]!;
    expect(within(legend).getAllByRole("listitem")).toHaveLength(4);
    expect(within(legend).getByText("40%")).toBeInTheDocument();
  });

  it("says in the middle what the sections add up to", () => {
    render(<SectionShareChart sections={FOUR} />);
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.getByText("in sections")).toBeInTheDocument();
  });

  it("reads the same figures in a table for a screen reader", () => {
    render(<SectionShareChart sections={FOUR} />);
    const table = screen.getByRole("table", { hidden: true });
    expect(within(table).getByText("Leadership")).toBeInTheDocument();
  });

  it("names a section that is not in the score, and gives it no slice", () => {
    render(
      <SectionShareChart
        sections={[
          { name: "Culture", weightBp: null },
          { name: "Delivery", weightBp: 6000 },
        ]}
      />,
    );
    expect(screen.getByText("Not in the score: Culture.")).toBeInTheDocument();
    expect(screen.getByRole("img").getAttribute("aria-label")).not.toContain(
      "Culture",
    );
  });

  it("gives what the sections do not carry to other parts, so none looks bigger than it is", () => {
    render(
      <SectionShareChart sections={[{ name: "Delivery", weightBp: 6000 }]} />,
    );
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain(
      "Other parts of the score 40%",
    );
    expect(screen.getAllByText("60%").length).toBeGreaterThanOrEqual(1);
  });

  it("draws no ring, and says where to give a weight, when no section counts", () => {
    render(<SectionShareChart sections={[{ name: "A", weightBp: 0 }]} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(
      screen.getByText(/No section counts towards the score yet/),
    ).toBeInTheDocument();
  });

  it("draws nothing at all for a company with no sections", () => {
    const { container } = render(<SectionShareChart sections={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
