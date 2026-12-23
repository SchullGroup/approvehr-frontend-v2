"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ButtonLink,
  Checkbox,
  ConfirmDialog,
  LoadState,
  Skeleton,
  StatusLine,
  Tabs,
  useToast,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import {
  PROVIDER_NAME,
  workTrackersApi,
  type ApiWorkTrackerConnectionDetail,
} from "@/lib/api/work-trackers";
import { usePermissions } from "@/lib/permissions";
import { useOrgTimezone } from "@/lib/store/session";
import { useWorkTrackerConnection } from "@/lib/store/work-trackers";
import { formatDateTimeShort } from "@/lib/time";
import { PageMenu } from "../../../../people/attendance/page-menu";
import { TRACKER_STATUS } from "../../tracker-status";
import { HistoryPanel } from "./history-panel";
import { PeoplePanel } from "./people-panel";
import { ProjectsPanel } from "./projects-panel";
import { RulesPanel } from "./rules-panel";
import { TERMS } from "./terms";

type Tab = "projects" | "people" | "rules" | "history";

const TRAIL = [
  { href: "/settings", label: "Settings" },
  { href: "/settings/integrations", label: "Integrations" },
];

/**
 * One work-tracker connection: what it reads, who is who, which work counts
 * towards which objective, and how its syncs went.
 *
 * The tabs are in the order it is set up. A connection with no project chosen
 * reads nothing, a ticket whose assignee is not matched is not stored, and a
 * stored ticket with no rule stays evidence and never reaches the weekly log.
 */
export function ConnectionScreen({ id }: { id: string }) {
  const { can, loading: permissionsLoading } = usePermissions();
  const state = useWorkTrackerConnection(id);
  const { connection } = state;

  if (!permissionsLoading && !state.loading && can("MANAGE_SETTINGS")) {
    if (connection) return <Connection connection={connection} state={state} />;
    return (
      <>
        <PageHeader title="Work tracker" breadcrumb={TRAIL} />
        <PageBody>
          <LoadState
            loading={false}
            error={state.error}
            subject="this connection"
            onRetry={state.reload}
          >
            {null}
          </LoadState>
        </PageBody>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Work tracker" breadcrumb={TRAIL} />
      <PageBody>
        {permissionsLoading || state.loading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <NoAccess
            title="You cannot manage integrations"
            what="Changing a connected tool"
            permission="MANAGE_SETTINGS"
          />
        )}
      </PageBody>
    </>
  );
}

function Connection({
  connection,
  state,
}: {
  connection: ApiWorkTrackerConnectionDetail;
  state: ReturnType<typeof useWorkTrackerConnection>;
}) {
  const toast = useToast();
  const timeZone = useOrgTimezone();
  const [tab, setTab] = useState<Tab>("projects");
  const disconnecting = useOpened<true>();
  const [syncing, setSyncing] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const tool = PROVIDER_NAME[connection.provider];
  const terms = TERMS[connection.provider];
  const status = TRACKER_STATUS[connection.status];
  const { site } = connection;
  const chosen = connection.selectedProjects.length > 0;
  /* A count belongs on a tab only once its list has answered: a failed or
     pending read is not a count of zero. */
  const unmatched = state.identities.items?.filter(
    (i) => !i.employeeId && !i.ignored,
  ).length;

  async function sync() {
    setSyncing(true);
    setRefused(null);
    try {
      const result = await workTrackersApi.syncNow(connection.id);
      toast.push({
        tone: "info",
        title: result.error ? "It stopped early" : "Sync finished",
        detail:
          result.error ??
          `${String(result.stored)} tickets stored, ${String(result.linked)} added as evidence` +
            (result.skippedUnmatched
              ? `, ${String(result.skippedUnmatched)} skipped for people not matched.`
              : "."),
      });
      state.reload();
    } catch (caught) {
      setRefused(reasonOf(caught, "That did not work. Try again."));
    } finally {
      setSyncing(false);
    }
  }

  return (
    <>
      <PageHeader
        title={site.name ? `${tool}, ${site.name}` : tool}
        breadcrumb={TRAIL}
        subline={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <StatusLine tone={status.tone}>{status.label}</StatusLine>
            <span>
              {connection.lastSyncedAt
                ? `Last synced ${formatDateTimeShort(connection.lastSyncedAt, timeZone)}`
                : "Syncs once a day"}
            </span>
            {site.url && (
              <a
                href={site.url}
                target="_blank"
                rel="noreferrer"
                className="text-accent-text underline underline-offset-2"
              >
                {site.url.replace(/^https?:\/\//, "")}
              </a>
            )}
          </span>
        }
        action={
          <>
            {connection.status === "ACTIVE" && chosen && (
              <Button
                variant="accent"
                loading={syncing}
                onClick={() => void sync()}
              >
                Sync now
              </Button>
            )}
            <PageMenu
              label={`More for ${tool}`}
              items={[
                {
                  label: "Disconnect",
                  tone: "danger",
                  onSelect: () => disconnecting.show(true),
                },
              ]}
            />
          </>
        }
        tabs={
          <Tabs
            look="plain"
            items={[
              {
                id: "projects",
                label: terms.units,
                ...(chosen
                  ? { count: connection.selectedProjects.length }
                  : {}),
              },
              {
                id: "people",
                label: "People",
                ...(unmatched ? { count: unmatched } : {}),
              },
              {
                id: "rules",
                label: "Objectives",
                ...(state.rules.items?.length
                  ? { count: state.rules.items.length }
                  : {}),
              },
              { id: "history", label: "Sync history" },
            ]}
            value={tab}
            onChange={(next) => setTab(next as Tab)}
          />
        }
      />
      <PageBody className="flex flex-col gap-6">
        <Refusal>{refused}</Refusal>
        <NextThing
          connection={connection}
          onChoose={tab === "projects" ? undefined : () => setTab("projects")}
        />
        {tab === "projects" && (
          <ProjectsPanel
            key={connection.selectedProjects.join(",")}
            connection={connection}
            onSaved={state.reload}
          />
        )}
        {tab === "people" && (
          <PeoplePanel
            connectionId={connection.id}
            terms={terms}
            identities={state.identities}
            onChanged={state.reloadIdentities}
          />
        )}
        {tab === "rules" && (
          <RulesPanel
            connection={connection}
            rules={state.rules}
            onChanged={state.reloadRules}
          />
        )}
        {tab === "history" && <HistoryPanel runs={state.runs} />}
      </PageBody>

      {disconnecting.about && (
        <Disconnect
          key={disconnecting.key}
          open={disconnecting.open}
          connection={connection}
          onClose={disconnecting.close}
        />
      )}
    </>
  );
}

/** The one thing in the way, and the button that settles it. */
function NextThing({
  connection,
  onChoose,
}: {
  connection: ApiWorkTrackerConnectionDetail;
  /** Absent when the list to choose from is already on screen. */
  onChoose: (() => void) | undefined;
}) {
  const { unit, units } = TERMS[connection.provider];
  const said =
    connection.status === "NEEDS_REAUTH"
      ? {
          text: "It stopped accepting our access, so nothing is read. Everything you set up here is kept.",
          fix: (
            <ButtonLink
              href="/settings/integrations"
              variant="outline"
              size="sm"
            >
              Reconnect it
            </ButtonLink>
          ),
        }
      : connection.status !== "ACTIVE"
        ? null
        : connection.selectedProjects.length === 0
          ? {
              text: `Nothing is read until you choose at least one ${unit}.`,
              fix: onChoose && (
                <Button variant="outline" size="sm" onClick={onChoose}>
                  Choose {units.toLowerCase()}
                </Button>
              ),
            }
          : connection.lastSyncError
            ? {
                text: `The last sync stopped early. ${connection.lastSyncError}`,
                fix: null,
              }
            : null;
  if (!said) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="min-w-0 text-body-sm text-body">{said.text}</p>
      {said.fix}
    </div>
  );
}

function Disconnect({
  connection,
  open,
  onClose,
}: {
  connection: ApiWorkTrackerConnectionDetail;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [purge, setPurge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setRefused(null);
    try {
      await workTrackersApi.disconnect(connection.id, purge);
      router.push("/settings/integrations");
    } catch (caught) {
      setRefused(reasonOf(caught, "That did not work. Try again."));
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title={`Disconnect ${PROVIDER_NAME[connection.provider]}?`}
      confirmLabel="Disconnect"
      loading={busy}
      notice={refused}
      body={
        <div className="flex flex-col gap-4">
          <p>
            Nothing more is read, and the stored access is deleted. Records a
            manager has already confirmed stay on people&rsquo;s records.
          </p>
          <Checkbox
            label="Also delete the imported tickets"
            description="Removes every ticket and matched person this connection brought in, and any record from it nobody has confirmed yet."
            checked={purge}
            onChange={(e) => setPurge(e.target.checked)}
          />
        </div>
      }
      onConfirm={() => void go()}
    />
  );
}
