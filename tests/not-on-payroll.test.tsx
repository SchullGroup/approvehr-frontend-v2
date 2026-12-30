import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { missingForPayroll, payrollGapsFor, type Employee } from "@/lib/types";

/**
 * "Not paid through payroll": the company's own administrator, a director who draws nothing, a
 * consultant paid elsewhere. A permanent flag, set by hand on the record.
 *
 * The same sentence is true in four places and each had its own way of being wrong: the record's
 * "details missing" banner, the directory's incomplete counts, the dashboard headcount and the
 * payroll run. The API owns the run and the counts; this file is the web half: nothing is "missing"
 * for them, and the card that sets it says what it does and only offers it to somebody who may.
 */

const state = vi.hoisted(() => ({ can: true }));

vi.mock("@/lib/permissions", () => ({
  useCan: () => state.can,
  usePermissions: () => ({ can: () => state.can, loading: false }),
}));
vi.mock("@/components/ui", async (original) => ({
  ...(await original<typeof import("@/components/ui")>()),
  useToast: () => ({ push: vi.fn() }),
}));

const { PayrollStatusCard } =
  await import("@/components/people/payroll-status-card");

const person = (over: Partial<Employee> = {}) =>
  ({
    id: "e-1",
    firstName: "Crafwell",
    lastName: "Admin",
    bankAccount: null,
    pensionPin: null,
    tin: null,
    ...over,
  }) as Employee;

beforeEach(() => {
  state.can = true;
});

describe("what is missing for payroll", () => {
  it("is everything, for somebody paid through payroll with nothing on file", () => {
    const nothing = person({ grossMonthly: null });
    /* The TIN is something to add. It does not make the record incomplete. */
    expect(missingForPayroll(nothing)).toEqual([
      "Bank account",
      "Monthly pay",
      "Pension PIN",
    ]);
    expect(
      payrollGapsFor(nothing).map((g) => [g.field, g.blocking, g.optional]),
    ).toEqual([
      ["bankAccount", true, false],
      ["grossMonthly", true, false],
      ["pensionPin", false, false],
      ["tin", false, true],
    ]);
  });

  it("is the API's answer where it sent one, which knows what the company deducts", () => {
    const row = person({
      hasBankAccount: true,
      hasPensionPin: false,
      payrollGaps: [{ field: "tin", weight: "to_add" }],
    });
    expect(missingForPayroll(row)).toEqual([]);
    expect(payrollGapsFor(row).map((g) => g.field)).toEqual(["tin"]);
  });

  it("does not take pay withheld from a directory row for pay nobody set", () => {
    const row = person({
      grossMonthly: null,
      hasBankAccount: true,
      hasPensionPin: true,
      hasTin: true,
    });
    expect(payrollGapsFor(row)).toEqual([]);
  });

  it("is nothing, for somebody who is not paid through payroll", () => {
    const admin = person({ notOnPayroll: true });
    expect(missingForPayroll(admin)).toEqual([]);
    expect(payrollGapsFor(admin)).toEqual([]);
  });

  it("is nothing for them on a directory row too, where the three fields are redacted", () => {
    const row = person({
      notOnPayroll: true,
      hasBankAccount: false,
      hasPensionPin: false,
      hasTin: false,
    });
    expect(payrollGapsFor(row)).toEqual([]);
    /* And a person paid through payroll on the same kind of row is still named. */
    const paid = person({
      hasBankAccount: false,
      hasPensionPin: true,
      hasTin: true,
    });
    expect(payrollGapsFor(paid).map((g) => g.field)).toEqual(["bankAccount"]);
  });
});

describe("the card", () => {
  it("offers to leave somebody off payroll, and says what that does once they choose it", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PayrollStatusCard employee={person()} onSave={onSave} />);

    /* Somebody who is paid through payroll is the ordinary case, and says
       nothing about it: just the way to leave them off. */
    expect(screen.queryByText(/Payroll needs/)).toBeNull();
    expect(screen.queryByText(/count in the staff total/)).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Not paid through payroll" }),
    );
    expect(
      screen.getByLabelText(/Why are they not paid through payroll/),
    ).toBeVisible();
    expect(screen.queryByText(/stop counting as staff/)).toBeNull();

    await userEvent.type(
      screen.getByRole("textbox"),
      "  Company administrator ",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Leave off payroll" }),
    );

    expect(onSave).toHaveBeenCalledWith({
      notOnPayroll: true,
      notOnPayrollReason: "Company administrator",
    });
  });

  it("works without a reason, which is optional", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PayrollStatusCard employee={person()} onSave={onSave} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Not paid through payroll" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Leave off payroll" }),
    );
    expect(onSave).toHaveBeenCalledWith({
      notOnPayroll: true,
      notOnPayrollReason: "",
    });
  });

  it("shows the state and the reason, and can put them back on payroll", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <PayrollStatusCard
        employee={person({
          notOnPayroll: true,
          notOnPayrollReason: "Company administrator",
        })}
        onSave={onSave}
      />,
    );

    expect(screen.getByText("Not paid through payroll")).toBeVisible();
    expect(screen.getByText("Company administrator")).toBeVisible();
    expect(screen.queryByText(/leaves them out of every run/i)).toBeNull();

    await userEvent.click(
      screen.getByRole("button", { name: "Pay through payroll again" }),
    );
    expect(onSave).toHaveBeenCalledWith({
      notOnPayroll: false,
      notOnPayrollReason: "",
    });
  });

  it("is not there at all for somebody who cannot edit records and is paid through payroll", () => {
    state.can = false;
    const { container } = render(
      <PayrollStatusCard employee={person()} onSave={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("tells somebody who cannot edit records why nothing is asked of this person, with no buttons", () => {
    state.can = false;
    render(
      <PayrollStatusCard
        employee={person({ notOnPayroll: true })}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByText("Not paid through payroll")).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says so when the save is refused, and does not claim it worked", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("nope"));
    render(<PayrollStatusCard employee={person()} onSave={onSave} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Not paid through payroll" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Leave off payroll" }),
    );
    /* Beside the button that was pressed, with the form still open. */
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That was not saved",
    );
    expect(
      screen.getByRole("button", { name: "Leave off payroll" }),
    ).toBeVisible();
  });
});

describe("the member of staff switch, beside it", () => {
  it("takes somebody out of the staff list, and puts them back", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <PayrollStatusCard employee={person()} onSave={onSave} />,
    );
    await userEvent.click(
      screen.getByRole("switch", { name: /Member of staff/ }),
    );
    expect(onSave).toHaveBeenLastCalledWith({ notStaff: true });

    rerender(
      <PayrollStatusCard
        employee={person({ notStaff: true })}
        onSave={onSave}
      />,
    );
    /* Payroll never reads them, so it has nothing to ask. */
    expect(screen.queryByText("On every payroll")).toBeNull();
    await userEvent.click(
      screen.getByRole("switch", { name: /Member of staff/ }),
    );
    expect(onSave).toHaveBeenLastCalledWith({ notStaff: false });
  });

  it("is not offered to somebody who cannot edit records", () => {
    state.can = false;
    render(
      <PayrollStatusCard
        employee={person({ notOnPayroll: true })}
        onSave={vi.fn()}
      />,
    );
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("leaves nothing missing on their record", () => {
    expect(payrollGapsFor(person({ notStaff: true }))).toEqual([]);
  });
});
