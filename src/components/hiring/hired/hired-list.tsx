"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ButtonLink,
  Checkbox,
  EmptyState,
  Field,
  FilterBar,
  Input,
  LEDGER_TABLE,
  RowActions,
  Select,
  StatusLine,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  THead,
  TH,
  TR,
  rowClick,
  useToast,
  type AppliedFilter,
  type StatusTone,
  LoadState,
} from "@/components/ui";
import {
  BulkBar,
  BulkResults,
  type BulkChoice,
} from "@/components/hiring/bulk-bar";
import { EveryoneDialog } from "@/components/hiring/bulk-dialogs";
import { LoadMore } from "@/components/portal/load-more";
import { ApiError } from "@/lib/api/client";
import { downloadCsv } from "@/lib/csv";
import { dayOf, STATE_LABEL, whyNoEmployee } from "@/lib/hiring/hired/copy";
import {
  EmployeeExistsError,
  existingEmployeeOf,
} from "@/lib/hiring/hired/errors";
import {
  SORT_LABEL,
  type BulkOutcome,
  type ExportExtra,
  type HireState,
  type HiredCounts,
  type HiredFilters,
  type HiredPerson,
  type HiredSort,
  type HiredTarget,
} from "@/lib/hiring/hired/model";
import {
  useHiredGateway,
  useHiredSettings,
} from "@/lib/hiring/hired/use-hired";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import { channelLabel } from "@/lib/hiring/pipeline/filters";
import type { BulkProgress } from "@/lib/hiring/pipeline/model";
import { useBulkSelection } from "@/lib/hiring/pipeline/use-bulk-selection";
import { usePagedList } from "@/lib/store/paged-list";
import { useOrgTimezone } from "@/lib/store/session";
import { useDebounced } from "@/lib/use-debounced";
import { useLoaded } from "@/lib/use-loaded";
import {
  BulkCreateDialog,
  CreateEmployeeDialog,
  DidNotJoinDialog,
  LinkEmployeeDialog,
  type LinkOffer,
} from "./hired-dialogs";
import { ExportDialog } from "./export-dialog";
import { candidateHref } from "@/lib/hiring/candidate-href";

/**
 * The Hired list: everybody whose offer was accepted, and what became of them.
 *
 * ## Hired is not employed
 *
 * Accepting an offer puts a person here. Making an employee of them is a separate,
 * deliberate step, offered only where the company has Core HR, and it is one press for
 * one person or one confirmed action for many. A company without Core HR has no such
 * step at all: the list is complete in itself and can be exported.
 *
 * ## What it will not do
 *
 * - **Say an employee exists when one does not.** The state comes from the API.
 * - **Offer what would be refused.** Create employee is absent where there is no Core
 *   HR, and where this person cannot be made one the reason stands in its place.
 * - **Merge by accident.** An existing employee with the same email is shown, by name,
 *   and linking is its own explicit choice.
 * - **Act on a list nobody looked at.** "Everyone matching" is confirmed by its exact
 *   count, and the API refuses if the count has moved.
 */

const STATES: HireState[] = ["HIRED", "EMPLOYEE_CREATED", "DID_NOT_JOIN"];

const SORTS = Object.keys(SORT_LABEL) as HiredSort[];

/** Hired still has a step to go, an employee is done, and not joining is neither. */
const TONE: Record<HireState, StatusTone> = {
  HIRED: "waiting",
  EMPLOYEE_CREATED: "good",
  DID_NOT_JOIN: "quiet",
};

type Pending =
  | { kind: "create"; person: HiredPerson }
  | { kind: "link"; offer: LinkOffer }
  | { kind: "not-joined"; person: HiredPerson };

/** One per click. The same key is the same action, so a double click is one. */
const newKey = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `k-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

export function HiredList({ initialJob = "" }: { initialJob?: string }) {
  const gateway = useHiredGateway();
  const settings = useHiredSettings();
  const timeZone = useOrgTimezone();
  const toast = useToast();
  const router = useRouter();

  const coreHr = settings.settings?.coreHr ?? null;
  /* Without Core HR there is no record to wait for, so nothing is said to be missing. */
  const stateWord = (value: HireState) =>
    value === "HIRED" && coreHr !== false
      ? "No record yet"
      : STATE_LABEL[value];

  /* ---------------------------------------------------------------- the question */
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);
  const [job, setJob] = useState(initialJob);
  const [departmentId, setDepartmentId] = useState("");
  const [source, setSource] = useState("");
  const [state, setState] = useState<"" | HireState>("");
  const [acceptedFrom, setAcceptedFrom] = useState("");
  const [acceptedTo, setAcceptedTo] = useState("");
  const [startFrom, setStartFrom] = useState("");
  const [startTo, setStartTo] = useState("");
  const [sort, setSort] = useState<HiredSort>("accepted-desc");
  const [moreFilters, setMoreFilters] = useState(false);

  /* A range that runs backwards matches nobody and says so, instead of sending it. */
  const acceptedBackwards =
    acceptedFrom !== "" && acceptedTo !== "" && acceptedFrom > acceptedTo;
  const startBackwards =
    startFrom !== "" && startTo !== "" && startFrom > startTo;

  const filters = useMemo<HiredFilters>(
    () => ({
      ...(q ? { q } : {}),
      ...(job ? { requisitionId: job } : {}),
      ...(departmentId ? { departmentId } : {}),
      ...(state ? { state } : {}),
      ...(source ? { source } : {}),
      ...(acceptedFrom && !acceptedBackwards ? { acceptedFrom } : {}),
      ...(acceptedTo && !acceptedBackwards ? { acceptedTo } : {}),
      ...(startFrom && !startBackwards ? { startFrom } : {}),
      ...(startTo && !startBackwards ? { startTo } : {}),
    }),
    [
      q,
      job,
      departmentId,
      state,
      source,
      acceptedFrom,
      acceptedTo,
      startFrom,
      startTo,
      acceptedBackwards,
      startBackwards,
    ],
  );

  const facets = useLoaded(`hired-facets:${gateway.mode}`, true, (signal) =>
    gateway.facets(signal),
  );
  const exportOptions = useLoaded(
    `hired-export:${gateway.mode}`,
    true,
    (signal) => gateway.exportOptions(signal),
  );

  /* ----------------------------------------------------------------- the rows */
  const [counts, setCounts] = useState<HiredCounts | null>(null);
  const key = JSON.stringify([gateway.mode, filters, sort]);
  const fetchPage = useCallback(
    async (cursor: string | null, signal: AbortSignal) => {
      const page = await gateway.list(
        { filters, sort, cursor, pageSize: 25 },
        signal,
      );
      if (!signal.aborted && page.counts) setCounts(page.counts);
      return { rows: page.rows, total: page.total, next: page.next };
    },
    // The key is the identity of the question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, gateway],
  );
  const list = usePagedList<HiredPerson>({
    key,
    fetchPage,
    idOf: (person) => person.id,
  });

  const stale = list.settling || search.trim() !== q;

  /* ------------------------------------------------------------------ selection */
  const selection = useBulkSelection(JSON.stringify([gateway.mode, filters]));
  const ids = list.rows.map((person) => person.id);
  const total = list.total ?? list.rows.length;
  const offer =
    !selection.everyone &&
    ids.length > 0 &&
    list.hasMore &&
    total > ids.length &&
    selection.allOf(ids)
      ? { count: total, where: "here" }
      : null;

  const [everyoneOpen, setEveryoneOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [progress, setProgress] = useState<BulkProgress | null>(null);
  const [results, setResults] = useState<BulkOutcome | null>(null);

  const targetOf = useCallback(
    (): HiredTarget =>
      selection.everyone
        ? { kind: "filter", filters, expected: selection.everyone.count }
        : { kind: "ids", ids: [...selection.picked] },
    [selection.everyone, selection.picked, filters],
  );

  async function runBulkCreate() {
    setBulkBusy(true);
    setBulkError(null);
    setProgress(null);
    try {
      const outcome = await gateway.bulkCreateEmployees({
        target: targetOf(),
        idempotencyKey: newKey(),
        signal: new AbortController().signal,
        onProgress: setProgress,
      });
      setResults(outcome);
      selection.clear();
      setBulkOpen(false);
      list.reload();
    } catch (error) {
      setBulkError(sentenceOf(error));
    } finally {
      setBulkBusy(false);
      setProgress(null);
    }
  }

  /* --------------------------------------------------------------------- export */
  const [exportTarget, setExportTarget] = useState<{
    target: HiredTarget;
    scope: string;
    count: number;
  } | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function runExport(extras: ExportExtra[]) {
    if (!exportTarget) return;
    setExportBusy(true);
    setExportError(null);
    try {
      const file = await gateway.exportFile({
        target: exportTarget.target,
        extras,
      });
      downloadCsv(file.filename, file.body);
      setExportTarget(null);
      toast.push({
        title: `Downloaded ${file.filename}`,
        tone: "success",
        detail: `${exportTarget.count.toLocaleString("en-NG")} ${exportTarget.count === 1 ? "person" : "people"}. The export is logged.`,
      });
    } catch (error) {
      setExportError(sentenceOf(error));
    } finally {
      setExportBusy(false);
    }
  }

  /* ---------------------------------------------------------------- one person */
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const ask = (next: Pending) => {
    setDialogError(null);
    setPending(next);
  };

  /** People an attempt found an existing employee for, so the row offers to link them. */
  const [learned, setLearned] = useState<Record<string, LinkOffer>>({});

  async function act(
    work: () => Promise<void>,
    /** Handles a refusal that is not a failure. Returns true when it has dealt with it. */
    handled?: (error: unknown) => boolean,
  ) {
    setBusy(true);
    setDialogError(null);
    try {
      await work();
      setPending(null);
      list.reload();
    } catch (error) {
      if (handled?.(error)) return;
      setDialogError(sentenceOf(error));
      /* A refusal often means the row is out of date: the job filled up meanwhile,
         somebody else made the record. Ask again so the row says so. */
      if (error instanceof ApiError && error.status === 409) list.reload();
    } finally {
      setBusy(false);
    }
  }

  const createFor = (person: HiredPerson) =>
    act(
      /* The row says so when the list comes back, with the way to the record. */
      async () => {
        await gateway.createEmployee(person);
      },
      (error) => {
        /* An employee with the same email is not a failure: it is a question. Show
           who it is, and let a person decide whether it is the same human. */
        const existing = existingEmployeeOf(error, person.email);
        if (!existing) return false;
        const offer: LinkOffer = {
          person,
          existing,
          said:
            error instanceof EmployeeExistsError || error instanceof ApiError
              ? error.message
              : "An employee with this email already exists.",
        };
        setLearned((now) => ({ ...now, [person.id]: offer }));
        setPending({ kind: "link", offer });
        return true;
      },
    );

  const linkFor = (person: HiredPerson, employeeId: string) =>
    act(async () => {
      await gateway.linkEmployee(person, employeeId);
      setLearned(({ [person.id]: _gone, ...rest }) => {
        void _gone;
        return rest;
      });
    });

  const notJoinedFor = (person: HiredPerson, reason: string) =>
    act(async () => {
      const done = await gateway.didNotJoin(person, reason);
      const turned =
        done.othersTurnedAway > 0
          ? ` ${done.othersTurnedAway.toLocaleString("en-NG")} ${done.othersTurnedAway === 1 ? "person was" : "people were"} turned away when it filled and ${done.othersTurnedAway === 1 ? "has" : "have"} not been put back.`
          : "";
      toast.push({
        title: `${person.name} is marked as not joining`,
        tone: "success",
        detail: `${
          done.jobReopened
            ? `${person.role} is open again.`
            : `Their place on ${person.role} is free.`
        }${turned}`,
      });
    });

  /* ------------------------------------------------------------------ the chips */
  const jobs = facets.data?.jobs ?? [];
  const chips: AppliedFilter[] = [
    ...(state
      ? [
          {
            label: "Status",
            value: stateWord(state),
            onClear: () => setState(""),
          },
        ]
      : []),
    ...(job
      ? [
          {
            label: "Job",
            value: jobs.find((entry) => entry.id === job)?.title ?? "Selected",
            onClear: () => setJob(""),
          },
        ]
      : []),
    ...(departmentId
      ? [
          {
            label: "Department",
            value:
              facets.data?.departments.find(
                (entry) => entry.id === departmentId,
              )?.name ?? "Selected",
            onClear: () => setDepartmentId(""),
          },
        ]
      : []),
    ...(source
      ? [
          {
            label: "Heard about it from",
            value: channelLabel(source),
            onClear: () => setSource(""),
          },
        ]
      : []),
    ...(acceptedFrom
      ? [
          {
            label: "Accepted from",
            value: dayOf(acceptedFrom) ?? acceptedFrom,
            onClear: () => setAcceptedFrom(""),
          },
        ]
      : []),
    ...(acceptedTo
      ? [
          {
            label: "Accepted to",
            value: dayOf(acceptedTo) ?? acceptedTo,
            onClear: () => setAcceptedTo(""),
          },
        ]
      : []),
    ...(startFrom
      ? [
          {
            label: "Starts from",
            value: dayOf(startFrom) ?? startFrom,
            onClear: () => setStartFrom(""),
          },
        ]
      : []),
    ...(startTo
      ? [
          {
            label: "Starts to",
            value: dayOf(startTo) ?? startTo,
            onClear: () => setStartTo(""),
          },
        ]
      : []),
  ];
  const narrowed = chips.length > 0 || search.trim() !== "";

  function clearAll() {
    setSearch("");
    setJob("");
    setDepartmentId("");
    setSource("");
    setState("");
    setAcceptedFrom("");
    setAcceptedTo("");
    setStartFrom("");
    setStartTo("");
  }

  /* ----------------------------------------------------------------- the choices */
  const choices: BulkChoice[] = [
    ...(coreHr ? (["create-employees"] as const) : []),
    "export",
    "clear",
  ];

  function choose(choice: BulkChoice) {
    switch (choice) {
      case "create-employees":
        setBulkError(null);
        setBulkOpen(true);
        return;
      case "everyone":
        setEveryoneOpen(true);
        return;
      case "export":
        setExportError(null);
        setExportTarget({
          target: targetOf(),
          scope: selection.everyone
            ? "everyone on the list under these filters"
            : "the people you ticked",
          count: selection.size,
        });
        return;
      case "clear":
        selection.clear();
        return;
      default:
        return;
    }
  }

  /* ------------------------------------------------------------------ one row */
  /** What stands under the status: a reason, or how they came to have a record. */
  const detail = (person: HiredPerson): string | null => {
    if (person.state === "DID_NOT_JOIN")
      return person.didNotJoin?.reason ?? null;
    if (person.state === "EMPLOYEE_CREATED")
      return person.employeeVia === "LINKED"
        ? "Linked to an employee who was already here."
        : null;
    return coreHr === true && !person.createEmployee.allowed
      ? whyNoEmployee(person, true)
      : null;
  };

  /* A practice list has no employee directory to open a record in, so it draws no
     link rather than a dead one. Neither does a company without Core HR. */
  const recordOf = (person: HiredPerson): string | null =>
    person.employee && coreHr && gateway.mode === "api"
      ? `/people/${person.employee.id}`
      : null;

  const action = (person: HiredPerson) => {
    const record = recordOf(person);
    if (record)
      return (
        <ButtonLink
          href={record}
          variant="ghost"
          size="sm"
          aria-label={`Open ${person.name}'s employee record`}
        >
          Open record
        </ButtonLink>
      );
    if (person.state !== "HIRED" || coreHr !== true) return null;
    const known = learned[person.id];
    if (known)
      return (
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          aria-label={`Link ${person.name} to an existing employee`}
          onClick={() => ask({ kind: "link", offer: known })}
        >
          Link to employee
        </Button>
      );
    return person.createEmployee.allowed ? (
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        aria-label={`Create employee record for ${person.name}`}
        onClick={() => ask({ kind: "create", person })}
      >
        Create record
      </Button>
    ) : null;
  };

  const hrefOf = (person: HiredPerson): string | null =>
    person.applicationId
      ? candidateHref(person.applicationId, "application")
      : null;

  const status = (person: HiredPerson) => (
    <>
      <StatusLine tone={coreHr === false ? "quiet" : TONE[person.state]}>
        {stateWord(person.state)}
      </StatusLine>
      {detail(person) && (
        <span className="mt-0.5 block max-w-64 text-body-sm text-muted">
          {detail(person)}
        </span>
      )}
    </>
  );

  /* ------------------------------------------------------------------- the view */
  return (
    <div className="flex flex-col gap-5">
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Name, email or reference"
        searchLabel="Find somebody who was hired"
        applied={chips}
        onClearAll={clearAll}
        actions={
          <RowActions
            label="More for this list"
            items={[
              {
                label: "Export…",
                available: (list.total ?? 0) > 0,
                onSelect: () => {
                  setExportError(null);
                  setExportTarget({
                    target: {
                      kind: "filter",
                      filters,
                      expected: list.total ?? 0,
                    },
                    scope: narrowed
                      ? "everyone on the list under these filters"
                      : "everyone on the list",
                    count: list.total ?? 0,
                  });
                },
              },
              {
                label: "What happens when an offer is accepted",
                href: "/hiring/settings/accepted-offers",
              },
            ]}
          />
        }
      >
        <Field label="Status">
          <Select
            value={state}
            onChange={(event) => setState(event.target.value as "" | HireState)}
          >
            <option value="">Everyone</option>
            {STATES.map((value) => (
              <option key={value} value={value}>
                {counts
                  ? `${stateWord(value)} (${counts[value].toLocaleString("en-NG")})`
                  : stateWord(value)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Job">
          <Select value={job} onChange={(event) => setJob(event.target.value)}>
            <option value="">Any job</option>
            {jobs.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.title}
                {entry.reference ? ` (${entry.reference})` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Sort by">
          <Select
            value={sort}
            onChange={(event) => setSort(event.target.value as HiredSort)}
          >
            {SORTS.map((value) => (
              <option key={value} value={value}>
                {SORT_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
        {moreFilters && (
          <>
            <Field label="Department">
              <Select
                value={departmentId}
                onChange={(event) => setDepartmentId(event.target.value)}
              >
                <option value="">Any department</option>
                {(facets.data?.departments ?? []).map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Heard about it from">
              <Select
                value={source}
                onChange={(event) => setSource(event.target.value)}
              >
                <option value="">Anywhere</option>
                {(facets.data?.sources ?? []).map((name) => (
                  <option key={name} value={name}>
                    {channelLabel(name)}
                  </option>
                ))}
              </Select>
            </Field>
            <DateRange
              what="Accepted"
              from={acceptedFrom}
              to={acceptedTo}
              onFrom={setAcceptedFrom}
              onTo={setAcceptedTo}
              backwards={acceptedBackwards}
            />
            <DateRange
              what="Starts"
              from={startFrom}
              to={startTo}
              onFrom={setStartFrom}
              onTo={setStartTo}
              backwards={startBackwards}
            />
          </>
        )}
        <button
          type="button"
          aria-expanded={moreFilters}
          className="self-start text-body-sm font-medium text-accent-text underline-offset-2 hover:underline"
          onClick={() => setMoreFilters((was) => !was)}
        >
          {moreFilters ? "Fewer" : "More filters"}
        </button>
      </FilterBar>

      <BulkBar
        selection={selection}
        busy={bulkBusy}
        progress={progress}
        offer={offer}
        onChoose={choose}
        choices={choices}
      />

      {results && (
        <BulkResults
          what="Employee records created"
          outcome={results}
          onDismiss={() => setResults(null)}
        />
      )}

      <LoadState
        loading={list.loading}
        subject="the people you have hired"
        error={list.error}
        onRetry={list.reload}
        skeleton="table"
      >
        {list.rows.length === 0 && !stale ? (
          <EmptyState
            mood={narrowed ? "search" : "nothing"}
            title={narrowed ? "Nobody matches" : "Nobody has been hired yet"}
            description={
              narrowed ? undefined : "People appear here once they accept."
            }
          />
        ) : (
          <div
            aria-busy={stale}
            className={
              stale
                ? "flex flex-col gap-3 opacity-60 transition-opacity"
                : "flex flex-col gap-3 transition-opacity"
            }
          >
            <TableWrap
              caption="People who accepted an offer"
              className={LEDGER_TABLE}
            >
              <THead>
                <TH className="w-8">
                  <Checkbox
                    hiddenLabel="Select everyone shown"
                    checked={selection.allOf(ids)}
                    indeterminate={selection.someOf(ids)}
                    disabled={Boolean(selection.everyone)}
                    onChange={() => selection.toggleMany(ids)}
                  />
                </TH>
                <TH>Person</TH>
                <TH className="max-lg:hidden">Accepted</TH>
                <TH className="max-md:hidden">Starts</TH>
                <TH className="max-sm:hidden">
                  {coreHr === false ? "Status" : "Employee record"}
                </TH>
                <TH>
                  <span className="sr-only">Next step</span>
                </TH>
              </THead>
              <TBody>
                {list.rows.map((person) => {
                  const href = hrefOf(person);
                  const starts = dayOf(person.startDate);
                  return (
                    <TR
                      key={person.id}
                      interactive={href !== null}
                      {...(href
                        ? { onClick: rowClick(() => router.push(href)) }
                        : {})}
                    >
                      <TD>
                        <Checkbox
                          hiddenLabel={`Select ${person.name}`}
                          checked={selection.isSelected(person.id)}
                          disabled={Boolean(selection.everyone)}
                          onChange={() => selection.toggle(person.id)}
                        />
                      </TD>
                      <TDPrimary
                        title={
                          href ? (
                            <TextLink href={href} className="text-ink">
                              {person.name}
                            </TextLink>
                          ) : (
                            person.name
                          )
                        }
                        subtitle={
                          <>
                            {person.role}
                            {/* The columns after this one are not on a phone. */}
                            {starts && (
                              <span className="block md:hidden">
                                Starts {starts}
                              </span>
                            )}
                            <span className="mt-1 block sm:hidden">
                              {status(person)}
                            </span>
                          </>
                        }
                      />
                      <TD className="whitespace-nowrap max-lg:hidden">
                        {dayOf(person.acceptedAt, timeZone)}
                      </TD>
                      <TD className="whitespace-nowrap max-md:hidden">
                        {starts ?? "Not set"}
                      </TD>
                      <TD className="max-sm:hidden">{status(person)}</TD>
                      <TD align="right">
                        <span className="flex items-center justify-end gap-1 max-sm:flex-col max-sm:items-end">
                          {action(person)}
                          <RowActions
                            label={`More for ${person.name}`}
                            items={[
                              {
                                label: "Open the job",
                                href: `/hiring/requisitions/${person.requisitionId}`,
                                available: Boolean(person.requisitionId),
                              },
                              {
                                label: "They did not join",
                                tone: "danger",
                                available: person.state === "HIRED",
                                disabled: busy,
                                onSelect: () =>
                                  ask({ kind: "not-joined", person }),
                              },
                            ]}
                          />
                        </span>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>

            {(list.hasMore || list.moreError) && (
              <LoadMore
                shown={list.rows.length}
                total={list.total}
                noun={["person", "people"]}
                hasMore={list.hasMore}
                loading={list.loadingMore}
                error={list.moreError}
                onLoadMore={list.loadMore}
              />
            )}
          </div>
        )}
      </LoadState>

      {coreHr === false && (
        <p className="text-body-sm text-muted">
          Your company does not use Core HR, so no employee records are made
          from here.
        </p>
      )}
      {DEMO_ENABLED && gateway.mode === "demo" && (
        <p className="text-body-sm text-muted">
          This is a practice list. It is kept in this browser and nothing is
          sent to anybody.
        </p>
      )}

      <CreateEmployeeDialog
        open={pending?.kind === "create"}
        onClose={() => setPending(null)}
        person={pending?.kind === "create" ? pending.person : null}
        busy={busy}
        error={dialogError}
        onConfirm={(person) => void createFor(person)}
      />
      <LinkEmployeeDialog
        open={pending?.kind === "link"}
        onClose={() => setPending(null)}
        offer={pending?.kind === "link" ? pending.offer : null}
        busy={busy}
        error={dialogError}
        onConfirm={(person, employeeId) => void linkFor(person, employeeId)}
      />
      <DidNotJoinDialog
        open={pending?.kind === "not-joined"}
        onClose={() => setPending(null)}
        person={pending?.kind === "not-joined" ? pending.person : null}
        busy={busy}
        error={dialogError}
        onConfirm={(person, reason) => void notJoinedFor(person, reason)}
      />
      <BulkCreateDialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        count={selection.size}
        busy={bulkBusy}
        error={bulkError}
        onConfirm={() => void runBulkCreate()}
      />
      <EveryoneDialog
        open={everyoneOpen}
        onClose={() => setEveryoneOpen(false)}
        onConfirm={() => {
          selection.chooseEveryone(offer?.count ?? total);
          setEveryoneOpen(false);
        }}
        count={offer?.count ?? total}
        where="hired"
        applied={chips}
      />
      <ExportDialog
        open={exportTarget !== null}
        onClose={() => setExportTarget(null)}
        scope={exportTarget?.scope ?? "everyone on the list"}
        total={exportTarget?.count ?? 0}
        options={exportOptions.data}
        loading={exportOptions.loading}
        loadError={exportOptions.error}
        busy={exportBusy}
        error={exportError}
        onExport={(extras) => void runExport(extras)}
      />
    </div>
  );
}

/** Two dates that mean one thing, side by side in the filters. */
function DateRange({
  what,
  from,
  to,
  onFrom,
  onTo,
  backwards,
}: {
  what: string;
  from: string;
  to: string;
  onFrom: (day: string) => void;
  onTo: (day: string) => void;
  backwards: boolean;
}) {
  return (
    <>
      <Field label={`${what} from`}>
        <Input
          type="date"
          value={from}
          max={to || undefined}
          onChange={(event) => onFrom(event.target.value)}
        />
      </Field>
      <Field
        label={`${what} to`}
        {...(backwards
          ? { error: "That is before the first date, so neither is used." }
          : {})}
      >
        <Input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(event) => onTo(event.target.value)}
        />
      </Field>
    </>
  );
}
