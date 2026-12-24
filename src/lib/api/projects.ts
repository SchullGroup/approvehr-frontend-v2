"use client";

import { ApiError, request, requestPaged } from "@/lib/api/client";
import { STATUS_CATEGORIES, UNLINKED } from "@/lib/projects/types";
import type {
  AttachmentRef,
  StatusCategory,
  CompleteSprintMove,
  IssueAttachment,
  Issue,
  IssueActivity,
  IssueComment,
  IssuePatch,
  IssueThread,
  IssueObjective,
  NewIssueInput,
  NewProjectInput,
  NewSprintInput,
  Priority,
  Project,
  ProjectData,
  ProjectPatch,
  ProjectStatus,
  Sprint,
  SprintPatch,
  StatusInput,
  WatchState,
  AcceptedMark,
  WontDoMark,
} from "@/lib/projects/types";

/**
 * Projects — `/api/v1/projects`, `/sprints`, `/issues`, `/comments`.
 *
 * A Jira-style tracker: projects with a workflow, members, sprints, issues with
 * sub-tasks and epics, comments and a history. The contract is "Contract as built"
 * in `docs/specs/projects-module.md`.
 *
 * ## One adapter, so the wire can move without the screens knowing
 *
 * Every response is read through a `to…` function below. They tolerate a field
 * that is absent (a list in place of `undefined`, `null` in place of nothing), so
 * a small difference between this client and the API's own shape is a change in
 * one place. The domain types in `lib/projects/types.ts` are what the rest of the
 * app sees.
 *
 * ## What the client does not decide
 *
 * Who may see or change what, the doneAt rule, sub-task inheritance, the
 * one-active-sprint rule: the API is the authority on all of them. The browser
 * predicts the answer (`lib/projects/mutations.ts`) to move a card under the
 * pointer, and replaces the prediction with what comes back.
 *
 * ## Errors worth knowing
 *
 * - **404 is also "you are not on it".** A project somebody is not a member of
 *   answers exactly as one that does not exist.
 * - **422 with `details.reason === "module_off"`** means the company has not
 *   switched Projects on; `isModuleOff` reads it.
 * - Messages are written to be shown to a person as they are.
 */

type Raw = Record<string, unknown>;

const str = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v : fallback;
const strOrNull = (v: unknown): string | null =>
  typeof v === "string" && v !== "" ? v : null;
const numOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const num = (v: unknown, fallback = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const list = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);

/** A date-only value as `YYYY-MM-DD`, even if the API sends a full instant. */
const day = (v: unknown): string | null => {
  const s = strOrNull(v);
  return s ? s.slice(0, 10) : null;
};

/** Whether this is the API refusing because the company has Projects switched off. */
export function isModuleOff(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 422) return false;
  const details = error.details;
  return (
    !!details &&
    !Array.isArray(details) &&
    (details as Record<string, unknown>)["reason"] === "module_off"
  );
}

export function toStatus(raw: Raw, index: number): ProjectStatus {
  return {
    id: str(raw["id"]),
    name: str(raw["name"]),
    category: str(raw["category"], "TODO") as ProjectStatus["category"],
    wipLimit: numOrNull(raw["wipLimit"]),
    position: num(raw["position"], index),
  };
}

function memberIdsOf(raw: Raw): string[] {
  const direct = raw["memberIds"];
  if (Array.isArray(direct)) {
    return direct.filter((x): x is string => typeof x === "string");
  }
  return list(raw["members"])
    .map((m) => str(m["employeeId"] ?? m["id"]))
    .filter(Boolean);
}

export function toProject(raw: Raw): Project {
  return {
    id: str(raw["id"]),
    key: str(raw["key"]),
    name: str(raw["name"]),
    description: str(raw["description"]),
    type: str(raw["type"], "SCRUM") as Project["type"],
    color: str(raw["color"], "#2B3990"),
    departmentId: strOrNull(raw["departmentId"]),
    departmentName: strOrNull(raw["departmentName"]),
    leadId: str(raw["leadId"]),
    leadName: strOrNull(raw["leadName"]),
    goalId: strOrNull(raw["goalId"]),
    memberIds: memberIdsOf(raw),
    ...(raw["memberDepartments"] && typeof raw["memberDepartments"] === "object"
      ? {
          memberDepartments: Object.fromEntries(
            Object.entries(
              raw["memberDepartments"] as Record<string, unknown>,
            ).map(([id, dept]) => [
              id,
              typeof dept === "string" && dept ? dept : null,
            ]),
          ),
        }
      : {}),
    ...(raw["departmentNames"] && typeof raw["departmentNames"] === "object"
      ? {
          departmentNames: Object.fromEntries(
            Object.entries(
              raw["departmentNames"] as Record<string, unknown>,
            ).map(([id, name]) => [id, typeof name === "string" ? name : ""]),
          ),
        }
      : {}),
    statuses: list(raw["statuses"]).map(toStatus),
    createdById: str(raw["createdById"]),
    createdAt: str(raw["createdAt"]),
    updatedAt: str(raw["updatedAt"]),
    openIssueCount: numOrNull(raw["openIssueCount"]),
    issueCount: numOrNull(raw["issueCount"]),
    activeSprintId: strOrNull(raw["activeSprintId"]),
    canManage:
      typeof raw["canManage"] === "boolean"
        ? (raw["canManage"] as boolean)
        : null,
    programId: strOrNull(raw["programId"]),
    programName: strOrNull(raw["programName"]),
    programColor: strOrNull(raw["programColor"]),
    archived: raw["archived"] === true,
    archivedAt: strOrNull(raw["archivedAt"]),
    programArchived: raw["programArchived"] === true,
    boardSwitchedAt: strOrNull(raw["boardSwitchedAt"]),
    access:
      raw["access"] === "READ" ||
      raw["access"] === "WRITE" ||
      raw["access"] === "MANAGE"
        ? (raw["access"] as "READ" | "WRITE" | "MANAGE")
        : null,
    canWrite:
      typeof raw["canWrite"] === "boolean"
        ? (raw["canWrite"] as boolean)
        : null,
  };
}

export function toSprint(raw: Raw): Sprint {
  return {
    id: str(raw["id"]),
    projectId: str(raw["projectId"]),
    name: str(raw["name"]),
    goal: str(raw["goal"]),
    startDate: day(raw["startDate"]),
    endDate: day(raw["endDate"]),
    state: str(raw["state"], "PLANNED") as Sprint["state"],
    committedPoints: numOrNull(raw["committedPoints"]),
    completedPoints: numOrNull(raw["completedPoints"]),
    closedAt: strOrNull(raw["closedAt"]),
    createdAt: str(raw["createdAt"]),
  };
}

const LEVELS = ["company", "department", "personal"] as const;

/**
 * What the API says about a task's link to an objective: `LINKED`, `UNLINKED` or
 * `CLOSED`, none of them a fault. Read defensively. An older API sends only the
 * task's own `goalId`, which reads as linked with no name; anything missing is
 * simply not claimed. `UNLINKED` is the ordinary state and has no line.
 */
export function toIssueObjective(
  raw: unknown,
  goalId: string | null,
  keyResultId: string | null,
): IssueObjective {
  const r = raw && typeof raw === "object" ? (raw as Raw) : null;
  if (!r) {
    return goalId
      ? {
          ...UNLINKED,
          state: "LINKED",
          source: "TASK",
          goalId,
          keyResultId,
          message: "Linked to an objective",
        }
      : UNLINKED;
  }
  const state =
    r["state"] === "LINKED" || r["state"] === "CLOSED"
      ? r["state"]
      : "UNLINKED";
  if (state === "UNLINKED") return UNLINKED;
  const level = (LEVELS as readonly unknown[]).includes(r["level"])
    ? (r["level"] as IssueObjective["level"])
    : null;
  const title = strOrNull(r["title"]);
  const measure =
    strOrNull(r["keyResultLabel"]) ?? strOrNull(r["keyResultTitle"]);
  return {
    state,
    source: r["source"] === "PROJECT" ? "PROJECT" : "TASK",
    goalId: strOrNull(r["goalId"]) ?? goalId,
    title,
    level,
    keyResultId: strOrNull(r["keyResultId"]) ?? keyResultId,
    keyResultTitle: measure,
    visible: r["visible"] !== false,
    message:
      strOrNull(r["message"]) ??
      (state === "CLOSED"
        ? "Linked objective is closed"
        : title
          ? `Linked to ${title}`
          : "Linked to an objective"),
  };
}

export type BulkObjectiveAnswer = {
  items: {
    issueId: string;
    key: string | null;
    result: "linked" | "cleared" | "unchanged" | "refused" | "not_found";
    message: string | null;
  }[];
};

export function toIssue(raw: Raw): Issue {
  return {
    id: str(raw["id"]),
    projectId: str(raw["projectId"]),
    number: num(raw["number"]),
    key: str(raw["key"]),
    type: str(raw["type"], "TASK") as Issue["type"],
    title: str(raw["title"]),
    description: str(raw["description"]),
    statusId: str(raw["statusId"]),
    priority: str(raw["priority"], "MEDIUM") as Priority,
    assigneeId: strOrNull(raw["assigneeId"]),
    /* An API from before several people could share a task sends the lead alone. */
    assigneeIds: Array.isArray(raw["assigneeIds"])
      ? (raw["assigneeIds"] as unknown[]).filter(
          (a): a is string => typeof a === "string",
        )
      : typeof raw["assigneeId"] === "string"
        ? [raw["assigneeId"]]
        : [],
    reporterId: strOrNull(raw["reporterId"]),
    epicId: strOrNull(raw["epicId"]),
    parentId: strOrNull(raw["parentId"]),
    sprintId: strOrNull(raw["sprintId"]),
    points: numOrNull(raw["points"]),
    labels: Array.isArray(raw["labels"])
      ? (raw["labels"] as unknown[]).filter(
          (l): l is string => typeof l === "string",
        )
      : [],
    startDate: day(raw["startDate"]),
    dueDate: day(raw["dueDate"]),
    dueTime: strOrNull(raw["dueTime"]),
    dueAt: strOrNull(raw["dueAt"]),
    rank: num(raw["rank"]),
    doneAt: strOrNull(raw["doneAt"]),
    goalId: strOrNull(raw["goalId"]),
    keyResultId: strOrNull(raw["keyResultId"]),
    objective: toIssueObjective(
      raw["objective"],
      strOrNull(raw["goalId"]),
      strOrNull(raw["keyResultId"]),
    ),
    ...(typeof raw["canLinkObjective"] === "boolean"
      ? { canLinkObjective: raw["canLinkObjective"] }
      : {}),
    wontDo: toWontDo(raw["wontDo"]),
    accepted: toAccepted(raw["accepted"]),
    commentCount: num(raw["commentCount"]),
    createdAt: str(raw["createdAt"]),
    updatedAt: str(raw["updatedAt"]),
  };
}

/**
 * The won't-do mark on a task as the API sends it, or null. Anything that is not a whole mark reads as
 * none: a mark with no time or no who is not a claim, and a task is never shown as closed on the
 * strength of one. A mark with no **reason** is a whole mark: a leader's reduced read carries none.
 */
export function toWontDo(value: unknown): WontDoMark | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Raw;
  const at = str(raw["at"]);
  const byId = str(raw["byId"]);
  if (!at || !byId) return null;
  /* No reason is not an empty one: a leader's reduced read carries none, and a blank reason is read as
     none too, so nothing here can quote nothing. */
  const reason = str(raw["reason"]);
  return {
    at,
    byId,
    byName: str(raw["byName"]),
    reason: reason.trim() === "" ? null : reason,
  };
}

/** The acceptance on a task as the API sends it, or null, read as strictly as `toWontDo`. */
export function toAccepted(value: unknown): AcceptedMark | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Raw;
  const at = str(raw["at"]);
  const byId = str(raw["byId"]);
  if (!at || !byId) return null;
  return { at, byId, byName: str(raw["byName"]) };
}

/** What a finish-mark route answers: the task, and what this reader may now do about its finish. */
export type FinishRead = FinishFlags & { issue: Issue };

export function toFinishRead(raw: Raw): FinishRead {
  return { issue: toIssue(raw), ...toFinishFlags(raw) };
}

/**
 * What the reader may do about a task's finish, as the API says it, on the task's detail and the
 * leader's reduced read. Absent means the server did not say, which is read as "may not": a control
 * is offered only for what the server allowed, and the server still decides.
 */
export type FinishFlags = { canMarkWontDo: boolean; canAccept: boolean };

export function toFinishFlags(raw: Raw): FinishFlags {
  return {
    canMarkWontDo: raw["canMarkWontDo"] === true,
    canAccept: raw["canAccept"] === true,
  };
}

export function toComment(raw: Raw): IssueComment {
  return {
    id: str(raw["id"]),
    issueId: str(raw["issueId"]),
    authorId: str(raw["authorId"]),
    body: str(raw["body"]),
    editedAt: strOrNull(raw["editedAt"]),
    createdAt: str(raw["createdAt"]),
    attachments: list(raw["attachments"]).map(toAttachment),
  };
}

export function toAttachment(raw: Raw): IssueAttachment {
  return {
    id: str(raw["id"]),
    filename: str(raw["filename"]),
    contentType: str(raw["contentType"]),
    sizeBytes: num(raw["sizeBytes"]),
    uploadedBy: str(raw["uploadedBy"]),
    createdAt: str(raw["createdAt"]),
  };
}

/** `{ watchers, watching }`, from an issue's read or any watcher route. */
export function toWatchState(raw: Raw): WatchState {
  return {
    watchers: list(raw["watchers"])
      .map((w) => ({
        id: str(w["id"]),
        name: str(w["name"]),
        addedById: strOrNull(w["addedById"]),
      }))
      .filter((w) => w.id !== ""),
    watching: raw["watching"] === true,
  };
}

/** Where to PUT one file for an issue: the key to record, and the signed URL. */
export type IssueUploadUrl = {
  storageKey: string;
  url: string;
  headers: Record<string, string>;
  expiresAt: string;
};

/**
 * What opening a task by id finds (`/projects/tasks/:id`): somebody's personal
 * task, a board task (opened on its board), or a board task the reader only
 * leads somebody on (the reduced read).
 */
export type TaskTarget =
  | { kind: "personal"; issue: Issue }
  | { kind: "board"; projectId: string; key: string }
  | ({ kind: "reduced" } & ReducedIssueDetail);

export function toActivity(raw: Raw): IssueActivity {
  return {
    id: str(raw["id"]),
    issueId: str(raw["issueId"]),
    actorId: strOrNull(raw["actorId"]),
    field: str(raw["field"]),
    from: raw["from"] ?? undefined,
    to: raw["to"] ?? undefined,
    at: str(raw["at"] ?? raw["createdAt"]),
  };
}

/** How a link reads from one side; the API stores one row per pair. */
export type LinkType = "RELATES" | "BLOCKS" | "IMPLEMENTS" | "DUPLICATES";

/** What you choose when adding one: the stored type, or its reverse. */
export type LinkChoice =
  LinkType | "BLOCKED_BY" | "IMPLEMENTED_BY" | "DUPLICATED_BY";

export type LinkedIssue =
  | {
      hidden?: false;
      id: string;
      key: string;
      title: string;
      projectId: string;
      projectName: string;
      statusName: string;
      statusCategory: StatusCategory;
      assigneeName: string | null;
    }
  | { hidden: true };

export type IssueLink = {
  id: string;
  type: LinkType;
  direction: "outgoing" | "incoming";
  /** Worded for this side, e.g. "blocked by". Shown as given. */
  label: string;
  note: string | null;
  createdAt: string;
  createdBy: { id: string; name: string } | null;
  other: LinkedIssue;
};

export type IssueSearchHit = {
  id: string;
  key: string;
  title: string;
  projectName: string;
};

export function toIssueLink(raw: Raw): IssueLink {
  const other = (raw["other"] ?? {}) as Raw;
  const by = raw["createdBy"] as Raw | null | undefined;
  return {
    id: str(raw["id"]),
    type: str(raw["type"]) as LinkType,
    direction: raw["direction"] === "incoming" ? "incoming" : "outgoing",
    label: str(raw["label"]),
    note: strOrNull(raw["note"]),
    createdAt: str(raw["createdAt"]),
    createdBy: by ? { id: str(by["id"]), name: str(by["name"]) } : null,
    other:
      other["hidden"] === true
        ? { hidden: true }
        : {
            id: str(other["id"]),
            key: str(other["key"]),
            title: str(other["title"]),
            projectId: str(other["projectId"]),
            projectName: str(other["projectName"]),
            statusName: str(other["statusName"]),
            statusCategory: (STATUS_CATEGORIES as readonly string[]).includes(
              str(other["statusCategory"]),
            )
              ? (other["statusCategory"] as StatusCategory)
              : "TODO",
            assigneeName: strOrNull(other["assigneeName"]),
          },
  };
}

/* ------------------------------------------------------------- personal tasks */

export type PersonalState = "open" | "done" | "overdue";

/** Where a task on My tasks lives: a personal list (own or a colleague's) or a board. */
export type PersonalTaskProject = {
  id: string;
  key: string;
  name: string;
  departmentId: string | null;
  departmentName: string | null;
  personal: boolean;
};

/** A task on My tasks: an issue, the column it is in, who set it and where it lives. */
export type PersonalTask = Issue & {
  statusName: string;
  statusCategory: StatusCategory;
  /** Present only when somebody other than its owner put it on the list. */
  setBy: { id: string; name: string } | null;
  /** Whose list it is on, when a colleague put the reader on one of theirs. */
  sharedBy: { id: string; name: string } | null;
  project: PersonalTaskProject;
  /** Everybody on it, lead first. Empty on a `lostAccess` row. */
  assignees: { id: string; name: string }[];
  /** A finished board task in a project the reader has left: title, key, project and date only. */
  lostAccess: boolean;
};

/** One page of the Archive and how many there are in all. */
export type MineArchivePage = {
  rows: PersonalTask[];
  total: number;
  hasMore: boolean;
};

/** One personal task as the drawer needs it: the issue and its list's columns. */
export type PersonalTaskDetail = {
  issue: Issue;
  statusName: string;
  statusCategory: StatusCategory;
  statuses: ProjectStatus[];
  /** The reader may change title, description and due date: its owner, or the leader who set it. */
  canEditDetails: boolean;
};

export type NewPersonalTaskInput = {
  title: string;
  description?: string;
  dueDate?: string | null;
  dueTime?: string | null;
  labels?: string[];
  goalId?: string | null;
};

const categoryOf = (v: unknown): StatusCategory =>
  (STATUS_CATEGORIES as readonly string[]).includes(str(v))
    ? (v as StatusCategory)
    : "TODO";

export function toPersonalTask(raw: Raw): PersonalTask {
  const person = (value: unknown) => {
    const row = value as Raw | null | undefined;
    return row && str(row["id"])
      ? { id: str(row["id"]), name: str(row["name"]) }
      : null;
  };
  const where = (raw["project"] ?? {}) as Raw;
  const issue = toIssue(raw);
  return {
    ...issue,
    statusName: str(raw["statusName"]),
    statusCategory: categoryOf(raw["statusCategory"]),
    setBy: person(raw["setBy"]),
    sharedBy: person(raw["sharedBy"]),
    project: {
      id: str(where["id"], issue.projectId),
      key: str(where["key"]),
      name: str(where["name"]),
      departmentId: strOrNull(where["departmentId"]),
      departmentName: strOrNull(where["departmentName"]),
      /* An older API sent no project: everything on My tasks was a personal list. */
      personal: where["personal"] !== false,
    },
    assignees: list(raw["assignees"])
      .map((row) => person(row))
      .filter((p): p is { id: string; name: string } => p !== null),
    lostAccess: raw["lostAccess"] === true,
  };
}

export function toPersonalTaskDetail(raw: Raw): PersonalTaskDetail {
  return {
    issue: toIssue(raw),
    statusName: str(raw["statusName"]),
    statusCategory: categoryOf(raw["statusCategory"]),
    statuses: list(raw["statuses"]).map(toStatus),
    canEditDetails: raw["canEditDetails"] === true,
  };
}

/* ----------------------------------------------------------------- team tasks */

export type TeamFilter = "open" | "overdue" | "due-week";

export type TeamCounts = {
  open: number;
  overdue: number;
  dueThisWeek: number;
  laterOrNoDate: number;
  doneThisWeek: number;
};

export type TeamTask = {
  id: string;
  key: string;
  title: string;
  /** Null for a personal task: its list is not a project anybody opens. */
  projectId: string | null;
  projectName: string;
  personal: boolean;
  statusName: string;
  statusCategory: StatusCategory;
  dueDate: string | null;
  dueTime: string | null;
  overdue: boolean;
  labels: string[];
};

export type TeamPerson = {
  employee: {
    id: string;
    name: string;
    jobTitle: string | null;
    departmentId: string | null;
    departmentName: string | null;
  };
  counts: TeamCounts;
  tasks: TeamTask[];
};

export type GiveTaskInput = {
  employeeId: string;
  title: string;
  description?: string;
  dueDate?: string | null;
  dueTime?: string | null;
  labels?: string[];
};

export function toTeamTask(raw: Raw): TeamTask {
  return {
    id: str(raw["id"]),
    key: str(raw["key"]),
    title: str(raw["title"]),
    projectId: strOrNull(raw["projectId"]),
    projectName: str(raw["projectName"]),
    personal: raw["personal"] === true,
    statusName: str(raw["statusName"]),
    statusCategory: categoryOf(raw["statusCategory"]),
    dueDate: day(raw["dueDate"]),
    dueTime: strOrNull(raw["dueTime"]),
    overdue: raw["overdue"] === true,
    labels: Array.isArray(raw["labels"])
      ? (raw["labels"] as unknown[]).filter(
          (l): l is string => typeof l === "string",
        )
      : [],
  };
}

export function toTeamPerson(raw: Raw): TeamPerson {
  const who = (raw["employee"] ?? {}) as Raw;
  const c = (raw["counts"] ?? {}) as Raw;
  return {
    employee: {
      id: str(who["id"]),
      name: str(who["name"]),
      jobTitle: strOrNull(who["jobTitle"]),
      departmentId: strOrNull(who["departmentId"]),
      departmentName: strOrNull(who["departmentName"]),
    },
    counts: {
      open: num(c["open"]),
      overdue: num(c["overdue"]),
      dueThisWeek: num(c["dueThisWeek"]),
      laterOrNoDate: num(c["laterOrNoDate"]),
      doneThisWeek: num(c["doneThisWeek"]),
    },
    tasks: list(raw["tasks"]).map(toTeamTask),
  };
}

/**
 * A board task read by somebody who leads its assignee but is not on its project
 * (`GET /issues/:id` answers `reduced: true`): what it is and where it stands,
 * never what is said about it. No description, comments or files.
 */
export type ReducedIssueDetail = Partial<FinishFlags> & {
  issue: Issue;
  projectName: string;
  statusName: string;
  statusCategory: StatusCategory;
  subtasks: {
    id: string;
    key: string;
    title: string;
    statusCategory: StatusCategory;
  }[];
};

/** What `GET /issues/:id` gave a leader: the full read, or the reduced one. */
export type LeaderRead =
  { reduced: false } | ({ reduced: true } & ReducedIssueDetail);

export function toLeaderRead(raw: Raw): LeaderRead {
  if (raw["reduced"] !== true) return { reduced: false };
  return {
    reduced: true,
    /* Rebuilt from the fields a reduced read carries: if the API ever sent a
       description or a comment count here, it would still not reach the screen. */
    issue: toIssue({
      ...raw,
      description: "",
      commentCount: 0,
    }),
    projectName: str(raw["projectName"]),
    statusName: str(raw["statusName"]),
    statusCategory: categoryOf(raw["statusCategory"]),
    ...toFinishFlags(raw),
    subtasks: list(raw["subtasks"]).map((s) => ({
      id: str(s["id"]),
      key: str(s["key"]),
      title: str(s["title"]),
      statusCategory: categoryOf(s["statusCategory"]),
    })),
  };
}

const signalOf = (signal?: AbortSignal) => (signal ? { signal } : {});

export type LoadedProject = ProjectData & {
  /** The API holds more issues than it sent (it stops at 5,000). */
  issuesCapped: boolean;
};

/** What `POST /sprints/:id/complete` answers. */
export type CompletedSprint = {
  sprint: Sprint;
  movedIssueIds: string[];
  createdSprint: Sprint | null;
};

/**
 * A new task goes with who is on it as `assigneeIds` and the lead beside the list as
 * `assigneeId`, always the first of it. A server that takes several people reads the
 * list and ignores the lead (the list wins when both come). One from before it reads
 * `assigneeId` alone and drops a key it does not know, so a person chosen on a new
 * task would be left off it with a 201. Both take the same person as the lead. A
 * task made with no word about people goes as it is.
 *
 * A create only, on purpose. A change goes as what changed, and the lead is in it
 * when the lead changed. A change to the people who are not the lead needs a server
 * that holds several, and one that does not refuses it ("Send at least one field"),
 * which at least says it did not take. The lead added there would turn that refusal
 * into a silent no-op.
 */
function withLead(input: NewIssueInput): NewIssueInput {
  if (input.assigneeIds === undefined) return input;
  return { ...input, assigneeId: input.assigneeIds[0] ?? null };
}

export const projectsApi = {
  /** The projects the caller is on. `all` is for people who hold `EDIT_RECORDS`. */
  list: async (scope: "mine" | "all" = "mine", signal?: AbortSignal) =>
    list(
      await request<Raw[]>("/projects", {
        query: { scope: scope === "all" ? "all" : undefined },
        ...signalOf(signal),
      }),
    ).map(toProject),

  /** Only the archived projects in `scope`, for the Archive. */
  listArchived: async (scope: "mine" | "all" = "mine", signal?: AbortSignal) =>
    list(
      await request<Raw[]>("/projects", {
        query: {
          scope: scope === "all" ? "all" : undefined,
          archived: "only",
        },
        ...signalOf(signal),
      }),
    ).map(toProject),

  /** Archive, or bring back. Answers the project as it now is. */
  setArchived: async (id: string, archived: boolean) =>
    toProject(
      await request<Raw>(
        `/projects/${id}/${archived ? "archive" : "unarchive"}`,
        { method: "POST" },
      ),
    ),

  create: async (input: NewProjectInput) =>
    toProject(
      await request<Raw>("/projects", {
        method: "POST",
        body: {
          key: input.key,
          name: input.name,
          type: input.type,
          description: input.description,
          ...(input.departmentId
            ? {
                departmentId: input.departmentId,
                seedMembersFromDepartment: input.seedMembersFromDepartment,
              }
            : {}),
          ...(input.leadId ? { leadId: input.leadId } : {}),
          ...(input.programId ? { programId: input.programId } : {}),
        },
      }),
    ),

  /** One project, with every issue and sprint, in three requests. */
  load: async (id: string, signal?: AbortSignal): Promise<LoadedProject> => {
    const [project, issues, sprints] = await Promise.all([
      request<Raw>(`/projects/${id}`, signalOf(signal)),
      requestPaged<Raw, { capped?: boolean }>(`/projects/${id}/issues`, {
        ...signalOf(signal),
      }),
      request<Raw[]>(`/projects/${id}/sprints`, signalOf(signal)),
    ]);
    return {
      project: toProject(project),
      issues: list(issues.data).map(toIssue),
      sprints: list(sprints).map(toSprint),
      issuesCapped: issues.meta.capped === true,
    };
  },

  get: async (id: string, signal?: AbortSignal) =>
    toProject(await request<Raw>(`/projects/${id}`, signalOf(signal))),

  /** A project's issues alone, for a screen that already has the project. */
  issues: async (id: string, signal?: AbortSignal): Promise<Issue[]> =>
    list(
      (await requestPaged<Raw>(`/projects/${id}/issues`, signalOf(signal)))
        .data,
    ).map(toIssue),

  update: async (id: string, patch: ProjectPatch) =>
    toProject(
      await request<Raw>(`/projects/${id}`, { method: "PATCH", body: patch }),
    ),

  remove: (id: string) =>
    request<unknown>(`/projects/${id}`, { method: "DELETE" }),

  /**
   * Replaces the member set. The lead stays whether or not it is listed. Answers
   * the set as saved. Removing somebody who still has open issues is refused
   * (422, `reason: "has_open_issues"`).
   */
  setMembers: async (id: string, employeeIds: string[]): Promise<string[]> => {
    const saved = await request<Raw>(`/projects/${id}/members`, {
      method: "PUT",
      body: { employeeIds },
    });
    return memberIdsOf(saved);
  },

  /** Replaces the workflow: the full ordered list, new entries without an id. */
  setStatuses: async (id: string, statuses: StatusInput[]) => {
    const saved = await request<Raw[] | { statuses: Raw[] }>(
      `/projects/${id}/statuses`,
      { method: "PUT", body: { statuses } },
    );
    const rows = Array.isArray(saved) ? saved : list(saved.statuses);
    return rows.map(toStatus);
  },

  /* ------------------------------------------------------------ task links */

  links: async (issueId: string, signal?: AbortSignal) =>
    list(
      await request<Raw[]>(`/issues/${issueId}/links`, signalOf(signal)),
    ).map(toIssueLink),

  addLink: async (
    issueId: string,
    body: { toIssueKey: string; type: LinkChoice; note?: string },
  ) =>
    toIssueLink(
      await request<Raw>(`/issues/${issueId}/links`, { method: "POST", body }),
    ),

  /** Answers nothing useful: the stored side may differ, so refetch the list. */
  updateLink: (id: string, note: string | null) =>
    request<unknown>(`/links/${id}`, { method: "PATCH", body: { note } }),

  removeLink: (id: string) =>
    request<unknown>(`/links/${id}`, { method: "DELETE" }),

  /** Tasks the caller can open, up to ten. */
  searchIssues: async (
    q: string,
    signal?: AbortSignal,
  ): Promise<IssueSearchHit[]> =>
    list(
      await request<Raw[]>("/issues/search", {
        query: { q },
        ...signalOf(signal),
      }),
    ).map((r) => ({
      id: str(r["id"]),
      key: str(r["key"]),
      title: str(r["title"]),
      projectName: str(r["projectName"]),
    })),

  /* ---------------------------------------------------------------- sprints */

  createSprint: async (projectId: string, input: NewSprintInput) =>
    toSprint(
      await request<Raw>(`/projects/${projectId}/sprints`, {
        method: "POST",
        body: input,
      }),
    ),

  updateSprint: async (id: string, patch: SprintPatch) =>
    toSprint(
      await request<Raw>(`/sprints/${id}`, { method: "PATCH", body: patch }),
    ),

  deleteSprint: (id: string) =>
    request<unknown>(`/sprints/${id}`, { method: "DELETE" }),

  /** Starts a sprint, optionally editing its name, goal and dates in the same call. */
  startSprint: async (id: string, edits: SprintPatch = {}) =>
    toSprint(
      await request<Raw>(`/sprints/${id}/start`, {
        method: "POST",
        body: edits,
      }),
    ),

  completeSprint: async (
    id: string,
    moveTo: CompleteSprintMove,
  ): Promise<CompletedSprint> => {
    const done = await request<Raw>(`/sprints/${id}/complete`, {
      method: "POST",
      body: { moveTo },
    });
    return {
      sprint: toSprint((done["sprint"] as Raw) ?? {}),
      movedIssueIds: Array.isArray(done["movedIssueIds"])
        ? (done["movedIssueIds"] as unknown[]).filter(
            (x): x is string => typeof x === "string",
          )
        : [],
      createdSprint: done["createdSprint"]
        ? toSprint(done["createdSprint"] as Raw)
        : null,
    };
  },

  /* ---------------------------------------------------------- personal tasks */

  /** The caller's own tasks. `overdue` is open and due before today. */
  mineTasks: async (state: PersonalState, signal?: AbortSignal) =>
    list(
      await request<Raw[]>("/projects/mine/tasks", {
        query: { state },
        ...signalOf(signal),
      }),
    ).map(toPersonalTask),

  /** The Archive: finished more than 14 company days ago, newest first, a page at a time. */
  mineArchive: async (
    args: { page: number; q?: string },
    signal?: AbortSignal,
  ): Promise<MineArchivePage> => {
    const res = await requestPaged<Raw>("/projects/mine/tasks/archive", {
      query: {
        page: args.page,
        ...(args.q && args.q.trim() ? { q: args.q.trim() } : {}),
      },
      ...signalOf(signal),
    });
    return {
      rows: list(res.data).map(toPersonalTask),
      total: res.meta.total,
      hasMore: res.meta.hasMore,
    };
  },

  createMineTask: async (input: NewPersonalTaskInput) =>
    toPersonalTask(
      await request<Raw>("/projects/mine/tasks", {
        method: "POST",
        body: input,
      }),
    ),

  /** A personal task with the columns of the list it is on. */
  personalTask: async (id: string, signal?: AbortSignal) =>
    toPersonalTaskDetail(await request<Raw>(`/issues/${id}`, signalOf(signal))),

  /* -------------------------------------------------------------- team tasks */

  /** Your people's open work, most overdue first. `{ people: [] }` for a non-leader. */
  teamTasks: async (
    filter: TeamFilter,
    signal?: AbortSignal,
  ): Promise<TeamPerson[]> => {
    const raw = await request<Raw>("/projects/team-tasks", {
      query: { filter },
      ...signalOf(signal),
    });
    return list(raw["people"]).map(toTeamPerson);
  },

  /** Whether the caller leads anybody: one cheap existence check for the nav. */
  teamLeads: async (signal?: AbortSignal): Promise<boolean> => {
    const raw = await request<Raw>(
      "/projects/team-tasks/leads",
      signalOf(signal),
    );
    return raw["leads"] === true;
  },

  /** Puts a task on one of your people's own lists, set by you. */
  giveTask: (input: GiveTaskInput) =>
    request<Raw>("/projects/team-tasks", { method: "POST", body: input }),

  /** Moves a personal task to somebody in your team. */
  moveTask: (id: string, employeeId: string) =>
    request<Raw>(`/issues/${id}/move`, {
      method: "POST",
      body: { employeeId },
    }),

  /**
   * A task by id, wherever it lives. The read says whether it is personal; the
   * key cannot, since a board may be keyed `MY` too.
   */
  openTask: async (id: string, signal?: AbortSignal): Promise<TaskTarget> => {
    const raw = await request<Raw>(`/issues/${id}`, signalOf(signal));
    const read = toLeaderRead(raw);
    if (read.reduced) return { ...read, kind: "reduced" };
    const issue = toIssue(raw);
    if (raw["personal"] === true) {
      return { kind: "personal", issue };
    }
    return { kind: "board", projectId: issue.projectId, key: issue.key };
  },

  /** An issue as a leader reads it: in full, or reduced when not on its project. */
  leaderRead: async (id: string, signal?: AbortSignal) =>
    toLeaderRead(await request<Raw>(`/issues/${id}`, signalOf(signal))),

  /* ----------------------------------------------------------------- issues */

  createIssue: async (projectId: string, input: NewIssueInput) =>
    toIssue(
      await request<Raw>(`/projects/${projectId}/issues`, {
        method: "POST",
        body: withLead(input),
      }),
    ),

  updateIssue: async (id: string, patch: IssuePatch) =>
    toIssue(
      await request<Raw>(`/issues/${id}`, { method: "PATCH", body: patch }),
    ),

  /** One issue as the server has it now, weekly-task line included. */
  getIssue: async (id: string, signal?: AbortSignal) =>
    toIssue(await request<Raw>(`/issues/${id}`, signalOf(signal))),

  removeIssue: (id: string) =>
    request<unknown>(`/issues/${id}`, { method: "DELETE" }),

  /**
   * The whole link of one task to an objective, and nothing else. `goalId: null`
   * clears it (and its measure). Unlike `updateIssue`, this works for the
   * assignee's manager or department head who is not on the project.
   */
  setObjective: async (
    id: string,
    link: { goalId: string | null; keyResultId: string | null },
  ): Promise<{
    id: string;
    key: string;
    goalId: string | null;
    keyResultId: string | null;
    objective: IssueObjective;
    changed: boolean;
  }> => {
    const raw = await request<Raw>(`/issues/${id}/objective`, {
      method: "PUT",
      body: link,
    });
    return {
      id: str(raw["id"]),
      key: str(raw["key"]),
      goalId: strOrNull(raw["goalId"]),
      keyResultId: strOrNull(raw["keyResultId"]),
      objective: toIssueObjective(
        raw["objective"],
        strOrNull(raw["goalId"]),
        strOrNull(raw["keyResultId"]),
      ),
      changed: raw["changed"] === true,
    };
  },

  /**
   * The same link for up to 100 tasks. The target is checked once, then each
   * task answers for itself: linked, cleared, unchanged, refused (not yours to
   * link) or not found. One task never stops the rest.
   */
  bulkObjective: async (body: {
    issueIds: string[];
    goalId: string | null;
    keyResultId: string | null;
  }): Promise<BulkObjectiveAnswer> => {
    const raw = await request<Raw>("/issues/objective-links", {
      method: "POST",
      body,
    });
    return {
      items: list(raw["items"]).map((row) => ({
        issueId: str(row["issueId"]),
        key: strOrNull(row["key"]),
        result:
          (
            ["linked", "cleared", "unchanged", "refused", "not_found"] as const
          ).find((r) => r === row["result"]) ?? "refused",
        message: strOrNull(row["message"]),
      })),
    };
  },

  /** An issue's comments and its history. */
  thread: async (id: string, signal?: AbortSignal): Promise<IssueThread> => {
    const [issue, comments] = await Promise.all([
      request<Raw>(`/issues/${id}`, signalOf(signal)),
      request<Raw[]>(`/issues/${id}/comments`, signalOf(signal)),
    ]);
    return {
      comments: list(comments).map(toComment),
      activity: list(issue["activity"]).map(toActivity),
      ...toWatchState(issue),
      attachments: list(issue["attachments"]).map(toAttachment),
      canManageWatchers: issue["canManageWatchers"] === true,
      ...(typeof issue["canLinkObjective"] === "boolean"
        ? { canLinkObjective: issue["canLinkObjective"] }
        : {}),
      canAttachToTask: issue["canAttachToTask"] === true,
      ...toFinishFlags(issue),
    };
  },

  /** Files go up first (`attachmentUploadUrl`, then the PUT); this records them. */
  addComment: async (
    issueId: string,
    body: string,
    attachments: AttachmentRef[] = [],
  ) =>
    toComment(
      await request<Raw>(`/issues/${issueId}/comments`, {
        method: "POST",
        body: attachments.length > 0 ? { body, attachments } : { body },
      }),
    ),

  /* ------------------------------------------------------------ finish marks */

  /**
   * Close a finished task as won't do. `reason` is the person's own words, 3 to 280 characters; the
   * server trims and refuses anything else, and its sentence is what a refusal says. Answers with
   * the task as `GET /issues/:id` reads it for this caller.
   */
  markWontDo: async (issueId: string, reason: string): Promise<FinishRead> =>
    toFinishRead(
      await request<Raw>(`/issues/${issueId}/wont-do`, {
        method: "POST",
        body: { reason },
      }),
    ),

  /** Take a won't-do mark back. */
  takeBackWontDo: async (issueId: string): Promise<FinishRead> =>
    toFinishRead(
      await request<Raw>(`/issues/${issueId}/wont-do`, { method: "DELETE" }),
    ),

  /**
   * A leader says they have seen a finished task and it stands. No body: who they are is who is
   * signed in, and the server decides whether they lead the person it is credited to.
   */
  acceptTask: async (issueId: string): Promise<FinishRead> =>
    toFinishRead(
      await request<Raw>(`/issues/${issueId}/accept`, { method: "POST" }),
    ),

  /** Take their own acceptance back. */
  withdrawAcceptance: async (issueId: string): Promise<FinishRead> =>
    toFinishRead(
      await request<Raw>(`/issues/${issueId}/accept`, { method: "DELETE" }),
    ),

  /* --------------------------------------------------------------- watchers */

  watch: async (issueId: string) =>
    toWatchState(
      await request<Raw>(`/issues/${issueId}/watch`, { method: "POST" }),
    ),

  unwatch: async (issueId: string) =>
    toWatchState(
      await request<Raw>(`/issues/${issueId}/watch`, { method: "DELETE" }),
    ),

  /** 422 when, on a board, they cannot see the task; 403 on a personal task
      for anybody but its owner and their leaders. */
  addWatcher: async (issueId: string, employeeId: string) =>
    toWatchState(
      await request<Raw>(`/issues/${issueId}/watchers`, {
        method: "POST",
        body: { employeeId },
      }),
    ),

  removeWatcher: async (issueId: string, employeeId: string) =>
    toWatchState(
      await request<Raw>(`/issues/${issueId}/watchers/${employeeId}`, {
        method: "DELETE",
      }),
    ),

  /* ------------------------------------------------------------------ files */

  /** Somewhere to PUT one file, for the task or for a comment about to be posted. */
  attachmentUploadUrl: async (
    issueId: string,
    input: { filename: string; contentType: string; sizeBytes: number },
  ): Promise<IssueUploadUrl> => {
    const raw = await request<Raw>(
      `/issues/${issueId}/attachments/upload-url`,
      { method: "POST", body: input },
    );
    const headers = (raw["headers"] ?? {}) as Record<string, unknown>;
    return {
      storageKey: str(raw["storageKey"]),
      url: str(raw["url"]),
      headers: Object.fromEntries(
        Object.entries(headers).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      ),
      expiresAt: str(raw["expiresAt"]),
    };
  },

  /** Records a file, already uploaded, on the task itself. */
  recordAttachment: async (issueId: string, ref: AttachmentRef) =>
    toAttachment(
      await request<Raw>(`/issues/${issueId}/attachments`, {
        method: "POST",
        body: ref,
      }),
    ),

  /** A short-lived link to open one file. */
  attachmentUrl: async (id: string, signal?: AbortSignal) => {
    const raw = await request<Raw>(`/attachments/${id}/url`, signalOf(signal));
    return { url: str(raw["url"]), expiresAt: str(raw["expiresAt"]) };
  },

  removeAttachment: (id: string) =>
    request<unknown>(`/attachments/${id}`, { method: "DELETE" }),

  /** Author only. */
  editComment: async (id: string, body: string) =>
    toComment(
      await request<Raw>(`/comments/${id}`, {
        method: "PATCH",
        body: { body },
      }),
    ),

  removeComment: (id: string) =>
    request<unknown>(`/comments/${id}`, { method: "DELETE" }),
};

/* ------------------------------------------------------ work planning (plan) */

export type CommitPlanStory = {
  title: string;
  description?: string;
  points?: number | null;
  labels?: string[];
  assigneeId?: string | null;
  subtasks?: string[];
};

export type CommitPlanInput = {
  goalId: string;
  /** Whether to link the project to this objective, so finished stories count. */
  linkProject: boolean;
  epic: { title: string; description?: string };
  stories: CommitPlanStory[];
};

export type CommitPlanResult = {
  epic: { id: string; key: string };
  issues: {
    id: string;
    key: string;
    title: string;
    assigneeId: string | null;
  }[];
  notified: string[];
  /** True when the project was linked to the objective as part of this call. */
  linked: boolean;
};

/**
 * Create the plan the lead confirmed: one epic, its stories, and their sub-tasks.
 *
 * - Every story goes through `createIssue`, so weekly-task bridging applies.
 * - Subtasks stay unassigned — they are steps in the story the assignee owns.
 * - Non-members in `stories[].assigneeId` are refused (422, reason: "not_a_member").
 */
export const commitObjectivePlan = async (
  projectId: string,
  input: CommitPlanInput,
): Promise<CommitPlanResult> => {
  const raw = await request<Raw>(`/projects/${projectId}/plan`, {
    method: "POST",
    body: input,
  });
  const epicRaw = (raw["epic"] as Raw | undefined) ?? {};
  const issuesRaw = Array.isArray(raw["issues"])
    ? (raw["issues"] as Raw[])
    : [];
  return {
    epic: {
      id: str(epicRaw["id"]),
      key: str(epicRaw["key"]),
    },
    issues: issuesRaw.map((r) => ({
      id: str(r["id"]),
      key: str(r["key"]),
      title: str(r["title"]),
      assigneeId: strOrNull(r["assigneeId"]),
    })),
    notified: Array.isArray(raw["notified"])
      ? (raw["notified"] as unknown[]).filter(
          (x): x is string => typeof x === "string",
        )
      : [],
    linked: raw["linked"] === true,
  };
};
