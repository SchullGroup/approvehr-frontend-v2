import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiCycle } from "@/lib/api/performance";

/**
 * Who a draft period appraises, on its own Settings tab, under Who is appraised: a switch for only the
 * people who lead others, and two closed lists (job roles, teams). Each is saved the moment it is changed,
 * the list sent whole. Absent on a server that does not send the group, and not on a period that has
 * started (the API refuses a change then, and a control whose only outcome is a refusal is not drawn).
 */

const updateCycle = vi.fn<(...args: unknown[]) => Promise<unknown>>(
  async () => ({}),
);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/periods/c1",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  usePermissions: () => ({ loading: false }),
}));
vi.mock("@/lib/store/performance", () => ({
  useCycleMutations: () => ({ updateCycle }),
}));
vi.mock("@/lib/store/job-roles", () => ({
  useJobRoles: () => ({
    roles: [
      { id: "r1", title: "Engineer", archived: false },
      { id: "r2", title: "Analyst", archived: false },
      { id: "r9", title: "Retired role", archived: true },
    ],
  }),
}));
vi.mock("@/lib/store/teams", () => ({
  useTeams: () => ({
    teams: [
      { id: "t1", name: "Platform", archived: false },
      { id: "t9", name: "Closed team", archived: true },
    ],
  }),
}));
vi.mock("@/app/(app)/performance/periods/[id]/period-details", () => ({
  PeriodDatesCard: () => null,
  PeriodMessageCard: () => null,
  PeriodReminderCard: () => null,
}));
vi.mock("@/app/(app)/performance/periods/[id]/period-weights-section", () => ({
  PeriodWeightsSection: () => null,
}));

const { PeriodSettings } =
  await import("@/app/(app)/performance/periods/[id]/period-screen");
const { ToastProvider } = await import("@/components/ui");

const period = (over: Partial<ApiCycle> = {}): ApiCycle =>
  ({
    id: "c1",
    name: "H2 2026 appraisal",
    stage: "DRAFT",
    managersCanAddQuestions: false,
    appraiseOwner: false,
    appraiseHrManager: false,
    askPotential: true,
    ...over,
  }) as ApiCycle;

const mount = (over: Partial<ApiCycle>, draft = true) =>
  render(
    <ToastProvider>
      <PeriodSettings
        period={period(over)}
        draft={draft}
        onChanged={vi.fn()}
        advanced={null as never}
        onOpenAdvanced={vi.fn()}
        tiers={null}
      />
    </ToastProvider>,
  );

const managers = () =>
  screen.queryByRole("checkbox", {
    name: /Appraise only the people who lead others/,
  });
const section = (title: string) =>
  screen.queryByRole("button", { name: new RegExp(title) });

beforeEach(() => {
  updateCycle.mockClear();
});

describe("on a draft, where the server sends the group", () => {
  const sent = {
    appraiseManagersOnly: false,
    jobRoleIds: [] as string[],
    teamIds: [] as string[],
  };

  it("draws the switch, off, with what a manager is and how the choices combine", () => {
    mount(sent);
    expect(managers()).not.toBeChecked();
    expect(
      screen.getByText(
        /anybody somebody reports to, who leads a team, or who heads a department/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Each choice narrows the others/),
    ).toBeInTheDocument();
  });

  it("saves the switch the moment it is flipped, on its own", async () => {
    mount(sent);
    await userEvent.click(managers()!);
    expect(updateCycle).toHaveBeenCalledTimes(1);
    expect(updateCycle).toHaveBeenCalledWith("c1", {
      appraiseManagersOnly: true,
    });
  });

  it("reads 'Any' for a list with nothing chosen, and a count when some are", () => {
    mount({ ...sent, jobRoleIds: ["r1", "r2"] });
    expect(section("Only these job roles")).toHaveTextContent("2 chosen");
    expect(section("Only these teams")).toHaveTextContent("Any team");
  });

  it("sends the whole job role list with the new tick added, live roles only", async () => {
    mount({ ...sent, jobRoleIds: ["r1"] });
    await userEvent.click(section("Only these job roles")!);
    expect(screen.queryByRole("checkbox", { name: "Retired role" })).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: "Analyst" }));
    expect(updateCycle).toHaveBeenCalledWith("c1", {
      jobRoleIds: ["r1", "r2"],
    });
  });

  it("sends an empty list when the last tick is taken off, which clears it", async () => {
    mount({ ...sent, teamIds: ["t1"] });
    await userEvent.click(section("Only these teams")!);
    await userEvent.click(screen.getByRole("checkbox", { name: "Platform" }));
    expect(updateCycle).toHaveBeenCalledWith("c1", { teamIds: [] });
  });

  it("shows a chosen role the catalogue no longer lists, ticked, so it can be taken off", async () => {
    mount({ ...sent, jobRoleIds: ["gone"] });
    await userEvent.click(section("Only these job roles")!);
    const orphan = screen.getByRole("checkbox", {
      name: "A job role that is not listed",
    });
    expect(orphan).toBeChecked();
    await userEvent.click(orphan);
    expect(updateCycle).toHaveBeenCalledWith("c1", { jobRoleIds: [] });
  });

  it("says the API's own sentence when a change is refused", async () => {
    updateCycle.mockRejectedValueOnce(
      new ApiError(
        409,
        "conflict",
        'Who "H2 2026 appraisal" appraises was fixed when it started.',
      ),
    );
    mount(sent);
    await userEvent.click(managers()!);
    await waitFor(() =>
      expect(
        screen.getByText(/appraises was fixed when it started/),
      ).toBeInTheDocument(),
    );
  });

  it("falls back to a plain sentence, never a status code, for anything else", async () => {
    updateCycle.mockRejectedValueOnce(new Error("socket hang up"));
    mount(sent);
    await userEvent.click(managers()!);
    await waitFor(() =>
      expect(
        screen.getByText("Could not change that setting."),
      ).toBeInTheDocument(),
    );
  });
});

describe("where it is not drawn", () => {
  it("draws nothing for a server that did not send the group", () => {
    mount({});
    expect(managers()).toBeNull();
    expect(section("Only these job roles")).toBeNull();
    expect(screen.queryByText(/Each choice narrows the others/)).toBeNull();
    /* the settings beside it are as they were */
    expect(
      screen.getByRole("checkbox", {
        name: /Appraise the HR manager in this period/,
      }),
    ).toBeInTheDocument();
  });

  it("draws nothing once the period has started", () => {
    mount({ appraiseManagersOnly: true, stage: "SELF" }, false);
    expect(managers()).toBeNull();
    expect(section("Only these job roles")).toBeNull();
  });
});
