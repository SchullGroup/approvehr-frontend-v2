import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiCycle } from "@/lib/api/performance";

/**
 * "Allow commenting with answers", on a period's own Settings tab.
 *
 * Three states, never two: on, off, and not said. A server that does not say draws no control (it would
 * look saved and change nothing). While the period is a draft it is a checkbox saved the moment it is
 * flipped, with one short line about what a comment is. Once the period has started it reads as saved,
 * shut, with the reason beside it.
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
/* A started period also draws who it appraises, which reads these three. */
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [] }),
}));
vi.mock("@/lib/store/job-roles", () => ({
  useJobRoles: () => ({ roles: [] }),
}));
vi.mock("@/lib/store/teams", () => ({ useTeams: () => ({ teams: [] }) }));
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
    departmentIds: [],
    ...over,
  }) as ApiCycle;

const mount = (over: Partial<ApiCycle>, draft: boolean) =>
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

const control = () =>
  screen.queryByRole("checkbox", { name: /Allow commenting with answers/ });
const fixed = () =>
  screen.queryByRole("switch", { name: /Allow commenting with answers/ });

beforeEach(() => {
  updateCycle.mockClear();
});

describe("on a draft", () => {
  it("is a checkbox that is off, with one line about what a comment is", () => {
    mount({ allowAnswerComments: false }, true);
    expect(control()).not.toBeChecked();
    expect(
      screen.getByText(
        "A comment is read by people and never counts towards the score.",
      ),
    ).toBeInTheDocument();
  });

  it("is on where the period says so", () => {
    mount({ allowAnswerComments: true }, true);
    expect(control()).toBeChecked();
  });

  it("is saved the moment it is flipped, on its own", async () => {
    mount({ allowAnswerComments: false }, true);
    await userEvent.click(control()!);
    expect(updateCycle).toHaveBeenCalledTimes(1);
    expect(updateCycle).toHaveBeenCalledWith("c1", {
      allowAnswerComments: true,
    });
  });

  it("can be switched off again", async () => {
    mount({ allowAnswerComments: true }, true);
    await userEvent.click(control()!);
    expect(updateCycle).toHaveBeenCalledWith("c1", {
      allowAnswerComments: false,
    });
  });

  it("is not drawn where the server did not say, and that is neither on nor off", () => {
    mount({}, true);
    expect(control()).toBeNull();
    expect(fixed()).toBeNull();
    expect(screen.queryByText(/never counts towards the score/)).toBeNull();
    /* the settings beside it are as they were */
    expect(
      screen.getByRole("checkbox", {
        name: /Let managers add their own questions/,
      }),
    ).toBeInTheDocument();
  });
});

describe("once the period has started", () => {
  it("reads as saved, shut, with the reason beside it", () => {
    mount({ allowAnswerComments: true, stage: "SELF" }, false);
    expect(fixed()).toBeDisabled();
    expect(fixed()).toBeChecked();
    expect(control()).toBeNull();
    expect(
      screen.getByText(/Fixed when the period started\./),
    ).toBeInTheDocument();
  });

  it("reads as off where it is off", () => {
    mount({ allowAnswerComments: false, stage: "SELF" }, false);
    expect(fixed()).toBeDisabled();
    expect(fixed()).not.toBeChecked();
  });

  it("is not drawn where the server did not say", () => {
    mount({ stage: "SELF" }, false);
    expect(fixed()).toBeNull();
    expect(control()).toBeNull();
  });
});
