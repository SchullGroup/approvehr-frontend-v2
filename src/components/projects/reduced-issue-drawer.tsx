"use client";

import { useEffect, useId, useState } from "react";
import { Drawer, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  projectsApi,
  type IssueLink,
  type ReducedIssueDetail,
} from "@/lib/api/projects";
import { FinishMarks } from "@/components/projects/finish-marks";
import { StatusPill } from "@/components/projects/glyphs";
import { ObjectiveLinkControl } from "@/components/projects/objective-link";
import { PanelHeading, PanelRow } from "@/components/projects/panel-parts";
import { DueText, TickFace } from "@/components/projects/task-parts";
import { cn } from "@/lib/cn";
import { isPastDue, nowHHMMIn } from "@/lib/projects/due";
import { objectiveLine } from "@/lib/projects/objectives";
import type { IssueObjective } from "@/lib/projects/types";
import { STAGE, SUBTASK } from "@/lib/projects/terms";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort, todayIn } from "@/lib/time";

/**
 * A board task read by somebody who leads its assignee but is not on its project.
 *
 * `GET /issues/:id` answers such a reader with `reduced: true`: the task's title,
 * status, dates, labels, links and the titles of its sub-tasks, and none of what
 * is said about it (no description, comments or files). So this is a plain viewer,
 * not the issue drawer: there is no box to comment in and nothing to edit, because
 * the API would refuse every one. It says why the reader is seeing it at all.
 */
export function ReducedIssueDrawer({
  detail,
  assigneeName,
  onClose,
}: {
  /** The task to show, or null for a closed drawer. */
  detail: ReducedIssueDetail | null;
  /** Who it is assigned to: the person the reader leads. */
  assigneeName: string;
  onClose: () => void;
}) {
  const timeZone = useOrgTimezone();
  const today = todayIn(timeZone);
  const base = useId();
  const toast = useToast();
  const [links, setLinks] = useState<{ id: string; rows: IssueLink[] } | null>(
    null,
  );
  const id = detail?.issue.id ?? null;
  /* What the objective-only save said the link is now, so the control reads it
     at once and not the link the drawer was opened with. */
  const [saved, setSaved] = useState<{
    id: string;
    goalId: string | null;
    keyResultId: string | null;
    objective: IssueObjective;
  } | null>(null);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    projectsApi
      .links(id, controller.signal)
      .then((rows) => setLinks({ id, rows }))
      /* Links are a courtesy here; the rest of the view stands without them. */
      .catch(() => {});
    return () => controller.abort();
  }, [id]);

  const issue =
    detail && saved && saved.id === detail.issue.id
      ? {
          ...detail.issue,
          goalId: saved.goalId,
          keyResultId: saved.keyResultId,
          objective: saved.objective,
        }
      : detail?.issue;
  const shownLinks = links && links.id === id ? links.rows : [];

  return (
    <Drawer
      open={detail !== null}
      onClose={onClose}
      title={issue ? issue.title : "Task"}
      description={issue ? `${issue.key} in ${detail?.projectName ?? ""}` : ""}
    >
      {detail && issue && (
        <div className="space-y-6">
          <div>
            <PanelRow label={STAGE.One}>
              <StatusPill
                status={{
                  name: detail.statusName,
                  category: detail.statusCategory,
                }}
                className="text-ink"
              />
            </PanelRow>
            {issue.startDate && (
              <PanelRow label="Start">
                {formatDateShort(issue.startDate, timeZone)}
              </PanelRow>
            )}
            <PanelRow label="Due">
              {issue.dueDate ? (
                <DueText
                  task={issue}
                  today={today}
                  late={
                    detail.statusCategory !== "DONE" &&
                    isPastDue(issue, today, nowHHMMIn(timeZone))
                  }
                  className="text-body-sm text-ink"
                />
              ) : (
                <span className="text-muted">No date</span>
              )}
            </PanelRow>
            {issue.labels.length > 0 && (
              <PanelRow label="Labels">{issue.labels.join(", ")}</PanelRow>
            )}
          </div>

          {/* How it finished. A leader off the board may accept their report's finished task from
              here and read nothing else about it; the section draws only what the API says this
              reader may do, and nothing for a task with no mark. */}
          <FinishMarks
            key={issue.id}
            issue={issue}
            canMarkWontDo={detail.canMarkWontDo === true}
            canAccept={detail.canAccept === true}
          />

          {/* The one thing a leader may change here: where this task is under an
              objective. Absent when the API says they may not. */}
          {issue.canLinkObjective === true ? (
            <ObjectiveLinkControl
              issue={issue}
              save={async (patch) => {
                try {
                  const answer = await projectsApi.setObjective(
                    issue.id,
                    patch,
                  );
                  setSaved({
                    id: issue.id,
                    goalId: answer.goalId,
                    keyResultId: answer.keyResultId,
                    objective: answer.objective,
                  });
                  return true;
                } catch (error) {
                  /* A real failure is said, in the API's words. Not linking is not
                     one, and never reaches here. */
                  toast.push({
                    tone: "danger",
                    title: `Could not update ${issue.key}`,
                    detail:
                      error instanceof ApiError
                        ? error.message
                        : "Try again in a moment.",
                  });
                  return false;
                }
              }}
            />
          ) : (
            (() => {
              const line = objectiveLine(issue);
              return line ? (
                <p className="text-body-sm text-muted">{line}</p>
              ) : null;
            })()
          )}

          {detail.subtasks.length > 0 && (
            <section aria-labelledby={`${base}-kids`}>
              <PanelHeading id={`${base}-kids`}>{SUBTASK.Many}</PanelHeading>
              <ul>
                {detail.subtasks.map((s) => (
                  <li
                    key={s.id}
                    className="flex min-h-9 items-center gap-3 text-body-sm"
                  >
                    <TickFace
                      state={
                        s.statusCategory === "DONE"
                          ? "done"
                          : s.statusCategory === "IN_PROGRESS"
                            ? "moving"
                            : "todo"
                      }
                    />
                    <span
                      className={cn(
                        "min-w-0 truncate",
                        s.statusCategory === "DONE" ? "text-muted" : "text-ink",
                      )}
                    >
                      {s.title}
                      {s.statusCategory === "DONE" && (
                        <span className="sr-only"> (done)</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {shownLinks.length > 0 && (
            <section aria-labelledby={`${base}-links`}>
              <PanelHeading id={`${base}-links`}>Linked tasks</PanelHeading>
              <ul>
                {shownLinks.map((link) => (
                  <li
                    key={link.id}
                    className="flex min-h-9 items-center gap-2 text-body-sm"
                  >
                    <span className="shrink-0 text-muted first-letter:uppercase">
                      {link.label}
                    </span>
                    <span className="min-w-0 truncate text-ink">
                      {"hidden" in link.other
                        ? "A task you can't open"
                        : link.other.title}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Why somebody who is not on the project can read this. */}
          <p className="text-meta text-muted">
            You can see this because {assigneeName} is in your team.
          </p>
        </div>
      )}
    </Drawer>
  );
}
