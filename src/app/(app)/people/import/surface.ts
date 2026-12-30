import { EMPLOYEES } from "@/lib/imports/employees";
import type { ImportSurface } from "@/lib/imports/surface";

/**
 * What the import screen says when the thing being imported is a person.
 *
 * The only employee-specific file in this route. The dictionary next to it
 * (`lib/imports/employees.ts`) is the data contract; this is the copy — the page
 * title, where the records are once they are in, and where the things a row can
 * refer to get created.
 *
 * `prerequisites` is keyed by the `missing` keys the API returns. Add a key there
 * and it is asked about with the names in it; add it here too and it says what
 * happens without them, and where they are made.
 */
export const EMPLOYEE_IMPORT_SURFACE: ImportSurface = {
  dictionary: EMPLOYEES,
  title: "Import your staff list",
  breadcrumb: [{ href: "/people", label: "Employees" }],
  home: { href: "/people", label: "See your people" },
  prerequisites: {
    departments: {
      one: "department is not set up yet",
      many: "departments are not set up yet",
      otherwise: "Without one, the people in it are added with no department.",
      action: { href: "/people/departments", label: "Open Departments" },
    },
    salaryGrades: {
      one: "salary grade is not set up yet",
      many: "salary grades are not set up yet",
      otherwise: "Without one, the people on it are added with no grade.",
      action: { href: "/payroll/pay-setup", label: "Open Pay setup" },
    },
  },
  sameForMany: ["department", "jobTitle", "startDate", "bankName"],
  refusalWithoutApi: DEMO_ENABLED
    ? "This is demo mode. The file has been read and checked as far as a browser can, and that is where it stops: writing five hundred salaries into this browser would put a staff list in one laptop that no payroll run will ever see."
    : "",
  linkedStats: [
    {
      key: "managersLinked",
      one: "manager matched",
      many: "managers matched",
    },
    { key: "invited", one: "person invited", many: "people invited" },
  ],
};
