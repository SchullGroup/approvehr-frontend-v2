"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import {
  ApprovalMark,
  Badge,
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  LoadState,
  RowActions,
  SegmentedControl,
  TextLink,
  useToast,
  type RowActionItem,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  COMPANY_KEY,
  departmentKeyOf,
  departmentTallies,
  NO_DEPARTMENT_KEY,
} from "@/lib/performance/objectives-by-department";
import { askedLine, notSwitchedOn } from "@/lib/performance/notify-objectives";
import { newObjectiveHref } from "@/lib/performance/objective-wizard";
import { useCan, useIsManager } from "@/lib/permissions";
import {
  useDepartments,
  useHeadedDepartmentIds,
} from "@/lib/store/departments";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useFeatures } from "@/lib/store/features";
import {
  useAppraisals,
  useCycleMutations,
  useKpiMutations,
  useKpis,
  useObjectiveApprovals,
  type KpiScope,
} from "@/lib/store/performance";
import { useSession } from "@/lib/store/session";
import { actionMessage } from "@/lib/use-action";
import { cn } from "@/lib/cn";
import { useCanUploadObjectives } from "./import/access";
import { listFacts, type Narrow } from "./list";
import { DepartmentGrid } from "./objective-cards";
import { ObjectivesList } from "./objectives-list";
import { ObjectivesToAgree } from "./to-agree";
import { useObjectivesView, viewHref } from "./view";

export const AGREE_TAB = "agree";

/** "To agree (4)", and no number when there is nothing to say. */
export function agreeLabel(count: number): string {
  return count > 0 ? `To agree (${String(count)})` : "To agree";
}

/* Four short choices on one line, on a phone as well. */
const STRIP =
  "max-w-full flex-nowrap overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap [&>button]:px-2.5";

/** Back to every department, with nothing left narrowed from the one that was open. */
const ALL_DEPARTMENTS = {
  department: null,
  narrow: null,
  owner: null,
  period: null,
  search: "",
} as const;

const SCOPE_TAB: Record<KpiScope, string> = {
  company: "Everyone",
  team: "My team",
  mine: "Mine",
};

/**
 * Objectives, as large cards (the owner's design): a card for each department
 * for somebody who sees everybody, a card for each objective for everyone else.
 * `Table` is the same objectives in one table that searches, filters and sorts.
 * Whose is one switch, and the ones waiting to be agreed sit beside it.
 */
export function KpisScreen() {
  const { view, change } = useObjectivesView();
  const canSeeCompany = useCan("EDIT_RECORDS");
  /* A department head leads their department whether or not anybody's
     `managerId` points at them. */
  const isManager = useIsManager();
  const headed = useHeadedDepartmentIds();
  const { employeeId } = useSession();
  const leadsATeam = isManager || headed.size > 0;
  const features = useFeatures();
  const approvals = useObjectiveApprovals();
  const mutations = useKpiMutations();
  const agrees =
    features.appraisals === true && approvals.couldHaveQueue === true;

  /* The widest first: it is what somebody who can see everyone came for. */
  const scopes: KpiScope[] = [
    ...(canSeeCompany ? (["company"] as const) : []),
    ...(leadsATeam ? (["team"] as const) : []),
    ...(employeeId !== null || (!canSeeCompany && !leadsATeam)
      ? (["mine"] as const)
      : []),
  ];
  const scope =
    view.scope && scopes.includes(view.scope)
      ? view.scope
      : (scopes[0] ?? "mine");
  const tab = agrees && view.tab === AGREE_TAB ? AGREE_TAB : scope;

  const kpis = useKpis(scope, tab !== AGREE_TAB);
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const { flat } = useDepartments();
  const owners = useMemo(
    () =>
      new Map(
        directory.people.map((person) => [person.id, person.departmentId]),
      ),
    [directory.people],
  );
  const departments = useMemo(
    () => flat.filter((one) => !one.archived),
    [flat],
  );
  const tallies = useMemo(
    () => departmentTallies(kpis.goals, departments, owners),
    [kpis.goals, departments, owners],
  );
  const members = useMemo(() => {
    const byKey = new Map<string, { id: string; name: string }[]>();
    for (const person of directory.people) {
      if (!person.departmentId) continue;
      byKey.set(person.departmentId, [
        ...(byKey.get(person.departmentId) ?? []),
        { id: person.id, name: person.fullName },
      ]);
    }
    return byKey;
  }, [directory.people]);
  const cards = view.layout === null;
  /* A company with no departments has nothing to group by. */
  const grouped = cards && scope === "company" && departments.length > 0;
  /* The department whose page this is: only its name, its objectives and its
     people's, with the way back. */
  const opened = grouped ? view.department : null;
  /* The cards stand in for the list until a department is opened, or a reading
     or a search asks across all of them. */
  const showsDepartments =
    grouped &&
    opened === null &&
    view.narrow === null &&
    view.owner === null &&
    view.period === null &&
    view.search === "";
  const inDepartment = view.department
    ? kpis.goals.filter(
        (goal) => departmentKeyOf(goal, owners) === view.department,
      )
    : kpis.goals;

  const menu = useObjectivesMenu(scope);
  const add = newObjectiveHref({
    back: viewHref({ ...view, tab: null }),
    ...(view.department &&
    view.department !== COMPANY_KEY &&
    view.department !== NO_DEPARTMENT_KEY
      ? { department: view.department }
      : {}),
  });
  const empty = !kpis.loading && !kpis.error && kpis.goals.length === 0;
  const listing = !empty && !kpis.loading && !kpis.error;

  const strip = (waiting: number) =>
    scopes.length > 1 || agrees ? (
      <SegmentedControl<KpiScope | typeof AGREE_TAB>
        label="Whose objectives"
        className={STRIP}
        value={tab}
        onChange={(next) =>
          change(
            next === AGREE_TAB
              ? { tab: AGREE_TAB }
              : {
                  tab: null,
                  scope: next === scopes[0] ? null : next,
                  department: null,
                  owner: null,
                  narrow: null,
                },
          )
        }
        options={[
          ...scopes.map((one) => ({ value: one, label: SCOPE_TAB[one] })),
          ...(agrees
            ? [
                {
                  value: AGREE_TAB,
                  label: agreeLabel(waiting),
                } as const,
              ]
            : []),
        ]}
      />
    ) : null;

  if (tab === AGREE_TAB) {
    return <ObjectivesToAgree approvals={approvals} views={strip} />;
  }
  const views = strip(approvals.queue.length);
  const layouts = (
    <SegmentedControl<"cards" | "table">
      label="How to show the objectives"
      value={cards ? "cards" : "table"}
      onChange={(next) => change({ layout: next === "table" ? "table" : null })}
      options={[
        { value: "cards", label: "Cards" },
        { value: "table", label: "Table" },
      ]}
    />
  );

  return (
    <>
      <PageHeader
        title={
          opened === null
            ? "Objectives"
            : (tallies.find((one) => one.key === opened)?.name ?? "Objectives")
        }
        {...(listing
          ? {
              subline: (
                <FactLine
                  goals={inDepartment}
                  narrow={view.narrow}
                  onNarrow={(narrow) => change({ narrow })}
                />
              ),
            }
          : {})}
        {...(DEMO_ENABLED && kpis.source === "demo"
          ? {
              meta: (
                <Badge tone="warning" size="sm">
                  Demo · numbers stay in this browser
                </Badge>
              ),
            }
          : {})}
        action={
          mutations.editable && (
            <>
              <ButtonLink variant="accent" href={add}>
                <Plus aria-hidden="true" className="size-4" />
                Add objectives
              </ButtonLink>
              {menu.items.length > 0 && (
                <RowActions label="More for objectives" items={menu.items} />
              )}
            </>
          )
        }
      />
      <PageBody>
        <div className="flex flex-col gap-6">
          {(views !== null || opened !== null) && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              {opened !== null ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="-ml-3"
                  onClick={() => change(ALL_DEPARTMENTS)}
                >
                  <ArrowLeft aria-hidden="true" className="size-4" />
                  All departments
                </Button>
              ) : (
                <div className="max-w-full">{views}</div>
              )}
              {listing && layouts}
            </div>
          )}
          <LoadState
            loading={
              /* Whose department an objective is in is on the staff list, so
                 the cards wait for it rather than counting everybody's under
                 "No department" for a moment. */
              kpis.loading ||
              (grouped && directory.loading && directory.people.length === 0)
            }
            error={kpis.error}
            subject="the objectives"
            onRetry={kpis.reload}
            skeleton="list"
          >
            {empty ? (
              <EmptyObjectives
                scope={scope}
                href={mutations.editable ? add : null}
                ask={menu.ask}
                uploads={menu.uploads}
              />
            ) : showsDepartments ? (
              <DepartmentGrid
                cards={tallies}
                members={members}
                onOpen={(department) => {
                  change({ department }, { leave: true });
                  window.scrollTo({ top: 0 });
                }}
              />
            ) : (
              <ObjectivesList
                key={`${scope}:${opened ?? ""}`}
                goals={kpis.goals}
                owners={owners}
                departments={departments}
                meId={scope === "company" ? null : employeeId}
                opened={opened}
                actions={
                  views === null && opened === null ? layouts : undefined
                }
                view={view}
                change={change}
              />
            )}
          </LoadState>
        </div>
      </PageBody>
      {menu.dialog}
    </>
  );
}

/** How many, and how they are going. Each reading shows the ones it counts. */
function FactLine({
  goals,
  narrow,
  onNarrow,
}: {
  goals: React.ComponentProps<typeof ObjectivesList>["goals"];
  narrow: Narrow | null;
  onNarrow: (narrow: Narrow | null) => void;
}) {
  return (
    <>
      {listFacts(goals).map((fact) =>
        fact.narrow === null ? (
          <span key="all">{fact.words}</span>
        ) : (
          <button
            key={fact.narrow}
            type="button"
            aria-pressed={narrow === fact.narrow}
            onClick={() =>
              onNarrow(narrow === fact.narrow ? null : fact.narrow)
            }
            className={cn(
              "cursor-pointer underline-offset-4 hover:text-ink hover:underline",
              narrow === fact.narrow && "font-medium text-ink",
            )}
          >
            {fact.words}
          </button>
        ),
      )}
    </>
  );
}

/* ------------------------------------------------------------------- menu -- */

/**
 * Uploading a list, and asking everybody to write theirs. Asking tells the
 * whole company, so it is confirmed first; it is offered while a period is open
 * to somebody who runs them.
 */
function useObjectivesMenu(scope: KpiScope): {
  items: RowActionItem[];
  uploads: boolean;
  ask: (() => void) | null;
  dialog: React.ReactNode;
} {
  const toast = useToast();
  const uploads = useCanUploadObjectives();
  const mayManage = useCan("MANAGE_SETTINGS");
  const { cycles } = useAppraisals();
  const periods = useCycleMutations();
  const [asking, setAsking] = useState(false);
  /* An API that has no such act: the item goes, and is not offered again. */
  const [unavailable, setUnavailable] = useState(false);

  const period = cycles.find((one) => one.stage !== "PUBLISHED");
  const mayAsk =
    scope === "company" && period !== undefined && mayManage && !unavailable;

  const send = async () => {
    if (!period) return;
    try {
      toast.push({
        title: "Everyone has been asked",
        tone: "success",
        detail: askedLine(await periods.notifyObjectives(period.id)),
      });
    } catch (caught) {
      const gone = notSwitchedOn(caught);
      if (gone) setUnavailable(true);
      toast.push(
        gone
          ? { title: "Asking everyone is not available yet", tone: "info" }
          : {
              title: "Not sent",
              tone: "danger",
              detail: actionMessage(caught, "the message"),
            },
      );
    }
    setAsking(false);
  };

  return {
    uploads,
    items: [
      ...(uploads
        ? [{ label: "Upload objectives", href: "/performance/kpis/import" }]
        : []),
      ...(mayAsk
        ? [
            {
              label: "Ask everyone to set theirs",
              onSelect: () => setAsking(true),
            },
          ]
        : []),
    ],
    ask: mayAsk ? () => setAsking(true) : null,
    dialog: (
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title="Ask everyone to set their objectives?"
        body={`Everybody without one for ${period?.name ?? "the open period"} gets a message.`}
        confirmLabel="Ask everyone"
        tone="primary"
        onConfirm={send}
      />
    ),
  };
}

/* ------------------------------------------------------------------ empty -- */

export const EMPTY_TITLE: Record<KpiScope, string> = {
  mine: "No objectives yet",
  team: "Nobody in your team has an objective yet",
  company: "No objectives yet",
};

/** The first objective starts here: write some, ask for them, or upload a list. */
export function EmptyObjectives({
  scope,
  href,
  ask,
  uploads,
}: {
  scope: KpiScope;
  /** Null offline: writing an objective needs the API, so none is offered. */
  href: string | null;
  ask: (() => void) | null;
  uploads: boolean;
}) {
  return (
    <EmptyState
      art={<ApprovalMark state="resting" size={104} />}
      title={EMPTY_TITLE[scope]}
      description="An objective is what somebody aims for, and a target to measure it by."
      action={
        href && (
          <div className="flex flex-col items-center gap-3">
            <ButtonLink variant="accent" href={href}>
              Add objectives
            </ButtonLink>
            {ask && (
              <Button variant="ghost" onClick={ask}>
                Ask everyone to set theirs
              </Button>
            )}
            {uploads && (
              <TextLink href="/performance/kpis/import">
                Upload objectives
              </TextLink>
            )}
          </div>
        )
      }
    />
  );
}
