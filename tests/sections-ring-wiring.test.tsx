import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiSection } from "@/lib/api/performance";

/**
 * The Sections tab ends with a ring of how the score is split, and the Edit competencies dialog,
 * which is the same editor, does not.
 */

let sections: ApiSection[];

vi.mock("@/lib/store/performance", () => ({
  useSections: () => ({ sections, loading: false, reload: vi.fn() }),
  useFramework: () => ({
    competencies: [],
    groups: [],
    loading: false,
    error: null,
    source: "api",
    reload: vi.fn(),
  }),
  useFrameworkActions: () => ({
    editable: true,
    createSection: vi.fn(),
    createCompetency: vi.fn(),
    updateSection: vi.fn(),
    deleteSection: vi.fn(),
    updateCompetency: vi.fn(),
    archiveCompetency: vi.fn(),
    setChoiceOptions: vi.fn(),
  }),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));

const { FrameworkEditor } =
  await import("@/app/(app)/performance/framework-editor");

const section = (over: Partial<ApiSection>): ApiSection => ({
  id: "s",
  name: "Core",
  order: 0,
  competencyCount: 0,
  component: null,
  weightBp: 5000,
  ...over,
});

beforeEach(() => {
  sections = [
    section({ id: "a", name: "Core competency", weightBp: 6000 }),
    section({ id: "b", name: "Leadership", order: 1, weightBp: 4000 }),
  ];
});

describe("where the ring is", () => {
  it("is drawn at the end of the Sections tab", () => {
    render(
      <ToastProvider>
        <FrameworkEditor showSubsections showShare />
      </ToastProvider>,
    );
    expect(
      screen.getByRole("heading", { name: "How the score is split" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain(
      "Core competency 60%, Leadership 40%",
    );
  });

  it("comes after the last section's card, not before", () => {
    render(
      <ToastProvider>
        <FrameworkEditor showSubsections showShare />
      </ToastProvider>,
    );
    const last = screen.getByRole("heading", { name: "Leadership" });
    const ring = screen.getByRole("heading", {
      name: "How the score is split",
    });
    expect(
      last.compareDocumentPosition(ring) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("is not in the Edit competencies dialog, which is the same editor", () => {
    render(
      <ToastProvider>
        <FrameworkEditor showSubsections />
      </ToastProvider>,
    );
    expect(
      screen.queryByRole("heading", { name: "How the score is split" }),
    ).toBeNull();
  });

  it("is not drawn on a page with no sections", () => {
    sections = [];
    render(
      <ToastProvider>
        <FrameworkEditor showSubsections showShare />
      </ToastProvider>,
    );
    expect(
      screen.queryByRole("heading", { name: "How the score is split" }),
    ).toBeNull();
  });
});
