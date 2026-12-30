"use client";

import { ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { BackHome } from "@/components/portal/require-permission";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { useCan } from "@/lib/permissions";
import { SchedulesTable } from "./schedules-table";

/**
 * Statutory filings: what an approved payroll owes each body, and by when.
 *
 * The page is the list. It lists only what a payroll really took: the API writes
 * the schedules from the approved payslips, so a company that does not deduct
 * PAYE has no PAYE row to file against.
 *
 * Every figure here is money the company owes, so it asks for `VIEW_SALARIES`,
 * as the API does. The demo has no API to refuse anybody.
 */
export function StatutoryScreen() {
  const canView = useCan("VIEW_SALARIES");
  return (
    <LedgerPage>
      <PageHeader
        breadcrumb={[
          { href: "/payroll", label: "Monthly payroll" },
          { href: "/payroll/statutory", label: "Statutory filings" },
        ]}
        title="Statutory filings"
      />
      <PageBody>
        {canView ? (
          <SchedulesTable />
        ) : (
          <EmptyState
            plain
            icon={<ShieldAlert aria-hidden="true" />}
            title="You cannot view statutory filings"
            description="Ask for the “View salaries” permission."
            action={<BackHome />}
          />
        )}
      </PageBody>
    </LedgerPage>
  );
}
