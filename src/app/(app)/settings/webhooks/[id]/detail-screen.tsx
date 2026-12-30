"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ListChecks, Power, RefreshCw, Send, Trash2 } from "lucide-react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  Fact,
  Facts,
  Modal,
  RowActions,
  Skeleton,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { failureMessage } from "@/components/portal/load-failure";
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  hostOf,
  retryWindowLabel,
  type ApiWebhookDetail,
} from "@/lib/api/webhooks";
import { fullStamp } from "@/lib/audit/language";
import { usePermissions } from "@/lib/permissions";
import { useOrgTimezone } from "@/lib/store/session";
import {
  useDeliveryLog,
  useWebhook,
  useWebhookActions,
  useWebhookCatalogue,
  type CatalogueView,
} from "@/lib/store/webhooks";
import { DialogActions, refusalText } from "../../setting-rows";
import { EventPicker } from "../add-webhook";
import { CodeBlock, CopyButton } from "../code";
import { EndpointState, gaveUp, switchQuestion } from "../endpoint-state";
import { SignatureDoc } from "../signature-doc";
import { DeliveryLog, type LogFilters } from "./log";
import { TestDrawer } from "./test-panel";

const TRAIL = [
  { href: "/settings", label: "Settings" },
  { href: "/settings/webhooks", label: "Webhooks" },
];

/**
 * One endpoint: send a test, read the log, fix it, document it.
 *
 * ## The order on the page is the order somebody needs it
 *
 * Testing it is the main button, because the question that brings anybody here is
 * "why is my server not hearing anything". Then what it is, then every attempt with
 * its error, then how to verify a signature. A person setting up a receiver reads it
 * top to bottom; a person debugging one stops at the log.
 *
 * ## Nothing on this page claims a delivery happened
 *
 * Every state comes from the API's own count or from the response to a request
 * made in front of you. There is no optimistic "sent" — a test that has not come
 * back yet shows a spinner on the button and nothing else.
 */
export function WebhookDetailScreen({ id }: { id: string }) {
  const { can, loading } = usePermissions();

  if (loading) return <Loading />;

  if (!can("MANAGE_SETTINGS")) {
    return (
      <>
        <PageHeader title="Endpoint" breadcrumb={TRAIL} />
        <PageBody>
          <NoAccess
            title="Webhooks are not part of your access"
            what="Reading what was sent to another server"
            permission="MANAGE_SETTINGS"
          />
        </PageBody>
      </>
    );
  }

  return <Endpoint id={id} />;
}

function Loading() {
  return (
    <>
      <PageHeader title="Endpoint" breadcrumb={TRAIL} />
      <PageBody>
        <Skeleton className="h-64 w-full" />
        <span className="sr-only">Loading this endpoint</span>
      </PageBody>
    </>
  );
}

type Asking = "switch" | "rotate" | "delete";

function Endpoint({ id }: { id: string }) {
  const router = useRouter();
  const timeZone = useOrgTimezone();

  const webhook = useWebhook(id);
  const { catalogue } = useWebhookCatalogue();
  const { update, remove, retryDelivery, rotateSecret, editable } =
    useWebhookActions();

  const [filters, setFilters] = useState<LogFilters>({
    status: "all",
    event: "",
    page: 1,
  });
  const log = useDeliveryLog(id, filters);

  const [showSecret, setShowSecret] = useState(false);
  const testing = useOpened<true>();
  const choosing = useOpened<string[]>();
  const asking = useOpened<Asking>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const detail = webhook.detail;

  if (webhook.loading) return <Loading />;

  if (!detail) {
    return (
      <>
        <PageHeader title="Endpoint" breadcrumb={TRAIL} />
        <PageBody>
          <EmptyState
            plain
            title="This endpoint is not here"
            description={
              webhook.error
                ? failureMessage(webhook.error, "this endpoint")
                : "It may have been deleted, or the link may belong to another company."
            }
            action={
              <ButtonLink href="/settings/webhooks" variant="accent">
                Back to webhooks
              </ButtonLink>
            }
          />
        </PageBody>
      </>
    );
  }

  const ask = (what: Asking) => {
    setRefused(null);
    asking.show(what);
  };

  const confirm = async () => {
    setBusy(true);
    setRefused(null);
    try {
      if (asking.about === "delete") {
        await remove(id);
        router.push("/settings/webhooks");
        return;
      }
      if (asking.about === "rotate") {
        await rotateSecret(id);
        setShowSecret(true);
      } else {
        await update(id, { active: !detail.active });
      }
      webhook.reload();
      asking.close();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  const host = hostOf(detail.url);
  const { health } = detail;

  return (
    <>
      <PageHeader
        title={host}
        breadcrumb={TRAIL}
        subline={
          <>
            <EndpointState webhook={detail} />
            <span>
              {health.delivered} delivered, {health.failed} given up on
            </span>
          </>
        }
        action={
          editable ? (
            <div className="flex items-center gap-2">
              <Button variant="accent" onClick={() => testing.show(true)}>
                <Send aria-hidden="true" className="size-4" />
                Send a test event
              </Button>
              <RowActions
                label="More on this endpoint"
                items={[
                  {
                    label: "Change events",
                    icon: <ListChecks />,
                    onSelect: () => choosing.show(detail.events),
                  },
                  {
                    label: "Replace secret",
                    icon: <RefreshCw />,
                    onSelect: () => ask("rotate"),
                  },
                  {
                    label: detail.active ? "Turn off" : "Turn on",
                    icon: <Power />,
                    onSelect: () => ask("switch"),
                  },
                  "separator",
                  {
                    label: "Delete",
                    icon: <Trash2 />,
                    tone: "danger",
                    onSelect: () => ask("delete"),
                  },
                ]}
              />
            </div>
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-10">
        {gaveUp(detail) && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-ink">
            {detail.disabledReason}
            {editable && (
              <Button variant="outline" size="sm" onClick={() => ask("switch")}>
                Turn it back on
              </Button>
            )}
          </p>
        )}

        <div className="max-w-3xl">
          <Facts>
            <Fact label="URL">
              <span className="break-all">{detail.url}</span>
            </Fact>
            <Fact label="Events">
              <span className="font-mono text-meta break-words">
                {detail.events.join(", ")}
              </span>
            </Fact>
            {detail.notRaisedYet.length > 0 && (
              <Fact label="Not sent by anything yet">
                <span className="font-mono text-meta break-words">
                  {detail.notRaisedYet.join(", ")}
                </span>
              </Fact>
            )}
            <Fact label="Last delivered">
              {health.lastDeliveredAt
                ? fullStamp(health.lastDeliveredAt, timeZone)
                : "Never"}
            </Fact>
            <Fact label="Retries">{retriesLine(detail, catalogue)}</Fact>
            <Fact label="Added">{fullStamp(detail.createdAt, timeZone)}</Fact>
            <Fact label="Signing secret">
              <span className="flex flex-wrap items-center justify-end gap-2">
                <span className="font-mono text-body-sm break-all">
                  {detail.secretHint}
                </span>
                {detail.secret && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-expanded={showSecret}
                    onClick={() => setShowSecret((was) => !was)}
                  >
                    {showSecret ? "Hide" : "Show secret"}
                  </Button>
                )}
              </span>
            </Fact>
          </Facts>
          {detail.secret && showSecret && (
            <div className="mt-3 flex flex-col gap-2">
              <CodeBlock className="whitespace-pre-wrap break-all">
                {detail.secret}
              </CodeBlock>
              <CopyButton value={detail.secret} label="Copy secret" />
            </div>
          )}
        </div>

        <DeliveryLog
          log={log}
          filters={filters}
          onFilters={setFilters}
          events={detail.events}
          editable={editable}
          retriesRunning={detail.delivery.retriesRunning}
          onRetry={async (deliveryId) => {
            await retryDelivery(deliveryId);
            log.reload();
            webhook.reload();
          }}
          timeZone={timeZone}
        />

        {catalogue && <SignatureDoc catalogue={catalogue} />}
      </PageBody>

      {testing.about && (
        <TestDrawer
          key={testing.key}
          open={testing.open}
          onClose={testing.close}
          webhookId={id}
          catalogue={catalogue}
          events={detail.events}
          onSent={() => {
            log.reload();
            webhook.reload();
          }}
        />
      )}

      {choosing.about && (
        <ChangeEvents
          key={choosing.key}
          open={choosing.open}
          current={choosing.about}
          catalogue={catalogue}
          onClose={choosing.close}
          onSave={async (events) => {
            await update(id, { events });
            webhook.reload();
          }}
        />
      )}

      {asking.about && (
        <ConfirmDialog
          key={asking.key}
          open={asking.open}
          onClose={asking.close}
          onConfirm={() => void confirm()}
          loading={busy}
          {...(refused ? { notice: refused } : {})}
          {...(asking.about === "switch"
            ? {
                tone: "primary" as const,
                ...switchQuestion(host, !detail.active),
              }
            : asking.about === "rotate"
              ? {
                  tone: "danger" as const,
                  title: "Replace the signing secret?",
                  confirmLabel: "Replace it",
                  body:
                    health.pending > 0
                      ? `The old one stops working immediately, so update your server first. ${String(health.pending)} deliveries are already queued with the old one and your server will reject them.`
                      : "The old one stops working immediately. Any server still checking against it will reject what we send.",
                }
              : {
                  tone: "danger" as const,
                  title: `Delete ${host}?`,
                  confirmLabel: "Delete it",
                  body: "The address, its signing secret and its delivery log are gone for good, and nothing more is sent to it.",
                })}
        />
      )}
    </>
  );
}

/** Whether we try again on our own, and for how long. */
function retriesLine(
  detail: ApiWebhookDetail,
  catalogue: CatalogueView | null,
): string {
  if (!detail.delivery.retriesRunning) return "Only when you press Retry now";
  return catalogue
    ? `Automatic, ${String(catalogue.retries.attempts)} attempts over ${retryWindowLabel(catalogue.retries.backoffMinutes)}`
    : "Automatic";
}

function ChangeEvents({
  open,
  current,
  catalogue,
  onClose,
  onSave,
}: {
  open: boolean;
  current: string[];
  catalogue: CatalogueView | null;
  onClose: () => void;
  /** Throws what the API said. */
  onSave: (events: string[]) => Promise<unknown>;
}) {
  const [chosen, setChosen] = useState(current);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const save = async () => {
    setTried(true);
    if (chosen.length === 0) return;
    setBusy(true);
    setRefused(null);
    try {
      await onSave(chosen);
      onClose();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change events"
      size="lg"
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          label="Save events"
          onCancel={onClose}
          onSave={() => void save()}
        />
      }
    >
      <EventPicker
        catalogue={catalogue}
        chosen={chosen}
        error={
          tried && chosen.length === 0 ? "Choose at least one." : undefined
        }
        onToggle={(name) =>
          setChosen((was) =>
            was.includes(name)
              ? was.filter((item) => item !== name)
              : [...was, name],
          )
        }
      />
    </Modal>
  );
}
