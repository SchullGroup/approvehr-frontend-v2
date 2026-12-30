import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Competencies are the company's, written once on a page of their own. The way there from Competency
 * ratings is for whoever may change settings.
 */

let allowed = true;
vi.mock("@/lib/permissions", () => ({ useCan: () => allowed }));

import { EditCompetenciesButton } from "@/app/(app)/performance/skills/edit-competencies-button";

beforeEach(() => {
  allowed = true;
});

describe("EditCompetenciesButton", () => {
  it("is not there for somebody who cannot change settings", () => {
    allowed = false;
    render(<EditCompetenciesButton />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("goes to the one page they are written on", () => {
    render(<EditCompetenciesButton />);
    expect(
      screen.getByRole("link", { name: "Edit competencies" }),
    ).toHaveAttribute("href", "/settings/performance/competencies");
  });
});
