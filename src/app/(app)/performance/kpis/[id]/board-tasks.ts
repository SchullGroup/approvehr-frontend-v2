"use client";

import { useCallback, useMemo } from "react";
import type { ApiGoal } from "@/lib/api/performance";
import { projectsApi } from "@/lib/api/projects";
import { useCan } from "@/lib/permissions";
import { mayLinkIssue } from "@/lib/projects/objectives";
import type { Issue, Project, StatusCategory } from "@/lib/projects/types";
import { useSession } from "@/lib/store/session";
import { useFetched } from "@/lib/use-fetched";
import { useLeadReach } from "../../goal-dialogs";
import { peopleILead } from "../../goal-facts";
import { useEmployeeDirectory } from "@/lib/store/employees-api";

/** One open task, as an objective's page reads it. */
export type BoardTask = {
  id: string;
  key: string;
  title: string;
  projectId: string;
  projectName: string;
  personIds: string[];
  statusName: string;
  category: StatusCategory;
  dueDate: string | null;
  goalId: string | null;
  /** This reader may link it, or clear its link. */
  mayLink: boolean;
};

/** The API has no "tasks linked to this objective" read, so the boards are asked. */
const BOARDS = 10;

/** The boards most likely to hold this objective's work, first. */
export function boardsFor(
  projects: readonly Project[],
  goal: Pick<ApiGoal, "id" | "ownerId" | "departmentId">,
): Project[] {
  const weight = (project: Project) =>
    (project.goalId === goal.id ? 8 : 0) +
    (goal.ownerId !== null && project.memberIds.includes(goal.ownerId)
      ? 4
      : 0) +
    (goal.departmentId !== null && project.departmentId === goal.departmentId
      ? 2
      : 0);
  return [...projects]
    .sort(
      (a, b) => weight(b) - weight(a) || b.updatedAt.localeCompare(a.updatedAt),
    )
    .slice(0, BOARDS);
}

type Loaded = {
  boards: { project: Project; issues: Issue[] }[];
  mine: BoardTask[];
};

/**
 * The open tasks this reader can see that could count towards an objective, and
 * the ones that already do. Everything a person may read comes from their own
 * boards and their own list, so nothing here shows a task the API would not.
 */
export function useBoardTasks(
  goal: Pick<ApiGoal, "id" | "ownerId" | "departmentId">,
  enabled: boolean,
): {
  tasks: BoardTask[] | null;
  loading: boolean;
  reload: () => void;
} {
  const { isConnected, employeeId } = useSession();
  const editRecords = useCan("EDIT_RECORDS");
  const reach = useLeadReach();
  const { people } = useEmployeeDirectory({ pageSize: 200 });
  const on = enabled && isConnected;

  const load = useCallback(
    async (signal: AbortSignal): Promise<Loaded> => {
      const [projects, own] = await Promise.allSettled([
        projectsApi.list(editRecords ? "all" : "mine", signal),
        employeeId === null
          ? Promise.resolve([])
          : projectsApi.mineTasks("open", signal),
      ]);
      const chosen = boardsFor(
        projects.status === "fulfilled" ? projects.value : [],
        goal,
      );
      const read = await Promise.allSettled(
        chosen.map((project) => projectsApi.issues(project.id, signal)),
      );
      return {
        boards: chosen.flatMap((project, index) => {
          const answer = read[index];
          return answer?.status === "fulfilled"
            ? [{ project, issues: answer.value }]
            : [];
        }),
        mine: (own.status === "fulfilled" ? own.value : [])
          .filter((task) => !task.lostAccess)
          .map((task) => ({
            id: task.id,
            key: task.key,
            title: task.title,
            projectId: task.projectId,
            projectName: task.project.name,
            personIds: task.assigneeIds,
            statusName: task.statusName,
            category: task.statusCategory,
            dueDate: task.dueDate,
            goalId: task.goalId,
            mayLink: true,
          })),
      };
    },
    // Only what decides which boards are asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editRecords, employeeId, goal.id],
  );
  const fetched = useFetched<Loaded>(`objective-tasks:${goal.id}`, on, load);

  const led = useMemo(
    () => new Set(peopleILead(people, reach).map((person) => person.id)),
    [people, reach],
  );

  const tasks = useMemo(() => {
    if (!fetched.data) return null;
    const all = new Map<string, BoardTask>();
    for (const { project, issues } of fetched.data.boards) {
      const statuses = new Map(project.statuses.map((one) => [one.id, one]));
      for (const issue of issues) {
        const status = statuses.get(issue.statusId);
        if (issue.type === "EPIC" || !status || status.category === "DONE") {
          continue;
        }
        all.set(issue.id, {
          id: issue.id,
          key: issue.key,
          title: issue.title,
          projectId: project.id,
          projectName: project.name,
          personIds: issue.assigneeIds,
          statusName: status.name,
          category: status.category,
          dueDate: issue.dueDate,
          goalId: issue.goalId,
          mayLink: mayLinkIssue({
            issue,
            meId: employeeId,
            canManageProject: project.canManage === true,
            editRecords,
            leadsAssignee: issue.assigneeIds.some((id) => led.has(id)),
          }),
        });
      }
    }
    for (const task of fetched.data.mine) {
      if (!all.has(task.id)) all.set(task.id, task);
    }
    return [...all.values()];
  }, [fetched.data, employeeId, editRecords, led]);

  return { tasks, loading: fetched.loading, reload: fetched.reload };
}
