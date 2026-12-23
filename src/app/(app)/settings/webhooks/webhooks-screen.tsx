"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Power, ScrollText } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  FilterBar,
  LoadState,
  RowActions,
  SegmentedControl,
  Skeleton,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { hostOf, pathOf, type ApiWebhook } from "@/lib/api/webhooks";
import { sourceNote } from "@/lib/demo";
import { usePermissions } from "@/lib/permissions";
import { useOrgTimezone } from "@/lib/store/session";
import {
  useWebhookActions,
  useWebhookCatalogue,
  useWebhooks,
} from "@/lib/store/webhooks";
import { formatDateTimeShort } from "@/lib/time";
import { refusalText } from "../setting-rows";
import { AddWebhookModal } from "./add-webhook";
import { EndpointState, switchQuestion } from "./endpoint-state";

/**
 * Webhooks — the endpoints, and whether each one is working.
 *
 * ## Why this ships when the integrations page does not
 *
 * Every card on `/settings/integrations` says "not available yet", because
 * connecting to a bank or an accounting system means holding somebody else's
 * credential and there is no credential store. A webhook is the opposite: the
 * customer owns the endpoint and supplies the URL, and nothing here holds a
 * third party's secret. So it is the one integration that can be shipped without
 * anything pretending.
 *
 * ## The permission gate sits above the hooks
 *
 * Every route in this module needs `MANAGE_SETTINGS`, the events catalogue
 * included — a webhook decides where a copy of the payroll goes. Checking inside
 * the screen and returning early would still have run the hooks, firing three
 * requests the API is right to refuse.
 */
export function WebhooksScreen() {
  const { can, loading } = usePermissions();

  if (loading) {
    return (
      <>
        <Header />
        <PageBody>
          <Skeleton className="h-40 w-full" />
          <span className="sr-only">Loading your endpoints</span>
        </PageBody>
      </>
    );
  }

  if (!can("MANAGE_SETTINGS")) {
    return (
      <>
        <Header />
        <PageBody>
          <NoAccess
            title="Webhooks are not part of your access"
            what="Sending a copy of company data to another server"
            permission="MANAGE_SETTINGS"
          />
        </PageBody>
      </>
    );
  }

  return <Endpoints />;
}

function Header({
  action,
  note,
}: {
  action?: React.ReactNode;
  note?: string | null;
}) {
  return (
    <PageHeader
      title="Webhooks"
      breadcrumb={[{ href: "/settings", label: "Settings" }]}
      {...(note ? { subline: note } : {})}
      action={action}
    />
  );
}

function Endpoints() {
  const router = useRouter();
  const timeZone = useOrgTimezone();
  const [state, setState] = useState<"all" | "active" | "off">("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const adding = useOpened<true>();
  const switching = useOpened<ApiWebhook>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* One request per pause, not one per keystroke. */
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  /* The page belongs to the filter it was read under. Deriving it during render
     is what stops "page 3 of all endpoints" surviving into a search with two
     results — without an effect that resets it. */
  const filterKey = `${state}|${query}`;
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;

  const list = useWebhooks({ state, q: query, page });
  const { catalogue } = useWebhookCatalogue();
  const { update, editable } = useWebhookActions();

  const looking = search.trim() !== "" || state !== "all";
  const empty =
    !list.loading && !list.error && list.rows.length === 0 && !looking;
  const add = (
    <Button variant="accent" onClick={() => adding.show(true)}>
      <Plus aria-hidden="true" className="size-4" />
      Add endpoint
    </Button>
  );

  const confirmSwitch = async () => {
    if (!switching.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await update(switching.about.id, { active: !switching.about.active });
      list.reload();
      switching.close();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Header
        action={editable && !empty ? add : undefined}
        note={sourceNote(editable)}
      />

      <PageBody className="flex flex-col gap-5">
        {!empty && (
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Find a URL"
            searchLabel="Find an endpoint by URL"
            applied={[]}
            actions={
              <SegmentedControl
                label="Show"
                value={state}
                onChange={setState}
                options={[
                  { value: "all", label: "All" },
                  { value: "active", label: "On" },
                  { value: "off", label: "Off" },
                ]}
              />
            }
          />
        )}

        <LoadState
          loading={list.loading}
          error={list.error}
          subject="your endpoints"
          onRetry={list.reload}
          skeleton="table"
        >
          {list.rows.length === 0 ? (
            <EmptyState
              plain
              title={looking ? "Nothing matches that" : "No endpoints yet"}
              {...(looking
                ? {}
                : {
                    description:
                      "Give a URL on your own server and we send it signed JSON when something happens here.",
                  })}
              action={empty && editable ? add : undefined}
            />
          ) : (
            <TableWrap caption="Your endpoints, and whether each one is working">
              <THead>
                <TH>Endpoint</TH>
                <TH className="max-sm:hidden">Events</TH>
                <TH className="max-md:hidden">Last delivered</TH>
                <TH className="max-sm:hidden">Status</TH>
                <TH align="right">
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <TBody>
                {list.rows.map((webhook) => {
                  const href = `/settings/webhooks/${webhook.id}`;
                  return (
                    <TR
                      key={webhook.id}
                      interactive
                      onClick={rowClick(() => router.push(href))}
                    >
                      <TDPrimary
                        title={
                          <Link
                            href={href}
                            className="underline-offset-4 hover:underline"
                          >
                            {hostOf(webhook.url)}
                          </Link>
                        }
                        subtitle={
                          <>
                            <span className="block break-all">
                              {pathOf(webhook.url) || "/"}
                            </span>
                            <span className="mt-1 block sm:hidden">
                              <EndpointState webhook={webhook} />
                            </span>
                          </>
                        }
                      />
                      <TD className="text-muted max-sm:hidden">
                        {eventsLine(webhook.events)}
                      </TD>
                      <TD className="tabular whitespace-nowrap text-muted max-md:hidden">
                        {webhook.health.lastDeliveredAt
                          ? formatDateTimeShort(
                              webhook.health.lastDeliveredAt,
                              timeZone,
                            )
                          : "Never"}
                      </TD>
                      <TD className="whitespace-nowrap max-sm:hidden">
                        <EndpointState webhook={webhook} />
                      </TD>
                      <TD align="right">
                        <RowActions
                          label={`More actions for ${hostOf(webhook.url)}`}
                          items={[
                            {
                              label: "Open delivery log",
                              icon: <ScrollText />,
                              href,
                            },
                            {
                              label: webhook.active ? "Turn off" : "Turn on",
                              icon: <Power />,
                              available: editable,
                              onSelect: () => {
                                setRefused(null);
                                switching.show(webhook);
                              },
                            },
                          ]}
                        />
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>
          )}
        </LoadState>

        {(page > 1 || list.hasMore) && (
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPaging({ key: filterKey, page: page - 1 })}
            >
              Newer
            </Button>
            <span className="text-body-sm tabular text-muted">Page {page}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={!list.hasMore}
              onClick={() => setPaging({ key: filterKey, page: page + 1 })}
            >
              Older
            </Button>
          </div>
        )}

        {list.rows.length > 0 && (
          <p className="text-body-sm text-muted">
            One that keeps failing is switched off, and you are told in
            Notifications.
          </p>
        )}
      </PageBody>

      {adding.about && (
        <AddWebhookModal
          key={adding.key}
          open={adding.open}
          onClose={adding.close}
          catalogue={catalogue}
          onCreated={list.reload}
        />
      )}

      {switching.about && (
        <ConfirmDialog
          key={switching.key}
          open={switching.open}
          onClose={switching.close}
          tone="primary"
          loading={busy}
          {...(refused ? { notice: refused } : {})}
          {...switchQuestion(
            hostOf(switching.about.url),
            !switching.about.active,
          )}
          onConfirm={() => void confirmSwitch()}
        />
      )}
    </>
  );
}

/** "payroll.approved" or "payroll.approved and 3 more". */
function eventsLine(events: readonly string[]): string {
  const [first, ...rest] = events;
  if (first === undefined) return "None";
  return rest.length === 0 ? first : `${first} and ${String(rest.length)} more`;
}
