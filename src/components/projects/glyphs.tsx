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
import { Badge, type BadgeTone } from "@/components/ui";
import { cn } from "@/lib/cn";
import { EFFORT, TYPE_LABEL } from "@/lib/projects/terms";
import {
  CATEGORY_LABEL,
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

const CATEGORY_TONE: Record<StatusCategory, BadgeTone> = {
  TODO: "neutral",
  IN_PROGRESS: "accent",
  DONE: "success",
};

export function categoryTone(category: StatusCategory): BadgeTone {
  return CATEGORY_TONE[category];
}

export function StatusPill({
  status,
  className,
}: {
  status: Pick<ProjectStatus, "name" | "category">;
  className?: string;
}) {
  return (
    <Badge
      tone={CATEGORY_TONE[status.category]}
      size="sm"
      className={className}
      title={CATEGORY_LABEL[status.category]}
    >
      {status.name}
    </Badge>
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
 * White or near-black, whichever reads better on a project's colour.
 *
 * The colour is the project's own (the API picks one, and a person may too), so
 * a pale hue cannot be ruled out. White is the look: it is used whenever it
 * clears 3:1, the bar for bold large-ish text, because the key is three or four
 * bold capitals and dark ink on a mid teal or green looked muddy. Only the
 * genuinely pale hues (yellow, light amber) get the dark ink.
 */
export function textOnColor(color: string): "#ffffff" | "#1a1815" {
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return "#ffffff";
  const n = parseInt(match[1]!, 16);
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255);
  const white = 1.05 / (luminance + 0.05);
  return white >= 3 ? "#ffffff" : "#1a1815";
}

/** The project's coloured key, in the colour that reads best on its hue. */
export function ProjectKeyChip({
  project,
  className,
}: {
  project: Pick<Project, "key" | "color">;
  className?: string;
}) {
  return (
    <span
      style={{
        backgroundColor: project.color,
        color: textOnColor(project.color),
      }}
      className={cn(
        "tabular inline-flex h-6 min-w-9 shrink-0 items-center justify-center rounded-sm px-1.5 text-meta font-semibold",
        className,
      )}
    >
      {project.key}
    </span>
  );
}
