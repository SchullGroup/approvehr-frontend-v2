"use client";

import type { ReactNode } from "react";
import { LinkTabs, Skeleton } from "@/components/ui";
import { NoAccess } from "@/components/portal/require-permission";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { usePermissions } from "@/lib/permissions";

/**
 * Offers and the people they were accepted by: one page at two addresses.
 *
 * The people hired are for whoever manages hiring only: that half holds contact details
 * and is where employee records are made. Somebody who may only approve hiring sees the
 * offers, with nothing to switch to.
 */
export function OffersFrame({
  open,
  children,
}: {
  open: "offers" | "hired";
  children: ReactNode;
}) {
  const { can, loading } = usePermissions();
  const manages = can("MANAGE_HIRING");
  const allowed = open === "hired" ? manages : manages || can("APPROVE_HIRING");

  return (
    <LedgerPage>
      <PageHeader title="Offers" />
      <PageBody>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : !allowed ? (
          <NoAccess
            title={
              open === "hired"
                ? "You cannot see who has been hired"
                : "You cannot see offers"
            }
            what={open === "hired" ? "This page" : "Seeing offers"}
            permission={
              open === "hired"
                ? "MANAGE_HIRING"
                : ["MANAGE_HIRING", "APPROVE_HIRING"]
            }
          />
        ) : (
          <div className="flex flex-col gap-5">
            {manages && (
              <LinkTabs
                look="plain"
                label="Offers and the people hired"
                activeHref={
                  open === "hired" ? "/hiring/hired" : "/hiring/offers"
                }
                items={[
                  { href: "/hiring/offers", label: "Offers" },
                  { href: "/hiring/hired", label: "Hired" },
                ]}
              />
            )}
            {children}
          </div>
        )}
      </PageBody>
    </LedgerPage>
  );
}
