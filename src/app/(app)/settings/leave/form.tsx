"use client";

import { useState } from "react";
import { Button, Skeleton, Tabs } from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { usePermissions } from "@/lib/permissions";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { TODAY } from "@/lib/today";
import { todayIn } from "@/lib/time";
import { PageMenu } from "../../people/attendance/page-menu";
import { HolidaysPanel } from "./holidays-panel";
import { LeaveApproval } from "./leave-approval";
import { LeaveTypes } from "./leave-types";
import { isLeaveTab, type LeaveTab } from "./tabs";

const HEADING = {
  title: "Leave policies",
  breadcrumb: [{ href: "/settings", label: "Settings" }],
};

/**
 * Leave policies: the types, who approves, and the public holidays.
 *
 * The permission is asked above every hook that fetches, so somebody without it
 * is told so and nothing is requested on their behalf.
 */
export function LeavePolicyForm({
  initialTab = "types",
}: {
  initialTab?: LeaveTab;
}) {
  const { can, loading } = usePermissions();
  if (!loading && can("MANAGE_SETTINGS"))
    return <Policy initialTab={initialTab} />;
  return (
    <>
      <PageHeader {...HEADING} />
      <PageBody>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <NoAccess
            title="You cannot change leave policies"
            what="Changing leave policies"
            permission="MANAGE_SETTINGS"
          />
        )}
      </PageBody>
    </>
  );
}

function Policy({ initialTab }: { initialTab: LeaveTab }) {
  const [tab, setTab] = useState<LeaveTab>(initialTab);
  const { isConnected } = useSession();
  const timeZone = useOrgTimezone();
  const addingType = useOpened<true>();
  const addingHoliday = useOpened<true>();
  /* Demo mode runs on `TODAY`: the real clock would open the calendar on a year
     the seed has nothing in. */
  const [year, setYear] = useState(() =>
    Number((isConnected ? todayIn(timeZone) : TODAY).slice(0, 4)),
  );

  const changeTab = (next: string) => {
    if (!isLeaveTab(next)) return;
    setTab(next);
    /* Shareable without a navigation. */
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  };

  return (
    <>
      <PageHeader
        {...HEADING}
        action={
          <>
            {/* A new type is the company's own record, so it needs a live
                company to be kept on. */}
            {tab === "types" && isConnected && (
              <Button variant="accent" onClick={() => addingType.show(true)}>
                Add leave type
              </Button>
            )}
            {tab === "holidays" && (
              <Button variant="accent" onClick={() => addingHoliday.show(true)}>
                Add a holiday
              </Button>
            )}
            <PageMenu
              label="More for leave policies"
              items={[
                {
                  label: "Import holidays from Excel",
                  href: `/settings/leave/holidays/import?year=${String(year)}`,
                  available: tab === "holidays",
                },
                { label: "See everybody's balances", href: "/people/leave" },
              ]}
            />
          </>
        }
        tabs={
          <Tabs
            look="plain"
            items={[
              { id: "types", label: "Leave types" },
              { id: "approval", label: "Approval" },
              { id: "holidays", label: "Public holidays" },
            ]}
            value={tab}
            onChange={changeTab}
          />
        }
      />
      <PageBody>
        {tab === "types" && <LeaveTypes adding={addingType} />}
        {tab === "approval" && <LeaveApproval />}
        {tab === "holidays" && (
          <HolidaysPanel year={year} onYear={setYear} adding={addingHoliday} />
        )}
      </PageBody>
    </>
  );
}
