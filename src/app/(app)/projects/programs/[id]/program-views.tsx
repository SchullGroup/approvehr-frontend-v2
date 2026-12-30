"use client";

import {
  PROGRAM_TAB_LABEL,
  UNASSIGNED_ID,
  type ProgramViewId,
} from "@/lib/projects/terms";
import type { Program } from "@/lib/projects/programs";
import { OverviewView } from "./overview-view";
import { PeopleView } from "./people-view";
import { TasksView } from "./tasks-view";
import { TimelineView } from "./timeline-view";

export type { ProgramViewId };

/**
 * The views of a program, and where a new one plugs in.
 *
 * ## How a view is chosen
 *
 * `?view=<id>` on `/projects/programs/[id]`, as a project's views are on
 * `/projects/[id]`. No `view` is the default (`overview`). A query parameter
 * rather than a sub-route so the program's data and the open task stay in one
 * component tree and switching tabs reloads nothing.
 *
 * ## How to add or replace one
 *
 * A view is a component that takes **no props** and calls `useProgram()`
 * (`components/projects/program-context.tsx`). Add an entry below and nothing
 * else needs to change.
 *
 * ## Who sees which tab
 *
 * `when` says who is offered a tab. People is for whoever manages the program:
 * absent, not greyed out, for everybody else. The projects in no program have
 * no people and no timeline of their own, so those are absent there.
 *
 * The program's own details are not a tab: they are the edit dialog, in the menu
 * beside the name.
 */

export type ProgramViewDef = {
  id: ProgramViewId;
  label: string;
  Component: () => React.ReactNode;
  when?: (program: Program, unassigned: boolean) => boolean;
};

export const DEFAULT_PROGRAM_VIEW: ProgramViewId = "overview";

const forManagers = (program: Program, unassigned: boolean) =>
  !unassigned && program.canManage;
const notForUnassigned = (_: Program, unassigned: boolean) => !unassigned;

export const PROGRAM_VIEWS: readonly ProgramViewDef[] = [
  {
    id: "overview",
    label: PROGRAM_TAB_LABEL.overview,
    Component: OverviewView,
  },
  {
    id: "tasks",
    label: PROGRAM_TAB_LABEL.tasks,
    Component: TasksView,
  },
  {
    id: "timeline",
    label: PROGRAM_TAB_LABEL.timeline,
    Component: TimelineView,
    when: notForUnassigned,
  },
  {
    id: "people",
    label: PROGRAM_TAB_LABEL.people,
    Component: PeopleView,
    when: forManagers,
  },
];

/** The tabs this reader is offered, in order. */
export function viewsFor(program: Program, unassigned: boolean) {
  return PROGRAM_VIEWS.filter((v) => !v.when || v.when(program, unassigned));
}

/**
 * Links made before these moved still land somewhere: the board is a layout of
 * Tasks now, and the projects and the workload sit on the Overview. `settings`
 * lands on the Overview with the edit dialog open (`program-screen.tsx`).
 */
const MOVED: Record<string, ProgramViewId> = {
  board: "tasks",
  workload: "overview",
  projects: "overview",
  settings: "overview",
};

/** The view for an id the reader may have, else the default. */
export function viewById(
  asked: string,
  program: Program,
  unassigned: boolean,
): ProgramViewDef {
  const id = MOVED[asked] ?? asked;
  const offered = viewsFor(program, unassigned);
  return (
    offered.find((v) => v.id === id) ??
    offered.find((v) => v.id === DEFAULT_PROGRAM_VIEW)!
  );
}

export { UNASSIGNED_ID };
