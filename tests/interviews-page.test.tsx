import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";

/**
 * The page of every interview, connected.
 *
 * SCHEDULED interviews are split by the clock (UAT 23 Nov, U91 / PERF-11): on 23 Nov,
 * interviews from 23 and 24 Oct were under "Upcoming". And the button to book one is
 * here, because a tester could not find it.
 */
const iv = (
  id: string,
  name: string,
  scheduledFor: string,
  over: Record<string, unknown> = {},
) => ({
  id,
  applicationId: `app-${id}`,
  requisitionId: "req-1",
  requisitionReference: "REQ-2026-014",
  candidateName: name,
  kind: "PANEL",
  scheduledFor,
  durationMins: 60,
  location: null,
  joinUrl: null,
  status: "SCHEDULED",
  scorecardsSubmitted: 0,
  ...over,
});

const state = vi.hoisted(() => ({
  permissions: ["MANAGE_HIRING", "APPROVE_HIRING"] as string[],
  employeeId: "emp-1" as string | null,
  own: [] as Record<string, unknown>[],
  complete: vi.fn(async () => undefined),
  noShow: vi.fn(async () => undefined),
  submitScorecard: vi.fn(async () => undefined),
}));

vi.mock("@/lib/store/recruitment", () => ({
  useInterviews: ({ status }: { status: string }) => ({
    interviews:
      status === "SCHEDULED"
        ? [
            iv("a", "Uche Okafor", "2026-11-25T09:00:00.000Z"),
            iv("b", "Bola Ade", "2026-10-23T09:00:00.000Z"),
          ]
        : status === "COMPLETED"
          ? [
              iv("c", "Ngozi Eze", "2026-11-20T09:00:00.000Z", { status }),
              iv("d", "Femi Cole", "2026-11-19T09:00:00.000Z", {
                status,
                scorecardsSubmitted: 1,
              }),
            ]
          : [],
    loading: false,
    error: null,
    reload: vi.fn(),
    meta: null,
  }),
  useRequisitions: () => ({
    requisitions: [{ id: "req-1", jobTitle: "Payroll Analyst" }],
  }),
  useInterviewMutations: () => ({ submitScorecard: state.submitScorecard }),
}));
vi.mock("@/lib/hiring/interviews/use-interviews", () => ({
  useInterviewsGateway: () => ({
    mode: "api",
    storesCancelReason: true,
    now: () => "2026-11-23T10:00:00.000Z",
    calendarFile: vi.fn(),
    explainer: async () => null,
    complete: state.complete,
    noShow: state.noShow,
  }),
}));
vi.mock("@/lib/hiring/pipeline/use-pipeline", () => ({
  usePipelineGateway: () => ({
    mode: "api",
    mine: {
      interviews: async () => ({ rows: state.own, total: state.own.length }),
      applications: async () => ({ rows: [], total: 0 }),
    },
  }),
}));
vi.mock("@/lib/hiring/pipeline/use-comms", () => ({
  useEmailReadiness: () => ({ data: null, loading: false, error: null }),
  useMyAccess: () => ({
    data: { hasAnyAccess: state.own.length > 0 },
    loading: false,
  }),
}));
vi.mock("@/components/hiring/schedule-interview", () => ({
  ScheduleInterview: () => null,
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({ isConnected: true, employeeId: state.employeeId }),
}));
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({
    can: (code: string) => state.permissions.includes(code),
    loading: false,
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/hiring/interviews",
  useSearchParams: () => new URLSearchParams(),
}));

const { InterviewsScreen } =
  await import("@/app/(app)/hiring/interviews/interviews-screen");

const show = () =>
  render(
    <ToastProvider>
      <InterviewsScreen />
    </ToastProvider>,
  );
const table = (name: string) => screen.findByRole("table", { name });

beforeEach(() => {
  state.permissions = ["MANAGE_HIRING", "APPROVE_HIRING"];
  state.employeeId = "emp-1";
  state.own = [];
  state.complete.mockClear();
  state.noShow.mockClear();
});

describe("every interview", () => {
  it("keeps only what is still to happen under Coming up", async () => {
    show();
    const coming = await table("Interviews coming up");
    expect(within(coming).getByText("Uche Okafor")).toBeInTheDocument();
    expect(within(coming).queryByText("Bola Ade")).toBeNull();
    expect(within(coming).getAllByText("Payroll Analyst")).not.toHaveLength(0);
  });

  it("puts one whose time has passed, and one with no scorecard, under To finish", async () => {
    const user = userEvent.setup();
    show();
    await table("Interviews coming up");
    await user.click(screen.getByRole("tab", { name: /To finish/ }));
    const finish = await table("Interviews to finish");
    const row = (name: string) =>
      within(finish).getByText(name).closest("tr") as HTMLElement;
    expect(row("Bola Ade")).toHaveTextContent("Needs closing");
    expect(row("Ngozi Eze")).toHaveTextContent("No scorecard");
    expect(within(finish).queryByText("Uche Okafor")).toBeNull();
    expect(within(finish).queryByText("Femi Cole")).toBeNull();
  });

  it("closes one by asking whether it took place, and records the answer given", async () => {
    const user = userEvent.setup();
    show();
    await table("Interviews coming up");
    await user.click(screen.getByRole("tab", { name: /To finish/ }));
    await user.click(
      await screen.findByRole("button", {
        name: "Close the interview with Bola Ade",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Did this interview take place?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "They did not come" }),
    );
    await waitFor(() => expect(state.noShow).toHaveBeenCalledWith("b"));
    expect(state.complete).not.toHaveBeenCalled();
  });

  it("has the button to book one at the top, and it asks who first", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Schedule interview" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Who is the interview with?" }),
    ).toBeInTheDocument();
  });

  it("offers no scorecard the API would refuse, to an account with no employee record", async () => {
    const user = userEvent.setup();
    const { unmount } = show();
    await user.click(await screen.findByRole("tab", { name: /To finish/ }));
    expect(
      screen.getByRole("button", { name: "Add scorecard" }),
    ).toBeInTheDocument();
    unmount();
    state.employeeId = null;
    show();
    await user.click(await screen.findByRole("tab", { name: /To finish/ }));
    await table("Interviews to finish");
    expect(screen.queryByRole("button", { name: "Add scorecard" })).toBeNull();
  });

  it("starts on their own when one needs something, and shows everybody's one press away", async () => {
    const user = userEvent.setup();
    state.own = [
      {
        interviewId: "mine-1",
        applicationId: "app-mine",
        candidateName: "Tola Bello",
        role: "Payroll Analyst",
        reference: "REQ-2026-014",
        stageName: "Interview",
        kind: "PANEL",
        kindCode: "PANEL",
        scheduledFor: "2026-11-24T09:00:00.000Z",
        durationMins: 45,
        status: "SCHEDULED",
        location: "Boardroom",
        joinUrl: null,
        scorecardIn: false,
      },
    ];
    show();
    const own = await table("Your interviews coming up");
    expect(within(own).getByText("Tola Bello")).toBeInTheDocument();
    expect(screen.queryByText("Uche Okafor")).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Everyone" }));
    expect(
      within(await table("Interviews coming up")).getByText("Uche Okafor"),
    ).toBeInTheDocument();
  });

  it("offers no such switch to somebody with none of their own", async () => {
    show();
    await table("Interviews coming up");
    expect(screen.queryByRole("radio", { name: "Mine" })).toBeNull();
  });

  it("lets somebody who only approves hiring read, and change nothing", async () => {
    state.permissions = ["APPROVE_HIRING"];
    const user = userEvent.setup();
    show();
    await table("Interviews coming up");
    expect(
      screen.queryByRole("button", { name: "Schedule interview" }),
    ).toBeNull();
    await user.click(screen.getByRole("tab", { name: /To finish/ }));
    await table("Interviews to finish");
    expect(screen.queryByRole("button", { name: /^Close the/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add scorecard" })).toBeNull();
  });

  it("shows somebody in neither only their own page", async () => {
    state.permissions = [];
    show();
    expect(
      await screen.findByRole("heading", { name: "My interviews" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Uche Okafor")).toBeNull();
  });
});
