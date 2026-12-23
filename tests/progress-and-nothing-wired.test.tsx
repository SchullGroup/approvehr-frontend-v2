import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";

/**
 * From the 25 November walkthrough (F33): a manager's "What Chidi did this period" drawer was a title and nothing
 * under it when the work could not be shown. The drawer now says "Not recorded"
 * on its own, in a line that shows only when everything else in it is absent
 * (`only:block`), so this panel has to draw nothing, not a refusal, in every case
 * where there is no list to show, and something while it is still reading.
 */

const hook = vi.hoisted(() => ({
  read: null as unknown,
  projects: { enabled: true, loading: false },
}));
vi.mock("@/lib/store/completions", () => ({
  useWorkThisCycle: () => hook.read,
}));
vi.mock("@/lib/store/project-session", () => ({
  useProjectsGate: () => hook.projects,
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/work-flags", () => ({
  useWorkFlags: () => ({
    on: false,
    flags: null,
    flag: vi.fn(),
    unflag: vi.fn(),
  }),
}));

const { WorkThisCycle } =
  await import("@/components/performance/work-this-cycle");

afterEach(() => cleanup());

const show = (over: Partial<Parameters<typeof WorkThisCycle>[0]> = {}) =>
  render(
    <WorkThisCycle
      subjectId="e1"
      cycleId="c1"
      periodStart="2026-07-01"
      periodEnd="2026-12-31"
      subjectName="Chidi Nwosu"
      own={false}
      {...over}
    />,
  );
const answered = (data: unknown, error: unknown = null) => ({
  data,
  loading: false,
  error,
  reload: vi.fn(),
});

describe("F33: the work panel draws nothing where there is nothing to show", () => {
  beforeEach(() => {
    hook.projects = { enabled: true, loading: false };
    hook.read = answered(null);
  });

  it("draws nothing when there is no list", () => {
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing when the company does not use Projects", () => {
    hook.projects = { enabled: false, loading: false };
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing when the API will not show this reader the work", () => {
    hook.read = answered(null, new ApiError(403, "forbidden", "Not yours."));
    const first = show();
    expect(first.container).toBeEmptyDOMElement();
    cleanup();
    hook.read = answered(null, new ApiError(404, "not_found", "Not there."));
    const second = show();
    expect(second.container).toBeEmptyDOMElement();
  });

  it("draws nothing while the company's switches are still arriving", () => {
    hook.projects = { enabled: false, loading: true };
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });

  it("draws a loading line, not nothing, while the list is still being read", () => {
    hook.read = { data: null, loading: true, error: null, reload: vi.fn() };
    show();
    expect(screen.getByLabelText("Loading work")).toBeInTheDocument();
  });

  it("draws nothing where the caller turned the panel off", () => {
    const { container } = show({ enabled: false });
    expect(container).toBeEmptyDOMElement();
  });
});
