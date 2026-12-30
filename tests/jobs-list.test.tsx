import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiPosting, ApiPostingTally } from "@/lib/api/careers";
import type { ApiRequisition } from "@/lib/api/recruitment";
import { jobRows } from "@/lib/hiring/jobs/jobs";

/**
 * Recruitment opens on its jobs: one row each, with the advert folded in.
 *
 * The API keeps the approved role and its advert apart; this is where they are joined.
 * A row never says a job is advertised when nobody can apply, and the one figure at the
 * top is the one somebody can act on.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/hiring",
  useSearchParams: () => new URLSearchParams(),
}));

let held: string[] = [];
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({
    can: (key: string) => held.includes(key),
    loading: false,
  }),
  useCan: (key: string) => held.includes(key),
}));

let roles: ApiRequisition[] = [];
let postings: ApiPosting[] = [];
let tallies: ApiPostingTally[] = [];
let failed: ApiError | null = null;
const reload = vi.fn();
vi.mock("@/lib/store/recruitment", async (original) => ({
  ...(await original<typeof import("@/lib/store/recruitment")>()),
  useRequisitions: () => ({
    requisitions: roles,
    total: roles.length,
    loading: false,
    error: failed,
    reload,
  }),
}));
vi.mock("@/lib/store/careers", async (original) => ({
  ...(await original<typeof import("@/lib/store/careers")>()),
  usePostings: () => ({
    postings,
    loading: false,
    error: null,
    editable: true,
    reload,
    create: vi.fn(),
  }),
  useCareersAnalytics: () => ({
    analytics: { perPosting: tallies, perSource: [] },
    loading: false,
    error: null,
    reload,
  }),
}));

const { JobsScreen } = await import("@/app/(app)/hiring/jobs-screen");

const role = (
  id: string,
  jobTitle: string,
  over: Partial<ApiRequisition> = {},
): ApiRequisition =>
  ({
    id,
    jobTitle,
    status: "OPEN",
    departmentName: "Finance",
    location: "Lagos",
    employmentType: "FULL_TIME",
    headcount: 1,
    createdAt: "2026-10-01T09:00:00.000Z",
    ...over,
  }) as unknown as ApiRequisition;

const advert = (
  id: string,
  requisitionId: string | null,
  over: Partial<ApiPosting> = {},
): ApiPosting =>
  ({
    id,
    title: `Advert ${id}`,
    location: "Lagos",
    employmentType: "FULL_TIME",
    status: "PUBLISHED",
    liveState: "LIVE",
    liveLabel: "Live",
    acceptingApplications: true,
    requisitionId,
    applicationCount: 0,
    publishedAt: "2026-10-02T09:00:00.000Z",
    createdAt: "2026-10-01T09:00:00.000Z",
    ...over,
  }) as unknown as ApiPosting;

const waiting = (postingId: string, count: number) =>
  ({ postingId, waiting: count }) as unknown as ApiPostingTally;

beforeEach(() => {
  held = ["MANAGE_HIRING"];
  roles = [];
  postings = [];
  tallies = [];
  failed = null;
  reload.mockReset();
});

describe("a job's row", () => {
  it("adds up every advert the job has", () => {
    const [row, ...rest] = jobRows(
      [role("r1", "Payroll Analyst", { headcount: 3 })],
      [
        advert("a", "r1", { applicationCount: 7 }),
        advert("b", "r1", { applicationCount: 5 }),
      ],
      [waiting("a", 2), waiting("b", 1)],
    );
    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({
      href: "/hiring/requisitions/r1",
      status: "Open",
      applied: 12,
      fresh: 3,
      openings: 3,
    });
  });

  it("says an open job is not advertised when its advert is past its last day", () => {
    const closed = advert("a", "r1", {
      liveState: "CLOSED",
      liveLabel: "Closed on 20 Nov 2026",
      acceptingApplications: false,
    });
    expect(jobRows([role("r1", "Analyst")], [closed], [])[0]?.status).toBe(
      "Open, not advertised",
    );
  });

  it("is given to an advert with no job, and to one whose job this list does not hold", () => {
    const rows = jobRows(
      [],
      [
        advert("alone", null),
        advert("elsewhere", "r-old"),
        advert("over", null, {
          liveState: "CLOSED",
          liveLabel: "Closed on 20 Nov 2026",
        }),
      ],
      [],
    );
    const by = Object.fromEntries(rows.map((row) => [row.key, row]));
    expect(by["alone"]).toMatchObject({
      href: "/hiring/postings/alone",
      status: "Open",
      openings: null,
      finished: false,
    });
    expect(by["elsewhere"]?.href).toBe("/hiring/requisitions/r-old");
    expect(by["over"]).toMatchObject({
      status: "Closed on 20 Nov 2026",
      finished: true,
    });
  });

  it("comes in the order it needs somebody: a yes, then people waiting, then newest", () => {
    const rows = jobRows(
      [
        role("done", "Done", { status: "FILLED" }),
        role("new", "New", { createdAt: "2026-12-01T09:00:00.000Z" }),
        role("busy", "Busy"),
        role("ask", "Ask", { status: "PENDING_APPROVAL" }),
      ],
      [advert("a", "busy")],
      [waiting("a", 4)],
    );
    expect(rows.map((row) => row.key)).toEqual(["ask", "busy", "new", "done"]);
  });
});

const mount = () =>
  render(
    <ToastProvider>
      <JobsScreen />
    </ToastProvider>,
  );

describe("the list", () => {
  it("is kept to the two hiring permissions", () => {
    held = [];
    roles = [role("r1", "Payroll Analyst")];
    mount();
    expect(
      screen.getByText("Recruitment is not part of your role"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Payroll Analyst")).toBeNull();
  });

  it("leads with how many have applied and not been looked at, and goes to them", () => {
    roles = [role("r1", "Payroll Analyst"), role("r2", "Driver")];
    postings = [advert("a", "r1"), advert("b", "r2")];
    tallies = [waiting("a", 2), waiting("b", 1)];
    mount();
    expect(screen.getByText("New applicants").parentElement).toHaveTextContent(
      "3",
    );
    expect(
      screen.getByRole("link", { name: "Review applicants" }),
    ).toHaveAttribute("href", "/hiring/candidates");
  });

  it("asks an approver for the job waiting on them, and offers them no new job", () => {
    held = ["APPROVE_HIRING"];
    roles = [role("r1", "Payroll Analyst", { status: "PENDING_APPROVAL" })];
    postings = [advert("a", "r1")];
    tallies = [waiting("a", 2)];
    mount();
    expect(screen.getByText("Waiting for your approval")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Review this job" }),
    ).toHaveAttribute("href", "/hiring/requisitions/r1");
    expect(screen.queryByRole("link", { name: "New job" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Review applicant/ })).toBeNull();
  });

  it("keeps jobs that are over behind their own tab", async () => {
    const user = userEvent.setup();
    roles = [
      role("r1", "Payroll Analyst"),
      role("r2", "Driver", { status: "FILLED" }),
    ];
    mount();
    const table = () => screen.getByRole("table", { name: "Your jobs" });
    expect(within(table()).queryByText("Driver")).toBeNull();
    await user.click(screen.getByRole("tab", { name: /Closed/ }));
    expect(within(table()).getByText("Driver")).toBeInTheDocument();
    expect(within(table()).queryByText("Payroll Analyst")).toBeNull();
  });

  it("says a failure is one, never that there are no jobs", async () => {
    failed = new ApiError(500, "internal", "The server is busy.");
    const user = userEvent.setup();
    mount();
    expect(screen.queryByText("No jobs yet")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Try again/ }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });
});
