"use client";

import { useEffect, useState } from "react";
import { Button, LoadState, Skeleton, StatusLine, Tabs } from "@/components/ui";
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import { useUrlTab } from "@/hooks/use-url-tab";
import { ApiError } from "@/lib/api/client";
import { company } from "@/lib/api/endpoints";
import { usePermissions } from "@/lib/permissions";
import { useCompanySettings, type Integration } from "@/lib/store/company";
import { useSession } from "@/lib/store/session";
import {
  WorkTrackersSection,
  type WorkTrackerReturn,
} from "./work-trackers-section";
import { INTEGRATION_TABS, type IntegrationTab } from "./tabs";

const TAB_LABEL: Record<IntegrationTab, string> = {
  trackers: "Work trackers",
  upcoming: "Not ready yet",
};

const HEADING = {
  title: "Integrations",
  breadcrumb: [{ href: "/settings", label: "Settings" }],
};

const CATEGORY_ORDER: Integration["category"][] = [
  "Banking",
  "Accounting",
  "Attendance",
  "Identity",
  "Communication",
];

/** Still in the API's list of things to ask for, and working since: clock-in
 *  devices are added in Attendance settings. */
const BUILT: ReadonlySet<string> = new Set(["biometric"]);

/**
 * What can be connected, and whether it is.
 *
 * Work trackers connect for real. The rest are not built, so nothing here has a
 * switch that says "Connected" and does nothing: each can be asked for, and the
 * asking is a true thing that happened, which is how we choose the next one.
 */
export function IntegrationsList({
  workTrackerReturn,
  initialTab = "trackers",
}: {
  workTrackerReturn: WorkTrackerReturn;
  initialTab?: IntegrationTab;
}) {
  const [tab, changeTab] = useUrlTab(initialTab, INTEGRATION_TABS);
  const { can, loading } = usePermissions();
  const allowed = !loading && can("MANAGE_SETTINGS");
  return (
    <>
      <PageHeader
        {...HEADING}
        tabs={
          allowed && (
            <Tabs
              look="plain"
              items={INTEGRATION_TABS.map((id) => ({
                id,
                label: TAB_LABEL[id],
              }))}
              value={tab}
              onChange={changeTab}
            />
          )
        }
      />
      <PageBody>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : allowed ? (
          tab === "trackers" ? (
            <WorkTrackersSection returnStatus={workTrackerReturn} />
          ) : (
            <NotReady />
          )
        ) : (
          <NoAccess
            title="You cannot manage integrations"
            what="Connecting another tool"
            permission="MANAGE_SETTINGS"
          />
        )}
      </PageBody>
    </>
  );
}

type Row = Pick<Integration, "id" | "name" | "category" | "detail" | "status">;

/** The ones we have not built. `GET`/`POST /company/integrations` when connected. */
function NotReady() {
  const { isConnected } = useSession();
  const { settings, setIntegrationStatus } = useCompanySettings();
  const [fetched, setFetched] = useState<{
    rows: Row[];
    error: ApiError | null;
  } | null>(null);
  const [tick, setTick] = useState(0);
  const [refused, setRefused] = useState<string | null>(null);

  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    void (async () => {
      try {
        const rows = await company.integrations();
        if (!cancelled)
          setFetched({
            rows: rows.map((row) => ({
              id: row.provider,
              name: row.name,
              category: row.category as Integration["category"],
              detail: row.detail,
              status: row.status,
            })),
            error: null,
          });
      } catch (error) {
        if (!cancelled)
          setFetched({
            rows: [],
            error:
              error instanceof ApiError
                ? error
                : new ApiError(0, "unknown", "Something went wrong."),
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isConnected, tick]);

  const all: Row[] = isConnected
    ? (fetched?.rows ?? [])
    : settings.integrations;
  const rows = CATEGORY_ORDER.flatMap((category) =>
    all.filter((row) => row.category === category && !BUILT.has(row.id)),
  );

  async function ask(row: Row, status: "unavailable" | "requested") {
    setRefused(null);
    if (!isConnected) {
      setIntegrationStatus(row.id, status);
      return;
    }
    const show = (next: Row["status"]) =>
      setFetched(
        (was) =>
          was && {
            ...was,
            rows: was.rows.map((r) =>
              r.id === row.id ? { ...r, status: next } : r,
            ),
          },
      );
    show(status);
    try {
      await company.setIntegration(row.id, status === "requested");
    } catch (caught) {
      show(row.status);
      setRefused(reasonOf(caught));
    }
  }

  return (
    <div>
      <p className="mb-3 text-body-sm text-muted">
        Ask for the ones you want. It decides which we build next.
      </p>
      <LoadState
        loading={isConnected && fetched === null}
        error={isConnected ? (fetched?.error ?? null) : null}
        subject="the other integrations"
        onRetry={() => {
          setFetched(null);
          setTick((was) => was + 1);
        }}
        hasData={rows.length > 0}
        skeleton="list"
      >
        <ul className="divide-y divide-line border-y border-line">
          {rows.map((row) => {
            const asked = row.status === "requested";
            return (
              <li
                key={row.id}
                className="flex items-center justify-between gap-4 py-3 text-body-sm"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{row.name}</span>
                  <span className="block text-muted">{row.detail}</span>
                  {asked && (
                    <StatusLine tone="waiting" className="mt-1">
                      Asked for
                    </StatusLine>
                  )}
                </span>
                <Button
                  variant={asked ? "ghost" : "outline"}
                  size="sm"
                  className="shrink-0"
                  aria-label={
                    asked
                      ? `Withdraw your request for ${row.name}`
                      : `Ask for ${row.name}`
                  }
                  onClick={() =>
                    void ask(row, asked ? "unavailable" : "requested")
                  }
                >
                  {asked ? "Withdraw" : "Ask for it"}
                </Button>
              </li>
            );
          })}
        </ul>
      </LoadState>
      <Refusal className="mt-3">{refused}</Refusal>
    </div>
  );
}
