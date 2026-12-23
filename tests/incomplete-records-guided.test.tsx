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
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({
    employees,
    loading: false,
    connected: true,
    error: null,
    reload: () => {},
  }),
}));
vi.mock("@/lib/types", async (orig) => ({
  ...(await orig<typeof import("@/lib/types")>()),
  payrollFieldsForDisplay: (e: Employee) => e,
  payrollGapsFor: (e: { id: string }) =>
    e.id === "p1"
      ? [
          {
            field: "bankAccount",
            label: "Bank account",
            blocking: true,
            consequence: "x",
          },
        ]
      : e.id === "p2"
        ? [
            {
              field: "tin",
              label: "TIN",
              blocking: false,
              consequence: "y",
            },
          ]
        : [],
}));

import { IncompleteRecordsScreen } from "@/app/(app)/people/incomplete/incomplete-records-screen";

describe("incomplete records, guided", () => {
  it("says who cannot be paid, and one button starts with them", () => {
    employees = [person("p2", "Yu"), person("p1", "Zed"), person("p3", "Xi")];
    render(<IncompleteRecordsScreen />);
    expect(
      screen.getByText("1 person has no bank account to be paid into"),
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
  });
});
