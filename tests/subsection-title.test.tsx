import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KindTag } from "@/app/(app)/performance/subsection-title";

/**
 * The word in front of a subsection's name that says how it is answered. A tag for the wrong kind
 * says a yes or no is rated.
 */

describe("the word in front of the name", () => {
  it("says how each kind is answered", () => {
    const { rerender } = render(<KindTag kind="RATING" />);
    expect(screen.getByText("Rated")).toBeInTheDocument();
    rerender(<KindTag kind="BOOLEAN" />);
    expect(screen.getByText("Yes or no")).toBeInTheDocument();
    rerender(<KindTag kind="CHOICE" />);
    expect(screen.getByText("Pick one")).toBeInTheDocument();
    rerender(<KindTag kind="TEXT" />);
    expect(screen.getByText("Written")).toBeInTheDocument();
  });

  it("has one width for all four, so the names after them start in one column", () => {
    for (const kind of ["RATING", "BOOLEAN", "CHOICE", "TEXT"] as const) {
      const { container, unmount } = render(<KindTag kind={kind} />);
      expect(container.firstElementChild).toHaveClass("min-w-[4.5rem]");
      unmount();
    }
  });
});
