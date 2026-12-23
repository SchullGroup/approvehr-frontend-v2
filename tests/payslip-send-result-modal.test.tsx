/**
 * What a send did is a small window, not a block on the page (owner, 27 Nov 2026).
 *
 * One line for the answer; who has no address and who it did not go to, each as a
 * line with the names under it; people refused for the same reason share that
 * reason, said once; and Done closes it.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const sendPayslips = vi.fn();
vi.mock("@/lib/store/payroll", () => ({
  usePayrollActions: () => ({ sendPayslips }),
}));

import { SendPayslips } from "@/app/(app)/payroll/payslips/send-panel";

const refused =
  "The email was not accepted for delivery. Check the address and try again.";

beforeEach(() => sendPayslips.mockReset());

async function send(outcome: unknown) {
  sendPayslips.mockResolvedValue(outcome);
  render(
    <SendPayslips
      runId="r1"
      month="December 2026"
      approved
      notSent={42}
      total={44}
      onSent={vi.fn()}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Send 42 payslips" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Send them" }));
  return screen.findByRole("dialog", { name: /sent|Nothing|Nobody|Everybody/ });
}

describe("the result window", () => {
  it("says how many went, in one line, and nothing else when all went", async () => {
    const dialog = await send({
      sent: 42,
      noEmail: [],
      failed: [],
      alreadySent: 0,
    });
    expect(within(dialog).getByText("42 payslips sent")).toBeTruthy();
    expect(within(dialog).queryByText(/did not go/)).toBeNull();
  });

  it("names who has no address, and says refusals once with the names beneath", async () => {
    const failed = Array.from({ length: 3 }, (_, index) => ({
      name: `Person ${String(index + 1)}`,
      employeeNo: `E${String(index + 1)}`,
      reason: refused,
    }));
    const dialog = await send({
      sent: 0,
      noEmail: [{ name: "Ada Obi", employeeNo: "E9" }],
      failed,
      alreadySent: 0,
    });
    expect(within(dialog).getByText("Nothing was sent")).toBeTruthy();
    expect(within(dialog).getByText("1 has no email address")).toBeTruthy();
    expect(within(dialog).getByText("Ada Obi")).toBeTruthy();
    expect(within(dialog).getByText("3 did not go")).toBeTruthy();
    /* One reason, however many people. */
    expect(within(dialog).getAllByText(refused)).toHaveLength(1);
    expect(
      within(dialog).getByText("Person 1, Person 2, Person 3"),
    ).toBeTruthy();
  });

  it("does not leave a report on the page behind it", async () => {
    await send({ sent: 42, noEmail: [], failed: [], alreadySent: 0 });
    expect(screen.queryByLabelText("What the send did")).toBeNull();
  });

  it("closes with Done", async () => {
    const dialog = await send({
      sent: 1,
      noEmail: [],
      failed: [],
      alreadySent: 0,
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
