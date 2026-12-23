import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProjectKeyChip } from "@/components/projects/glyphs";

/**
 * A project's colour may be anything, a pale yellow included, so it is only a
 * dot beside the key. The letters are always the page's own ink.
 */
describe("the project key chip", () => {
  it("puts the colour on a dot, never behind or on the letters", () => {
    render(<ProjectKeyChip project={{ key: "OFC", color: "#F5E27A" }} />);
    const chip = screen.getByText("OFC");
    expect(chip.style.color).toBe("");
    expect(chip.style.backgroundColor).toBe("");
    const dot = chip.querySelector<HTMLElement>("[aria-hidden='true']");
    expect(dot?.style.backgroundColor).toBe("rgb(245, 226, 122)");
  });
});
