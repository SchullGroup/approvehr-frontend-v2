import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { PayslipSendOutcome } from "@/lib/api/payroll";

/**
 * Emailing one person's payslip from the payslip itself.
 *
 * The run's "Send payslips" reaches everybody who has not had theirs; this is for
 * the one that did not arrive or had to be corrected. It sends that one payslip,
 * again if it has gone before, and is simply absent when it could not work.
 */

const state = vi.hoisted(() => ({
  may: true,
  send: vi.fn(),
}));

vi.mock("@/lib/permissions", () => ({
  useCan: () => state.may,
}));
vi.mock("@/lib/store/payroll", () => ({
  usePayrollActions: () => ({ sendPayslips: state.send }),
}));

const { EmailOnePayslip, emailOneWords } =
  await import("@/app/(app)/payroll/payslips/[id]/email-one");

const outcome = (
  over: Partial<PayslipSendOutcome> = {},
): PayslipSendOutcome => ({
  sent: 0,
  noEmail: [],
  failed: [],
  alreadySent: 0,
  ...over,
});

const show = (props: Partial<Parameters<typeof EmailOnePayslip>[0]> = {}) =>
  render(
    <ToastProvider>
      <EmailOnePayslip
        runId="run-1"
        employeeId="emp-1"
        name="Ada Obi"
        approved
        emailedAt={null}
        {...props}
      />
    </ToastProvider>,
  );

beforeEach(() => {
  state.may = true;
  state.send = vi.fn().mockResolvedValue(outcome({ sent: 1 }));
});

describe("when the button is there", () => {
  it("offers Email this payslip on an approved run, to somebody who may run payroll", () => {
    show();
    expect(
      screen.getByRole("button", { name: "Email this payslip" }),
    ).toBeInTheDocument();
  });

  it("says Email again once it has gone", () => {
    show({ emailedAt: "2026-11-26T10:00:00.000Z" });
    expect(
      screen.getByRole("button", { name: "Email again" }),
    ).toBeInTheDocument();
  });

  it("is absent on a run that is not approved, because the API refuses a draft", () => {
    show({ approved: false });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("is absent for somebody who may not run payroll", () => {
    state.may = false;
    show();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("sending it", () => {
  it("asks once, then sends this one person's payslip, again if need be, and says it went", async () => {
    show();
    await userEvent.click(
      screen.getByRole("button", { name: "Email this payslip" }),
    );
    expect(state.send).not.toHaveBeenCalled();
    expect(screen.getByText("Email Ada's payslip?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send it" }));
    await waitFor(() =>
      expect(state.send).toHaveBeenCalledWith("run-1", {
        employeeIds: ["emp-1"],
        resend: true,
      }),
    );
    expect(
      await screen.findByText("Payslip emailed to Ada Obi"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Email again" }),
    ).toBeInTheDocument();
  });

  it("sends nothing when asked not to", async () => {
    show();
    await userEvent.click(
      screen.getByRole("button", { name: "Email this payslip" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(state.send).not.toHaveBeenCalled();
  });

  it("says plainly when the person has no email address", async () => {
    state.send = vi
      .fn()
      .mockResolvedValue(
        outcome({ noEmail: [{ name: "Ada Obi", employeeNo: "E1" }] }),
      );
    show();
    await userEvent.click(
      screen.getByRole("button", { name: "Email this payslip" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Send it" }));
    expect(
      await screen.findByText("Ada Obi has no email address on file"),
    ).toBeInTheDocument();
  });

  it("says why when the provider would not take it", async () => {
    state.send = vi.fn().mockResolvedValue(
      outcome({
        failed: [
          {
            name: "Ada Obi",
            employeeNo: "E1",
            reason:
              "Payslips are emailed as a PDF, and the mail provider that can attach one is not set up. Nothing was sent.",
          },
        ],
      }),
    );
    show();
    await userEvent.click(
      screen.getByRole("button", { name: "Email this payslip" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Send it" }));
    expect(
      await screen.findByText("The payslip was not sent"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/mail provider that can attach one/),
    ).toBeInTheDocument();
  });
});

describe("the words", () => {
  it("names the outcome that matters, and only that one", () => {
    expect(emailOneWords(outcome({ sent: 1 }), "Ada Obi").tone).toBe("success");
    expect(emailOneWords(outcome(), "Ada Obi").title).toBe(
      "The payslip was not sent",
    );
  });
});
