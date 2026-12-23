"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Fact,
  Facts,
  Skeleton,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import type { AuditEntry, AuditEntryDetail } from "@/lib/api/audit";
import {
  describe,
  formatFieldValue,
  fullStamp,
  prettyField,
} from "@/lib/audit/language";
import { useAuditEvent } from "@/lib/store/audit";
import { formatTime } from "@/lib/time";

/**
 * One line of the log, and what opening it shows.
 *
 * Shared by the audit log and by `RecordHistory`, so a change reads the same on
 * the log as it does on the record it happened to.
 *
 * ## A line is a time and a sentence
 *
 * The before and after, the email address and where it came from are behind the
 * row: twenty-five lines are something a person scans, and a diff is something a
 * person reads. They also live behind a second request that is *itself recorded*,
 * so opening one has to be a deliberate act rather than something the page does
 * for every row on load.
 */
export function TrailEntry({
  entry,
  timeZone,
  dated = false,
}: {
  entry: AuditEntry;
  timeZone: string;
  /** Say the day as well as the time, where no heading above the row does. */
  dated?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panelId = `audit-${entry.id}`;
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={panelId}
        className="group flex min-h-11 w-full items-start gap-x-4 py-2.5 text-left text-body-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-x-4 sm:flex-row">
          <time
            dateTime={entry.at}
            className={cn(
              "tabular shrink-0 text-muted max-sm:order-last",
              dated ? "sm:w-40" : "sm:w-14",
            )}
          >
            {dated
              ? fullStamp(entry.at, timeZone)
              : formatTime(entry.at, timeZone)}
          </time>
          <span className="min-w-0 flex-1 text-ink underline-offset-4 group-hover:underline">
            {describe(entry).text}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "mt-0.5 size-4 shrink-0 text-faint transition-transform duration-150",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <div
          id={panelId}
          className={cn("pt-1 pb-5", dated ? "sm:pl-44" : "sm:pl-18")}
        >
          <EventDetail id={entry.id} timeZone={timeZone} />
        </div>
      )}
    </li>
  );
}

/**
 * The before and after, fetched when a row is opened.
 *
 * The list route carries no values at all, so this is a second request — and it
 * writes its own event, which is the API's design and not something to work
 * around by prefetching every row.
 */
function EventDetail({ id, timeZone }: { id: string; timeZone: string }) {
  const { detail, loading, error } = useAuditEvent(id);

  if (loading) {
    return (
      <>
        <Skeleton className="h-10 w-full max-w-md" />
        <span className="sr-only">Loading what changed</span>
      </>
    );
  }

  if (error || !detail) {
    return (
      <p role="alert" className="text-body-sm text-ink">
        {error ? error.message : "This entry could not be opened."}
      </p>
    );
  }

  return <Changes detail={detail} timeZone={timeZone} />;
}

export function Changes({
  detail,
  timeZone,
}: {
  detail: AuditEntryDetail;
  timeZone: string;
}) {
  /* Some acts keep a list of code names and, beside it, the same list in words.
     Only the words are for reading. */
  const kept = new Set(detail.diff.details.map((fact) => fact.field));
  const facts = detail.diff.details
    .filter((fact) => fact.field !== "note" && !kept.has(`${fact.field}Labels`))
    .map((fact) =>
      fact.field.endsWith("Labels")
        ? { ...fact, label: fact.label.replace(/ labels$/i, "") }
        : fact,
    );
  const note = detail.diff.details.find((fact) => fact.field === "note");
  const nothing =
    detail.diff.changes.length === 0 &&
    facts.length === 0 &&
    !note &&
    !detail.diff.raw;

  return (
    <div className="flex flex-col gap-3">
      {detail.diff.changes.length > 0 && (
        <TableWrap caption="What changed, before and after">
          <THead>
            <TH>What</TH>
            <TH>Before</TH>
            <TH>After</TH>
          </THead>
          <TBody>
            {detail.diff.changes.map((change) => (
              <TR key={change.field}>
                <TH scope="row" className="font-medium text-ink">
                  {prettyField(change.label)}
                </TH>
                {change.redacted ? (
                  /* No value on either side: that it changed is the whole record
                     here. Two cells rather than one across both, so a mix of
                     hidden and plain rows keeps its columns. See `diff.ts` in the
                     API for why this is hidden from everybody rather than from
                     some. */
                  <>
                    <TD className="text-muted">Not shown</TD>
                    <TD className="text-muted">Changed</TD>
                  </>
                ) : (
                  <>
                    <TD>
                      <Value
                        field={change.field}
                        value={change.from}
                        timeZone={timeZone}
                      />
                    </TD>
                    <TD className="text-ink">
                      <Value
                        field={change.field}
                        value={change.to}
                        timeZone={timeZone}
                      />
                    </TD>
                  </>
                )}
              </TR>
            ))}
          </TBody>
        </TableWrap>
      )}

      {facts.length > 0 && (
        <Facts>
          {facts.map((fact) => (
            <Fact key={fact.field} label={prettyField(fact.label)}>
              <Value
                field={fact.field}
                value={fact.value}
                timeZone={timeZone}
              />
            </Fact>
          ))}
        </Facts>
      )}

      {note && (
        <p className="text-body-sm leading-relaxed text-body">
          {formatFieldValue(note.field, note.value, timeZone).text}
        </p>
      )}

      {detail.diff.raw !== undefined && (
        <p className="text-body-sm text-body">
          {formatFieldValue("raw", detail.diff.raw, timeZone).text}
        </p>
      )}

      {nothing && (
        <p className="text-body-sm text-muted">No other detail was kept.</p>
      )}

      <p className="text-body-sm text-muted">
        {[
          fullStamp(detail.at, timeZone),
          detail.actorEmail,
          detail.ipAddress ? `from ${detail.ipAddress}` : null,
        ]
          .filter(Boolean)
          .join(", ")}
      </p>
    </div>
  );
}

function Value({
  field,
  value,
  timeZone,
}: {
  field: string;
  value: unknown;
  timeZone: string;
}) {
  const formatted = formatFieldValue(field, value, timeZone);
  return (
    <span
      className={cn(
        "break-words",
        formatted.kind === "empty" && "text-faint",
        formatted.kind === "hidden" && "text-muted",
      )}
    >
      {formatted.text}
    </span>
  );
}
