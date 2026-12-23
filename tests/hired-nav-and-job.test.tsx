import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NAV, NOTHING_ANSWERED_YET, visibleNav } from "@/components/portal/nav";
import { resolveActiveHref } from "@/components/portal/sidebar-model";
import { PERMISSION_KEYS, type PermissionKey } from "@/lib/permission-keys";
import { book, hire, useBook } from "./hired-helpers";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * Where the Hired list is found: behind Offers in the sidebar, and from a job as a line
 * with the way to the list, narrowed to that job. The job page's own way in, "Who was
 * hired", is in `job-screen.test.tsx`.
 */

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    user: null,
    organization: undefined,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));

const { JobHires } = await import("@/components/hiring/hired/job-hires");

const hiring = (
  permissions: ReadonlySet<PermissionKey>,
  features: Record<string, boolean> = {},
) =>
  visibleNav(NAV, permissions, features, NOTHING_ANSWERED_YET)
    .flatMap((group) => group.items)
    .filter((item) => item.href.startsWith("/hiring"))
    .map((item) => item.label);

describe("the way in", () => {
  const all = visibleNav(
    NAV,
    new Set<PermissionKey>(["MANAGE_HIRING"]),
    {},
    NOTHING_ANSWERED_YET,
  );

  it("has no sidebar row of its own: it is the other half of Offers", () => {
    expect(hiring(new Set<PermissionKey>(["MANAGE_HIRING"]))).toEqual([
      "Jobs",
      "Candidates",
      "Interviews",
      "Offers",
      "Talent pool",
      "Settings",
    ]);
  });

  it("keeps Offers lit while the Hired list is open", () => {
    expect(resolveActiveHref(all, "/hiring/hired")).toBe("/hiring/offers");
  });

  it("gives somebody who may only approve hiring the three rows they can use", () => {
    expect(hiring(new Set<PermissionKey>(["APPROVE_HIRING"]))).toEqual([
      "Jobs",
      "Interviews",
      "Offers",
    ]);
    expect(hiring(new Set<PermissionKey>([]))).toEqual([]);
  });

  it("goes with the module: a company that has switched hiring off has none of it", () => {
    expect(
      hiring(new Set<PermissionKey>(PERMISSION_KEYS), { hiring: false }),
    ).toEqual([]);
  });
});

describe("a job's hires", () => {
  beforeEach(() => {
    useBook(book());
  });

  it("says how many of the job's places are taken, how many are employees, and links to the list for that job", async () => {
    renderInToasts(<JobHires requisitionId="job-b" headcount={2} />);
    expect(await screen.findByText("2 of 2 hired")).toBeInTheDocument();
    expect(screen.getByText("1 is already an employee.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open the Hired list for this job" }),
    ).toHaveAttribute("href", "/hiring/hired?job=job-b");
  });

  it("counts only people who still hold a place: somebody who did not join is on the list but is not a hire", async () => {
    renderInToasts(<JobHires requisitionId="job-c" headcount={3} />);
    expect(
      await screen.findByText("Nobody has accepted an offer for this job yet"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Open the Hired list/ }),
    ).toBeInTheDocument();
  });

  it("says nobody, with no link, when there is nobody", async () => {
    useBook(book({ hires: [hire("x", { jobId: "job-a" })] }));
    const { container } = renderInToasts(
      <JobHires requisitionId="job-b" headcount={2} />,
    );
    expect(
      await screen.findByText("Nobody has accepted an offer for this job yet"),
    ).toBeInTheDocument();
    expect(within(container).queryByRole("link")).not.toBeInTheDocument();
  });
});
