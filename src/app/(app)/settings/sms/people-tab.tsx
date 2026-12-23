"use client";

import { useState } from "react";
import { MessageSquare } from "lucide-react";
import {
  ConfirmDialog,
  EmptyState,
  Field,
  FilterBar,
  LEDGER_TABLE,
  LoadState,
  Pagination,
  Select,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  useToast,
  type AppliedFilter,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { reasonOf } from "@/components/settings/setting-rows";
import { cn } from "@/lib/cn";
import {
  hrMayRecordConsent,
  hrMayRecordOptOut,
  howOptedIn,
  howOptedOut,
  lastTextSummary,
  smsApi,
  type ApiSmsChange,
  type ApiSmsSubscription,
  type SmsSubscriptionState,
} from "@/lib/api/sms";
import { useOrgTimezone } from "@/lib/store/session";
import { useSmsSubscriptions } from "@/lib/store/sms";
import { formatDateShort } from "@/lib/time";
import { useListQuery } from "@/lib/use-list-query";
import { RowMenu } from "../../people/attendance/page-menu";
import { RecordConsentDialog, type ConsentTarget } from "./consent-dialog";

/**
 * Who has said yes, who has said no, and how.
 *
 * The number is masked to its last four digits and is never shown in full to
 * anybody but the person it belongs to.
 *
 * HR cannot undo an opt-out the employee made, by the app, by STOP or by the
 * stop link. Only they can opt back in, so that row offers nothing and says why.
 * An opt-out HR recorded can be taken back by HR. Opting somebody out is always
 * open.
 *
 * No search: the API's list takes a page and a state and nothing else.
 */
const STATE_FILTERS: { value: "" | SmsSubscriptionState; label: string }[] = [
  { value: "", label: "Everyone" },
  { value: "OPTED_IN", label: "Opted in" },
  { value: "OPTED_OUT", label: "Opted out" },
];

type Filters = { state: "" | SmsSubscriptionState };

export function PeopleTab({
  consenting,
  onChanged,
}: {
  /** Opened by the button in the page's header, or from a row. */
  consenting: ReturnType<typeof useOpened<ConsentTarget | "choose">>;
  onChanged: () => void;
}) {
  const timeZone = useOrgTimezone();
  const toast = useToast();
  const list = useListQuery<Filters>({ filters: { state: "" }, pageSize: 25 });
  const subs = useSmsSubscriptions({
    page: list.page,
    pageSize: list.pageSize,
    ...(list.filters.state ? { state: list.filters.state } : {}),
  });
  const stopping = useOpened<ApiSmsSubscription>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const applied: AppliedFilter[] = list.filters.state
    ? [
        {
          label: "State",
          value:
            STATE_FILTERS.find((option) => option.value === list.filters.state)
              ?.label ?? list.filters.state,
          onClear: () => list.setFilter("state", ""),
        },
      ]
    : [];

  const changed = () => {
    subs.reload();
    onChanged();
  };

  function recorded(result: ApiSmsChange) {
    consenting.close();
    changed();
    /* What happens next is not on the row, so it is said, in the API's words. */
    toast.push({
      tone: "info",
      title: result.changed ? "Consent recorded" : "Already on",
      detail: result.note,
    });
  }

  async function confirmOptOut() {
    if (!stopping.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await smsApi.recordOptOut(stopping.about.employeeId);
      changed();
      stopping.close();
    } catch (caught) {
      setRefused(reasonOf(caught, "That did not work. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const rows = subs.data?.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      {(rows.length > 0 || applied.length > 0) && (
        <FilterBar
          applied={applied}
          onClearAll={list.clearFilters}
          count={subs.data?.meta.total}
          noun={["person", "people"]}
        >
          <Field label="State">
            <Select
              value={list.filters.state}
              onChange={(event) =>
                list.setFilter("state", event.target.value as Filters["state"])
              }
            >
              {STATE_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </FilterBar>
      )}

      <LoadState
        loading={subs.loading}
        error={subs.error}
        subject="the people who have opted in"
        onRetry={subs.reload}
        missingMeans="module"
        skeleton="table"
      >
        {rows.length === 0 ? (
          applied.length > 0 ? (
            <p className="text-body-sm text-muted">Nothing matches.</p>
          ) : (
            <EmptyState
              icon={<MessageSquare aria-hidden="true" />}
              title="Nobody yet"
              description="People opt in on their own profile. You can record a signed form for them."
            />
          )
        ) : (
          <div
            aria-busy={subs.refreshing}
            className={cn(
              "transition-opacity",
              subs.refreshing && "opacity-60",
            )}
          >
            <TableWrap
              caption="People and their text message consent"
              className={LEDGER_TABLE}
            >
              <THead>
                <TH>Person</TH>
                <TH>Consent</TH>
                <TH className="max-md:hidden">Last text</TH>
                <TH align="right">
                  <span className="sr-only">Actions</span>
                </TH>
              </THead>
              <TBody>
                {rows.map((row) => (
                  <Row
                    key={row.employeeId}
                    row={row}
                    timeZone={timeZone}
                    onConsent={() =>
                      consenting.show({ id: row.employeeId, name: row.name })
                    }
                    onOptOut={() => {
                      setRefused(null);
                      stopping.show(row);
                    }}
                  />
                ))}
              </TBody>
            </TableWrap>
            {(subs.data?.meta.total ?? 0) > list.pageSize && (
              <Pagination
                page={list.page}
                pageSize={list.pageSize}
                total={subs.data?.meta.total}
                onPageChange={list.setPage}
                onPageSizeChange={list.setPageSize}
                noun={["person", "people"]}
                loading={subs.refreshing}
              />
            )}
          </div>
        )}
      </LoadState>

      {consenting.about && (
        <RecordConsentDialog
          key={consenting.key}
          open={consenting.open}
          target={consenting.about === "choose" ? null : consenting.about}
          onClose={consenting.close}
          onDone={recorded}
        />
      )}

      <ConfirmDialog
        open={stopping.open}
        tone="primary"
        title={`Record an opt-out for ${stopping.about?.name ?? "this person"}?`}
        body="They stop getting the weekly text straight away. You can record written consent again later."
        confirmLabel="Record opt-out"
        loading={busy}
        notice={refused}
        onClose={stopping.close}
        onConfirm={() => void confirmOptOut()}
      />
    </div>
  );
}

function Row({
  row,
  timeZone,
  onConsent,
  onOptOut,
}: {
  row: ApiSmsSubscription;
  timeZone: string;
  onConsent: () => void;
  onOptOut: () => void;
}) {
  const optedIn = row.state === "OPTED_IN";
  const how = optedIn ? howOptedIn(row) : howOptedOut(row);
  const at = optedIn ? row.optedInAt : row.optedOutAt;
  const detail = [
    at && `, ${formatDateShort(at, timeZone)}`,
    how.by && `. ${how.by}`,
  ]
    .filter(Boolean)
    .join("");

  const consent = hrMayRecordConsent(row);
  const stop = hrMayRecordOptOut(row);
  const last = row.lastMessage ? lastTextSummary(row.lastMessage) : null;

  return (
    <TR>
      <TDPrimary
        title={row.name}
        subtitle={<span className="tabular">{row.phoneMasked}</span>}
      />
      <TD>
        <StatusLine tone={optedIn ? "good" : "quiet"}>
          {optedIn ? "Opted in" : "Opted out"}
        </StatusLine>
        <span className="mt-0.5 block text-meta text-muted">
          <span>{how.how}</span>
          {detail}
        </span>
        {/* Nothing to offer: say why in one quiet line, not an empty menu. */}
        {!consent.allowed && !stop.allowed && (
          <span className="mt-0.5 block max-w-80 text-meta text-muted">
            {consent.why}
          </span>
        )}
      </TD>
      <TD className="max-md:hidden">
        {last && row.lastMessage ? (
          <>
            <span className={last.attention ? "text-ink" : "text-body"}>
              {last.label}
            </span>
            <span className="mt-0.5 block text-meta text-muted">
              {last.kind}, {formatDateShort(row.lastMessage.at, timeZone)}
            </span>
          </>
        ) : (
          <span className="text-muted">None yet</span>
        )}
      </TD>
      <TD align="right">
        <RowMenu
          label={`More actions for ${row.name}`}
          items={[
            {
              label: "Record written consent",
              onSelect: onConsent,
              available: consent.allowed,
            },
            {
              label: "Record opt-out",
              onSelect: onOptOut,
              available: stop.allowed,
            },
          ]}
        />
      </TD>
    </TR>
  );
}
