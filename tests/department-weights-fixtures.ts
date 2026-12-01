import type {
  ApiDepartmentCompany,
  ApiDepartmentWeights,
  ApiDepartmentWeightsState,
} from "@/lib/api/department-weights";
import { SECTION_IDS, wireStructure } from "./structure-fixtures";

/**
 * What the server sends for weights per department, for the tests of everything that reads it.
 *
 * The company is `structure-fixtures`' own: Results 40, Manager appraisal 40, Self appraisal 20,
 * Core 50 and Behavioural 30 and Leadership 20 under Manager appraisal, Core 60 and Behavioural 40
 * under Self appraisal. A department's sentences are the server's, written here word for word as the
 * contract note gives them, so a test reads what a person would.
 */

export const DEPT_IDS = {
  ops: "dept-ops",
  sales: "dept-sales",
  support: "dept-support",
  field: "dept-field",
  old: "dept-old",
} as const;

export function companyOf(
  opts: Parameters<typeof wireStructure>[0] = {},
): ApiDepartmentCompany {
  const wire = wireStructure(opts);
  return {
    appraisals: wire.appraisals,
    appraisalsTotalBp: wire.appraisalsTotalBp,
  };
}

/** A department that follows the company. */
export function follows(
  departmentId: string,
  name: string,
  over: Partial<ApiDepartmentWeightsState> = {},
): ApiDepartmentWeightsState {
  return {
    departmentId,
    name,
    parentId: null,
    archived: false,
    people: 12,
    state: "COMPANY",
    follows: null,
    sameAsCompany: null,
    differs: false,
    sentence: `${name} follows the company's weights.`,
    appraisals: null,
    appraisalsTotalBp: null,
    unavailable: [],
    problems: [],
    updatedAt: null,
    ...over,
  };
}

/** A department with a set of its own, which by default differs from the company's. */
export function owns(
  departmentId: string,
  name: string,
  over: Partial<ApiDepartmentWeightsState> = {},
  weights: Parameters<typeof wireStructure>[0] = {
    weights: { RESULTS: 5000, MANAGER: 3000, SELF: 2000 },
  },
): ApiDepartmentWeightsState {
  const wire = wireStructure(weights);
  return {
    departmentId,
    name,
    parentId: null,
    archived: false,
    people: 8,
    state: "OWN",
    follows: null,
    sameAsCompany: false,
    differs: true,
    sentence: `${name} has weights of its own, which differ from the company's. They apply to ${name} only.`,
    appraisals: wire.appraisals,
    appraisalsTotalBp: wire.appraisalsTotalBp,
    unavailable: [],
    problems: [],
    updatedAt: "2026-12-01T09:00:00.000Z",
    ...over,
  };
}

/**
 * A sub-department with no set of its own that follows the one above it (the company's switch is on):
 * scored on `parent`'s weights, which by default differ from the company's.
 */
export function followsParent(
  departmentId: string,
  name: string,
  parent: { id: string; name: string },
  over: Partial<ApiDepartmentWeightsState> = {},
  weights: Parameters<typeof wireStructure>[0] = {
    weights: { RESULTS: 5000, MANAGER: 3000, SELF: 2000 },
  },
): ApiDepartmentWeightsState {
  const wire = wireStructure(weights);
  return {
    departmentId,
    name,
    parentId: parent.id,
    archived: false,
    people: 5,
    state: "PARENT",
    follows: { departmentId: parent.id, name: parent.name },
    sameAsCompany: null,
    differs: true,
    sentence: `${name} has no weights of its own, so it follows ${parent.name}'s: if ${parent.name}'s weights change, so do ${name}'s. Give ${name} weights of its own to stop that.`,
    appraisals: wire.appraisals,
    appraisalsTotalBp: wire.appraisalsTotalBp,
    unavailable: [],
    problems: [],
    updatedAt: null,
    ...over,
  };
}

/** What the server says about a section a department is never asked. */
export const NOT_ASKED = (name: string, only: string, dept: string): string =>
  `${name} is only asked of ${only}, so it cannot have a weight in ${dept}. A weight exists only where a section is asked.`;

export function viewOf(
  departments: ApiDepartmentWeightsState[],
  over: Partial<ApiDepartmentWeights> = {},
): ApiDepartmentWeights {
  return {
    editable: true,
    company: companyOf(),
    departments,
    mover: {
      keepStartingDepartment: true,
      sentence:
        "A person who changes department during a period is scored with the weights of the department they were in when the period started. It is fixed for each period when the period starts.",
    },
    inheritance: {
      followParent: false,
      sentence:
        "A sub-department that has no weights of its own is scored on the company's weights, whether or not the department it belongs to has some. It is fixed for each period when the period starts.",
    },
    comparability: null,
    ...over,
  };
}

export { SECTION_IDS };
