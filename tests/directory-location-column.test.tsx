import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { Employee } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/people",
  useSearchParams: () => new URLSearchParams(),
}));

let employees: Employee[] = [];
let sites: { id: string; name: string }[] = [];

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => true,
}));
vi.mock("@/lib/store/employees-api", async (original) => ({
  ...(await original<typeof import("@/lib/store/employees-api")>()),
  useEmployeeDirectory: () => ({
    employees,
    total: employees.length,
    loading: false,
    connected: true,
    error: null,
    reload: () => {},
  }),
}));
vi.mock("@/lib/store/work-locations", async (original) => ({
  ...(await original<typeof import("@/lib/store/work-locations")>()),
  useWorkLocations: () => ({ locations: sites, loading: false, error: null }),
}));

import { Directory } from "@/app/(app)/people/directory";

const person = (id: string, location: string) =>
  ({
    id,
    firstName: `First${id}`,
    lastName: "Last",
    jobTitle: "Role",
    employeeNo: id,
    department: "Operations",
    location,
    status: "ACTIVE",
    startDate: "2024-01-01",
    grossMonthly: null,
  }) as unknown as Employee;

const column = () => {
  render(
    <ToastProvider>
      <Directory />
    </ToastProvider>,
  );
  /* The table is on the page either way, or the absence proves nothing. */
  expect(
    screen.getByRole("columnheader", { name: "Department" }),
  ).toBeInTheDocument();
  return screen.queryByRole("columnheader", { name: "Location" });
};

describe("the directory's Location column", () => {
  beforeEach(() => {
    sites = [
      { id: "a", name: "Ikeja" },
      { id: "b", name: "Abuja" },
    ];
  });

  it("is there when people work in different places", () => {
    employees = [person("1", "Ikeja"), person("2", "Abuja")];
    expect(column()).not.toBeNull();
    expect(screen.getAllByText("Abuja").length).toBeGreaterThan(0);
  });

  it("is left out when everybody listed is in the same place", () => {
    employees = [person("1", "Ikeja"), person("2", "Ikeja")];
    expect(column()).toBeNull();
  });

  it("is left out when the company has one location", () => {
    sites = [{ id: "a", name: "Ikeja" }];
    employees = [person("1", "Ikeja"), person("2", "Lagos")];
    expect(column()).toBeNull();
  });

  it("still says where one person found by a search works", () => {
    employees = [person("1", "Ikeja")];
    expect(column()).not.toBeNull();
  });
});
