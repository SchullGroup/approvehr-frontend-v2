"use client";

import { Button, Skeleton, Tabs } from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { LoadFailure } from "@/components/portal/load-failure";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useUrlTab } from "@/hooks/use-url-tab";
import { sourceNote } from "@/lib/demo";
import { useAttendancePolicy } from "@/lib/store/attendance";
import { CompanyHoursPanel, EditHours } from "./hours";
import { SchedulesPanel } from "./schedules";
import { SpecialDaysPanel } from "./special-days";
import { ATTENDANCE_TABS, type AttendanceTab } from "./tabs";

/**
 * Working hours: the company's week, the schedules that differ from it, and the
 * single days that differ from both.
 *
 * Weekdays are ISO here, 1 Monday through 7 Sunday, the API's numbering.
 * `useAttendancePolicy` converts to and from the demo store's own.
 *
 * Schedules and special days live on the server only, so offline the tabs are
 * not offered at all and the company hours are the page.
 */

const TAB_ITEMS = [
  { id: "hours", label: "Company hours" },
  { id: "schedules", label: "Schedules" },
  { id: "special-days", label: "Special days" },
];

const MAIN_ACTION: Record<AttendanceTab, string> = {
  hours: "Change hours",
  schedules: "Add schedule",
  "special-days": "Add a special day",
};

export function AttendancePolicyForm({
  initialTab = "hours",
}: {
  initialTab?: AttendanceTab;
} = {}) {
  const { policy, loading, error, saving, editable, source, save } =
    useAttendancePolicy();
  const [chosenTab, changeTab] = useUrlTab<AttendanceTab>(
    initialTab,
    ATTENDANCE_TABS,
  );
  const tabbed = source === "api";
  const tab = tabbed ? chosenTab : "hours";
  /* One of each, so the pop-up of a tab that was left never comes back. */
  const hours = useOpened<true>();
  const schedule = useOpened<true>();
  const specialDay = useOpened<true>();
  const main = {
    hours,
    schedules: schedule,
    "special-days": specialDay,
  }[tab];

  const ready = !loading && !error;
  const note = sourceNote(tabbed);

  /* What a day that is switched on starts from, and the week a new schedule
     starts as. */
  const companyHours = {
    start: policy.shiftStart,
    end: policy.shiftEnd,
    weekdays: policy.workingWeekdays,
  };

  return (
    <>
      <PageHeader
        title="Working hours"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        meta={
          note ? (
            <span className="text-meta text-muted">{note}</span>
          ) : undefined
        }
        action={
          ready && editable ? (
            <Button variant="accent" onClick={() => main.show(true)}>
              {MAIN_ACTION[tab]}
            </Button>
          ) : undefined
        }
        tabs={
          tabbed ? (
            <Tabs
              look="plain"
              items={TAB_ITEMS}
              value={tab}
              onChange={changeTab}
            />
          ) : undefined
        }
      />

      <PageBody>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : error ? (
          <LoadFailure subject="the working hours" error={error} />
        ) : tab === "hours" ? (
          <CompanyHoursPanel
            policy={policy}
            editable={editable}
            saving={saving}
            save={save}
          />
        ) : tab === "schedules" ? (
          <SchedulesPanel hours={companyHours} adding={schedule} />
        ) : (
          <SpecialDaysPanel hours={companyHours} adding={specialDay} />
        )}
      </PageBody>

      {hours.about && (
        <EditHours
          key={hours.key}
          open={hours.open}
          policy={policy}
          onClose={hours.close}
          save={save}
        />
      )}
    </>
  );
}
