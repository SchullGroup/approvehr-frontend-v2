"use client";

import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui";
export { SaveBar } from "@/components/hiring/save-bar";
import { NoAccess } from "@/components/portal/require-permission";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { usePermissions } from "@/lib/permissions";

/**
 * The frame every hiring setting sits in, and the one gate.
 *
 * `/hiring/settings` lists the settings with what each is set to, and each opens at its
 * own address, so a link to one keeps working. They decide what strangers are told in the
 * company's name, so all of them are kept to whoever manages hiring.
 */
export function HiringSettingsShell({
  title,
  children,
}: {
  /** Left out on the list itself. */
  title?: string;
  children: ReactNode;
}) {
  const { can, loading } = usePermissions();
  const allowed = can("MANAGE_HIRING");
  return (
    <LedgerPage>
      <PageHeader
        title={title ?? "Settings"}
        {...(title
          ? { breadcrumb: [{ href: "/hiring/settings", label: "Settings" }] }
          : {})}
      />
      <PageBody>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : allowed ? (
          <div className="flex max-w-3xl flex-col gap-8">{children}</div>
        ) : (
          <NoAccess
            title="You cannot change these"
            what="Changing hiring settings"
            permission="MANAGE_HIRING"
          />
        )}
      </PageBody>
    </LedgerPage>
  );
}
