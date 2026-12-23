"use client";

import { Fragment, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  Button,
  EmptyState,
  Fact,
  Facts,
  Field,
  FilterBar,
  LoadState,
  SegmentedControl,
  Select,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import type { ApiDelivery } from "@/lib/api/webhooks";
import { fullStamp } from "@/lib/audit/language";
import { cn } from "@/lib/cn";
import type { useDeliveryLog } from "@/lib/store/webhooks";
import { refusalText } from "../../setting-rows";
import { PayloadBlock } from "../code";

/**
 * The delivery log — every attempt, with the reason it failed in words.
 *
 * ## This is the reason the module is worth shipping
 *
 * "Failed" is not a debuggable answer. `503`, "No answer within 10 seconds",
 * "That host name does not resolve", "The endpoint's HTTPS certificate has
 * expired" are, and the API takes the trouble to produce them, so this screen
 * prints them verbatim rather than reducing them to a red dot.
 *
 * ## Three states, and the difference matters
 *
 * `pending` is still inside its retry schedule and may well arrive. `failed` is
 * given up on: every attempt used, nothing landed. `delivered` landed. Collapsing
 * the first two into "failed" is how somebody ends up re-sending a payroll event
 * that was about to succeed on its own.
 *
 * ## Retry is per delivery, and always available
 *
 * One attempt, now, ignoring the schedule, and it works on a switched-off
 * endpoint — it is the button somebody presses immediately after fixing their
 * server. Nothing about it starts a fresh schedule.
 */

export type LogFilters = {
  status: "all" | "delivered" | "failed" | "pending";
  event: string;
  page: number;
};

export function DeliveryLog({
  log,
  filters,
  onFilters,
  events,
  editable,
  retriesRunning,
  onRetry,
  timeZone,
}: {
  log: ReturnType<typeof useDeliveryLog>;
  filters: LogFilters;
  onFilters: (next: LogFilters) => void;
  /** The events this endpoint subscribes to, for the filter. */
  events: string[];
  editable: boolean;
  /** False: nothing retries on its own here, so say so. */
  retriesRunning: boolean;
  /** Throws what the API said. */
  onRetry: (deliveryId: string) => Promise<unknown>;
  timeZone: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(
    null,
  );

  const retry = async (id: string) => {
    setRetrying(id);
    setRefused(null);
    try {
      await onRetry(id);
    } catch (caught) {
      setRefused({ id, why: refusalText(caught) });
    } finally {
      setRetrying(null);
    }
  };

  const filtered = filters.status !== "all" || filters.event !== "";
  const none = !log.loading && !log.error && log.rows.length === 0 && !filtered;

  return (
    <LedgerSection title="Delivery log">
      <div className="flex flex-col gap-4">
        {!none && (
          <FilterBar
            applied={
              filters.event
                ? [
                    {
                      label: "Event",
                      value: filters.event,
                      onClear: () =>
                        onFilters({ ...filters, event: "", page: 1 }),
                    },
                  ]
                : []
            }
            actions={
              <SegmentedControl
                label="Which deliveries"
                value={filters.status}
                onChange={(status) =>
                  onFilters({ ...filters, status, page: 1 })
                }
                options={[
                  { value: "all", label: "All" },
                  { value: "delivered", label: "Delivered" },
                  { value: "pending", label: "Waiting" },
                  { value: "failed", label: "Given up" },
                ]}
              />
            }
          >
            <Field label="Event">
              <Select
                value={filters.event}
                onChange={(event) =>
                  onFilters({ ...filters, event: event.target.value, page: 1 })
                }
              >
                <option value="">Every event</option>
                {events.map((event) => (
                  <option key={event} value={event}>
                    {event}
                  </option>
                ))}
              </Select>
            </Field>
          </FilterBar>
        )}

        {!retriesRunning && !none && (
          <p className="text-body-sm text-muted">
            Nothing is tried again on its own on this server. Fix your endpoint,
            then press Retry now.
          </p>
        )}

        <LoadState
          loading={log.loading}
          error={log.error}
          subject="the delivery log"
          onRetry={log.reload}
          skeleton="table"
        >
          {log.rows.length === 0 ? (
            <EmptyState
              compact
              plain
              title={filtered ? "Nothing matches that" : "Nothing sent yet"}
            />
          ) : (
            <TableWrap caption="Every delivery for this endpoint, newest first">
              <THead>
                <TH>Event</TH>
                <TH className="max-md:hidden">When</TH>
                <TH className="max-md:hidden">Attempt</TH>
                <TH className="max-sm:hidden">Result</TH>
                <TH align="right">
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <TBody>
                {log.rows.map((row) => {
                  const showing = open === row.id;
                  const toggle = () => setOpen(showing ? null : row.id);
                  return (
                    <Fragment key={row.id}>
                      <TR interactive onClick={rowClick(toggle)}>
                        <TDPrimary
                          title={
                            <span className="font-mono text-body-sm break-all">
                              {row.event}
                            </span>
                          }
                          subtitle={
                            <>
                              <span className="block md:hidden">
                                {fullStamp(row.createdAt, timeZone)}
                              </span>
                              <span className="mt-1 block sm:hidden">
                                <Outcome
                                  row={row}
                                  timeZone={timeZone}
                                  retriesRunning={retriesRunning}
                                />
                              </span>
                              {refused?.id === row.id && (
                                <span role="alert" className="block text-ink">
                                  {refused.why}
                                </span>
                              )}
                            </>
                          }
                        />
                        <TD className="tabular whitespace-nowrap max-md:hidden">
                          {fullStamp(row.createdAt, timeZone)}
                        </TD>
                        <TD className="tabular whitespace-nowrap max-md:hidden">
                          {row.attempt} of {row.maxAttempts}
                        </TD>
                        <TD className="max-sm:hidden">
                          <Outcome
                            row={row}
                            timeZone={timeZone}
                            retriesRunning={retriesRunning}
                          />
                        </TD>
                        <TD align="right">
                          <div className="flex items-center justify-end gap-1.5">
                            {editable && row.state !== "delivered" && (
                              <Button
                                variant="outline"
                                size="sm"
                                loading={retrying === row.id}
                                onClick={() => void retry(row.id)}
                              >
                                Retry now
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-expanded={showing}
                              aria-label={`${showing ? "Hide" : "Show"} what was sent for ${row.event}`}
                              onClick={toggle}
                            >
                              <ChevronDown
                                aria-hidden="true"
                                className={cn(
                                  "size-4 transition-transform duration-150",
                                  showing && "rotate-180",
                                )}
                              />
                            </Button>
                          </div>
                        </TD>
                      </TR>
                      {showing && (
                        <TR>
                          <TD colSpan={5}>
                            <Detail
                              row={row}
                              timeZone={timeZone}
                              retriesRunning={retriesRunning}
                            />
                          </TD>
                        </TR>
                      )}
                    </Fragment>
                  );
                })}
              </TBody>
            </TableWrap>
          )}
        </LoadState>

        {(filters.page > 1 || log.hasMore) && (
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="outline"
              size="sm"
              disabled={filters.page <= 1}
              onClick={() =>
                onFilters({ ...filters, page: Math.max(1, filters.page - 1) })
              }
            >
              Newer
            </Button>
            <span className="tabular text-body-sm text-muted">
              Page {filters.page}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={!log.hasMore}
              onClick={() => onFilters({ ...filters, page: filters.page + 1 })}
            >
              Older
            </Button>
          </div>
        )}
      </div>
    </LedgerSection>
  );
}

/* ----------------------------------------------------------------- one row */

/**
 * What happened, in a word, with the number or the reason after it.
 *
 * `503` on its own is not the answer, "given up, HTTP 503" is.
 */
function Outcome({
  row,
  timeZone,
  retriesRunning,
}: {
  row: ApiDelivery;
  timeZone: string;
  /** False: a "next try" time would be a promise nothing keeps. */
  retriesRunning: boolean;
}) {
  const [tone, word, why] =
    row.state === "delivered"
      ? ([
          "good",
          "Delivered",
          `HTTP ${String(row.statusCode ?? 200)}`,
        ] as const)
      : row.state === "pending"
        ? ([
            "moving",
            "Waiting",
            [
              row.error ??
                (row.statusCode === null
                  ? null
                  : `HTTP ${String(row.statusCode)}`),
              row.retryAt && retriesRunning
                ? `Next try ${fullStamp(row.retryAt, timeZone)}`
                : null,
            ]
              .filter(Boolean)
              .join(". ") || "Queued",
          ] as const)
        : ([
            "waiting",
            "Given up",
            row.error ?? `HTTP ${String(row.statusCode ?? "?")}`,
          ] as const);
  return (
    <span className="flex max-w-[22rem] flex-col">
      <StatusLine tone={tone}>{word}</StatusLine>
      <span className="tabular text-body-sm text-muted">{why}</span>
    </span>
  );
}

function Detail({
  row,
  timeZone,
  retriesRunning,
}: {
  row: ApiDelivery;
  timeZone: string;
  retriesRunning: boolean;
}) {
  return (
    <div className="flex flex-col gap-5 pb-3">
      <Facts>
        <Fact label="Delivery id">
          <span className="font-mono text-meta break-all">{row.id}</span>
        </Fact>
        <Fact label="Attempt">
          {row.attempt} of {row.maxAttempts}
        </Fact>
        <Fact label="Status code">
          {row.statusCode === null ? "No response" : String(row.statusCode)}
        </Fact>
        {row.error && <Fact label="Error">{row.error}</Fact>}
        {row.deliveredAt && (
          <Fact label="Delivered">{fullStamp(row.deliveredAt, timeZone)}</Fact>
        )}
        {row.retryAt && retriesRunning && (
          <Fact label="Next attempt">{fullStamp(row.retryAt, timeZone)}</Fact>
        )}
      </Facts>
      <PayloadBlock title="Payload sent" value={row.payload} />
    </div>
  );
}
