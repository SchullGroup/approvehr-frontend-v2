"use client";

import { isPastDue, nowHHMMIn } from "@/lib/projects/due";
import { assigneesOf } from "@/lib/projects/assignees";
import { useOrgTimezone } from "@/lib/store/session";
import type { Issue, ProjectStatus } from "@/lib/projects/types";
import type { People } from "@/lib/store/project-session";
import { AssigneeStack } from "./assignees";
import { BoardCard } from "./board-card";

/** A task on its project's own board. What it looks like, and how it moves, is `BoardCard`. */
export function IssueCard({
  issue,
  statuses,
  people,
  today,
  done,
  dragging = false,
  canMove,
  onGrab,
  onOpen,
  onMove,
}: {
  issue: Issue;
  statuses: readonly ProjectStatus[];
  people: People;
  today: string;
  done: boolean;
  dragging?: boolean;
  /** Whether this person may move cards at all. */
  canMove: boolean;
  /** From `useDragInto`'s `start`. */
  onGrab: (event: React.PointerEvent<HTMLElement>) => void;
  onOpen: () => void;
  onMove: (statusId: string) => void;
}) {
  const timeZone = useOrgTimezone();
  const assignees = assigneesOf(issue);
  return (
    <BoardCard
      id={issue.id}
      taskKey={issue.key}
      title={issue.title}
      opens={{ onOpen }}
      done={done}
      lifted={dragging}
      task={issue}
      today={today}
      late={!done && isPastDue(issue, today, nowHHMMIn(timeZone))}
      priority={issue.priority}
      wontDo={issue.wontDo}
      accepted={issue.accepted}
      people={
        assignees.length > 0 ? (
          <AssigneeStack people={people} ids={assignees} />
        ) : null
      }
      {...(canMove
        ? {
            move: {
              onGrab,
              options: statuses.map((s) => ({ value: s.id, label: s.name })),
              current: issue.statusId,
              onMove,
            },
          }
        : {})}
    />
  );
}
