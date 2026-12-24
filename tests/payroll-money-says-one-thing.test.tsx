import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  paidPeopleLabel,
  type PayrollRun,
  type Payslip,
} from "@/lib/api/payroll";
import { carriedForwardKobo } from "@/components/payroll/payslip-document";
import { DaysForm } from "@/app/(app)/payroll/runs/new/adjust-forms";
import { lastFinishedMonth } from "@/app/(app)/payroll/payroll-screen";

describe("days worked", () => {
  it("promises the figure the payslip will carry, over the working month", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <DaysForm
        name="Sade Danjuma"
        periodLabel="February 2027"
        rate={{
          workingDays: 20,
          partsKobo: [27_500_000, 4_750_000],
          besidesKobo: 3_000_000,
        }}
        currentDays={null}
        saving={false}
        error={null}
        onSave={onSave}
        onRemove={() => {}}
        onBack={() => {}}
      />,
    );
    await user.type(screen.getByLabelText(/Days worked/), "10");
    /* ₦275,000 and a ₦47,500 allowance over 20 working days, not over February's 28, and a
       ₦30,000 bonus that is paid whatever the days. */
    await user.click(screen.getByRole("button", { name: "Pay ₦191,250.00" }));
    expect(onSave).toHaveBeenCalledWith(10);
  });

  it("promises nothing until the working month is known", async () => {
    const user = userEvent.setup();
    render(
      <DaysForm
        name="Sade Danjuma"
        periodLabel="February 2027"
        rate={null}
        currentDays={null}
        saving={false}
        error={null}
        onSave={() => {}}
        onRemove={() => {}}
        onBack={() => {}}
      />,
    );
    await user.type(screen.getByLabelText(/Days worked/), "10");
    expect(
      screen.getByRole("button", { name: "Pay by days worked" }),
    ).toBeDisabled();
  });
});

describe("how many people are paid", () => {
  it("leaves out somebody whose pay all went to deductions", () => {
    expect(paidPeopleLabel({ employeeCount: 22, paidCount: 21 })).toBe(
      "21 people",
    );
    expect(paidPeopleLabel({ employeeCount: 1 })).toBe("1 person");
    /* An extra payroll nobody has an amount on yet is still for somebody. */
    expect(paidPeopleLabel({ employeeCount: 1, paidCount: 0 })).toBe(
      "1 person",
    );
  });
});

describe("a deduction pay did not cover", () => {
  it("knows what was due from the line and what was taken from the total", () => {
    const slip = {
      otherDeductionsKobo: 43_717_000,
      lines: [
        {
          id: "l",
          kind: "DEDUCTION",
          label: "Staff loan 1 of 4",
          amountKobo: 43_717_000,
          dueAmountKobo: 60_000_000,
          taxable: false,
        },
      ],
    } as unknown as Payslip;
    expect(carriedForwardKobo(slip)).toBe(16_283_000);
  });
});

describe("where the month went", () => {
  const run = (over: Partial<PayrollRun>) =>
    ({
      id: "r",
      period: "2027-02",
      status: "PAID",
      grossKobo: 0,
      netKobo: 0,
      payeKobo: 0,
      pensionEmployeeKobo: 0,
      pensionEmployerKobo: 0,
      nhfKobo: 0,
      totalCostKobo: 0,
      ...over,
    }) as PayrollRun;

  it("adds an extra payroll to its month instead of showing it alone", () => {
    const month = lastFinishedMonth([
      run({
        id: "extra",
        sequence: 2,
        netKobo: 10_000_000,
        totalCostKobo: 10_000_000,
      }),
      run({
        id: "month",
        netKobo: 3_110_000_000,
        totalCostKobo: 3_900_000_000,
      }),
      run({ id: "before", period: "2027-01", netKobo: 5, totalCostKobo: 5 }),
      run({ id: "open", period: "2027-03", status: "IN_REVIEW", netKobo: 9 }),
    ]);
    expect(month?.period).toBe("2027-02");
    expect(month?.netKobo).toBe(3_120_000_000);
    expect(month?.totalCostKobo).toBe(3_910_000_000);
  });

  it("has nothing to show before the first one is finished", () => {
    expect(lastFinishedMonth([run({ status: "IN_REVIEW" })])).toBeNull();
  });
});
