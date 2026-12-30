import Link from "next/link";
import {
  DepartmentTile,
  departmentTone,
} from "@/components/ui/department-card";
import type { ApiDepartmentSnapshot } from "@/lib/api/performance-insights";
import { besideCompany } from "@/lib/performance/insights";
import { averageWords, NO_DEPARTMENT } from "@/lib/performance/results";

/** The people in no department still have a page, and this is its address. */
export const NO_DEPARTMENT_ID = "none";

export const departmentHref = (
  departmentId: string | null,
  cycleId: string,
): string =>
  `/performance/results/${departmentId ?? NO_DEPARTMENT_ID}?period=${encodeURIComponent(cycleId)}`;

/** Each department as a large card: its average, and where that sits beside the company's. */
export function DepartmentResultCards({
  cycleId,
  departments,
  companyBp,
}: {
  cycleId: string;
  departments: readonly ApiDepartmentSnapshot[];
  companyBp: number | null;
}) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {departments.map((one) => {
        const name = one.departmentName ?? NO_DEPARTMENT;
        const average = averageWords(one.averageBp);
        return (
          <li key={one.departmentId ?? NO_DEPARTMENT_ID} className="min-w-0">
            <Link
              href={departmentHref(one.departmentId, cycleId)}
              className="flex h-full min-h-44 flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="flex items-center gap-3">
                <DepartmentTile name={name} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-h4 font-semibold text-ink">
                    {name}
                  </span>
                  <span className="block text-body-sm text-muted">
                    {one.scored === one.people
                      ? `${String(one.people)} ${one.people === 1 ? "person" : "people"}`
                      : `${String(one.scored)} of ${String(one.people)} have a score`}
                  </span>
                </span>
              </span>
              <span className="mt-auto flex flex-col gap-3">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  {average === null ? (
                    <span className="text-body-md text-muted">
                      No scores yet
                    </span>
                  ) : (
                    <>
                      <span className="tabular text-h2 font-semibold text-ink">
                        {average}
                      </span>
                      <span className="text-body-sm text-muted">
                        {besideCompany(one.averageBp, companyBp)}
                      </span>
                    </>
                  )}
                </span>
                {one.averageBp !== null && (
                  <span
                    aria-hidden="true"
                    className="block h-1.5 w-full overflow-hidden rounded-full bg-sunken"
                  >
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${String(one.averageBp / 100)}%`,
                        background: departmentTone(name),
                      }}
                    />
                  </span>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
