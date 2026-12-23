import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApplicantRecord } from "@/lib/api/hiring";
import { onAJob } from "./candidate-record-helpers";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * One person's page: who may open it, what it says when there is nobody there, and
 * the facts a screener recorded.
 *
 * Those facts were written for months and shown nowhere. What matters about them
 * now is that an absence is never a value: nobody asked is not ₦0, not "No", and
 * not "can start straight away", and an emptied box clears the fact instead of
 * saving a nought.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/hiring/candidates/pa-1",
  useSearchParams: () => new URLSearchParams(),
}));

let granted = new Set<string>();
vi.mock("@/lib/permissions", () => ({
  useCan: (key: string) => granted.has(key),
  usePermissions: () => ({
    can: (key: string) => granted.has(key),
    loading: false,
  }),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, isLoading: false, employeeId: null }),
  useOrgTimezone: () => "Africa/Lagos",
}));

/** The form they sent (`view`) and their place on a job (`real`). */
const view = vi.hoisted(() => ({
  record: null as unknown,
  error: null as unknown,
  reload: vi.fn(),
  screenIn: vi.fn(),
  screenOut: vi.fn(),
}));
const real = vi.hoisted(() => ({
  application: null as unknown,
  error: null as unknown,
  reload: vi.fn(),
}));
vi.mock("@/lib/store/hiring", async (original) => ({
  ...(await original<typeof import("@/lib/store/hiring")>()),
  useApplicantRecord: () => ({
    ...view,
    card: null,
    loading: false,
    editable: true,
    live: true,
    matchedBy: "id",
  }),
}));
vi.mock("@/lib/store/recruitment", async (original) => ({
  ...(await original<typeof import("@/lib/store/recruitment")>()),
  useRealPipelineApplication: () => ({ ...real, loading: false }),
}));

const updateCandidate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/recruitment", async (original) => {
  const actual = await original<typeof import("@/lib/api/recruitment")>();
  return {
    ...actual,
    recruitmentApi: {
      ...actual.recruitmentApi,
      listStages: async () => [],
      updateCandidate,
    },
  };
});

const { CandidateScreen } =
  await import("@/app/(app)/hiring/candidates/[id]/candidate-screen");

const open = () => renderInToasts(<CandidateScreen id="pa-1" />);

/** What the page says beside a label. */
const fact = (label: string) =>
  screen.getByText(label, { selector: "dt, dt *" }).closest("dt")!
    .nextElementSibling!.textContent;

beforeEach(() => {
  granted = new Set(["MANAGE_HIRING"]);
  view.record = null;
  view.error = null;
  view.reload.mockReset();
  view.screenIn.mockReset().mockResolvedValue(undefined);
  view.screenOut.mockReset().mockResolvedValue(undefined);
  real.application = null;
  real.error = null;
  real.reload.mockReset();
  updateCandidate.mockReset().mockResolvedValue({});
});

describe("when there is nobody to show", () => {
  it("says so, and does not call it a failure", () => {
    view.error = new ApiError(404, "not_found", "Not found.");
    open();
    expect(screen.getByText("That person is not here")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("does not say they are missing when the page failed to load, and tries both halves again", async () => {
    const user = userEvent.setup();
    real.error = new ApiError(500, "server_error", "The server is busy.");
    open();
    expect(screen.getByText("This person did not load")).toBeInTheDocument();
    expect(screen.getByText("The server is busy.")).toBeInTheDocument();
    expect(
      screen.queryByText("That person is not here"),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(view.reload).toHaveBeenCalled();
    expect(real.reload).toHaveBeenCalled();
  });

  it("shows nobody to somebody with neither hiring permission", () => {
    granted = new Set(["VIEW_PEOPLE"]);
    real.application = onAJob();
    open();
    expect(screen.getByText("You cannot see candidates")).toBeInTheDocument();
    expect(screen.queryByText("Chioma Aduba")).not.toBeInTheDocument();
  });
});

describe("what a screener recorded", () => {
  it("is on the page", async () => {
    real.application = onAJob(
      {},
      {
        noticeDays: 30,
        currentSalaryKobo: 45_000_000,
        expectedSalaryKobo: 60_000_000,
        rightToWork: true,
        source: "LinkedIn",
      },
    );
    open();
    await screen.findByText("About them");
    expect(fact("Wants, a month")).toContain("600,000");
    expect(fact("Earns now, a month")).toContain("450,000");
    expect(fact("Can start")).toBe("After 30 days' notice");
    expect(fact("Allowed to work here")).toBe("Yes");
    expect(fact("Came from")).toBe("LinkedIn");
  });

  it("is never a nought, or a no, where nobody asked", async () => {
    real.application = onAJob();
    open();
    await screen.findByText("About them");
    expect(document.body.textContent).not.toMatch(/₦\s*0/);
    expect(screen.queryByText("Wants, a month")).not.toBeInTheDocument();
    expect(screen.queryByText("Earns now, a month")).not.toBeInTheDocument();
    expect(fact("Can start")).toBe("Not asked");
    expect(fact("Allowed to work here")).toBe("Not asked");
  });

  it("keeps no notice apart from nobody asking, and 'not confirmed' apart from both", async () => {
    real.application = onAJob({}, { noticeDays: 0, rightToWork: false });
    open();
    await screen.findByText("About them");
    expect(fact("Can start")).toBe("Straight away");
    expect(fact("Allowed to work here")).toBe("Not confirmed");
  });

  it("clears a fact with a box somebody emptied, and never saves it as nought", async () => {
    const user = userEvent.setup();
    real.application = onAJob(
      {},
      {
        noticeDays: 30,
        currentSalaryKobo: 45_000_000,
        expectedSalaryKobo: 60_000_000,
        rightToWork: true,
      },
    );
    open();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Edit their answers",
    });
    await user.clear(within(dialog).getByLabelText(/Earns now/));
    await user.clear(within(dialog).getByLabelText(/Notice, in days/));
    const wants = within(dialog).getByLabelText(/Wants, a month/);
    expect(wants).toHaveValue(600_000);
    await user.clear(wants);
    await user.type(wants, "650000");
    await user.selectOptions(
      within(dialog).getByLabelText(/Allowed to work here/),
      "Not asked",
    );
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    /* The whole body: the CV key is not in it, because the API refuses a null
       there and nothing on this form is about the CV. */
    await waitFor(() =>
      expect(updateCandidate).toHaveBeenCalledWith("cand-1", {
        noticeDays: null,
        currentSalaryKobo: null,
        expectedSalaryKobo: 65_000_000,
        rightToWork: null,
      }),
    );
    await waitFor(() => expect(real.reload).toHaveBeenCalled());
  });

  it("is not theirs to edit for somebody who only approves", async () => {
    granted = new Set(["APPROVE_HIRING"]);
    real.application = onAJob({}, { noticeDays: 0 });
    open();
    await screen.findByText("About them");
    expect(
      screen.queryByRole("button", { name: "Edit" }),
    ).not.toBeInTheDocument();
  });
});

describe("somebody whose form has only just arrived", () => {
  const applicant = (over: Partial<ApplicantRecord> = {}) =>
    ({
      applicationId: "app-1",
      candidateId: null,
      firstName: "Chioma",
      lastName: "Aduba",
      name: "Chioma Aduba",
      email: "chioma@example.com",
      phone: null,
      postingId: "p1",
      postingTitle: "Payroll Analyst",
      coverNote: null,
      source: null,
      appliedOn: "2026-10-10",
      status: "RECEIVED",
      statusLabel: "Received",
      waiting: true,
      screenedOn: null,
      declineReason: null,
      hasCv: false,
      cvFlagged: false,
      history: [],
      otherApplications: [],
      extras: {
        reference: null,
        source: null,
        answers: [],
        consent: null,
        flagCount: 0,
        duplicate: null,
      },
      ...over,
    }) as ApplicantRecord;

  it("is not turned down by one press, and the reason goes with it", async () => {
    const user = userEvent.setup();
    view.record = applicant();
    open();
    expect(screen.getByText(/Applied for Payroll Analyst/)).toHaveTextContent(
      "on 10 Oct 2026",
    );
    await user.click(screen.getByRole("button", { name: "Turn down" }));
    expect(view.screenOut).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Turn down Chioma Aduba?",
    });
    await user.type(
      within(dialog).getByRole("textbox"),
      "Not enough payroll work",
    );
    await user.click(within(dialog).getByRole("button", { name: "Turn down" }));
    await waitFor(() =>
      expect(view.screenOut).toHaveBeenCalledWith("Not enough payroll work"),
    );
  });

  it("says why they could not be moved forward, with the way to the job", async () => {
    const user = userEvent.setup();
    view.record = applicant();
    view.screenIn.mockRejectedValue(
      new ApiError(409, "conflict", "This job is not open."),
    );
    open();
    await user.click(screen.getByRole("button", { name: "Move forward" }));
    expect(await screen.findByText(/This job is not open\./)).toHaveAttribute(
      "role",
      "alert",
    );
    expect(screen.getByRole("link", { name: "Open the job" })).toHaveAttribute(
      "href",
      "/hiring/postings/p1",
    );
  });

  it("offers neither act once somebody has decided, or to an approver", () => {
    view.record = applicant({ status: "DECLINED", waiting: false });
    const { unmount } = open();
    expect(screen.getByText("Turned down")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Move forward" }),
    ).not.toBeInTheDocument();
    unmount();

    granted = new Set(["APPROVE_HIRING"]);
    view.record = applicant();
    open();
    expect(
      screen.queryByRole("button", { name: "Turn down" }),
    ).not.toBeInTheDocument();
  });
});
