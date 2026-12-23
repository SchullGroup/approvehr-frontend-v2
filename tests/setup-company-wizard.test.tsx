import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";

/**
 * Setting a company up: one question a screen, pressing an answer is the
 * answer, what it raises is a screen of its own, and a refusal is said on the
 * page beside the answers.
 */

const wizard = {
  loading: false,
  error: null as unknown,
  canAnswer: true,
  setupCompletedAt: null as string | null,
  step: 0,
  deductions: null as Record<string, unknown> | null,
  questions: [
    {
      id: "paye",
      step: 1,
      question: "Do you deduct PAYE from your staff’s pay?",
      help: "Income tax you take off salaries.",
      options: [
        {
          value: "yes",
          label: "Yes",
          sets: {},
          payroll: { payeEnabled: true },
        },
        {
          value: "no",
          label: "No — staff handle their own tax",
          sets: {},
          payroll: { payeEnabled: false },
          consequence:
            "No tax comes off anybody’s pay. You can switch this on.",
        },
      ],
    },
    {
      id: "salaryStructure",
      step: 2,
      question: "Do you split gross pay?",
      help: "Some companies pay it all as basic.",
      options: [
        { value: "no", label: "No", sets: {} },
        { value: "yes", label: "Yes", sets: {} },
      ],
    },
  ],
  answer: vi.fn(),
  complete: vi.fn(),
  reload: vi.fn(),
};
const orgTax = { taxState: null as string | null, setTaxState: vi.fn() };
const save = vi.fn();

vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useWizard: () => wizard,
  useFeatures: () => ({ attendance: true, appraisals: true }),
}));
vi.mock("@/lib/store/company", () => ({ useOrgTaxState: () => orgTax }));
vi.mock("@/lib/store/payroll-deductions", () => ({
  useDeductionSwitches: () => ({ save }),
}));
vi.mock("@/lib/store/work-locations", () => ({
  useWorkLocationList: () => ({ locations: [], reload: vi.fn() }),
  useWorkLocationMutations: () => ({ create: vi.fn(), update: vi.fn() }),
}));

const { SetupWizard } = await import("@/app/(setup)/setup/wizard");

beforeEach(() => {
  vi.clearAllMocks();
  wizard.step = 0;
  wizard.setupCompletedAt = null;
  wizard.deductions = null;
  wizard.answer.mockResolvedValue(undefined);
  wizard.complete.mockResolvedValue(undefined);
  orgTax.taxState = null;
  orgTax.setTaxState.mockResolvedValue(true);
  save.mockResolvedValue(undefined);
});

describe("setting a company up", () => {
  it("asks for the filing state on a screen of its own, and marks it when it is left out", async () => {
    const user = userEvent.setup();
    render(<SetupWizard />);
    await user.click(screen.getByRole("button", { name: "Yes" }));

    expect(
      screen.getByRole("heading", { name: "Which state do you file PAYE to?" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /deduct PAYE/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("Choose a state.")).toBeInTheDocument();
    expect(orgTax.setTaxState).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText("State"), "Lagos");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(orgTax.setTaxState).toHaveBeenCalledWith("Lagos");
    expect(
      await screen.findByRole("heading", { name: "Do you split gross pay?" }),
    ).toBeInTheDocument();
  });

  it("says on the page why an answer was not saved, and stays on the question", async () => {
    wizard.answer.mockRejectedValue(
      new ApiError(403, "forbidden", "You cannot change settings."),
    );
    const user = userEvent.setup();
    render(<SetupWizard />);
    await user.click(screen.getByRole("button", { name: /^No, staff handle/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You cannot change settings.",
    );
    expect(
      screen.getByRole("heading", { name: /deduct PAYE/ }),
    ).toBeInTheDocument();
  });

  it("lets somebody go back, see what they chose, and leave it as it is", async () => {
    wizard.step = 1;
    wizard.deductions = { payeEnabled: false };
    const user = userEvent.setup();
    render(<SetupWizard />);
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(
      screen.getByRole("button", { name: /^No, staff handle/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(
      await screen.findByRole("heading", { name: "Do you split gross pay?" }),
    ).toBeInTheDocument();
  });

  it("does not take a split that is not 100, and says what it adds up to", async () => {
    wizard.step = 1;
    const user = userEvent.setup();
    render(<SetupWizard />);
    await user.click(screen.getByRole("button", { name: "Yes" }));
    await user.type(await screen.findByLabelText("Basic"), "50");
    await user.type(screen.getByLabelText("Housing"), "30");
    await user.type(screen.getByLabelText("Transport"), "10");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "These add up to 90%. They need to make 100%.",
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("ends on adding people, and offers to finish again when finishing is refused", async () => {
    wizard.step = 1;
    wizard.complete.mockRejectedValueOnce(
      new ApiError(0, "network", "We could not reach ApproveHR."),
    );
    const user = userEvent.setup();
    render(<SetupWizard />);
    await user.click(screen.getByRole("button", { name: "No" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not reach ApproveHR.",
    );
    await user.click(screen.getByRole("button", { name: "Finish setup" }));
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "You are set up" }),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByRole("link", { name: "Add your first employee" }),
    ).toHaveAttribute("href", "/people/new");
    expect(
      screen.getByRole("link", { name: "Import a staff list" }),
    ).toHaveAttribute("href", "/people/import");
  });
});
