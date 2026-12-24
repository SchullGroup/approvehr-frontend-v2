import {
  Bug,
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Equal,
  ListTree,
  SquareCheck,
  Zap,
} from "lucide-react";
import { StatusLine, type StatusTone } from "@/components/ui/ledger";
import { cn } from "@/lib/cn";
import { EFFORT, TYPE_LABEL } from "@/lib/projects/terms";
import {
  PRIORITY_LABEL,
  type IssueType,
  type Priority,
  type Project,
  type ProjectStatus,
  type StatusCategory,
} from "@/lib/projects/types";

/**
 * The small marks every Projects view shares: an issue's type, its priority, its
 * status, its key, its points, its labels.
 *
 * Each one says what it is in words as well as colour — the type and priority
 * icons carry a label and a tooltip, never a colour alone — because a board read
 * across a room, or by somebody who does not see red and green apart, must still
 * be readable. Sizes stay at or above the 14px floor wherever there is text.
 */

const TYPE_ICON: Record<IssueType, typeof Zap> = {
  EPIC: Zap,
  STORY: SquareCheck,
  TASK: SquareCheck,
  BUG: Bug,
  SUBTASK: ListTree,
};

/* A quiet tile with a muted glyph: the type is told by its shape and its
   label, not by a hue. Only a problem keeps ochre, because it is the one type
   somebody should notice. */
const TYPE_TONE: Record<IssueType, string> = {
  EPIC: "bg-sunken text-muted",
  STORY: "bg-sunken text-muted",
  TASK: "bg-sunken text-muted",
  BUG: "bg-warning-soft text-warning-text",
  SUBTASK: "bg-sunken text-muted",
};

export function TypeIcon({
  type,
  className,
}: {
  type: IssueType;
  className?: string;
}) {
  const Icon = TYPE_ICON[type];
  return (
    <span
      role="img"
      aria-label={TYPE_LABEL[type]}
      title={TYPE_LABEL[type]}
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-sm",
        TYPE_TONE[type],
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3" strokeWidth={2.4} />
    </span>
  );
}

const PRIORITY_ICON: Record<Priority, typeof Zap> = {
  HIGHEST: ChevronsUp,
  HIGH: ChevronUp,
  MEDIUM: Equal,
  LOW: ChevronDown,
  LOWEST: ChevronsDown,
};

const PRIORITY_TONE: Record<Priority, string> = {
  HIGHEST: "text-warning-text",
  HIGH: "text-warning-text",
  MEDIUM: "text-muted",
  LOW: "text-info-text",
  LOWEST: "text-info-text",
};

export function PriorityIcon({
  priority,
  className,
}: {
  priority: Priority;
  className?: string;
}) {
  const Icon = PRIORITY_ICON[priority];
  return (
    <span
      role="img"
      aria-label={`${PRIORITY_LABEL[priority]} priority`}
      title={`${PRIORITY_LABEL[priority]} priority`}
      className={cn("inline-flex shrink-0", PRIORITY_TONE[priority], className)}
    >
      <Icon aria-hidden="true" className="size-4" strokeWidth={2.4} />
    </span>
  );
}

const CATEGORY_TONE: Record<StatusCategory, StatusTone> = {
  TODO: "quiet",
  IN_PROGRESS: "moving",
  DONE: "good",
};

/** The stage a task is in: a dot for how far along it is, and the stage's own name. */
export function StatusPill({
  status,
  className,
}: {
  status: Pick<ProjectStatus, "name" | "category">;
  className?: string;
}) {
  return (
    <StatusLine
      tone={CATEGORY_TONE[status.category]}
      {...(className ? { className } : {})}
    >
      {status.name}
    </StatusLine>
  );
}

/** The issue key, struck through once the issue is done. */
export function IssueKey({
  issueKey,
  done = false,
  className,
}: {
  issueKey: string;
  done?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "tabular whitespace-nowrap text-meta font-medium text-muted",
        done && "line-through",
        className,
      )}
    >
      {issueKey}
    </span>
  );
}

export function PointsPill({
  points,
  className,
}: {
  points: number;
  className?: string;
}) {
  return (
    <span
      title={`${points} ${EFFORT.one}`}
      className={cn(
        "tabular inline-flex min-w-6 shrink-0 items-center justify-center rounded-full bg-sunken px-1.5 text-meta font-semibold text-body",
        className,
      )}
    >
      {points}
    </span>
  );
}

export function LabelChip({ label }: { label: string }) {
  return (
    <span className="inline-flex max-w-[9rem] items-center truncate rounded-sm border border-line px-1.5 text-meta text-muted">
      {label}
    </span>
  );
}

export function EpicChip({
  title,
  className,
}: {
  title: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex max-w-[11rem] items-center gap-1 rounded-sm bg-sunken px-1.5 py-0.5 text-meta font-medium text-ink",
        className,
      )}
    >
      <Zap aria-hidden="true" className="size-3 shrink-0 text-muted" />
      <span className="truncate">{title}</span>
    </span>
  );
}

/**
 * A project's key, with its own colour as a dot. The colour helps somebody find
 * it in a list; the letters are what they read.
 */
export function ProjectKeyChip({
  project,
  className,
}: {
  project: Pick<Project, "key" | "color">;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-meta text-muted",
        className,
      )}
    >
      <ProjectDot color={project.color} />
      {project.key}
    </span>
  );
}

/** The project's colour alone, before its name. */
export function ProjectDot({
  color,
  className,
}: {
  color: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: color }}
      className={cn("size-2 shrink-0 rounded-full", className)}
    />
  );
}
