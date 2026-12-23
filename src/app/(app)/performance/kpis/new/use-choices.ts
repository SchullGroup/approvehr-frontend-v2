"use client";

import { useMemo } from "react";
import {
  levelsOffered,
  periodsTakingObjectives,
  withoutOwnLine,
  type ObjectiveLevel,
} from "@/lib/performance/objective-wizard";
import { useCan } from "@/lib/permissions";
import { useDepartments } from "@/lib/store/departments";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useAppraisals, useKpis, type KpiScope } from "@/lib/store/performance";
import { useSession } from "@/lib/store/session";
import {
  quarterOptions,
  useLeadReach,
  useQuarterToday,
} from "../../goal-dialogs";
import { peopleILead } from "../../goal-facts";

/**
 * What this person may choose from when they write an objective: whose it can
 * be, which appraisals still take one, and what it could support. Only what the
 * API would accept from them is offered.
 */
export function useObjectiveChoices(editing: string | null = null) {
  const { employeeId } = useSession();
  const canSetCompanyWide = useCan("EDIT_RECORDS");
  const reach = useLeadReach();
  const { flat: allDepartments } = useDepartments();
  const { people } = useEmployeeDirectory({ pageSize: 200 });
  const { cycles, loading } = useAppraisals();
  const quarters = quarterOptions(useQuarterToday());

  const departments = allDepartments.filter(
    (department) =>
      !department.archived &&
      (canSetCompanyWide ||
        (employeeId !== null && department.headId === employeeId)),
  );
  const led = peopleILead(people, reach).filter(
    (person) => person.id !== employeeId,
  );
  const levels: ObjectiveLevel[] = levelsOffered({
    canSetCompanyWide,
    departments,
    hasStaffRecord: employeeId !== null,
    leadsAnybody: led.length > 0,
  });

  /* The widest reading this reader is allowed, so an objective can sit under
     anything they can see and nothing they cannot. */
  const scope: KpiScope = canSetCompanyWide
    ? "company"
    : reach.headedDepartmentIds.size > 0 || led.length > 0
      ? "team"
      : "mine";
  const visible = useKpis(scope);
  const parents = useMemo(
    () =>
      withoutOwnLine(visible.goals, editing)
        .filter(
          (goal) => goal.status !== "DONE" && goal.approval !== "REJECTED",
        )
        .sort((a, b) => a.title.localeCompare(b.title)),
    [visible.goals, editing],
  );

  return {
    employeeId,
    people,
    allDepartments,
    departments,
    led,
    levels,
    quarters,
    periods: periodsTakingObjectives(cycles),
    /* "No period" is not known until the answer is: filing an objective in none
       while a period was open would count it towards nobody's score. */
    periodsPending: loading === true && cycles.length === 0,
    parents,
    parentsLoading: visible.loading,
  };
}
