"use client";

import { request } from "@/lib/api/client";
import type {
  ApiStructureAppraisal,
  ApiStructureCheck,
  ApiStructureProblem,
} from "@/lib/api/performance";

/**
 * Weights per department, over the wire.
 *
 * `GET`, `PUT`, `DELETE` and `POST .../check` on `/performance/department-weights`.
 *
 * ## What a department's weights are
 *
 * A department either **follows the company** or has **a set of its own**. A set is the whole of it:
 * the three appraisal weights and the split inside Results, each section's weight under each appraisal
 * that asks it, and each subsection's weight inside its section. It holds **no** "worked out from",
 * **no** who is asked and **no** questions: those stay the company's, and the screen draws them read
 * only. It applies to that department and to nothing below it unless the company has switched on
 * `subDepartmentsFollowParent`: then a sub-department with no set of its own is scored on the nearest
 * department above it that has one, and the server says so (`state: "PARENT"`, `follows`, and its
 * sentence). Off, a sub-department follows the company unless it has a set of its own.
 *
 * ## Every sentence is the server's
 *
 * A department's `sentence`, the `mover.sentence`, the `comparability.sentence`, every `unavailable`
 * sentence and every problem's message are shown **as they came**. Nothing on this side works out a
 * rule or a score, decides whether a set is valid, or says whether two departments are comparable.
 *
 * ## Absent is not "follows the company"
 *
 * Everything this reads is optional on the wire and a missing field claims nothing:
 *
 * - `state` is `COMPANY`, `OWN` or `PARENT`, and anything else is not a department this side can draw.
 *   A `PARENT` the server did not say who it follows is not drawn either: a department "following
 *   somebody" with no name would be a claim about nobody.
 * - A missing `sentence` draws no sentence, never one of our own.
 * - A missing `comparability` draws no comparison; a missing `mover` or `inheritance` draws no
 *   switch's sentence, and an absent `inheritance` is not "the switch is off".
 * - A missing `unavailable` is "the server did not say", which is not "every section is asked"; it
 *   draws as no greyed row because there is nothing to name.
 *
 * A server one deploy behind answers the read with a 404, and the tab says it does not offer this yet.
 */

/** A section or subsection that a department's people are never asked, so it cannot carry weight there. */
export type ApiDepartmentUnavailable = {
  /** The section it is, or the section a subsection sits in. */
  sectionId: string | null;
  /** Set for a subsection, `null` for a section. */
  competencyId: string | null;
  name: string;
  /** The server's sentence, as it came. */
  sentence: string;
};

export type ApiDepartmentWeightsState = {
  departmentId: string;
  name: string;
  /**
   * The department this one sits under. It inherits the parent's set only where `state` is `PARENT`,
   * which the server says and this side never works out.
   */
  parentId: string | null;
  /** An archived department is listed only while it still holds a set. */
  archived: boolean;
  /** People in it today. */
  people: number;
  state: "COMPANY" | "OWN" | "PARENT";
  /** Only for `PARENT`: the department whose weights it is scored on. `null` for the others. */
  follows: { departmentId: string; name: string } | null;
  /** `null` while it follows the company. `true` is "a set of its own that equals the company's today". */
  sameAsCompany: boolean | null;
  /** A set of its own that differs from the company's. */
  differs: boolean;
  /** The server's sentence about this department, or `null` when it sent none. */
  sentence: string | null;
  /**
   * What it is scored on, in the structure editor's own shape: its own set, or **`null` while it
   * follows the company** (the company's own appraisals are then what it is scored on).
   */
  appraisals: ApiStructureAppraisal[] | null;
  /** The server's sum of the three appraisal weights, carried with `appraisals`. `null` while it follows the company. */
  appraisalsTotalBp: number | null;
  unavailable: ApiDepartmentUnavailable[];
  /** `[]` while it follows the company; for its own set, the check against today's company structure. */
  problems: ApiStructureProblem[];
  updatedAt: string | null;
};

/** What the company's structure shows, in the shape every department's `appraisals` share. */
export type ApiDepartmentCompany = {
  appraisals: ApiStructureAppraisal[];
  appraisalsTotalBp: number;
};

export type ApiDepartmentWeights = {
  /** The reader holds `MANAGE_SETTINGS`. */
  editable: boolean;
  company: ApiDepartmentCompany;
  departments: ApiDepartmentWeightsState[];
  /** The rule for a person who changes department, as a sentence. Absent: no sentence is drawn. */
  mover: { keepStartingDepartment: boolean; sentence: string | null } | null;
  /**
   * The rule for a sub-department with no weights of its own, as a sentence. `null` is "the server did
   * not say" and is never read as "off": an API one deploy behind has no such setting.
   */
  inheritance: { followParent: boolean; sentence: string | null } | null;
  /** Where departments' sets differ from the company's: the server's sentence. Absent: none differ. */
  comparability: {
    differing: { departmentId: string; name: string }[];
    sentence: string | null;
  } | null;
};

/** The body of `PUT` and of the check: the **whole** set, in basis points. Strict on the server. */
export type ApiDepartmentBody = {
  appraisals: {
    RESULTS: { weightBp: number; objectivesBp: number; tasksBp: number };
    MANAGER: { weightBp: number };
    SELF: { weightBp: number };
  };
  sections: {
    sectionId: string;
    weights: Partial<
      Record<"MANAGER" | "SELF", { weightBp: number; otherQuestionsBp: number }>
    >;
    subsections: {
      competencyId: string;
      weights: Partial<Record<"MANAGER" | "SELF", number>>;
    }[];
  }[];
};

/* ----------------------------------------------------------- on a score row */

/**
 * What a score row says about the weights it was worked out on: present **only** where they differ
 * from the company's. The sentence is the server's. Absent is "nothing to say", never "the company's".
 */
export type ApiRowDepartmentWeights = {
  departmentId: string;
  name: string;
  sentence: string;
};

/**
 * What a register, or a cycle's report, says where some department's frozen weights differ from the
 * company's. Present **only** then. `sentence` says scores are less comparable across the departments
 * it names, and `mover` is the rule that period froze for a person who changed department.
 */
export type ApiRegisterDepartmentWeights = {
  keepStartingDepartment: boolean;
  differing: { departmentId: string; name: string }[];
  sentence: string;
  mover: string;
};

/* --------------------------------------------------------------- the readers */

type Raw = Record<string, unknown>;

const obj = (value: unknown): Raw =>
  value && typeof value === "object" ? (value as Raw) : {};
const str = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;
const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? (value as unknown[]) : [];

/**
 * The text of a sentence the server sent, or `null`. A sentence is shown as it came, so this never
 * edits one: it only refuses to draw an absent or blank one.
 */
export function sentenceOf(value: unknown): string | null {
  return str(value);
}

function unavailableOf(raw: unknown): ApiDepartmentUnavailable | null {
  const row = obj(raw);
  const name = str(row["name"]);
  const sentence = str(row["sentence"]);
  const sectionId = str(row["sectionId"]);
  const competencyId = str(row["competencyId"]);
  /* Something to point at, and the server's words about it. Without both there is nothing to grey. */
  if (name === null || sentence === null) return null;
  if (sectionId === null && competencyId === null) return null;
  return { sectionId, competencyId, name, sentence };
}

function problemOf(raw: unknown): ApiStructureProblem | null {
  const row = obj(raw);
  const message = str(row["message"]);
  const severity = row["severity"];
  if (message === null) return null;
  if (severity !== "BLOCKER" && severity !== "WARNING") return null;
  const appraisal = row["appraisal"];
  return {
    code: typeof row["code"] === "string" ? row["code"] : "",
    severity,
    message,
    ...(appraisal === "RESULTS" ||
    appraisal === "MANAGER" ||
    appraisal === "SELF"
      ? { appraisal }
      : {}),
    ...(str(row["sectionId"]) !== null
      ? { sectionId: row["sectionId"] as string }
      : {}),
    ...(str(row["competencyId"]) !== null
      ? { competencyId: row["competencyId"] as string }
      : {}),
  };
}

/**
 * What a department is scored on, which the server sends under `weights`: its own set, or `null` while
 * it follows the company (the company's own appraisals are then what it is scored on). `null` is
 * "follows the company", never "none".
 */
function appraisalsOf(row: Raw): {
  appraisals: ApiStructureAppraisal[] | null;
  appraisalsTotalBp: number | null;
} {
  const own = obj(row["weights"]);
  const found = own["appraisals"];
  const total = own["appraisalsTotalBp"];
  return {
    appraisals: Array.isArray(found)
      ? (found as ApiStructureAppraisal[])
      : null,
    appraisalsTotalBp: typeof total === "number" ? total : null,
  };
}

/** One department, or `null` when it is not one this side can draw. Fields are picked by name. */
export function toDepartmentState(
  raw: unknown,
): ApiDepartmentWeightsState | null {
  const row = obj(raw);
  const departmentId = str(row["departmentId"]);
  const name = str(row["name"]);
  const state = row["state"];
  if (departmentId === null || name === null) return null;
  if (state !== "COMPANY" && state !== "OWN" && state !== "PARENT") return null;
  const follows = obj(row["follows"]);
  const followsId = str(follows["departmentId"]);
  const followsName = str(follows["name"]);
  if (state === "PARENT" && (followsId === null || followsName === null))
    return null;
  return {
    departmentId,
    name,
    parentId: str(row["parentId"]),
    archived: row["archived"] === true,
    people: typeof row["people"] === "number" ? row["people"] : 0,
    state,
    follows:
      state === "PARENT" && followsId !== null && followsName !== null
        ? { departmentId: followsId, name: followsName }
        : null,
    sameAsCompany:
      typeof row["sameAsCompany"] === "boolean" ? row["sameAsCompany"] : null,
    differs: row["differs"] === true,
    sentence: sentenceOf(row["sentence"]),
    ...appraisalsOf(row),
    unavailable: list(row["unavailable"]).flatMap(
      (item) => unavailableOf(item) ?? [],
    ),
    problems: list(row["problems"]).flatMap((item) => problemOf(item) ?? []),
    updatedAt: str(row["updatedAt"]),
  };
}

/** The read, or `null` when it cannot be read. Claims only what the API said. */
export function toDepartmentWeights(raw: unknown): ApiDepartmentWeights | null {
  const row = obj(raw);
  const company = obj(row["company"]);
  const appraisals = company["appraisals"];
  if (!Array.isArray(appraisals) || !Array.isArray(row["departments"]))
    return null;
  const mover = obj(row["mover"]);
  const inheritance = obj(row["inheritance"]);
  const comparability = obj(row["comparability"]);
  return {
    editable: row["editable"] === true,
    company: {
      appraisals: appraisals as ApiStructureAppraisal[],
      appraisalsTotalBp:
        typeof company["appraisalsTotalBp"] === "number"
          ? company["appraisalsTotalBp"]
          : 0,
    },
    departments: list(row["departments"]).flatMap(
      (item) => toDepartmentState(item) ?? [],
    ),
    mover:
      typeof mover["keepStartingDepartment"] === "boolean"
        ? {
            keepStartingDepartment: mover["keepStartingDepartment"],
            sentence: sentenceOf(mover["sentence"]),
          }
        : null,
    inheritance:
      typeof inheritance["followParent"] === "boolean"
        ? {
            followParent: inheritance["followParent"],
            sentence: sentenceOf(inheritance["sentence"]),
          }
        : null,
    comparability:
      Object.keys(comparability).length > 0
        ? {
            differing: list(comparability["differing"]).flatMap((item) => {
              const one = obj(item);
              const departmentId = str(one["departmentId"]);
              const name = str(one["name"]);
              return departmentId !== null && name !== null
                ? [{ departmentId, name }]
                : [];
            }),
            sentence: sentenceOf(comparability["sentence"]),
          }
        : null,
  };
}

/* ------------------------------------------------------------------- the calls */

const signalOf = (signal?: AbortSignal) => (signal ? { signal } : {});

export const departmentWeightsApi = {
  /**
   * The company's set and each department's state. Open to everybody, like the company's structure.
   * A 404 is a server that predates it. Resolves `null` for an answer this side cannot read.
   */
  read: async (signal?: AbortSignal): Promise<ApiDepartmentWeights | null> =>
    toDepartmentWeights(
      await request<unknown>("/performance/department-weights", {
        ...signalOf(signal),
      }),
    ),

  /** A dry run of the save: nothing written. A 404 is a department that is not this company's. */
  check: (
    departmentId: string,
    body: ApiDepartmentBody,
    signal?: AbortSignal,
  ): Promise<ApiStructureCheck> =>
    request<ApiStructureCheck>(
      `/performance/department-weights/${departmentId}/check`,
      { method: "POST", body, ...signalOf(signal) },
    ),

  /**
   * Replaces the department's **whole** set. Saving is a decision to stop following the company, so a
   * set equal to the company's is stored as it is and the state says so. A 422 names the first blocker
   * and every problem is in `details`. Resolves the department's new state.
   */
  save: async (
    departmentId: string,
    body: ApiDepartmentBody,
  ): Promise<ApiDepartmentWeightsState | null> =>
    toDepartmentState(
      await request<unknown>(
        `/performance/department-weights/${departmentId}`,
        {
          method: "PUT",
          body,
        },
      ),
    ),

  /** Back to following the company. Resolves the department's new state. */
  reset: async (
    departmentId: string,
  ): Promise<ApiDepartmentWeightsState | null> =>
    toDepartmentState(
      await request<unknown>(
        `/performance/department-weights/${departmentId}`,
        {
          method: "DELETE",
        },
      ),
    ),
};
