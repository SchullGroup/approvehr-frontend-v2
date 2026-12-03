import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Making a period asks "Allow commenting with answers?" as one more question, but only where the server
 * says it has the setting: a server that sends it on no period is asked the six it always was, because a
 * question whose answer a server may drop would look saved and change nothing. Nothing is sent for a No:
 * off is the server's own default.
 */

const createCycle = vi.fn<(...args: unknown[]) => Promise<unknown>>(
  async () => ({
    id: "new",
    name: "Q1 2026",
  }),
);
const state = vi.hoisted(() => ({
  cycles: [] as {
    id: string;
    name: string;
    questionCount: number;
    allowAnswerComments?: boolean;
  }[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/features", () => ({
  useFeatures: () => ({ loading: false, appraisals: true }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [], loading: false, error: null }),
}));
vi.mock("@/lib/store/ai", () => ({
  useAssistantAvailable: () => ({ available: false, loading: false }),
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({ cycles: state.cycles }),
  useCycleMutations: () => ({
    createCycle,
    copyQuestions: vi.fn(),
    addStandardQuestions: vi.fn(),
  }),
}));

const { StartPeriodDialog } =
  await import("@/app/(app)/performance/start-period");

const mount = (onCreated = vi.fn()) => {
  render(<StartPeriodDialog open onClose={vi.fn()} onCreated={onCreated} />);
  return onCreated;
};

const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const title = () => screen.getByRole("heading").textContent;

/** Through the steps before the next question: the period, the due date, the scope, the reminder, managers. */
const toTheStepAfterManagers = async () => {
  await press("Q1");
  await press("Continue"); // to the due date
  await press("Continue"); // to the scope
  await press("Yes"); // the whole company, which moves on by itself
  await press("No"); // remind, moves on
  await press("No"); // managers add questions
  await press("Continue");
};

beforeEach(() => {
  createCycle.mockClear();
  state.cycles = [];
});

describe("where the server says it has the setting", () => {
  beforeEach(() => {
    state.cycles = [
      {
        id: "e1",
        name: "Earlier",
        questionCount: 0,
        allowAnswerComments: false,
      },
    ];
  });

  it("asks the question, with the one line about what a comment is", async () => {
    mount();
    await toTheStepAfterManagers();
    expect(title()).toBe("Allow commenting with answers?");
    expect(
      screen.getByText(
        "A comment is read by people and never counts towards the score.",
      ),
    ).toBeInTheDocument();
  });

  it("sends the setting when the answer is yes", async () => {
    mount();
    await toTheStepAfterManagers();
    await press("Yes");
    await press("Continue");
    expect(title()).toBe("What should people be asked?");
    await press("Create period");
    await waitFor(() => expect(createCycle).toHaveBeenCalledTimes(1));
    const options = (createCycle.mock.calls[0] as unknown[])[2] as Record<
      string,
      unknown
    >;
    expect(options["allowAnswerComments"]).toBe(true);
  });

  it("sends nothing for a no: off is the server's own default", async () => {
    mount();
    await toTheStepAfterManagers();
    await press("No");
    await press("Continue");
    await press("Create period");
    await waitFor(() => expect(createCycle).toHaveBeenCalledTimes(1));
    const options = (createCycle.mock.calls[0] as unknown[])[2] as Record<
      string,
      unknown
    >;
    expect(options).not.toHaveProperty("allowAnswerComments");
  });
});

describe("where the server does not say", () => {
  it("is not asked: the question after managers is what people should be asked, as it was", async () => {
    state.cycles = [{ id: "e1", name: "Earlier", questionCount: 0 }];
    mount();
    await toTheStepAfterManagers();
    expect(title()).toBe("What should people be asked?");
    expect(screen.queryByText(/Allow commenting with answers/)).toBeNull();
  });

  it("is not asked of a company with no period yet, and sends nothing about it", async () => {
    state.cycles = [];
    mount();
    await toTheStepAfterManagers();
    expect(title()).toBe("What should people be asked?");
    await press("Create period");
    await waitFor(() => expect(createCycle).toHaveBeenCalledTimes(1));
    const options = (createCycle.mock.calls[0] as unknown[])[2] as Record<
      string,
      unknown
    >;
    expect(options).not.toHaveProperty("allowAnswerComments");
  });
});
