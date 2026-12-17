import { projectsApi, type PersonalTask } from "@/lib/api/projects";
import { ApiError } from "@/lib/api/client";
import {
  cannotMoveReason,
  firstStatusIn,
  projectIsReadOnly,
} from "@/lib/projects/my-tasks-board";
import { CATEGORY_LABEL } from "@/lib/projects/terms";
import type { ProjectStatus, StatusCategory } from "@/lib/projects/types";

/**
 * Moving one of your tasks to a column, shared by the board and the list on
 * `/projects/mine`. The board shows the move at once and the list waits for the
 * server, but both ask the same question of the same server, so the rules live
 * here once.
 */

export type ProjectStages = { statuses: ProjectStatus[]; readOnly: boolean };

/** A move the server or the rules refuse, with the reason to show. */
export class Refused extends Error {}

export type StagesFor = {
  /** A project's stages, asked for once. */
  get(task: PersonalTask): Promise<ProjectStages>;
  /** Forget a project's stages, so the next move asks again. */
  forget(projectId: string): void;
};

export function createStagesFor(): StagesFor {
  const cache = new Map<string, Promise<ProjectStages>>();
  return {
    get(task) {
      const key = task.project.id;
      const known = cache.get(key);
      if (known) return known;
      const read: Promise<ProjectStages> = task.project.personal
        ? projectsApi
            .personalTask(task.id)
            .then((d) => ({ statuses: d.statuses, readOnly: false }))
        : projectsApi.get(key).then((p) => ({
            statuses: p.statuses,
            readOnly: projectIsReadOnly(p),
          }));
      cache.set(key, read);
      read.catch(() => cache.delete(key));
      return read;
    },
    forget(projectId) {
      cache.delete(projectId);
    },
  };
}

/**
 * Save a task into a category: the project's first stage in it. Resolves with
 * the stage the server says the task is in. Throws `Refused` when the rules say
 * no, and the API's `ApiError` when the server does.
 *
 * `onStage` runs once the target stage is known, before the save, so a caller
 * can show it straight away.
 */
export async function saveCategoryMove(
  task: PersonalTask,
  category: StatusCategory,
  stagesFor: StagesFor,
  onStage?: (status: ProjectStatus) => void,
): Promise<ProjectStatus> {
  const { statuses, readOnly } = await stagesFor.get(task);
  if (readOnly)
    throw new Refused("You can see this project but not change its tasks.");
  const status = firstStatusIn(statuses, category);
  if (!status)
    throw new Refused(
      `${task.project.personal ? "This list" : "This project"} has no ${CATEGORY_LABEL[category]} stage.`,
    );
  onStage?.(status);
  const saved = await projectsApi.updateIssue(task.id, {
    statusId: status.id,
  });
  return statuses.find((s) => s.id === saved.statusId) ?? status;
}

/** The reason to show when a move failed. */
export function moveFailureDetail(error: unknown): string {
  if (error instanceof Refused) return error.message;
  if (error instanceof ApiError)
    return error.status === 403 || error.status === 404
      ? `You can't move this task. ${error.message}`.trim()
      : error.message;
  return "Check your connection and try again.";
}

export { cannotMoveReason };
