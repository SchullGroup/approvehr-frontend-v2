import { useState } from "react";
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
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "d1", name: "Engineering" },
      { id: "d2", name: "Finance" },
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
vi.mock("@/app/(app)/performance/periods/[id]/period-weights-section", () => ({
  PeriodWeightsSection: () => null,
}));

const { PeriodSettings } =
  await import("@/app/(app)/performance/periods/[id]/period-settings");
const { forgetOpenLists } =
  await import("@/app/(app)/performance/periods/[id]/period-group");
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
    departmentIds: [],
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
  forgetOpenLists();
});

describe("on a draft, where the server sends the group", () => {
  const sent = {
    appraiseManagersOnly: false,
    jobRoleIds: [] as string[],
    teamIds: [] as string[],
  };

  it("draws the switch, off, with what a manager is and how the choices combine for whoever asks", async () => {
    mount(sent);
    expect(managers()).not.toBeChecked();
    await userEvent.click(
      screen.getByRole("button", {
        name: "More about: Appraise only the people who lead others",
      }),
    );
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
    expect(await screen.findByText("That did not save")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/socket hang up/);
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

describe("a list stays open across the page reading itself again", () => {
  const sent = {
    appraiseManagersOnly: false,
    jobRoleIds: [] as string[],
    teamIds: [] as string[],
  };

  /* A tick is a save, a save reads the page again, and the page shows its loading state while it does:
     everything under it is taken away and comes back new. The harness does that to the settings, which is
     what the real page does, and reads the saved list back in. */
  function Page() {
    const [read, setRead] = useState({ n: 0, jobRoleIds: [] as string[] });
    return (
      <ToastProvider>
        <PeriodSettings
          key={read.n}
          period={period({ ...sent, jobRoleIds: read.jobRoleIds })}
          draft
          onChanged={() =>
            setRead((was) => ({ n: was.n + 1, jobRoleIds: ["r1"] }))
          }
          advanced={null as never}
          onOpenAdvanced={vi.fn()}
          tiers={null}
        />
      </ToastProvider>
    );
  }

  it("is still open after a tick, so a second job role can be ticked", async () => {
    render(<Page />);
    await userEvent.click(section("Only these job roles")!);
    await userEvent.click(screen.getByRole("checkbox", { name: "Engineer" }));
    await waitFor(() =>
      expect(section("Only these job roles")).toHaveTextContent("1 chosen"),
    );
    expect(section("Only these job roles")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Analyst" }));
    expect(updateCycle).toHaveBeenLastCalledWith("c1", {
      jobRoleIds: ["r1", "r2"],
    });
  });

  it("stays closed when nobody opened it, and closes when it is closed", async () => {
    render(<Page />);
    expect(section("Only these teams")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await userEvent.click(section("Only these teams")!);
    expect(section("Only these teams")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await userEvent.click(section("Only these teams")!);
    expect(section("Only these teams")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("keeps each list to itself: opening the job roles does not open the teams", async () => {
    render(<Page />);
    await userEvent.click(section("Only these job roles")!);
    expect(section("Only these teams")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});

describe("a period that has started says who it appraises", () => {
  const started = {
    stage: "SELF" as const,
    appraiseManagersOnly: true,
    jobRoleIds: ["r1"],
    teamIds: ["t1"],
  };

  it("names the group it was limited to, in words, and why it stays", () => {
    mount(started, false);
    expect(screen.getByText("Who is appraised")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Only people who lead others, job role Engineer, team Platform",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/was fixed when it started/)).toBeInTheDocument();
    expect(
      screen.getByText(/Start another period to appraise a different group/),
    ).toBeInTheDocument();
  });

  it("names the departments, or the whole company", () => {
    mount({ ...started, departmentIds: ["d1", "d2"] }, false);
    expect(screen.getByText("Engineering, Finance")).toBeInTheDocument();
  });

  it("says the whole company for a period with no department limit", () => {
    mount(started, false);
    expect(screen.getByText("The whole company")).toBeInTheDocument();
  });

  it("says whether the Owner and the HR manager were appraised", () => {
    mount({ ...started, appraiseHrManager: true }, false);
    const owner = screen.getByText("The Owner").closest("div") as HTMLElement;
    const hr = screen.getByText("The HR manager").closest("div") as HTMLElement;
    expect(owner).toHaveTextContent("Left out");
    expect(hr).toHaveTextContent("Appraised");
  });

  it("names a role or team the catalogue no longer lists, never a smaller group", () => {
    mount({ ...started, jobRoleIds: ["gone"], teamIds: [] }, false);
    expect(
      screen.getByText(/job role a job role that is not listed/),
    ).toBeInTheDocument();
  });

  it("draws no group row for a server that did not send the group, and still says why nothing moves", () => {
    mount({ stage: "SELF" }, false);
    expect(screen.queryByText("Limited to")).toBeNull();
    expect(screen.getByText("Who is appraised")).toBeInTheDocument();
  });

  it("is not drawn on a draft, which has the switches instead", () => {
    mount({ appraiseManagersOnly: false, jobRoleIds: [], teamIds: [] });
    expect(screen.queryByText("Limited to")).toBeNull();
    expect(screen.queryByText(/was fixed when it started/)).toBeNull();
  });
});
