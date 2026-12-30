"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { sourceNote } from "@/lib/demo";
import { toCsv, type CsvRow } from "@/lib/csv";
import { staffCsv } from "@/lib/api/exports";
import type { FileDownload } from "@/lib/api/download";
import { PayFigure } from "@/components/people/pay";
import { useCan } from "@/lib/permissions";
import { useRowSelection } from "@/lib/use-row-selection";
import { BulkAssignBar } from "@/components/people/bulk-assign-bar";
import { useDownload } from "@/components/portal/export-button";
import { useBulkInvite } from "@/components/portal/bulk-invite";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  Download,
  FileUp,
  KeyRound,
  ListChecks,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
} from "lucide-react";
import {
  Checkbox,
  Badge,
  ButtonLink,
  Button,
  EmptyState,
  Field,
  FilterBar,
  Money,
  Pagination,
  RowActions,
  Select,
  SegmentedControl,
  LoadState,
  useHasAnswered,
  SortableTH,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  StatusLine,
  TableWrap,
  TextLink,
  useToast,
  type AppliedFilter,
  rowClick,
} from "@/components/ui";
import {
  useDirectorySummary,
  useEmployeeDirectory,
  useEmployeeMutations,
} from "@/lib/store/employees-api";
import { useDepartments } from "@/lib/store/departments";
import { useWorkLocations } from "@/lib/store/work-locations";
import { locationColumnUseful } from "@/lib/location-column";
import { TidyLine } from "./tidy/tidy-line";
import { useListQuery } from "@/lib/use-list-query";
import { fullName, missingForPayroll, type Employee } from "@/lib/types";
import { employmentDot, employmentStatusLook } from "@/lib/employment-status";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDay, todayIn } from "@/lib/time";

/** The API's `EmploymentStatus`, upper case, as the query expects it. */
const STATUS_OPTIONS = [
  ["ACTIVE", "Active"],
  ["ONBOARDING", "Onboarding"],
  ["PROBATION", "Probation"],
  ["ON_LEAVE", "On leave"],
  ["OFFBOARDING", "Offboarding"],
  ["INACTIVE", "Inactive"],
] as const;

type View = "active" | "incomplete" | "not-staff" | "archived";

type Filters = {
  departmentId: string;
  workLocationId: string;
  status: string;
};

/**
 * The staff directory.
 *
 * ## Every number on this screen is the server's, under this filter
 *
 * This is the screen the whole filtering change was for, so it is worth being
 * blunt about what it used to do. It fetched `pageSize: 200`, rendered all of
 * them, and computed its four header figures from the array it held:
 * `visible.reduce(...)` for monthly gross, `visible.filter(...).length` for
 * incomplete records, `new Set(visible.map(...)).size` for departments. For a
 * company of thirty that is correct by accident. For a company of two thousand
 * it is a **board-pack figure describing the first two hundred people
 * alphabetically** — and there was nothing on screen to say so.
 *
 * `useDirectorySummary` asks the API the same question the table asks, so the
 * counts and the rows cannot disagree. Where the answer has not arrived the card
 * shows nothing rather than a zero: "0 employees" and "we have not been told
 * yet" are different claims, and a reader has no way to tell them apart.
 *
 * ## Four filters, chosen for this table
 *
 * Department, location, employment status, and **completeness** — the last being
 * the one a payroll clerk actually needs, because "the eleven people who cannot
 * be paid" is not a stored column, it is the absence of three. Completeness sits
 * on the view switcher rather than in the panel because it is a *mode* of
 * reading the directory rather than a narrowing of it, and it carries a count.
 *
 * Location filtering is unavailable offline and says so: a demo `Employee` holds
 * a city string, not a work-location id, so a filter on it would silently match
 * nobody. Naming that is better than a select that returns an empty table.
 */
export function Directory({
  initialQuery,
}: {
  /** From `?q=` — what the header search's "see all results" link arrives
   *  with. */
  initialQuery?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const mutations = useEmployeeMutations();
  const timeZone = useOrgTimezone();

  const list = useListQuery<Filters>({
    filters: { departmentId: "", workLocationId: "", status: "" },
    /* `lastName`, matching the column header that offers the sort — not the
       API's own default of `firstName`. A header whose arrow says "unsorted"
       over a list that is sorted by it is a small lie that costs a click to
       discover. */
    sort: "lastName",
    pageSize: 25,
    ...(initialQuery ? { search: initialQuery } : {}),
  });

  /* The view switcher is separate from `list.filters` because it maps onto three
     different query parameters rather than one, and because it must not be a
     removable chip — "All" is not a filter somebody clears.

     It still has to return to page one. Somebody on page 7 of two thousand who
     switches to "Archived" is asking for a list of four, and `page=7` of that is
     an empty table under a count of four. Same rule as every filter in
     `useListQuery`; this one just lives outside it. */
  const [view, setViewRaw] = useState<View>("active");
  const setView = (next: View) => {
    setViewRaw(next);
    list.setPage(1);
  };

  /** Id of the row whose "fill in missing details" dialog is open. */

  const scope = useMemo(
    () => ({
      ...(view === "archived"
        ? { archivedOnly: true, includeArchived: true }
        : {}),
      ...(view === "incomplete" ? { payrollBlocked: true } : {}),
      ...(view === "not-staff" ? { notStaff: true } : {}),
    }),
    [view],
  );

  const params = useMemo(
    () => ({
      ...list.params,
      ...scope,
      /* Empty strings are "no filter". Dropped rather than sent, because the API
         validates a uuid and would refuse `departmentId=`. */
      ...(list.filters.departmentId
        ? { departmentId: list.filters.departmentId }
        : { departmentId: undefined }),
      ...(list.filters.workLocationId
        ? { workLocationId: list.filters.workLocationId }
        : { workLocationId: undefined }),
      ...(list.filters.status
        ? { status: list.filters.status }
        : { status: undefined }),
    }),
    [list.params, list.filters, scope],
  );

  const {
    employees: rows,
    loading,
    connected,
    error,
    reload,
  } = useEmployeeDirectory(params);
  const summary = useDirectorySummary(params);
  /* Searching and filtering change the request; once the directory has answered
     the filter bar must survive the next one, so a reload replaces the table
     rather than blanking the screen. */
  const answered = useHasAnswered(loading);

  const departments = useDepartments();
  const locations = useWorkLocations();

  const nameOf = (
    options: { id: string; name: string }[],
    id: string,
  ): string => options.find((o) => o.id === id)?.name ?? "Selected";

  const applied: AppliedFilter[] = [
    ...(list.filters.departmentId
      ? [
          {
            label: "Department",
            value: nameOf(departments.flat, list.filters.departmentId),
            onClear: () => list.setFilter("departmentId", ""),
          },
        ]
      : []),
    ...(list.filters.workLocationId
      ? [
          {
            label: "Location",
            value: nameOf(locations.locations, list.filters.workLocationId),
            onClear: () => list.setFilter("workLocationId", ""),
          },
        ]
      : []),
    ...(list.filters.status
      ? [
          {
            label: "Status",
            value:
              STATUS_OPTIONS.find(
                ([value]) => value === list.filters.status,
              )?.[1] ?? list.filters.status,
            onClear: () => list.setFilter("status", ""),
          },
        ]
      : []),
    ...(list.params.q
      ? [
          {
            label: "Search",
            value: list.params.q,
            onClear: () => list.setSearch(""),
          },
        ]
      : []),
  ];

  /*
   * A CSV of what is actually on screen — this page, under whatever filters
   * and sort are applied above — not a second server request for the whole
   * filtered set. That mirrors the rest of this screen's own argument: the
   * four header figures come from the API under the caller's filter rather
   * than from a large unbounded fetch, and an export button should not
   * quietly reintroduce the thing that change was for. The button and the
   * sentence beside it say "shown below" rather than "directory" for the
   * same reason — the honest scope, stated rather than implied.
   */
  /**
   * `EXPORT_DATA`, which this button was not gated on at all.
   *
   * The permission has been on the roles screen since permissions were built,
   * described as "Download staff, pay and attendance as a spreadsheet". A
   * company that deliberately withheld it from an office manager found they
   * could still download the directory. Withholding a permission has to
   * withhold something.
   */
  const mayExport = useCan("EXPORT_DATA");
  /* The same permission a single record edit needs — a bulk assignment changes
     the same two fields, not more. Without it the column is absent rather than
     present and refused. */
  const mayEdit = useCan("EDIT_RECORDS");
  const mayImport = useCan("IMPORT_DATA");
  const invite = useBulkInvite();
  const download = useDownload();

  /** Shared by the desktop row and the mobile card, so a restore cannot behave
   *  differently on the two. */
  const restoreEmployee = async (e: Employee) => {
    try {
      await mutations.restore(e.id);
      reload();
      toast.push({ title: `${fullName(e)} restored`, tone: "success" });
    } catch (error) {
      toast.push({
        title: "Could not restore that record",
        tone: "danger",
        detail: error instanceof Error ? error.message : undefined,
      });
    }
  };
  const selection = useRowSelection();
  /* The rows on screen, never the whole filtered set: "select all" that
     silently ticks 300 people when 25 are visible is a control saying one thing
     and doing another. */
  const pageIds = useMemo(() => rows.map((row) => row.id), [rows]);
  const showLocation = locationColumnUseful(rows, locations.locations.length);

  /**
   * The offline file: the page on screen, built here because there is no server
   * to ask. Returns the file rather than saving it, so both modes end at the
   * same button and cannot report success differently.
   */
  const exportRows = (): FileDownload => {
    const headers = [
      "Staff number",
      "First name",
      "Last name",
      "Job title",
      "Department",
      "Location",
      "Gross monthly (NGN)",
      "Started",
      "Status",
      "Missing for payroll",
    ];
    const csvRows: CsvRow[] = rows.map((e) => ({
      "Staff number": e.employeeNo,
      "First name": e.firstName,
      "Last name": e.lastName,
      "Job title": e.jobTitle,
      Department: e.department,
      Location: e.location,
      "Gross monthly (NGN)":
        e.grossMonthly === null ? "" : e.grossMonthly.toFixed(2),
      Started: e.startDate,
      Status: employmentStatusLook(e.status).label,
      "Missing for payroll": missingForPayroll(e).join("; "),
    }));
    return {
      filename: `employee-directory-${todayIn(timeZone)}.csv`,
      body: toCsv(headers, csvRows),
    };
  };

  /**
   * The nav already hides this route behind `EDIT_RECORDS` — see
   * `nav.tsx`. That hides it from the sidebar; it does not stop somebody who
   * types the URL, and the API answers with the same narrowed row it gives
   * the header search rather than a refusal (nobody's colleague list should
   * 403). This is the other half: a direct visit gets the same honest
   * "cannot load this" the rest of the product gives an under-permissioned
   * route, rather than a table quietly missing most of its columns.
   */
  if (!mayEdit) {
    return (
      <>
        <PageHeader title="Employees" />
        <PageBody>
          <EmptyState
            plain
            icon={<ShieldAlert aria-hidden="true" />}
            title="You do not have access to the employee directory"
            description="Ask whoever manages your company's roles if you need it."
          />
        </PageBody>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Employees"
        action={
          <>
            <ButtonLink href="/people/new" variant="accent" size="sm">
              <Plus aria-hidden="true" className="size-4" />
              Add employee
            </ButtonLink>
            <RowActions
              label="More for employees"
              items={[
                {
                  label: "Import from a spreadsheet",
                  icon: <FileUp />,
                  href: "/people/import",
                  available: mayImport,
                },
                {
                  label: invite.waiting
                    ? `Send invitations (${invite.waiting})`
                    : "Send invitations",
                  icon: <KeyRound />,
                  onSelect: invite.open,
                  available: invite.offered,
                },
                {
                  label: "Tidy records",
                  icon: <ListChecks />,
                  href: "/people/tidy",
                },
                {
                  /* The screen's own filters, so the file covers exactly the
                     people the list is showing, every page of them. */
                  label: "Download this list",
                  icon: <Download />,
                  available: mayExport && rows.length > 0,
                  disabled: download.busy,
                  onSelect: () =>
                    void download.run(async () =>
                      connected ? staffCsv(params) : exportRows(),
                    ),
                },
              ]}
            />
          </>
        }
      />
      {invite.dialog}
      <PageBody className="flex flex-col gap-6">
        {/* Which source the numbers came from, stated rather than implied. */}
        {sourceNote(connected) && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning" size="sm" dot>
              {sourceNote(connected)}
            </Badge>
          </div>
        )}

        <FilterBar
          search={list.search}
          onSearchChange={list.setSearch}
          searchPlaceholder="Search name, role or staff number"
          searchLabel="Search the directory"
          applied={applied}
          onClearAll={list.clearFilters}
          count={summary.total}
          noun={["employee", "employees"]}
          actions={
            <SegmentedControl
              label="Which records"
              value={view}
              onChange={setView}
              options={[
                { value: "active", label: "All" },
                {
                  value: "incomplete",
                  label: label("Incomplete", summary.blockedEverywhere),
                },
                /* Only where there is one: most companies never mark anybody.
                   Kept while it is the view on screen, so putting the last one
                   back does not take the tab away under the reader. */
                ...(summary.notStaff || view === "not-staff"
                  ? [
                      {
                        value: "not-staff" as const,
                        label: label("Not staff", summary.notStaff),
                      },
                    ]
                  : []),
                {
                  value: "archived",
                  label: label("Archived", summary.archived),
                },
              ]}
            />
          }
        >
          <Field label="Department">
            <Select
              value={list.filters.departmentId}
              onChange={(event) =>
                list.setFilter("departmentId", event.target.value)
              }
            >
              <option value="">Every department</option>
              {departments.flat.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </Select>
          </Field>

          {/* The offline case used to carry a sentence explaining that a demo
            record holds a city rather than an office. The select is already
            disabled, which says "not now" without explaining the demo's
            internals to somebody who did not ask. */}
          <Field label="Location">
            <Select
              value={list.filters.workLocationId}
              disabled={!connected}
              onChange={(event) =>
                list.setFilter("workLocationId", event.target.value)
              }
            >
              <option value="">Every location</option>
              {locations.locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Employment status">
            <Select
              value={list.filters.status}
              onChange={(event) => list.setFilter("status", event.target.value)}
            >
              <option value="">Any status</option>
              {STATUS_OPTIONS.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </Select>
          </Field>
        </FilterBar>

        {view === "incomplete" && <TidyLine />}

        {/* The table is the part that says who is on the payroll, so it is not
          said until the directory has answered. After a failure the old page
          showed the error as one red line and then "Nothing here — add
          somebody" under it, which is a claim that the company has no staff. */}
        <LoadState
          loading={loading}
          error={error}
          subject="the employee directory"
          onRetry={reload}
          hasData={answered}
          skeleton="table"
        >
          {rows.length === 0 ? (
            <EmptyState
              mood={applied.length > 0 ? "search" : "nothing"}
              icon={<Search aria-hidden="true" />}
              title={
                view === "archived"
                  ? "Nobody archived"
                  : view === "not-staff" && applied.length === 0
                    ? "Everybody is staff"
                    : applied.length > 0
                      ? "No matches"
                      : "Nothing here"
              }
              {...(view === "archived" || view === "not-staff"
                ? {}
                : {
                    description:
                      applied.length > 0
                        ? "Clear a filter, or search for something else."
                        : "Add somebody to get started.",
                  })}
              action={
                view !== "archived" && view !== "not-staff" ? (
                  <ButtonLink href="/people/new" variant="accent" size="sm">
                    <Plus aria-hidden="true" className="size-4" />
                    Add employee
                  </ButtonLink>
                ) : undefined
              }
            />
          ) : (
            <div className="rounded-lg border border-line bg-surface">
              {/* Above the table, and only when something is ticked. A permanently
              visible bar with disabled controls is furniture. */}
              {mayEdit && selection.count > 0 && (
                <div className="p-3 pb-0">
                  <BulkAssignBar
                    ids={[...selection.selected]}
                    departments={departments.flat.map((d) => ({
                      id: d.id,
                      name: d.name,
                    }))}
                    locations={locations.locations.map((l) => ({
                      id: l.id,
                      name: l.name,
                    }))}
                    onDone={reload}
                    onClear={selection.clear}
                  />
                </div>
              )}
              <div className="hidden sm:block">
                <TableWrap
                  boxed
                  className="rounded-b-none border-0"
                  caption="Employee directory with role, department, salary and status"
                >
                  <THead>
                    {mayEdit && (
                      <TH>
                        <Checkbox
                          /* A visually hidden label rather than `aria-label`:
                       `Checkbox` renders its label in a `<label>` tied to the
                       input, which is what makes the tick itself clickable and
                       is stronger than an attribute. In a table cell it must
                       not be drawn. */
                          label={
                            <span className="sr-only-focusable">
                              Select every row on this page
                            </span>
                          }
                          checked={selection.allSelected(pageIds)}
                          indeterminate={selection.someSelected(pageIds)}
                          onChange={() => selection.toggleAll(pageIds)}
                        />
                      </TH>
                    )}
                    <SortableTH
                      column="lastName"
                      active={list.sort}
                      order={list.order}
                      onSort={list.toggleSort}
                    >
                      Employee
                    </SortableTH>
                    <TH>Department</TH>
                    {showLocation && <TH>Location</TH>}
                    <SortableTH
                      column="grossMonthly"
                      active={list.sort}
                      order={list.order}
                      onSort={list.toggleSort}
                      align="right"
                      startDescending
                    >
                      Gross monthly
                    </SortableTH>
                    <SortableTH
                      column="startDate"
                      active={list.sort}
                      order={list.order}
                      onSort={list.toggleSort}
                      startDescending
                    >
                      Started
                    </SortableTH>
                    <TH>Status</TH>
                    {view === "archived" && (
                      <TH align="right">
                        <span className="sr-only">Restore</span>
                      </TH>
                    )}
                  </THead>
                  <TBody>
                    {rows.map((e) => {
                      return (
                        <TR
                          key={e.id}
                          interactive
                          onClick={rowClick(() =>
                            router.push(`/people/${e.id}`),
                          )}
                        >
                          {mayEdit && (
                            <TD>
                              {/* The row navigates; the checkbox must not. Without
                            this, ticking somebody opens their record and the
                            selection is lost on the way. */}
                              <span
                                onClick={(event) => event.stopPropagation()}
                                role="presentation"
                              >
                                <Checkbox
                                  label={
                                    <span className="sr-only-focusable">
                                      Select {fullName(e)}
                                    </span>
                                  }
                                  checked={selection.isSelected(e.id)}
                                  onChange={() => selection.toggle(e.id)}
                                />
                              </span>
                            </TD>
                          )}
                          <TDPrimary
                            avatar={fullName(e)}
                            personId={e.id}
                            title={
                              <TextLink href={`/people/${e.id}`}>
                                {fullName(e)}
                              </TextLink>
                            }
                            subtitle={`${e.jobTitle} · ${e.employeeNo}`}
                          />
                          <TD>{e.department}</TD>
                          {showLocation && <TD>{e.location}</TD>}
                          <TD
                            align="right"
                            className="tabular font-medium text-ink"
                          >
                            <PayFigure
                              monthly={e.grossMonthly}
                              daily={e.dailyRate}
                            />
                          </TD>
                          <TD className="tabular text-muted">
                            {formatDay(e.startDate)}
                          </TD>
                          <TD>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusLine tone={employmentDot(e.status)}>
                                {employmentStatusLook(e.status).label}
                              </StatusLine>
                              {e.notOnPayroll && (
                                <Badge
                                  tone="neutral"
                                  size="sm"
                                  {...(e.notOnPayrollReason
                                    ? { title: e.notOnPayrollReason }
                                    : {})}
                                >
                                  Not on payroll
                                </Badge>
                              )}
                            </div>
                          </TD>
                          {view === "archived" && (
                            <TD align="right">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void restoreEmployee(e)}
                              >
                                <RotateCcw
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                                Restore
                              </Button>
                            </TD>
                          )}
                        </TR>
                      );
                    })}
                  </TBody>
                </TableWrap>
              </div>

              <ul className="divide-y divide-line sm:hidden">
                {rows.map((e) => {
                  return (
                    <li
                      key={e.id}
                      onClick={rowClick(() => router.push(`/people/${e.id}`))}
                      className="flex flex-col gap-2 p-4"
                    >
                      <div className="flex items-start gap-3">
                        {mayEdit && (
                          <span
                            onClick={(event) => event.stopPropagation()}
                            role="presentation"
                            className="pt-0.5"
                          >
                            <Checkbox
                              label={
                                <span className="sr-only-focusable">
                                  Select {fullName(e)}
                                </span>
                              }
                              checked={selection.isSelected(e.id)}
                              onChange={() => selection.toggle(e.id)}
                            />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <TextLink
                            href={`/people/${e.id}`}
                            className="block text-body-sm text-ink"
                          >
                            {fullName(e)}
                          </TextLink>
                          <p className="mt-0.5 text-meta text-muted">
                            {e.jobTitle} · {e.employeeNo}
                          </p>
                        </div>
                        {view === "archived" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void restoreEmployee(e)}
                          >
                            <RotateCcw
                              aria-hidden="true"
                              className="size-3.5"
                            />
                            Restore
                          </Button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusLine tone={employmentDot(e.status)}>
                          {employmentStatusLook(e.status).label}
                        </StatusLine>
                        {e.notOnPayroll && (
                          <Badge tone="neutral" size="sm">
                            Not on payroll
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-muted">
                        <span>{e.department}</span>
                        {showLocation && <span>{e.location}</span>}
                        <span className="tabular">
                          {formatDay(e.startDate)}
                        </span>
                      </div>

                      <div className="tabular font-medium text-ink">
                        <PayFigure
                          monthly={e.grossMonthly}
                          daily={e.dailyRate}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>

              <Pagination
                page={list.page}
                pageSize={list.pageSize}
                total={summary.total}
                onPageChange={list.setPage}
                onPageSizeChange={list.setPageSize}
                noun={["employee", "employees"]}
                loading={loading}
              />
            </div>
          )}
        </LoadState>
      </PageBody>
    </>
  );
}

/** A switcher option, with its count only once the count is known. */
const label = (text: string, value: number | undefined): string =>
  value === undefined || value === 0 ? text : `${text} (${value})`;
