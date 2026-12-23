"use client";

import { NoAccess } from "@/components/portal/require-permission";
import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Checkbox,
  EmptyState,
  Field,
  FilterBar,
  Input,
  Select,
  Skeleton,
  type AppliedFilter,
  LoadState,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type { AuditEntry, AuditListParams } from "@/lib/api/audit";
import { dayHeading, dayKey, nounOf, readableDate } from "@/lib/audit/language";
import { sourceNote } from "@/lib/demo";
import { usePermissions } from "@/lib/permissions";
import { useAuditFilterOptions, useAuditTrail } from "@/lib/store/audit";
import { useOrgTimezone } from "@/lib/store/session";
import { TrailEntry } from "./entry";

/**
 * The audit log.
 *
 * We have been writing `AuditEvent` rows correctly since the first module and
 * showing them nowhere. A control nobody can look at is not a control, so this
 * screen is the other half of the feature.
 *
 * ## Sentences under a date, not a table
 *
 * The rows were always available as JSON and that was never the problem. The
 * problem is that a table of `action`, `subject_type`, `subject_id` and `diff`
 * asks its reader to be a developer, and the person who needs to audit a
 * Nigerian small business is the person who owns it. So every row is a sentence
 * — "Grace Effiong changed Amara Nwachukwu’s bank account" — and the machine
 * verb never appears on screen at all. `lib/audit/language.ts` is where that
 * translation lives and is worth reading before changing any of this.
 *
 * ## Four filters and a search box, and no more
 *
 * Who, what kind of thing, and between which dates — plus free text. That is
 * the whole of what somebody asks an audit log, and every one of them maps to a
 * filter the API already applies in the database rather than something narrowed
 * after the fact in the browser.
 *
 * The dropdown options come from the data: the person list is who has actually
 * generated events, and the kind list is the types actually present. Neither can
 * fall behind a module that ships next month, and neither offers a filter that
 * would return nothing.
 *
 * ## How often the log was opened is said at the top
 *
 * Reading this log is itself recorded, because a permission only stops the
 * people who do not hold it. The guard against the person who does is that
 * looking leaves a mark. So the count is in the line under the title, and the
 * API reports it whatever the filters say, so it cannot be made to
 * disappear from this screen.
 */

type ScreenProps = {
  /**
   * A record page links here with its own record preselected, which is what
   * makes "All 12" on an employee's history resolve to something useful. Both
   * are starting points for the filters rather than controlled bindings: the
   * dropdowns own them from the first interaction onwards.
   */
  initialEntityType?: string;
  initialEntityId?: string;
};

/**
 * The permission check is a separate component from the log for one reason:
 * hooks cannot be skipped.
 *
 * Checking `VIEW_AUDIT` inside the screen and returning early still runs
 * `useAuditTrail` first, which fires three requests the API will refuse — and
 * asking an audit endpoint a question you are not allowed to ask is a
 * particularly poor thing to do repeatedly. So the gate is above the hooks.
 *
 * `usePermissions().loading` rather than a bare `useCan`: the set is empty until
 * the session resolves, so a bare check would flash "you cannot see this" at
 * somebody who can.
 */
export function AuditScreen(props: ScreenProps = {}) {
  const { can, loading } = usePermissions();

  if (loading) {
    return (
      <>
        <PageHeader
          title="Audit log"
          breadcrumb={[{ href: "/settings", label: "Settings" }]}
        />
        <PageBody>
          <Skeleton className="h-40 w-full" />
          <span className="sr-only">Loading the audit log</span>
        </PageBody>
      </>
    );
  }

  if (!can("VIEW_AUDIT")) {
    return (
      <>
        <PageHeader
          title="Audit log"
          breadcrumb={[{ href: "/settings", label: "Settings" }]}
        />
        <PageBody>
          <NoAccess
            title="The audit log is not part of your access"
            what="Reading who did what"
            permission="VIEW_AUDIT"
          />
        </PageBody>
      </>
    );
  }

  return <Trail {...props} />;
}

function Trail({ initialEntityType = "", initialEntityId = "" }: ScreenProps) {
  const [entityType, setEntityType] = useState(initialEntityType);
  const [entityId, setEntityId] = useState(initialEntityId);
  const [actor, setActor] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [includeReads, setIncludeReads] = useState(false);
  const timeZone = useOrgTimezone();

  /**
   * The number beside a name in the "Who" dropdown.
   *
   * With reads shown, every event counts. With them hidden, the list below
   * counts only changes, so the dropdown has to as well — `changes` when the
   * API sends it, and `events` rather than a fabricated nought when it does
   * not. See the comment on the field itself for why that fallback is the
   * honest one.
   */
  const countFor = (person: { events: number; changes?: number }) =>
    includeReads ? person.events : (person.changes ?? person.events);

  /* One request per pause, not one per keystroke. Only matters when connected;
     in demo mode the filter runs over a fixture and is free. */
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  /* Stable identity, because `useAuditTrail` keys both its request and its
     "show older" window off this object. */
  const filters = useMemo<AuditListParams>(
    () => ({
      ...(query ? { q: query } : {}),
      ...(actor ? { actorUserId: actor } : {}),
      ...(entityType ? { entityType } : {}),
      ...(entityId ? { entityId } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(includeReads ? { includeReads: true } : {}),
    }),
    [query, actor, entityType, entityId, from, to, includeReads],
  );

  const range = useMemo(
    () => ({ ...(from ? { from } : {}), ...(to ? { to } : {}) }),
    [from, to],
  );

  const trail = useAuditTrail(filters);
  const options = useAuditFilterOptions(range);

  /**
   * True only when the dropdown is counting something the list is not — reads
   * are hidden, and no actor carries a `changes` figure to count instead.
   *
   * Checked across the rows rather than assumed from one, because an API
   * either computes the field for every actor or for none; either way this
   * asks the rows in front of it rather than the deployment behind them.
   */
  const countsIncludeReads =
    !includeReads &&
    options.actors.length > 0 &&
    options.actors.every((person) => person.changes === undefined);

  const groups = useMemo(() => {
    const map = new Map<
      string,
      { key: string; heading: string; entries: AuditEntry[] }
    >();
    for (const entry of trail.entries) {
      const key = dayKey(entry.at, timeZone);
      const group = map.get(key);
      if (group) {
        group.entries.push(entry);
        continue;
      }
      map.set(key, {
        key,
        heading: dayHeading(entry.at, trail.now, timeZone),
        entries: [entry],
      });
    }
    return [...map.values()];
  }, [trail.entries, trail.now, timeZone]);

  const filtered = Boolean(
    query || actor || entityType || entityId || from || to || includeReads,
  );

  const actorName = options.actors.find(
    (person) => (person.isSystem ? "system" : (person.id ?? "")) === actor,
  )?.name;
  const kindName = options.kinds.find((kind) => kind.type === entityType)?.noun;
  const appliedFilters: AppliedFilter[] = [
    ...(actor
      ? [
          {
            label: "Who",
            value: actorName ?? "Selected",
            onClear: () => setActor(""),
          },
        ]
      : []),
    ...(entityType
      ? [
          {
            label: "Kind",
            value: sentenceCase(nounOf(kindName ?? entityType)),
            onClear: () => setEntityType(""),
          },
        ]
      : []),
    ...(from
      ? [
          {
            label: "From",
            value: readableDate(from),
            onClear: () => setFrom(""),
          },
        ]
      : []),
    ...(to
      ? [{ label: "To", value: readableDate(to), onClear: () => setTo("") }]
      : []),
    ...(includeReads
      ? [
          {
            label: "Log views",
            value: "Shown",
            onClear: () => setIncludeReads(false),
          },
        ]
      : []),
  ];

  const clear = () => {
    setSearch("");
    setQuery("");
    setActor("");
    setEntityType("");
    setEntityId("");
    setFrom("");
    setTo("");
    setIncludeReads(false);
  };

  /* Arriving from a record's own history means one record is filtered for with
     no dropdown showing it. Naming it, with the button that widens the view, is
     the difference between a log that looks empty and a log that says why. */
  const oneRecord = entityId
    ? (trail.entries[0]?.entity.label ?? "this record")
    : null;

  /* A figure the read did not send is left out, never a 0. */
  const summary = options.summary;
  const facts = [
    summary?.changes !== undefined &&
      `${plural(summary.changes, "change", "changes")}${
        summary.actors === undefined
          ? ""
          : ` by ${plural(summary.actors, "person", "people")}`
      }${periodHint(summary.from, summary.to)}`,
    summary?.reads !== undefined &&
      `this log was opened ${plural(summary.reads, "time", "times")}`,
    sourceNote(trail.live),
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        title="Audit log"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        {...(facts.length > 0 ? { subline: facts.join(", ") } : {})}
      />

      <PageBody className="flex flex-col gap-6">
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search the log"
          searchLabel="Search the audit log"
          applied={appliedFilters}
          onClearAll={clear}
          {...(trail.loading || trail.error ? {} : { count: trail.total })}
          noun={["entry", "entries"]}
        >
          {/* The count beside each name has to match the list beneath it.
                ------------------------------------------------------------
                The list leaves record views out unless "Show who read the
                log" is ticked, so a dropdown that always shows `events` sits
                above a shorter list for the same person — "Grace Effiong
                (47)" selecting to 31 rows.

                `changes` is the figure that matches, and an API that computes
                it sends it. One that does not omits the field entirely, and
                **absent is not zero**: falling back to `events` shows a true
                number that happens to count more than the list, which is
                worth explaining; `?? 0` would show a false one. So the help
                line appears in exactly the case where it is true — reads
                hidden, and no `changes` to use — and retires itself the day
                the API starts sending it. */}
          <Field
            label="Who"
            {...(countsIncludeReads
              ? {
                  help: "Counts include record views, which the list leaves out until you tick Show who read the log.",
                }
              : {})}
          >
            <Select
              value={actor}
              onChange={(event) => setActor(event.target.value)}
            >
              <option value="">Anyone</option>
              {options.actors.map((person) => (
                <option
                  key={person.id ?? "system"}
                  value={person.isSystem ? "system" : (person.id ?? "")}
                >
                  {person.name} ({countFor(person)})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Kind of record">
            <Select
              value={entityType}
              onChange={(event) => setEntityType(event.target.value)}
            >
              <option value="">Everything</option>
              {options.kinds.map((kind) => (
                <option key={kind.type} value={kind.type}>
                  {sentenceCase(nounOf(kind.noun))} ({kind.count})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="From">
            <Input
              type="date"
              value={from}
              /* Bounded by each other and not by today: reading the clock in
                   render is the hydration trap `HANDOVER.md` documents, and a
                   date in the future simply matches nothing. */
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>

          <Field label="To">
            <Input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>

          <Checkbox
            label="Show who read the log"
            checked={includeReads}
            onChange={(event) => setIncludeReads(event.target.checked)}
          />
        </FilterBar>

        {oneRecord && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
            <span>
              Only <span className="font-medium text-ink">{oneRecord}</span>
            </span>
            <Button variant="outline" size="sm" onClick={() => setEntityId("")}>
              Show everything
            </Button>
          </p>
        )}

        <LoadState
          loading={trail.loading}
          error={trail.error}
          subject="the audit log"
          onRetry={trail.reload}
          hasData={trail.entries.length > 0}
          skeleton="table"
        >
          {trail.entries.length === 0 ? (
            <EmptyState
              plain
              title={
                filtered
                  ? "Nothing matches those filters"
                  : "Nothing recorded yet"
              }
              action={
                filtered ? (
                  <Button variant="outline" onClick={clear}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="flex flex-col gap-8">
              {groups.map((group) => (
                <LedgerSection key={group.key} title={group.heading}>
                  <ol
                    role="list"
                    className="divide-y divide-line border-y border-line"
                  >
                    {group.entries.map((entry) => (
                      <TrailEntry
                        key={entry.id}
                        entry={entry}
                        timeZone={timeZone}
                      />
                    ))}
                  </ol>
                </LedgerSection>
              ))}

              {trail.hasMore && (
                <div>
                  <Button
                    variant="outline"
                    loading={trail.loading}
                    onClick={trail.showMore}
                  >
                    Show older
                  </Button>
                </div>
              )}
            </div>
          )}
        </LoadState>
      </PageBody>
    </>
  );
}

/** "employee" → "Employee". The nouns arrive lower case for use in sentences. */
const sentenceCase = (word: string): string =>
  word.charAt(0).toUpperCase() + word.slice(1);

const plural = (count: number, one: string, many: string): string =>
  `${count.toLocaleString("en-NG")} ${count === 1 ? one : many}`;

function periodHint(from?: string, to?: string): string {
  if (!from || !to) return "";
  return ` from ${readableDate(from)} to ${readableDate(to)}`;
}
