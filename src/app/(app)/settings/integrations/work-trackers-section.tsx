"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Plug } from "lucide-react";
import {
  Button,
  EmptyState,
  LoadState,
  Modal,
  StatusLine,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import {
  connectFailureText,
  connectionIdOf,
  workTrackersApi,
  type ApiWorkTrackerConnection,
  type ApiWorkTrackerProvider,
} from "@/lib/api/work-trackers";
import { useOrgTimezone } from "@/lib/store/session";
import { useWorkTrackerProviders } from "@/lib/store/work-trackers";
import { formatDateTimeShort } from "@/lib/time";
import { TRACKER_STATUS } from "./tracker-status";

/**
 * Work trackers, one line each: what it is connected to, or a way to connect it.
 *
 * Connect says what will happen, then asks the API for the tool's own sign-in
 * page and sends the browser there. The tool sends it back through the API to
 * this page with `?workTracker=…`, which `returnStatus` carries in from the
 * server page.
 */
export type WorkTrackerReturn = {
  status: "connected" | "error" | null;
  reason: string | null;
  connectionId: string | null;
};

export function WorkTrackersSection({
  returnStatus,
}: {
  returnStatus: WorkTrackerReturn;
}) {
  const { providers, loading, error, reload, connected } =
    useWorkTrackerProviders();
  const router = useRouter();
  const connecting = useOpened<ApiWorkTrackerProvider>();
  const handled = useRef(false);

  /* Once, on the way back from the tool: take the flag out of the address bar,
     so a refresh does not act on it again, and go straight to the new
     connection. It reads nothing until its projects are chosen there. */
  useEffect(() => {
    if (handled.current || !returnStatus.status) return;
    handled.current = true;
    const url = new URL(window.location.href);
    for (const key of ["workTracker", "reason", "connectionId"])
      url.searchParams.delete(key);
    window.history.replaceState(null, "", url);
    /* From the address bar, so only a real id is followed. */
    const connectionId = connectionIdOf(returnStatus.connectionId);
    if (returnStatus.status === "connected" && connectionId)
      router.push(`/settings/integrations/work-trackers/${connectionId}`);
  }, [returnStatus, router]);

  /* Only what can be connected here, or already is. A tool nobody can press
     Connect on tells the reader nothing. */
  const usable = providers.filter(
    (provider) =>
      (provider.available && provider.configured) ||
      provider.connections.some((c) => c.status !== "DISCONNECTED"),
  );
  const nothingToShow =
    !loading &&
    !error &&
    usable.length === 0 &&
    returnStatus.status !== "error";
  if (!connected || nothingToShow)
    return (
      <EmptyState
        icon={<Plug aria-hidden="true" />}
        title="No work tracker can be connected yet"
        description="Jira, Asana, ClickUp, Monday.com and Trello are ready on our side. Ask us to switch one on for you."
      />
    );

  return (
    <div>
      <p className="mb-3 text-body-sm text-muted">
        Finished tickets come in as evidence. A manager confirms them before
        they count.
      </p>
      {returnStatus.status === "error" && (
        <Refusal className="mb-3">
          Not connected. {connectFailureText(returnStatus.reason)}
        </Refusal>
      )}
      <LoadState
        loading={loading}
        error={error}
        subject="the work trackers"
        onRetry={reload}
        hasData={usable.length > 0}
        skeleton="list"
      >
        <ul className="divide-y divide-line border-y border-line">
          {usable.map((provider) => (
            <Provider
              key={provider.slug}
              provider={provider}
              onConnect={() => connecting.show(provider)}
            />
          ))}
        </ul>
      </LoadState>
      {connecting.about && (
        <ConnectDialog
          key={connecting.key}
          open={connecting.open}
          provider={connecting.about}
          onClose={connecting.close}
        />
      )}
    </div>
  );
}

function Provider({
  provider,
  onConnect,
}: {
  provider: ApiWorkTrackerProvider;
  onConnect: () => void;
}) {
  const live = provider.connections.filter((c) => c.status !== "DISCONNECTED");
  if (live.length > 0)
    return live.map((connection) => (
      <Connected
        key={connection.id}
        name={provider.name}
        connection={connection}
        onReconnect={onConnect}
      />
    ));
  return (
    <li className="flex min-h-14 items-center justify-between gap-4 py-3 text-body-sm">
      <span className="font-medium text-ink">{provider.name}</span>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Connect ${provider.name}`}
        onClick={onConnect}
      >
        Connect
      </Button>
    </li>
  );
}

function Connected({
  name,
  connection,
  onReconnect,
}: {
  name: string;
  connection: ApiWorkTrackerConnection;
  onReconnect: () => void;
}) {
  const timeZone = useOrgTimezone();
  const status = TRACKER_STATUS[connection.status];
  const where = connection.site.name ?? connection.site.url;
  return (
    <li className="flex items-center gap-3 text-body-sm">
      <Link
        href={`/settings/integrations/work-trackers/${connection.id}`}
        className="flex min-w-0 flex-1 items-center gap-4 py-3 transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words text-ink">
            {where ? `${name}, ${where}` : name}
          </span>
          <span className="block text-muted">
            {connection.lastSyncedAt
              ? `Last synced ${formatDateTimeShort(connection.lastSyncedAt, timeZone)}`
              : "Not synced yet"}
          </span>
          <StatusLine tone={status.tone} className="mt-1 sm:hidden">
            {status.label}
          </StatusLine>
        </span>
        <StatusLine tone={status.tone} className="max-sm:hidden">
          {status.label}
        </StatusLine>
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-muted"
        />
      </Link>
      {connection.status === "NEEDS_REAUTH" && (
        <Button
          variant="outline"
          size="sm"
          aria-label={`Reconnect ${name}`}
          onClick={onReconnect}
        >
          Reconnect
        </Button>
      )}
    </li>
  );
}

/** What will happen, before the browser leaves for the tool's own sign-in. */
function ConnectDialog({
  provider,
  open,
  onClose,
}: {
  provider: ApiWorkTrackerProvider;
  open: boolean;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setRefused(null);
    try {
      const { url } = await workTrackersApi.connect(provider.slug);
      window.location.assign(url);
    } catch (caught) {
      setRefused(reasonOf(caught, "That did not work. Try again."));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={`Connect ${provider.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" loading={busy} onClick={() => void go()}>
            Continue to {provider.name}
          </Button>
        </>
      }
    >
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-body-sm text-body">
        <li>Sign in to {provider.name} and allow access. We can only read.</li>
        <li>You come back here and choose what we read.</li>
      </ol>
      <Refusal className="mt-4">{refused}</Refusal>
    </Modal>
  );
}
