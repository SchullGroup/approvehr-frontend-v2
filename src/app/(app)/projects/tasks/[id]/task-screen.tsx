"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ListChecks } from "lucide-react";
import { ButtonLink, EmptyState, LoadState, Skeleton } from "@/components/ui";
import { NotFoundState } from "@/components/portal/not-found-state";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ProjectsOff } from "@/components/projects/module-off";
import { PersonalIssueDrawer } from "@/components/projects/personal-issue-drawer";
import { ReducedIssueDrawer } from "@/components/projects/reduced-issue-drawer";
import { ApiError } from "@/lib/api/client";
import { isModuleOff, projectsApi, type TaskTarget } from "@/lib/api/projects";
import { usePeople, useProjectsGate } from "@/lib/store/project-session";

/**
 * `/projects/tasks/:id`: any task, opened by its id.
 *
 * This is where a notification about a personal task points, and where a link
 * to one goes (a personal list has no board to open it on, and every list has a
 * `MY-1`, so a key names nothing). What opens depends on what `GET /issues/:id`
 * answers for this reader:
 *
 * - **A personal task:** its drawer, over a plain page.
 * - **A board task:** its board, with the drawer open (`?issue=KEY`).
 * - **A board task the reader only leads somebody on:** the read-only view.
 * - **A 404** (not there, or not theirs to see — the API answers both alike):
 *   the app's not-found.
 */

type State =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; error: unknown }
  | { status: "ready"; target: TaskTarget };

export function TaskScreen({ id }: { id: string }) {
  const gate = useProjectsGate();
  if (gate.loading) {
    return (
      <>
        <PageHeader title="Task" />
        <PageBody>
          <Skeleton className="h-40" aria-label="Opening the task" />
        </PageBody>
      </>
    );
  }
  if (!gate.enabled) return <ProjectsOff />;
  return <Opened id={id} />;
}

function Opened({ id }: { id: string }) {
  const router = useRouter();
  /* Opened from a My tasks row: the board it lands on knows to come back. */
  const fromMyTasks = useSearchParams().get("from") === "my-tasks";
  const people = usePeople();
  const [state, setState] = useState<State>({ status: "loading" });
  const [open, setOpen] = useState(true);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  /* Another task's id (a link from inside the drawer): start again. */
  const [seenId, setSeenId] = useState(id);
  if (seenId !== id) {
    setSeenId(id);
    setState({ status: "loading" });
    setOpen(true);
  }

  useEffect(() => {
    const controller = new AbortController();
    projectsApi
      .openTask(id, controller.signal)
      .then((target) => {
        if (target.kind === "board") {
          router.replace(
            `/projects/${target.projectId}?issue=${encodeURIComponent(target.key)}${fromMyTasks ? "&from=my-tasks" : ""}`,
          );
        }
        setState({ status: "ready", target });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState(
          error instanceof ApiError && error.status === 404
            ? { status: "missing" }
            : { status: "error", error },
        );
      });
    return () => controller.abort();
    // `router` changes identity on navigation; the id is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, version]);

  /* A task opened by itself has no list behind it, so closing it goes to the one
     it belongs on: your own, or your team's for somebody you lead. */
  const target = state.status === "ready" ? state.target : null;
  const close = () => {
    setOpen(false);
    router.push(
      target?.kind === "reduced" ? "/projects/team" : "/projects/mine",
    );
  };

  /* Not said on the way out: a task that was just deleted is meant to be gone. */
  if (state.status === "missing" && open) {
    return (
      <>
        <PageHeader title="Page not found" />
        <PageBody>
          {fromMyTasks ? (
            <EmptyState
              plain
              icon={<ListChecks />}
              title="This task is not here any more"
              description="It was deleted, or you are no longer on its project."
              action={
                <ButtonLink href="/projects/mine" variant="outline">
                  Back to My tasks
                </ButtonLink>
              }
            />
          ) : (
            <NotFoundState subject="that task" />
          )}
        </PageBody>
      </>
    );
  }
  if (state.status === "error" && isModuleOff(state.error)) {
    return <ProjectsOff />;
  }

  const title = target && target.kind !== "board" ? target.issue.title : "Task";

  return (
    <>
      <PageHeader title={title} />
      <PageBody>
        <LoadState
          loading={state.status === "loading" || target?.kind === "board"}
          error={state.status === "error" ? state.error : null}
          onRetry={reload}
          subject="this task"
          skeleton={<Skeleton className="h-40" aria-label="Opening the task" />}
        >
          {null}
        </LoadState>
      </PageBody>

      {target?.kind === "personal" && (
        <PersonalIssueDrawer
          issueId={open ? target.issue.id : null}
          issues={[]}
          onClose={close}
          onChanged={reload}
        />
      )}
      {target?.kind === "reduced" && (
        <ReducedIssueDrawer
          detail={open ? target : null}
          assigneeName={people.nameOf(target.issue.assigneeId)}
          onClose={close}
        />
      )}
    </>
  );
}
