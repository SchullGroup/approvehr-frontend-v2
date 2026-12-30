"use client";

import { useCallback, useId, useMemo } from "react";
import { Button, Field } from "@/components/ui";
import { employeeById } from "@/lib/mock/people";
import {
  flattenGroups,
  mayLinkIssue,
  objectiveGroups,
  objectiveLine,
  withCurrentGroup,
} from "@/lib/projects/objectives";
import type { Issue } from "@/lib/projects/types";
import { useDemoObjectives, useKpis } from "@/lib/store/performance";
import { useProjectActor } from "@/lib/store/project-session";
import { MeasurePicker, ObjectivePicker } from "./objective-picker";
import { PanelRow } from "./panel-parts";
import { useProject } from "./project-context";

/**
 * The two places a Projects record may be linked to an objective.
 *
 * ## Optional, quiet, and the same demo and connected
 *
 * Linking is never required and never a fault. The task drawer says nothing
 * about a task that is not linked; a linked one reads "Linked to <objective>".
 * A person offered the picker may choose any objective or personal KPI they can
 * see, narrow it to one measure, change it or clear it at any time. A person
 * who may not link is drawn no control at all.
 */

/* ------------------------------------------------------------------- an issue -- */

/**
 * "Objective", in the task panel.
 *
 * Offered to the people the contract lets link a task: the assignee, whoever
 * manages the project, the assignee's manager or department head, and HR (the
 * API's own `canLinkObjective` wins where it says). Everybody who can read the
 * task still sees the one neutral line about it.
 */
export function IssueObjectiveLink({ issue }: { issue: Issue }) {
  const mayLink = useMayLinkIssue();
  /* Somebody who can read the task and change nothing (a program's read access,
     or the Master grant) is drawn the line and no control, switched off or not. */
  if (mayLink(issue)) return <Linker issue={issue} />;
  return <LinkLine issue={issue} />;
}

/**
 * Whether the signed-in person is offered the link for a task of this project.
 *
 * One rule for the drawer and for a list of tasks: the assignee, whoever manages
 * the project, the assignee's manager and HR, and nobody who can only read. The
 * API says first (`canLinkObjective`); the directory below is only the demo's
 * stand-in for "this person's manager".
 */
export function useMayLinkIssue(): (issue: Issue) => boolean {
  const { meId, canManage, canWork, connected } = useProject();
  const { editRecords } = useProjectActor();
  return useCallback(
    (issue) =>
      canWork &&
      mayLinkIssue({
        issue,
        meId,
        canManageProject: canManage,
        editRecords,
        leadsAssignee:
          !connected &&
          issue.assigneeId !== null &&
          meId !== null &&
          employeeById(issue.assigneeId)?.managerId === meId,
      }),
    [canWork, meId, canManage, editRecords, connected],
  );
}

/** The read-only half: one plain line, or nothing when the task is not linked. */
function LinkLine({ issue }: { issue: Issue }) {
  const { project } = useProject();
  /* The demo has no server to word the link, so it is worded from the demo's own
     objectives (none are asked for when connected: the API's sentence is used). */
  const known = useDemoObjectives();
  const line = objectiveLine(issue, known, project.goalId);
  if (!line) return null;
  return <PanelRow label="Objective">{line}</PanelRow>;
}

const LOAD_FAILED = "Objectives could not be loaded.";

/** The drawer's half: saves through the project's own optimistic write. */
function Linker({ issue }: { issue: Issue }) {
  const { actions, project } = useProject();
  return (
    <ObjectiveLinkControl
      issue={issue}
      projectGoalId={project.goalId}
      save={async (patch) => {
        const result = await actions.patchIssue(issue, patch);
        /* What the link reads as (the objective's name, whether it has closed)
           is the server's to say, so ask once more rather than guess it. */
        if (result.ok) void actions.refreshIssue(issue);
        return result.ok;
      }}
    />
  );
}

/**
 * "Objective": the picker, the measure, and the one line.
 *
 * Where it saves is the caller's: the project drawer goes through the project's
 * own write, and the read-only viewer a leader gets for a task off their own
 * projects goes through the objective-only endpoint. Nothing is said about a task
 * that is not linked.
 */
export function ObjectiveLinkControl({
  issue,
  projectGoalId = null,
  save,
}: {
  issue: Pick<
    Issue,
    "key" | "assigneeId" | "goalId" | "keyResultId" | "objective"
  >;
  /** The project's default link, for the line when the task has none of its own. */
  projectGoalId?: string | null;
  /** Saves the whole link. Answers whether it was saved. */
  save: (patch: {
    goalId: string | null;
    keyResultId: string | null;
  }) => Promise<boolean>;
}) {
  const { employeeId: meId } = useProjectActor();
  const base = useId();
  const { goals, loading, error, reload } = useKpis("company");

  const groups = useMemo(
    () =>
      withCurrentGroup(
        objectiveGroups(goals, { meId, assigneeId: issue.assigneeId }),
        issue,
        goals,
        meId,
      ),
    [goals, meId, issue],
  );
  const chosen = flattenGroups(groups).find((o) => o.id === issue.goalId);
  const said = objectiveLine(issue, goals, projectGoalId);
  /* The field names it already; the line is for what the field cannot say (it
     has closed, or it comes from the project). */
  const line = chosen && said === `Linked to ${chosen.title}` ? null : said;

  async function change(patch: {
    goalId: string | null;
    keyResultId: string | null;
  }) {
    /* The field and the line under it say what it is linked to. */
    await save(patch);
  }

  /* Nothing to choose from and nothing linked: the control would be a lone "No
     link", so it is absent rather than empty. */
  if (!loading && !error && groups.length === 0) return null;

  return (
    <PanelRow label="Objective" htmlFor={`${base}-objective`}>
      <ObjectivePicker
        id={`${base}-objective`}
        compact
        groups={groups}
        value={issue.goalId}
        loading={loading}
        onChange={(next) => void change({ goalId: next, keyResultId: null })}
      />
      {chosen && chosen.measures.length > 0 && (
        <MeasurePicker
          compact
          measures={chosen.measures}
          value={issue.keyResultId ?? null}
          onChange={(next) =>
            void change({ goalId: issue.goalId, keyResultId: next })
          }
        />
      )}
      {line && <p className="text-meta leading-snug text-muted">{line}</p>}
      {error && (
        <p className="flex flex-wrap items-center gap-x-2 text-meta text-muted">
          {LOAD_FAILED}
          <Button size="sm" variant="outline" onClick={reload}>
            Try again
          </Button>
        </p>
      )}
    </PanelRow>
  );
}

/* ----------------------------------------------------------------- a project -- */

const PROJECT_HELP =
  "Tasks in this project use this link unless they have one of their own.";

/**
 * The objectives a project may be linked to, and what it is linked to now, in
 * words. The settings row and its pop-up ask the same question.
 */
export function useProjectObjectives() {
  const { project, meId } = useProject();
  const { goals, loading, error, reload } = useKpis("company");
  const groups = useMemo(
    () =>
      withCurrentGroup(
        objectiveGroups(goals, { meId }),
        { goalId: project.goalId },
        goals,
        meId,
      ),
    [goals, meId, project.goalId],
  );
  const linked =
    flattenGroups(groups).find((o) => o.id === project.goalId)?.title ?? null;
  return {
    groups,
    linked,
    loading,
    error,
    reload,
    /** Nothing to choose from and nothing linked: not worth asking about. */
    none: !loading && !error && groups.length === 0,
  };
}

/**
 * The project's objective, in its settings.
 *
 * The lead's and HR's to set, so the settings page opens it only for them. It is
 * the project's default: a task with no link of its own shows under it.
 */
export function ProjectObjectiveField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (goalId: string | null) => void;
}) {
  const { groups, loading, error, reload } = useProjectObjectives();
  return (
    <div className="space-y-2">
      <Field label="Counts towards" help={PROJECT_HELP}>
        <ObjectivePicker
          groups={groups}
          value={value}
          loading={loading}
          onChange={onChange}
        />
      </Field>
      {error && (
        <p className="flex flex-wrap items-center gap-x-2 text-body-sm text-muted">
          {LOAD_FAILED}
          <Button type="button" size="sm" variant="outline" onClick={reload}>
            Try again
          </Button>
        </p>
      )}
    </div>
  );
}
