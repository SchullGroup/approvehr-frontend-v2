"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Network, Settings2 } from "lucide-react";
import {
  Button,
  Callout,
  EmptyState,
  FilterBar,
  Illustration,
  Select,
  IconButton,
  TableWrap,
  Tabs,
  THead,
  TH,
  TBody,
  TR,
  TD,
  TDPrimary,
  LoadState,
} from "@/components/ui";
import { rowClick } from "@/components/ui/table";
import { NoticeLine } from "@/components/portal/notice-line";
import { ApiError } from "@/lib/api/client";
import {
  draftDefaultOf,
  standingRows,
  standingRowsFromApi,
  hrFallbackLine,
  type DefaultAppraiser,
  type StandingRow,
} from "@/lib/performance/appraiser-default";
import { useDepartments } from "@/lib/store/departments";
import {
  FULL_WEIGHT_BP,
  weightLabel,
  type ApiAppraiserMapRow,
  type ApiStandingRow,
} from "@/lib/api/performance";
import { AppraiserRulesPanel } from "@/components/performance/appraiser-rules-panel";
import { AppraiserSetDialog } from "@/components/performance/appraiser-set-dialog";
import { SharedProjectOptions } from "@/components/performance/shared-project-options";
import { TiersForPeriod } from "@/components/performance/appraiser-tiers-view";
import { useAppraiserTiers } from "@/lib/store/appraiser-tiers";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useFeatureSettings } from "@/lib/store/features";
import { useSharedProjects } from "@/lib/store/shared-projects";
import { useHeld } from "@/lib/use-held";
import { useHeldWhileOpen } from "@/lib/use-held-while-open";
import {
  useAppraiserMap,
  useAppraiserMutations,
  useAppraiserRules,
  useAppraisals,
  useStandingAppraiserMap,
  useStandingAppraiserMutations,
} from "@/lib/store/performance";
import { useCan } from "@/lib/permissions";
import { stageWords } from "@/lib/performance/stage-words";

/** A row's own button is part of the row until the pointer is on it. */
const QUIET_ICON = "bg-transparent max-sm:-mr-2";

type MapTab = "people" | "rules";

/** What one row of the table holds, whichever view it is in. */
type Person = {
  id: string;
  name: string;
  department: string | null;
  /** Who the search finds them by besides their own name. */
  appraisers: string;
  period?: ApiAppraiserMapRow;
  standing?: StandingRow;
};

/** A company of thousands is a long table: this many, and then more. */
const PAGE = 50;

/**
 * Who appraises whom.
 *
 * ## Only when it is asked for
 *
 * `multiAppraiser` is off by default and the setup wizard never asks about it. A
 * company with one manager per person sees no roles, no shares and never the word
 * "matrix": their mapping is filled in when a period starts, one line manager
 * each at 100%, and nothing here is needed to run an appraisal.
 *
 * ## One table, under each department's name
 *
 * Everybody and who appraises them, read down one page, with a search that finds
 * a person by their own name or their appraiser's. "All appraisal periods" is
 * where it opens: the company's standing arrangement. Choosing a period turns the
 * appraiser column into the list to pick from.
 *
 * ## The weight rule lives on the server
 *
 * `setAppraisers` refuses a set that does not sum to exactly 100%. The dialog
 * checks the same thing with `weightProblem` so the refusal arrives while
 * somebody is still looking at the row, as well as and never instead of it.
 */
export function AppraiserMapTab() {
  /* The cycle list is fetched here rather than passed down from the screen, so
     opening `/performance` on the KPI tab does not request it. */
  const { cycles, loading: cyclesLoading } = useAppraisals();
  const mutations = useAppraiserMutations();

  /* "All appraisal periods" is the default (owner, 24 Nov 2026): who appraises
     whom is the company's standing arrangement, and one period is an override
     view. A period's own page links here with `?period=`, so it opens on that
     one. */
  const [chosen, setChosen] = useState<string>(
    useSearchParams()?.get("period") ?? "",
  );
  const [tab, setTab] = useState<MapTab>("people");
  /** Whose appraiser was picked last, so the row can say it is saved. */
  const [savedFor, setSavedFor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<ApiAppraiserMapRow | null>(null);
  /** The person whose own setting is being changed in the "All appraisal periods" view. */
  const [editingStanding, setEditingStanding] = useState<string | null>(null);
  const canManage = useCan("MANAGE_SETTINGS");
  const rules = useAppraiserRules();

  /* Fetched once for the whole table rather than once per row — a period of two
     hundred people would otherwise open two hundred identical requests. The
     dialog fetches its own copy because it is also opened from the period
     screen, where this tab is not mounted. */
  const { employees, people: lookups } = useEmployeeDirectory({
    pageSize: 200,
  });
  const { flat: departmentList } = useDepartments();
  /* Whether the people who shared a project with somebody are listed first in their row's list.
     Read once here for the whole table; each row asks the server only when somebody opens it. */
  const { workInAnswers } = useFeatureSettings();
  const people = useMemo(
    () =>
      employees.map((person) => ({
        id: person.id,
        name: `${person.firstName} ${person.lastName}`,
        jobTitle: person.jobTitle,
      })),
    [employees],
  );

  const cycle = cycles.find((one) => one.id === chosen) ?? null;
  const cycleId = cycle?.id ?? null;

  const {
    map: freshMap,
    loading,
    error,
    editable,
    refusal,
    reload,
  } = useAppraiserMap(cycleId, {});
  /* A save asks again, and the list stays where it is while it does. */
  const heldMap = useHeld(freshMap, freshMap !== null);
  const map =
    freshMap ??
    (error === null && heldMap?.cycleId === cycleId ? heldMap : null);
  /* "All appraisal periods": what the server says a period starting now would give everybody, which
     knows about their own setting and the rules. Asked only while that view is the one open. A server
     with no such read falls back to the reporting line worked out below. */
  const standingRead = useStandingAppraiserMap(cycleId === null);
  const heldStanding = useHeld(standingRead.map, standingRead.map !== null);
  const standingMap =
    standingRead.map ?? (standingRead.error === null ? heldStanding : null);
  /* A period that splits a score across tiers of appraiser is set up by tier, not by weight: the weights
     editor below would write rows that are in no tier. A server without tiers answers nothing, and the
     screen below is the one it always was. */
  const tiers = useAppraiserTiers(cycleId);

  /* Each department's head, by id and by name: the API's second choice when
     nobody is recorded as somebody's manager. */
  const parents = new Map(
    departmentList.map((one) => [one.id, one.parentId ?? null] as const),
  );
  const heads = (() => {
    const names = new Map(lookups.map((one) => [one.id, one.fullName]));
    return new Map(
      departmentList.map((one) => [
        one.id,
        one.headId
          ? { id: one.headId, name: names.get(one.headId) ?? "Their head" }
          : null,
      ]),
    );
  })();

  /* The standing view: everybody employed with the appraiser the reporting
     line gives them, worked out with the API's own rule. */
  const fromServer =
    cycleId === null && standingMap
      ? standingRowsFromApi(standingMap.rows)
      : null;
  const standing: StandingRow[] =
    cycleId !== null
      ? []
      : (fromServer ??
        standingRows(
          lookups.map((one) => ({
            id: one.id,
            fullName: one.fullName,
            jobTitle: one.jobTitle,
            department: one.department,
            managerId: one.managerId ?? null,
            departmentId: one.departmentId ?? null,
          })),
          departmentList.map((one) => ({
            id: one.id,
            headId: one.headId,
            parentId: one.parentId ?? null,
          })),
        ));

  /* On a period that has not started, somebody nobody is mapped to yet gets
     the reporting line when it starts, so that is what the row says. */
  const fallbackOf = (row: ApiAppraiserMapRow) =>
    draftDefaultOf(row, cycle?.stage, heads, parents);
  /* People HR appraises because nothing above them is recorded: a calm
     to-do with one fix, never an error. Nothing is said about a period that
     is over. */
  const published = cycle?.stage === "PUBLISHED";
  /* "Rating" is what the appraisers' marks come to, and there are none before a
     period starts: a column that is empty for every row of a draft says
     nothing and takes room from the name. */
  const showRating = cycle !== null && cycle.stage !== "DRAFT";
  const hrCount = published
    ? 0
    : cycleId === null
      ? standing.filter((row) => row.appraiser.source === "hr").length
      : (map?.rows ?? []).filter(
          (row) =>
            row.appraisers.length === 0 &&
            (fallbackOf(row)?.source ?? "hr") === "hr",
        ).length;
  if (cycleId !== null && tiers.map?.inUse === true) {
    return (
      <TiersForPeriod
        cycles={cycles}
        cycleId={cycleId}
        onChoose={setChosen}
        tiers={tiers}
      />
    );
  }
  if (!editable) {
    return (
      <Callout tone="warning" title="This needs a connection to the server">
        {refusal}
      </Callout>
    );
  }

  /**
   * One appraiser, at 100%, saved from the row.
   *
   * The same `PUT` the dialog sends — a set of one at the full weight — so the
   * server rule that a set makes exactly 100% is satisfied by construction
   * rather than waived. Errors are thrown rather than swallowed: the row shows
   * the API's own sentence under itself, because a pick that silently did
   * nothing is the failure this whole change is about.
   */
  const quickAssign = async (row: ApiAppraiserMapRow, appraiserId: string) => {
    if (!cycleId) return;
    setSavedFor(null);
    await mutations.setAppraisers(cycleId, row.employeeId, [
      { appraiserId, role: "LINE_MANAGER", weightBp: FULL_WEIGHT_BP },
    ]);
    setSavedFor(row.employeeId);
    reload();
  };

  const noLine = hrFallbackLine(hrCount);

  /* Sorted by name and never by appraiser, so a row stays where it is when the
     appraiser on it is changed. */
  const everybody: Person[] = (
    cycleId === null
      ? standing.map((row) => ({
          id: row.employeeId,
          name: row.employeeName,
          department: row.department ?? null,
          appraisers: row.appraiser.name ?? "HR",
          standing: row,
        }))
      : (map?.rows ?? []).map((row) => ({
          id: row.employeeId,
          name: row.employeeName,
          department: row.departmentName ?? null,
          appraisers:
            row.appraisers.map((one) => one.appraiserName).join(" ") ||
            (fallbackOf(row)?.name ?? "HR"),
          period: row,
        }))
  ).sort(
    (x, y) =>
      /* Nobody's department goes last, whatever the others are called. */
      Number(x.department === null) - Number(y.department === null) ||
      (x.department ?? "").localeCompare(y.department ?? "") ||
      x.name.localeCompare(y.name),
  );
  const wanted = query.trim().toLowerCase();
  const found =
    wanted === ""
      ? everybody
      : everybody.filter((one) =>
          `${one.name} ${one.appraisers}`.toLowerCase().includes(wanted),
        );
  const groups = new Map<string | null, { count: number; rows: Person[] }>();
  found.forEach((one, index) => {
    const group = groups.get(one.department) ?? { count: 0, rows: [] };
    group.count += 1;
    if (index < shown) group.rows.push(one);
    groups.set(one.department, group);
  });

  const standingWaiting =
    cycleId === null && standingRead.available && fromServer === null;
  const canSetStanding = canManage && fromServer !== null;
  const columns =
    cycleId === null ? (canSetStanding ? 3 : 2) : showRating ? 4 : 3;

  const table = (
    <div className="flex flex-col gap-5">
      {/* The one thing still worth saying out loud: people the reporting line
          gives nobody. */}
      {noLine !== null && (
        <NoticeLine tone="muted">
          <span>{noLine}</span>
          <Link
            href="/people/departments"
            className="font-medium text-accent-text underline-offset-2 hover:underline"
          >
            Set a department head
          </Link>
        </NoticeLine>
      )}
      <FilterBar
        search={query}
        onSearchChange={(value) => {
          setQuery(value);
          setShown(PAGE);
        }}
        searchPlaceholder="Find a person or an appraiser"
        searchLabel="Find a person or an appraiser"
        actions={
          <Select
            aria-label="Appraisal period"
            className="w-auto max-w-full"
            value={cycleId ?? ""}
            onChange={(event) => {
              setChosen(event.target.value);
              setSavedFor(null);
              setShown(PAGE);
            }}
          >
            <option value="">All appraisal periods</option>
            {cycles.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}, {stageWords(one.stageLabel)}
              </option>
            ))}
          </Select>
        }
      />
      <LoadState
        loading={
          cycleId !== null
            ? loading
            : standingWaiting
              ? standingRead.loading
              : cyclesLoading && lookups.length === 0
        }
        error={
          cycleId !== null ? error : standingWaiting ? standingRead.error : null
        }
        subject="who appraises whom"
        onRetry={cycleId !== null ? reload : standingRead.reload}
        hasData={!standingWaiting && everybody.length > 0}
        skeleton="table"
      >
        {standingWaiting ? null : everybody.length === 0 ? (
          <EmptyState
            art={<Illustration name="hand-on-hip" />}
            icon={<Network aria-hidden="true" />}
            title="Nobody on the staff list"
            description="Add people first."
          />
        ) : found.length === 0 ? (
          <p className="text-body-sm text-muted">Nobody matches</p>
        ) : (
          <>
            <TableWrap
              caption={
                cycle
                  ? `Appraisers in ${cycle.name}`
                  : "Who appraises whom unless a period says otherwise"
              }
            >
              <THead>
                <TH>Person</TH>
                <TH>Appraiser</TH>
                {showRating && (
                  <TH align="right" className="hidden sm:table-cell">
                    Rating
                  </TH>
                )}
                {(cycleId !== null || canSetStanding) && (
                  <TH align="right">
                    <span className="sr-only">Change</span>
                  </TH>
                )}
              </THead>
              {[...groups.entries()].map(([department, group]) =>
                group.rows.length === 0 ? null : (
                  <TBody key={department ?? "none"}>
                    <tr>
                      <th
                        scope="colgroup"
                        colSpan={columns}
                        className="pt-7 pb-2 text-left text-body-sm font-semibold text-ink"
                      >
                        {department ?? "No department"}
                        <span className="ml-2 font-normal text-muted">
                          {group.count}
                        </span>
                      </th>
                    </tr>
                    {group.rows.map((one) =>
                      one.period ? (
                        <PersonTableRow
                          key={one.id}
                          row={one.period}
                          people={people}
                          fallback={fallbackOf(one.period)}
                          readOnly={published}
                          showRating={showRating}
                          suggest={workInAnswers === true}
                          saved={savedFor === one.id}
                          onEdit={() => setEditing(one.period ?? null)}
                          onQuickAssign={(appraiserId) =>
                            one.period
                              ? quickAssign(one.period, appraiserId)
                              : Promise.resolve()
                          }
                        />
                      ) : one.standing ? (
                        <StandingTableRow
                          key={one.id}
                          row={one.standing}
                          {...(canSetStanding
                            ? { onEdit: () => setEditingStanding(one.id) }
                            : {})}
                        />
                      ) : null,
                    )}
                  </TBody>
                ),
              )}
            </TableWrap>
            {found.length > shown && (
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => setShown((count) => count + PAGE)}
              >
                Show more
              </Button>
            )}
          </>
        )}
      </LoadState>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      {/* A rule is read when a period starts and a period has its own mapping, so
          the rules sit beside the people rather than above them. */}
      {rules.available ? (
        <Tabs
          items={[
            { id: "people", label: "People" },
            {
              id: "rules",
              label: "Rules for groups",
              count: rules.rules?.length || undefined,
            },
          ]}
          value={tab}
          onChange={(next) => setTab(next === "rules" ? "rules" : "people")}
        >
          <div className="pt-3">
            {tab === "rules" ? (
              <AppraiserRulesPanel
                read={rules}
                onChanged={standingRead.reload}
              />
            ) : (
              table
            )}
          </div>
        </Tabs>
      ) : (
        table
      )}

      {editingStanding !== null &&
        cycleId === null &&
        standingMap?.rows.some((one) => one.employeeId === editingStanding) && (
          <StandingAppraisersDialog
            key={editingStanding}
            row={standingMap.rows.find(
              (one) => one.employeeId === editingStanding,
            )!}
            onClose={() => setEditingStanding(null)}
            onSaved={() => {
              setEditingStanding(null);
              standingRead.reload();
            }}
          />
        )}

      {editing && cycleId && (
        <AppraisersDialog
          cycleId={cycleId}
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * How long the pointer rests on a row's list before it is asked about. Long enough that sweeping down a
 * column of two hundred rows asks for none of them, short enough that the answer is usually there by
 * the time somebody has reached for the list.
 */
const SUGGEST_DWELL_MS = 250;

/** One person in the "All appraisal periods" view, and where their appraiser comes from when it is not their manager. */
function StandingTableRow({
  row,
  onEdit,
}: {
  row: StandingRow;
  /** Absent for somebody who may not change it. */
  onEdit?: () => void;
}) {
  const from = standingWords(row);
  return (
    <TR
      interactive={onEdit !== undefined}
      {...(onEdit ? { onClick: rowClick(onEdit) } : {})}
    >
      <TDPrimary
        avatar={row.employeeName}
        personId={row.employeeId}
        title={row.employeeName}
        subtitle={row.jobTitle}
        mark={row.warnings?.map((one) => one.message)}
      />
      <TD>
        <span className="text-ink">
          {row.appraiser.name ?? "HR"}
          {row.more ? ` and ${String(row.more)} more` : ""}
        </span>
        {from !== null && <span className="block text-muted">{from}</span>}
      </TD>
      {onEdit && (
        <TD align="right">
          <IconButton
            label={`Change who appraises ${row.employeeName} in every period`}
            variant="ghost"
            className={QUIET_ICON}
            onClick={onEdit}
          >
            <Settings2 aria-hidden="true" className="size-4" />
          </IconButton>
        </TD>
      )}
    </TR>
  );
}

/**
 * One person in a period, and the whole fix in place.
 *
 * One line manager at 100% is the common case, and the API models it as exactly
 * that, a set of one at 10000 basis points, so the row picks a person and saves.
 * Several appraisers, their roles and their shares are one click away.
 *
 * It saves on the pick with no confirm step: the act is reversible where it was
 * made, and the API refuses the two things that would matter, appraising yourself
 * and dropping somebody who has already sent a review.
 */
function PersonTableRow({
  row,
  people,
  fallback = null,
  readOnly = false,
  showRating = false,
  suggest,
  saved,
  onEdit,
  onQuickAssign,
}: {
  row: ApiAppraiserMapRow;
  people: { id: string; name: string; jobTitle: string }[];
  /**
   * On a period that has not started, who its start will give this person when
   * nobody is set here: the reporting line. Null once it has started.
   */
  fallback?: DefaultAppraiser | null;
  /** A published period: who appraised, as recorded, and nothing to change. */
  readOnly?: boolean;
  /** The period has started, so there is a rating to show. */
  showRating?: boolean;
  /** The company lists the people who shared a project with this person first. */
  suggest: boolean;
  /** This row's pick was the last thing saved. */
  saved: boolean;
  onEdit: () => void;
  onQuickAssign: (appraiserId: string) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  /* Asked for the first time somebody reaches for this row's list (focus, a press, a key) or rests the
     pointer on it, not for every row of a table of two hundred when it is drawn, and not for every row
     a pointer crosses on its way down the column. */
  const [touched, setTouched] = useState(false);
  const dwell = useRef<number | null>(null);
  const stopDwelling = () => {
    if (dwell.current !== null) window.clearTimeout(dwell.current);
    dwell.current = null;
  };
  useEffect(() => stopDwelling, []);
  const shared = useSharedProjects(row.employeeId, suggest && touched);
  /* The list somebody has opened is never rearranged under them: what arrives while it is open is
     applied the next time. See `useHeldWhileOpen`. */
  const colleagues = useHeldWhileOpen(shared.colleagues);
  const reach = (press: boolean) => {
    stopDwelling();
    setTouched(true);
    if (press) colleagues.press();
    else colleagues.hold();
  };
  const several = row.appraisers.length > 1;
  const current = row.appraisers[0] ?? null;
  const options = people.filter((person) => person.id !== row.employeeId);
  /* Somebody who has since left is still the current appraiser until changed,
     so the dropdown has to be able to show them. */
  const missing =
    current && !options.some((person) => person.id === current.appraiserId);

  return (
    <TR>
      <TDPrimary
        avatar={row.employeeName}
        personId={row.employeeId}
        title={row.employeeName}
        subtitle={row.jobTitle}
        /* On a phone the appraiser's whole name needs the room more than the photo does. */
        className="max-sm:[&>span>:first-child]:hidden"
      />
      <TD>
        {readOnly ? (
          <span
            className={
              row.appraisers.length > 0
                ? "text-body-sm text-ink"
                : "text-body-sm text-muted"
            }
          >
            {row.appraisers.length > 0
              ? row.appraisers
                  .map((one) =>
                    row.appraisers.length > 1
                      ? `${one.appraiserName} ${weightLabel(one.weightBp)}`
                      : one.appraiserName,
                  )
                  .join(", ")
              : "Not recorded"}
          </span>
        ) : several ? (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-ink">
            {row.appraisers
              .map((one) => `${one.appraiserName} ${weightLabel(one.weightBp)}`)
              .join(", ")}
          </span>
        ) : (
          <div
            className="w-40 max-w-full sm:w-64"
            onPointerEnter={() => {
              if (touched || dwell.current !== null) return;
              dwell.current = window.setTimeout(() => {
                dwell.current = null;
                setTouched(true);
              }, SUGGEST_DWELL_MS);
            }}
            onPointerLeave={stopDwelling}
          >
            <Select
              aria-label={`Appraiser for ${row.employeeName}`}
              disabled={saving}
              value={current?.appraiserId ?? ""}
              onFocus={() => reach(false)}
              onMouseDown={() => reach(true)}
              onKeyDown={() => reach(false)}
              onBlur={colleagues.release}
              onChange={(event) => {
                const appraiserId = event.target.value;
                colleagues.release();
                if (!appraiserId || appraiserId === current?.appraiserId)
                  return;
                setSaving(true);
                setFailed(null);
                void onQuickAssign(appraiserId)
                  .catch((error: unknown) => {
                    setFailed(
                      error instanceof ApiError
                        ? error.message
                        : "That did not save. Try again.",
                    );
                  })
                  .finally(() => setSaving(false));
              }}
            >
              {/* Shows the default while nothing is chosen, and is not in the
                  list when it is opened: the person it names is in the list
                  already, and the same name twice read as two different people. */}
              {current === null && (
                <option value="" hidden disabled>
                  {saving
                    ? "Saving…"
                    : fallback && fallback.source === "hr"
                      ? "HR"
                      : (fallback?.name ?? "Their manager")}
                </option>
              )}
              {missing && current && (
                <option value={current.appraiserId}>
                  {current.appraiserName}
                </option>
              )}
              <SharedProjectOptions
                people={options}
                colleagues={colleagues.shown}
                text={(person) => person.name}
              />
            </Select>
            {/* Said only where the name is not simply their manager's. */}
            {current === null &&
              fallback &&
              fallback.source !== "manager" &&
              !saving && (
                <p className="mt-1 text-meta text-muted">
                  {fallback.source === "hr"
                    ? "No manager or department head recorded"
                    : fallback.source === "rule"
                      ? `Rule for ${fallback.via ?? "their group"}`
                      : fallback.source === "set"
                        ? "Set for them, for every period"
                        : "Head of department"}
                </p>
              )}
            {current?.source === "HR_FALLBACK" && !saving && !saved && (
              <p className="mt-1 text-meta text-muted">
                HR (no manager recorded)
              </p>
            )}
            {saved && !saving && failed === null && (
              <p role="status" className="mt-1 text-meta text-muted">
                Saved
              </p>
            )}
            {failed !== null && (
              <p role="alert" className="mt-1 text-meta text-ink">
                {failed}
              </p>
            )}
          </div>
        )}
      </TD>
      {showRating && (
        <TD align="right" className="tabular hidden sm:table-cell">
          {row.weightedRating === null
            ? ""
            : `${String(row.weightedRating)} of 5`}
        </TD>
      )}
      <TD align="right">
        {!readOnly && (
          <IconButton
            label={`Set several appraisers for ${row.employeeName} and their shares`}
            variant="ghost"
            className={QUIET_ICON}
            onClick={onEdit}
          >
            <Settings2 aria-hidden="true" className="size-4" />
          </IconButton>
        )}
      </TD>
    </TR>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The whole set for one person in one period, replaced. The dialog itself is `AppraiserSetDialog`, which is
 * also what a person's own setting and a group's rule use: see its header for why the set goes whole.
 */
export function AppraisersDialog({
  cycleId,
  row,
  onClose,
  onSaved,
}: {
  cycleId: string;
  row: ApiAppraiserMapRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { setAppraisers } = useAppraiserMutations();
  return (
    <AppraiserSetDialog
      title={`Who appraises ${row.employeeName}`}
      description="How much each appraiser's overall rating weighs against the others'. The shares make 100%."
      subjectId={row.employeeId}
      initial={row.appraisers.map((one) => ({
        appraiserId: one.appraiserId,
        role: one.role,
        weightBp: one.weightBp,
        note: one.note,
      }))}
      startWith={row.lineManagerId}
      locked={row.appraisers
        .filter((one) => one.submitted)
        .map((one) => ({ id: one.appraiserId, name: one.appraiserName }))}
      emptyNote={{
        title: "Nobody would appraise them",
        body: "They will finish the period with no rating, and the period will name them.",
      }}
      onSave={(entries) => setAppraisers(cycleId, row.employeeId, entries)}
      onSaved={onSaved}
      onClose={onClose}
    />
  );
}

/** Where a standing appraiser comes from, or nothing when it is simply their line manager. */
function standingWords(row: StandingRow): string | null {
  switch (row.appraiser.source) {
    case "set":
      return "Set for them";
    case "rule":
      return `Rule for ${row.appraiser.via ?? "their group"}`;
    case "department-head":
      return "Head of department";
    default:
      return null;
  }
}

/**
 * One person's own setting, kept once and read when a period starts: the whole set, replaced. It beats any
 * rule for their group, and an empty set removes it so they follow the rule or the reporting line again.
 * The dialog is `AppraiserSetDialog`, which a period's row and a group's rule use as well.
 */
function StandingAppraisersDialog({
  row,
  onClose,
  onSaved,
}: {
  row: ApiStandingRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { setStanding } = useStandingAppraiserMutations();
  /* Open on what they have now, so a change starts from it. Their own setting keeps its notes; an
     appraiser a rule or the reporting line gave them does not carry that rule's note into a setting that
     is not the rule's. */
  const own = row.standing.length > 0;
  return (
    <AppraiserSetDialog
      title={`Who appraises ${row.employeeName}`}
      description="For every period that starts from now on. A period that is already running keeps what it has."
      subjectId={row.employeeId}
      initial={(own ? row.standing : row.appraisers).map((one) => ({
        appraiserId: one.appraiserId,
        role: one.role,
        weightBp: one.weightBp,
        note: own ? one.note : null,
      }))}
      startWith={row.lineManagerId}
      emptyNote={{
        title: "This removes their own setting",
        body: "They follow the rule for their group, or the reporting line, from the next period that starts.",
      }}
      saveLabel="Save for every period"
      onSave={(entries) => setStanding(row.employeeId, entries)}
      onSaved={onSaved}
      onClose={onClose}
    />
  );
}
