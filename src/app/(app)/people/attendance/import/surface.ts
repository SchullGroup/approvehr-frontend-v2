import { ATTENDANCE } from "@/lib/imports/attendance";
import type { ImportSurface } from "@/lib/imports/surface";

/**
 * What the import screen says when the thing being imported is a day somebody
 * worked.
 *
 * The only attendance-specific file in this route. The dictionary
 * (`lib/imports/attendance.ts`) is the data contract; this is the copy.
 *
 * `prerequisites` is keyed by the `missing` keys the API returns — `people` and
 * `workLocations` here. Both link somewhere real, and both are things this
 * import will never create: a person because a timesheet row is not a hiring
 * record, and an office because an office carries a geofence that decides
 * whether a clock-in is accepted at all.
 */
export const ATTENDANCE_IMPORT_SURFACE: ImportSurface = {
  dictionary: ATTENDANCE,
  title: "Import attendance",
  breadcrumb: [
    { href: "/people", label: "Employees" },
    { href: "/people/attendance", label: "Attendance" },
  ],
  home: { href: "/people/attendance", label: "See the timesheet" },
  prerequisites: {
    people: {
      one: "staff number matches nobody",
      many: "staff numbers match nobody",
      otherwise:
        "If these are your terminal's own user numbers, type the staff number each one belongs to.",
      action: { href: "/people", label: "Open Employees" },
    },
    workLocations: {
      one: "office is not set up yet",
      many: "offices are not set up yet",
      otherwise:
        "An office is added in Settings, because its map area decides which clock-ins are accepted.",
      action: { href: "/settings/locations", label: "Open Offices" },
    },
  },
  sameForMany: ["location", "date"],
  refusalWithoutApi: DEMO_ENABLED
    ? "This is demo mode. The file has been read and checked as far as a browser can, and that is where it stops: payroll prorates a salary against these days, so writing a month of attendance into this browser would put figures behind a payslip that no payroll run will ever see."
    : "",
  linkedStats: [
    {
      key: "corrected",
      one: "day already on file changed",
      many: "days already on file changed",
    },
    {
      key: "openShifts",
      one: "day has no clock-out",
      many: "days have no clock-out",
    },
  ],
};
