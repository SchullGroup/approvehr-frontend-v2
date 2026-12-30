"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { LinkTabs, Skeleton } from "@/components/ui";
export { SaveBar } from "@/components/hiring/save-bar";
import { NoAccess } from "@/components/portal/require-permission";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { usePermissions } from "@/lib/permissions";
import { HIRING_SETTINGS_HOME } from "./home";

/**
 * Every hiring setting, a tab each at its own address, so a link to one keeps
 * working. The careers page keeps its own address because the advert, the emails
 * and the invitations all link to it.
 */
export const HIRING_SETTINGS_TABS = [
  { href: HIRING_SETTINGS_HOME, label: "Careers page" },
  { href: "/hiring/settings/pipelines", label: "Hiring stages" },
  { href: "/hiring/settings/rejection-reasons", label: "Rejection reasons" },
  { href: "/hiring/settings/tags", label: "Tags" },
  { href: "/hiring/settings/accepted-offers", label: "Accepted offers" },
  { href: "/hiring/settings/emails", label: "Emails" },
  { href: "/hiring/settings/interviews", label: "Interview reminders" },
  { href: "/hiring/settings/retention", label: "Data retention" },
] as const;

/**
 * The frame every hiring setting sits in: the same heading, the same tabs and
 * the one gate. They decide what strangers are told in the company's name, so
 * all of them are kept to whoever manages hiring.
 */
export function HiringSettingsShell({ children }: { children: ReactNode }) {
  const { can, loading } = usePermissions();
  const pathname = usePathname();
  const allowed = can("MANAGE_HIRING");
  return (
    <LedgerPage>
      <PageHeader
        title="Settings"
        tabs={
          !loading &&
          allowed && (
            <LinkTabs
              look="plain"
              label="Hiring settings"
              items={[...HIRING_SETTINGS_TABS]}
              activeHref={pathname}
            />
          )
        }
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
