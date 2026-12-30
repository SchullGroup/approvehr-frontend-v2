import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Employee } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/people/incomplete",
  useSearchParams: () => new URLSearchParams(),
}));

const person = (id: string, last: string, over: Partial<Employee> = {}) =>
  ({
    id,
    firstName: "A",
    lastName: last,
    jobTitle: "Role",
    employeeNo: id,
    ...over,
  }) as unknown as Employee;

let employees: Employee[] = [];
let asked: unknown;
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: (params: unknown) => {
    asked = params;
    return {
      employees,
      total: employees.length,
      loading: false,
      connected: true,
      error: null,
      reload: () => {},
    };
  },
}));

import { IncompleteRecordsScreen } from "@/app/(app)/people/incomplete/incomplete-records-screen";

describe("incomplete records, guided", () => {
  it("says who cannot be paid, and one button starts with them", () => {
    employees = [
      person("p2", "Yu", {
        payrollGaps: [
          { field: "pensionPin", weight: "needed" },
          { field: "tin", weight: "to_add" },
        ],
      }),
      person("p1", "Zed", {
        payrollGaps: [{ field: "bankAccount", weight: "stops_pay" }],
      }),
      person("p3", "Xi", { payrollGaps: [{ field: "tin", weight: "to_add" }] }),
    ];
    render(<IncompleteRecordsScreen />);
    expect(
      screen.getByText("Payroll cannot pay 1 person yet"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start with A" })).toHaveAttribute(
      "href",
      "/people/p1?tab=pay&field=bankAccount",
    );
    /* The one payroll holds back first, and only they are marked. */
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Zed");
    expect(rows[0]).toHaveTextContent("Cannot be paid yet");
    expect(rows[1]).not.toHaveTextContent("Cannot be paid yet");
    /* A TIN is named on a row that is here for something else, and does not put
       anybody here by itself. */
    expect(rows[1]).toHaveTextContent("Pension PIN, TIN");
    expect(screen.queryByText("A Xi")).toBeNull();
  });

  it("asks the server for the directory's own Incomplete list", () => {
    employees = [];
    render(<IncompleteRecordsScreen />);
    expect(asked).toMatchObject({ payrollBlocked: true });
  });

  it("opens monthly pay on the tab that holds it", () => {
    employees = [
      person("p4", "Wu", {
        payrollGaps: [{ field: "grossMonthly", weight: "stops_pay" }],
      }),
    ];
    render(<IncompleteRecordsScreen />);
    expect(screen.getByRole("link", { name: "Monthly pay" })).toHaveAttribute(
      "href",
      "/people/p4?tab=employment&field=grossMonthly",
    );
  });
});
