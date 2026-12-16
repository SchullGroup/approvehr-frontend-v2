import type {
  ApiAppraiserException,
  ApiAppraiserMapRow,
  ApiAppraiserVia,
  ApiStandingAppraiser,
  ApiStandingRow,
  ReviewCycleStage,
} from "@/lib/api/performance";

/**
 * Who appraises whom by default: the reporting line (owner request, 24 Nov
 * 2026).
 *
 * The API applies this default once, when a period starts
 * (`autoAssignFromReportingLine`): each person nobody is mapped to gets their
 * own setting, else the rule for their team, job role or department, else their
 * recorded manager, else their department's head, or nobody.
 *
 * `GET /performance/appraiser-map` says all of that, and the "All appraisal
 * periods" view reads it (`standingRowsFromApi`). `standingRows` is the older
 * reading, worked out here from the staff list with only the last two steps, and
 * is kept for a server that has no such read: it says which of the three it
 * used, so the screen never presents a guess as a setting.
 */

/**
 * `hr` is the last resort (owner, 24 Nov 2026: nobody is ever "No appraiser"):
 * no manager and no head anywhere up their department tree, so HR looks after
 * it. The API does not keep that fallback yet (it answers `null` there), so the
 * screen says which it used and never presents it as a choice anybody made.
 */
export type DefaultSource =
  | "manager"
  | "department-head"
  | "hr"
  | "none"
  /** Somebody's own setting, kept once for every period. */
  | "set"
  /** A team, job role or department rule. */
  | "rule";

export type DefaultAppraiser = {
  source: DefaultSource;
  /** The appraiser's id, when there is one. */
  id: string | null;
  name: string | null;
  /** For a rule: whose, as "the Platform team". */
  via?: string | null;
};

const KIND_WORD = {
  TEAM: "team",
  JOB_ROLE: "job role",
  DEPARTMENT: "department",
} as const;

/** "the Platform team", "the Engineer job role", "the Sales department": the group a rule is for. */
export const viaLabel = (via: ApiAppraiserVia): string =>
  `the ${via.name} ${KIND_WORD[via.kind]}`;

/** What the server's first appraiser for somebody is, in this file's words. */
function defaultOfStanding(
  given: ApiStandingAppraiser | undefined,
): DefaultAppraiser | null {
  if (!given) return null;
  return {
    source: given.via
      ? "rule"
      : given.source === "SET"
        ? "set"
        : given.source === "DEPARTMENT_HEAD"
          ? "department-head"
          : "manager",
    id: given.appraiserId,
    name: given.appraiserName,
    via: given.via ? viaLabel(given.via) : null,
  };
}

type Person = {
  id: string;
  fullName: string;
  managerId: string | null;
  departmentId: string | null;
};

/** The appraiser the reporting line gives somebody. */
/** The nearest head of a department, looking up the tree when it has none. */
export function inheritedHeadOf(
  departmentId: string | null | undefined,
  heads: ReadonlyMap<string, string | null>,
  parents: ReadonlyMap<string, string | null>,
  not: string,
): string | null {
  const seen = new Set<string>();
  let at = departmentId ?? null;
  while (at && !seen.has(at)) {
    seen.add(at);
    const head = heads.get(at);
    if (head && head !== not) return head;
    at = parents.get(at) ?? null;
  }
  return null;
}

export function defaultAppraiserOf(
  person: Pick<Person, "id" | "managerId" | "departmentId">,
  names: ReadonlyMap<string, string>,
  heads: ReadonlyMap<string, string | null>,
  parents: ReadonlyMap<string, string | null> = new Map(),
): DefaultAppraiser {
  if (person.managerId && person.managerId !== person.id) {
    return {
      source: "manager",
      id: person.managerId,
      name: names.get(person.managerId) ?? null,
    };
  }
  const head = inheritedHeadOf(person.departmentId, heads, parents, person.id);
  if (head) {
    return {
      source: "department-head",
      id: head,
      name: names.get(head) ?? null,
    };
  }
  return { source: "hr", id: null, name: null };
}

/** One row of the "All appraisal periods" view. */
export type StandingRow = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  department: string | null;
  appraiser: DefaultAppraiser;
  /** How many more appraisers share the mark with the first. Zero for the ordinary one. */
  more?: number;
  /** What is wrong with it, in the server's words: two rules that disagree, an appraiser who has left. */
  warnings?: ApiAppraiserException[];
  /** Their own setting is what gives them this appraiser (so it can be taken off), as opposed to a rule or the line. */
  own?: boolean;
};

/** The "All appraisal periods" view from what the server says, one row for each person employed. */
export function standingRowsFromApi(
  rows: readonly ApiStandingRow[],
): StandingRow[] {
  return rows
    .map((row) => ({
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      jobTitle: row.jobTitle,
      department: row.departmentName,
      appraiser: defaultOfStanding(row.appraisers[0]) ?? {
        source: "hr" as const,
        id: null,
        name: null,
      },
      more: Math.max(0, row.appraisers.length - 1),
      warnings: row.exceptions.filter(
        (one) => one.code !== "NO_APPRAISER" && one.code !== "NO_LINE_MANAGER",
      ),
      own: row.standing.length > 0 && row.source === "SET" && !row.via,
    }))
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
}

/** Everybody on the staff list with their default appraiser, by name. */
export function standingRows(
  people: readonly (Person & {
    jobTitle: string;
    department?: string | null;
  })[],
  departments: readonly {
    id: string;
    headId: string | null;
    parentId?: string | null;
  }[],
): StandingRow[] {
  const names = new Map(people.map((person) => [person.id, person.fullName]));
  const heads = new Map(
    departments.map((department) => [department.id, department.headId]),
  );
  const parents = new Map(
    departments.map((department) => [
      department.id,
      department.parentId ?? null,
    ]),
  );
  return people
    .map((person) => ({
      employeeId: person.id,
      employeeName: person.fullName,
      jobTitle: person.jobTitle,
      department: person.department ?? null,
      appraiser: defaultAppraiserOf(person, names, heads, parents),
    }))
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
}

/** The words for a default appraiser on a row. */
export function defaultWords(appraiser: DefaultAppraiser): string {
  if (appraiser.source === "hr" || appraiser.source === "none")
    return "HR (no manager or department head is recorded)";
  const name = appraiser.name ?? "Somebody no longer listed";
  if (appraiser.source === "set") return `${name}, set for them`;
  if (appraiser.source === "rule") {
    return `${name}, from the rule for ${appraiser.via ?? "their group"}`;
  }
  return appraiser.source === "manager"
    ? `${name}, their line manager`
    : `${name}, head of their department (no manager recorded)`;
}

/**
 * On a period that has not started, the appraiser its start will give a
 * person nobody is mapped to yet: the row's own line manager, else their
 * department's head. Null on a period that has started, where an unmapped
 * person really has no appraiser and no form.
 */
export function draftDefaultOf(
  row: Pick<
    ApiAppraiserMapRow,
    | "appraisers"
    | "lineManagerId"
    | "lineManagerName"
    | "departmentId"
    | "employeeId"
    | "defaultAppraisers"
  >,
  stage: ReviewCycleStage | undefined,
  heads: ReadonlyMap<string, { id: string; name: string } | null>,
  parents: ReadonlyMap<string, string | null> = new Map(),
): DefaultAppraiser | null {
  if (stage !== "DRAFT" || row.appraisers.length > 0) return null;
  /* What the server says the start will use comes first: it knows about their own setting and the rules,
     which nothing here does. A server that does not say is read the old way. */
  const told = defaultOfStanding(row.defaultAppraisers?.[0]);
  if (told) return told;
  if (row.lineManagerId && row.lineManagerId !== row.employeeId) {
    return {
      source: "manager",
      id: row.lineManagerId,
      name: row.lineManagerName,
    };
  }
  const seen = new Set<string>();
  let at = row.departmentId ?? null;
  while (at && !seen.has(at)) {
    seen.add(at);
    const head = heads.get(at);
    if (head && head.id !== row.employeeId) {
      return { source: "department-head", id: head.id, name: head.name };
    }
    at = parents.get(at) ?? null;
  }
  return { source: "hr", id: null, name: null };
}

/**
 * A calm to-do, not an error (owner, 24 Nov 2026): people nobody above them is
 * recorded for are appraised by HR, and the one fix is a department head.
 */
export function hrFallbackLine(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? "1 person has no manager or department head, so HR appraises them."
    : `${String(count)} people have no manager or department head, so HR appraises them.`;
}
