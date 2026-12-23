"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Search } from "lucide-react";
import {
  Button,
  EmptyState,
  Input,
  LoadState,
  SegmentedControl,
  useToast,
} from "@/components/ui";
import { DragGhost, useDragInto } from "@/components/ui/drag-into";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  departments as departmentsApi,
  employees as employeesApi,
  type ApiDepartment,
  type ApiOrgChart,
} from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { useCan } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import { ArrangeDialog, type Arrangement } from "./arrange-dialog";
import { DepartmentTree, type Picking } from "./departments-tree";
import {
  buildModel,
  pruneNode,
  subtreeIds,
  type ChartModel,
  type ChartNode,
  type ChartPerson,
} from "./model";
import { ReportingChart } from "./reporting-chart";
import { personMatches } from "./tree-layout";

type View = "reporting" | "departments";

/** Up to this many people, every department starts open. Above it, the departments are the page. */
const SMALL_COMPANY = 40;

/**
 * The org chart: who is where, and a way to change it.
 *
 * ## Two views of one company
 *
 * **Reporting lines** is the chart drawn the way an org chart is drawn: a card per person, joined
 * to their manager (`reporting-chart.tsx`). **Departments** is the list (`departments-tree.tsx`),
 * which is also where everything can be rearranged. They answer different questions, "who reports
 * to whom" and "who is in which cost centre", and a company that has filled in only one of the two
 * still gets a useful screen, which is why neither replaces the other.
 *
 * It opens on the reporting lines when anybody has a manager set, and on the departments when
 * nobody does: a chart of a company with no reporting lines is one card over a row of strangers.
 *
 * The switch and the drawing were lost for two months in a merge that kept one side of this file
 * and left the other's component behind, unused. With them went Arrange, which was only offered on
 * the departments view while the screen still thought it was on the other. So Arrange is offered in
 * both views now, and takes the reader to the one it works in.
 *
 * ## It edits, and the writes are the ones the model already had
 *
 * Re-parenting is `POST /departments/:id/move`, the head is `PATCH /departments/:id`, hiding is the
 * archive that has always existed, and moving somebody is `POST /departments/:id/employees`.
 *
 * Every draggable thing also has a menu that opens a picker, and that is the path that works with
 * a keyboard, a screen reader, a phone, and a company where the target is three screens away.
 *
 * ## No money on this screen at all
 *
 * The org-chart payload carries no pay at any permission, and this screen does not render the
 * department total either, even for a reader who holds `VIEW_SALARIES` and could see it.
 *
 * The reason is what a total means on a *small* department. "1 person here · ₦550,000.00 a month"
 * is not an aggregate, **it is that person's salary, printed next to their name**, and two people
 * is a subtraction away. An org chart is the one screen that gets put on a projector, so the reader
 * holding the permission is not the only person who ends up seeing it. Department cost still
 * exists, on `/people/departments`, which is a screen somebody opens to look at cost.
 */
export function OrgChartScreen() {
  const { isConnected, employeeId } = useSession();
  const toast = useToast();

  /* The same split the API makes: changing the shape of the company is
     `MANAGE_SETTINGS`, moving a person between departments is `EDIT_RECORDS`.
     A reader with neither gets the chart and no controls: absent, not
     disabled, which is the rule everywhere else in this product. */
  const canStructure = useCan("MANAGE_SETTINGS");
  const canMovePeople = useCan("EDIT_RECORDS");
  const canArrange = canStructure || canMovePeople;
  /* The API's own rule for reading one record: this permission, or it is yours. A colleague's name
     is a name on this chart for everybody else, and not a link to a page that refuses them. */
  const canOpenRecords = useCan("VIEW_SALARIES");
  const opens = useCallback(
    (id: string) => canOpenRecords || id === employeeId,
    [canOpenRecords, employeeId],
  );

  const [arranging, setArranging] = useState(false);
  /* Null until somebody chooses, so the default can follow the data once it
     arrives instead of being fixed before anything is known. */
  const [view, setView] = useState<View | null>(null);
  const [query, setQuery] = useState("");
  /* The groups somebody has opened or closed: each is the other way round from how it started. */
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  const [reloadAt, setReloadAt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);

  /**
   * Staleness by comparing a key during render, never `setLoading(true)` inside
   * the effect — that is a synchronous setState in an effect, which cascades a
   * render for nothing and is what `npm run check` refuses. Same shape as
   * `lib/store/shifts.ts`.
   */
  const key = String(reloadAt);
  const [fetched, setFetched] = useState<{
    key: string;
    chart: ApiOrgChart | null;
    tree: ApiDepartment[];
    flat: ApiDepartment[];
    error: Error | null;
  } | null>(null);

  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      try {
        /* Two requests, in parallel, and never one per department — a company
           with thirty of them would otherwise cost thirty round trips to draw
           one screen. `includeArchived` so the hidden ones can be offered back. */
        const [chart, departments] = await Promise.all([
          employeesApi.orgChart(controller.signal),
          departmentsApi.tree(true, controller.signal),
        ]);
        if (!cancelled) {
          setFetched({
            key,
            chart,
            tree: departments.tree,
            flat: departments.flat as ApiDepartment[],
            error: null,
          });
        }
      } catch (caught) {
        if (cancelled) return;
        if (caught instanceof DOMException && caught.name === "AbortError")
          return;
        setFetched({
          key,
          chart: null,
          tree: [],
          flat: [],
          error: caught instanceof Error ? caught : new Error(String(caught)),
        });
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isConnected, key]);

  const loading = fetched === null || fetched.key !== key;
  const error = fetched?.error ?? null;

  const chart = fetched?.chart ?? null;
  const model: ChartModel | null = useMemo(
    () =>
      fetched?.chart
        ? buildModel(fetched.chart, fetched.tree, fetched.flat)
        : null,
    [fetched],
  );

  const hasReportingLines =
    model !== null && model.withoutManager < model.people;
  const mode: View = view ?? (hasReportingLines ? "reporting" : "departments");

  const needle = query.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!model) return { nodes: [], unplaced: [] };
    if (needle === "") return { nodes: model.roots, unplaced: model.unplaced };
    return {
      nodes: model.roots
        .map((node) => pruneNode(node, needle))
        .filter((node): node is ChartNode => node !== null),
      unplaced: model.unplaced.filter((person) => matches(person, needle)),
    };
  }, [model, needle]);

  const startsOpen = model !== null && model.people <= SMALL_COMPANY;

  /* ------------------------------------------------------------------ writes */

  const reload = useCallback(() => setReloadAt((n) => n + 1), []);

  /** Saves one change. The answer is the server's refusal, or null once it is done. */
  const write = useCallback(
    async (what: Arrangement): Promise<string | null> => {
      if (!model) return null;
      const named = (id: string | null) =>
        model.flat.find((department) => department.id === id)?.name ??
        "the department";
      setBusy(what.kind === "person" ? what.personId : what.departmentId);
      try {
        let said: string;
        if (what.kind === "person") {
          await departmentsApi.assign(what.departmentId, [what.personId]);
          said = `${nameOf(model, what.personId)} moved to ${named(what.departmentId)}`;
        } else if (what.kind === "department") {
          await departmentsApi.move(what.departmentId, what.parentId);
          said =
            what.parentId === null
              ? `${named(what.departmentId)} is now a top-level department`
              : `${named(what.departmentId)} moved under ${named(what.parentId)}`;
        } else if (what.kind === "head") {
          await departmentsApi.update(what.departmentId, {
            headId: what.headId,
          });
          said =
            what.headId === null
              ? `${named(what.departmentId)} has no head`
              : `${nameOf(model, what.headId)} leads ${named(what.departmentId)}`;
        } else {
          await departmentsApi.archive(what.departmentId);
          said = `${named(what.departmentId)} hidden`;
        }
        toast.push({ title: said, tone: "success" });
        reload();
        return null;
      } catch (caught) {
        return caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again in a moment.";
      } finally {
        setBusy(null);
      }
    },
    [model, reload, toast],
  );

  /** A drop has no button to say a refusal beside, so it is said at the foot of the screen. */
  const drop = useCallback(
    async (what: Arrangement) => {
      const refused = await write(what);
      if (refused !== null) toast.push({ title: refused, tone: "danger" });
    },
    [toast, write],
  );

  /* One handler for both kinds, because `useDragInto` does not know what a
     department is — see its header. */
  const onDrop = useCallback(
    (moved: { id: string; kind: string }, targetId: string) => {
      if (!model) return;
      if (moved.kind === "person") {
        void drop({
          kind: "person",
          personId: moved.id,
          departmentId: targetId,
        });
        return;
      }
      void drop({
        kind: "department",
        departmentId: moved.id,
        parentId: targetId === "top" ? null : targetId,
      });
    },
    [model, drop],
  );

  const canDrop = useCallback(
    (moved: { id: string; kind: string }, targetId: string) => {
      if (!model) return false;
      if (moved.kind === "person") return targetId !== "top" && canMovePeople;
      if (!canStructure) return false;
      if (targetId === "top") {
        const node = findNode(model.roots, moved.id);
        /* Already top-level: the move would be a no-op, and a target that
           lights up for nothing teaches people the highlight means nothing. */
        return node !== null && node.department.depth > 0;
      }
      const node = findNode(model.roots, moved.id);
      if (!node) return false;
      /* Its own subtree is refused before it lights up. The API refuses it too,
         and offering a move only to have it come back refused is the dead
         control this codebase keeps removing. */
      return !subtreeIds(node).has(targetId);
    },
    [model, canMovePeople, canStructure],
  );

  const { drag, start } = useDragInto({ onDrop, canDrop });

  /* -------------------------------------------------------------------- gates */

  if (!isConnected) {
    return (
      <>
        <PageHeader title="Org chart" />
        <PageBody>
          <EmptyState
            plain
            icon={<Building2 aria-hidden="true" />}
            title="The org chart needs the API"
            description="It is built from the departments and the reporting line on everybody's record, which only exist on a server."
          />
        </PageBody>
      </>
    );
  }

  const empty =
    model !== null && model.roots.length === 0 && model.unplaced.length === 0;

  return (
    <>
      <PageHeader
        title="Org chart"
        {...(model && !empty
          ? { subline: <Facts model={model} canStructure={canStructure} /> }
          : {})}
        action={
          canArrange && model !== null && !empty ? (
            <Button
              type="button"
              variant={arranging ? "accent" : "secondary"}
              size="sm"
              onClick={() => {
                setArranging((on) => !on);
                setView("departments");
              }}
            >
              {arranging ? "Done" : "Arrange"}
            </Button>
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-6">
        <LoadState
          loading={loading}
          error={error}
          subject="the org chart"
          onRetry={reload}
          hasData={model !== null}
          skeleton="table"
        >
          {!model || !chart || empty ? (
            <EmptyState
              icon={<Building2 aria-hidden="true" />}
              title="There is nobody to chart yet"
            />
          ) : (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="w-full sm:max-w-sm">
                  <Input
                    value={query}
                    icon={<Search aria-hidden="true" className="size-4" />}
                    placeholder="Find a person, a job title or a department"
                    aria-label="Search the org chart"
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                <SegmentedControl<View>
                  label="How to draw the company"
                  className="self-start sm:self-auto"
                  value={mode}
                  options={[
                    { value: "reporting", label: "Reporting lines" },
                    { value: "departments", label: "Departments" },
                  ]}
                  onChange={(next) => {
                    setView(next);
                    if (next === "reporting") setArranging(false);
                  }}
                />
              </div>

              {/* Named rather than quietly straightened out. A loop is somebody's
                  record being wrong, and only a person can say which link is the
                  mistake. */}
              {chart.detached.length > 0 && (
                <p className="text-body-sm text-muted">
                  {chart.detached.length === 1
                    ? "One person reports in a circle: "
                    : `${String(chart.detached.length)} people report in a circle: `}
                  {chart.detached.map((person, index) => (
                    <span key={person.id}>
                      {index > 0 && ", "}
                      {opens(person.id) ? (
                        <Link
                          href={`/people/${person.id}`}
                          className="text-ink underline underline-offset-4"
                        >
                          {person.name}
                        </Link>
                      ) : (
                        person.name
                      )}
                    </span>
                  ))}
                  . They show without a manager until who they report to is
                  corrected.
                </p>
              )}

              {mode === "reporting" ? (
                <ReportingChart
                  roots={chart.roots}
                  query={query}
                  opens={opens}
                />
              ) : shown.nodes.length + shown.unplaced.length === 0 ? (
                <p className="text-body-sm text-muted">
                  Nothing matches “{query.trim()}”.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {arranging && (
                    /* One place, and it takes turns: what to do, then where a
                       nested department is dropped to come out of its parent. */
                    <div
                      {...(drag?.kind === "department"
                        ? { "data-drop-id": "top" }
                        : {})}
                      className={cn(
                        "rounded-md border border-dashed px-3 py-2.5 text-body-sm transition-colors",
                        drag?.kind !== "department"
                          ? "border-transparent px-0 text-muted"
                          : drag.over === "top"
                            ? "border-accent-text bg-accent-soft text-accent-text"
                            : "border-line-strong text-muted",
                      )}
                    >
                      {drag?.kind === "department"
                        ? "Drop here to make it a top-level department"
                        : canMovePeople && canStructure
                          ? "Drag a person or a department onto a department. Each change is saved as you make it."
                          : canMovePeople
                            ? "Drag a person onto a department. Each change is saved as you make it."
                            : "Drag a department onto another one. Each change is saved as you make it."}
                    </div>
                  )}
                  <DepartmentTree
                    nodes={shown.nodes}
                    unplaced={shown.unplaced}
                    acts={{
                      arranging,
                      canStructure,
                      canMovePeople,
                      busy,
                      dragOver: drag?.over ?? null,
                      dragging: drag?.id ?? null,
                      onDragStart: start,
                      /* A match inside a closed department is a match nobody can see. */
                      isOpen: (id) =>
                        needle !== "" || startsOpen !== flipped.has(id),
                      onToggle: (id) =>
                        setFlipped((current) => {
                          const next = new Set(current);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        }),
                      showsAll: (id) => startsOpen || whole.has(id),
                      onShowAll: (id) =>
                        setWhole((current) => new Set(current).add(id)),
                      onPick: setPicking,
                      opens,
                    }}
                  />
                </div>
              )}
            </>
          )}
        </LoadState>
      </PageBody>

      {picking !== null && model !== null && (
        <ArrangeDialog
          /* Keyed so switching targets without closing remounts with fresh
             state, rather than deriving state from props during render. */
          key={`${picking.kind}-${picking.kind === "person" ? picking.person.id : picking.node.department.id}`}
          picking={picking}
          model={model}
          onClose={() => setPicking(null)}
          onSave={write}
        />
      )}

      {/* What is in the hand. `DragGhost` owns `pointer-events: none`, which is
          the detail that silently breaks every drop if it is ever dropped. */}
      {drag && model && (
        <DragGhost x={drag.x} y={drag.y}>
          {drag.kind === "person"
            ? nameOf(model, drag.id)
            : model.flat.find((department) => department.id === drag.id)?.name}
        </DragGhost>
      )}
    </>
  );
}

/** The company in one line. A figure that is nought has nothing to say, so it is not there. */
function Facts({
  model,
  canStructure,
}: {
  model: ChartModel;
  canStructure: boolean;
}) {
  const count = (n: number, one: string, many: string) =>
    `${n.toLocaleString()} ${n === 1 ? one : many}`;
  return (
    <>
      <span>{count(model.people, "person", "people")}</span>
      <span>{count(model.flat.length, "department", "departments")}</span>
      {model.unplaced.length > 0 && (
        <span>
          {model.unplaced.length.toLocaleString()} not in a department
        </span>
      )}
      {/* One person at the top is how a company is meant to look. */}
      {model.withoutManager > 1 && (
        <span>{model.withoutManager.toLocaleString()} without a manager</span>
      )}
      {model.hidden.length > 0 && canStructure && (
        <Link
          href="/people/departments"
          className="underline underline-offset-4 hover:text-ink"
        >
          {count(model.hidden.length, "department", "departments")} hidden
        </Link>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */

function matches(person: ChartPerson, needle: string): boolean {
  return personMatches({ ...person, reports: [] }, needle);
}

/** Everybody in a node's subtree. Used to resolve a dropped person's record. */
function peopleIn(node: ChartNode): ChartPerson[] {
  return [...node.people, ...node.children.flatMap(peopleIn)];
}

function nameOf(model: ChartModel, id: string): string {
  return (
    [...model.roots.flatMap(peopleIn), ...model.unplaced].find(
      (person) => person.id === id,
    )?.name ?? "They"
  );
}

function findNode(nodes: readonly ChartNode[], id: string): ChartNode | null {
  for (const node of nodes) {
    if (node.department.id === id) return node;
    const found = findNode(node.children, id);
    if (found) return found;
  }
  return null;
}
