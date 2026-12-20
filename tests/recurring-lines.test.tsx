/**
 * Leaving the HMO off one payslip, from the Adjust drawer.
 *
 * A payslip takes some lines every month without anybody typing them: the HMO
 * premium (a plan, or a standing deduction on the person's pay), union dues.
 * They had no switch, so an extra payroll for a bonus took the HMO a second
 * time and nobody could take it off. Each now has one, and it holds for that
 * payroll only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RecurringLines } from "@/app/(app)/payroll/runs/new/recurring-lines";
import { ApiError } from "@/lib/api/client";

const api = vi.hoisted(() => ({
  recurringDeductions: vi.fn(),
  leaveOffRecurring: vi.fn(),
  putBackRecurring: vi.fn(),
}));

vi.mock("@/lib/api/payroll", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/payroll")>()),
  payrollApi: api,
}));

const HMO = {
  code: "HMO_PREMIUM",
  label: "HMO premium",
  source: "component" as const,
  amountKobo: 540_000,
  waived: false,
};
const DUES = {
  code: "UNION_DUES",
  label: "Union dues",
  source: "component" as const,
  amountKobo: 100_000,
  waived: false,
};

function show(lines: unknown[], onChanged = vi.fn()) {
  api.recurringDeductions.mockResolvedValue({ employeeId: "e1", lines });
  render(<RecurringLines runId="r1" employeeId="e1" onChanged={onChanged} />);
  return onChanged;
}

beforeEach(() => {
  vi.resetAllMocks();
  api.leaveOffRecurring.mockResolvedValue({});
  api.putBackRecurring.mockResolvedValue({});
});

describe("the monthly lines on a payslip", () => {
  it("each have a switch, on while the line is taken", async () => {
    show([HMO, { ...DUES, waived: true }]);
    expect(
      await screen.findByRole("switch", { name: /HMO premium/ }),
    ).toBeChecked();
    expect(
      screen.getByRole("switch", { name: /Union dues/ }),
    ).not.toBeChecked();
    expect(screen.getByText("₦5,400.00")).toBeInTheDocument();
  });

  it("say a line is left off for this payroll only, and say nothing otherwise", async () => {
    show([HMO, { ...DUES, waived: true }]);
    await screen.findByRole("switch", { name: /HMO premium/ });
    expect(screen.getAllByText("Left off this payroll only.")).toHaveLength(1);
  });

  it("show nothing for somebody with none, so the typed lines are not pushed down", async () => {
    api.recurringDeductions.mockResolvedValue({ employeeId: "e1", lines: [] });
    const { container } = render(
      <RecurringLines runId="r1" employeeId="e1" onChanged={vi.fn()} />,
    );
    await waitFor(() => expect(api.recurringDeductions).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("show nothing when the API does not know the question", async () => {
    api.recurringDeductions.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "No"),
    );
    const { container } = render(
      <RecurringLines runId="r1" employeeId="e1" onChanged={vi.fn()} />,
    );
    await waitFor(() => expect(api.recurringDeductions).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe("switching one off", () => {
  it("sends that line, reads the lines again, and tells the run to reload", async () => {
    const onChanged = show([HMO, DUES]);
    api.recurringDeductions
      .mockResolvedValueOnce({ employeeId: "e1", lines: [HMO, DUES] })
      .mockResolvedValueOnce({
        employeeId: "e1",
        lines: [{ ...HMO, waived: true }, DUES],
      });

    await userEvent.click(
      await screen.findByRole("switch", { name: /HMO premium/ }),
    );

    await waitFor(() =>
      expect(api.leaveOffRecurring).toHaveBeenCalledWith("r1", {
        employeeId: "e1",
        codes: ["HMO_PREMIUM"],
      }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(api.putBackRecurring).not.toHaveBeenCalled();
  });

  it("keeps the lines already left off, because the list is the whole list", async () => {
    show([HMO, { ...DUES, waived: true }]);
    await userEvent.click(
      await screen.findByRole("switch", { name: /HMO premium/ }),
    );
    await waitFor(() =>
      expect(api.leaveOffRecurring).toHaveBeenCalledWith("r1", {
        employeeId: "e1",
        codes: ["UNION_DUES", "HMO_PREMIUM"].sort(),
      }),
    );
  });
});

describe("switching one back on", () => {
  it("sends the others still left off", async () => {
    show([
      { ...HMO, waived: true },
      { ...DUES, waived: true },
    ]);
    await userEvent.click(
      await screen.findByRole("switch", { name: /HMO premium/ }),
    );
    await waitFor(() =>
      expect(api.leaveOffRecurring).toHaveBeenCalledWith("r1", {
        employeeId: "e1",
        codes: ["UNION_DUES"],
      }),
    );
  });

  it("puts everything back when it was the last one", async () => {
    show([{ ...HMO, waived: true }, DUES]);
    await userEvent.click(
      await screen.findByRole("switch", { name: /HMO premium/ }),
    );
    await waitFor(() =>
      expect(api.putBackRecurring).toHaveBeenCalledWith("r1", "e1"),
    );
    expect(api.leaveOffRecurring).not.toHaveBeenCalled();
  });
});

describe("when it is refused", () => {
  it("says what the server said, and does not tell the run to reload", async () => {
    const onChanged = show([HMO]);
    api.leaveOffRecurring.mockRejectedValue(
      new ApiError(422, "UNPROCESSABLE", "That payroll cannot be changed."),
    );
    await userEvent.click(
      await screen.findByRole("switch", { name: /HMO premium/ }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That payroll cannot be changed.",
    );
    expect(onChanged).not.toHaveBeenCalled();
  });
});
