import type {
  ApiDepartmentBody,
  ApiDepartmentCompany,
  ApiDepartmentWeightsState,
} from "@/lib/api/department-weights";
import type { ApiStructureBody } from "@/lib/api/performance";
import { fromWire, type Structure } from "@/lib/performance/structure";

/**
 * Weights per department, as the screens hold them and the words they use.
 *
 * ## What this file is, and is not
 *
 * The model of the Departments tab: how the list is ordered, how a department's weights become the
 * editor's structure, which rows are greyed, and the whole set that is sent. **It works out no score
 * and decides no rule.** Whether a set is valid, whether a department follows the company, whether two
 * departments are comparable, and why a section cannot carry weight in one: every one of those is the
 * server's, and its sentence is drawn as it came. The only words written here are the names of the
 * controls and what pressing one does.
 *
 * ## Five states that are not each other
 *
 * - **Follows the company** (`COMPANY`): no set of its own. What it is scored on is the company's.
 * - **Follows a department** (`PARENT`): no set of its own, and the company has switched on
 *   "sub-departments follow the department above them", so it is scored on that department's weights.
 *   The server says which department; nothing here walks the tree.
 * - **Own weights** (`OWN`), the same as the company's today: an explicit choice to stop following.
 * - **Own weights that differ** (`OWN` and `differs`): the one the comparability sentence is about.
 * - **Archived** with a set: listed because it still holds one, and read only.
 *
 * A server that sends none of this is not a company whose departments all follow it, so the tab draws
 * "this server does not offer it yet" and no list.
 */

/* -------------------------------------------------------------------------- */
/* Words                                                                      */
/* -------------------------------------------------------------------------- */

/** The state of a department, in two words the owner chose. */
export const STATE_FOLLOWS = "Follows the company";
export const STATE_OWN = "Own weights";
/** Said **only** where the server says the set differs from the company's. */
export const STATE_DIFFERS = "Differs from the company";
export const STATE_ARCHIVED = "Archived";

/** The one line above the list: what the tab is, never how a score is worked out. */
export const DEPARTMENTS_INTRO =
  "A department is scored on weights of its own if it has them. Without them it follows the company, " +
  "or, with the setting above switched on, the department above it. " +
  "Who is asked, and what each section is worked out from, stay the company's.";

/** The back button of a department's page. */
export const BACK_LABEL = "All departments";

export const OPEN_LABEL = "Open";

/** Starting a department's own set from what it is scored on today. */
export const giveOwnLabel = (name: string): string =>
  `Give ${name} its own weights`;

export const RESET_LABEL = "Use the company's weights";

/** Why a department that follows another's weights cannot have them typed over, said once above them. */
export const followsParentReason = (name: string, parent: string): string =>
  `These are ${parent}'s weights, which ${name} follows. Give ${name} its own weights to change them for ${name} only.`;

/** Backing out of starting a set, said for what the department follows. */
export const keepFollowingLabel = (state: ApiDepartmentWeightsState): string =>
  state.state === "PARENT" && state.follows !== null
    ? `Keep following ${state.follows.name}`
    : "Keep following the company";

/** Behind the reset: what pressing it does, and that it takes nothing from a period that has started. */
export const resetTitle = (name: string): string =>
  `Use the company's weights for ${name}?`;

export const RESET_BODY =
  "It goes back to following the company, and its own set is removed. " +
  "A period that has already started keeps the weights it started with.";

export const RESET_CONFIRM = "Use the company's weights";

export const resetDoneTitle = (name: string): string =>
  `${name} follows the company again`;

export const savedTitle = (name: string): string => `Weights saved for ${name}`;

/** Why a following department's weights cannot be typed over, said once above them. */
export const followsReason = (name: string): string =>
  `These are the company's weights, which ${name} follows. Give ${name} its own weights to change them for ${name} only.`;

/** Why an archived department's weights cannot be changed. */
export const archivedReason = (name: string): string =>
  `${name} is archived, so its weights cannot be changed. You can still go back to the company's weights.`;

/** What a greyed row says in the weight column while its weight is being edited. */
export const NOT_ASKED_HERE = "Not asked here";

/** The people count, said as a fact and never as a ranking. */
export function peopleLabel(people: number): string {
  if (people === 0) return "Nobody in it";
  return people === 1 ? "1 person" : `${String(people)} people`;
}

/** The mover switch's name. The owner's decision is that it is on for every company. */
export const MOVER_LABEL =
  "Keep people on the weights of the department they started the period in";

/** Behind the icon beside the switch: what on and off each decide, and what neither touches. */
export const MOVER_NOTE =
  "On, a person who changes department during a period is scored with the weights of the department " +
  "they were in when the period started. Off, with the weights of the department they are in now. " +
  "It is fixed for each period when the period starts, and it decides nothing for a company whose " +
  "departments all follow its weights.";

export const MOVER_OFF_TITLE =
  "Score people on the department they are in now?";

export const MOVER_OFF_BODY =
  "From the next period you start, a person who changes department is scored with the weights of " +
  "the department they are in then, not the one they started in. A period that has already started " +
  "keeps the rule it started with.";

export const MOVER_OFF_CONFIRM = "Switch it off";

export function moverSavedTitle(next: boolean): string {
  return next
    ? "People keep their starting department's weights"
    : "People are scored on their current department";
}

export const MOVER_SAVED_DETAIL = "Applies to the next period you start.";

/** The sub-department switch's name. It is off for every company until it chooses. */
export const FOLLOW_LABEL =
  "Sub-departments follow the weights of the department above them";

/** Behind the icon beside the switch: what on and off each decide, and what neither touches. */
export const FOLLOW_NOTE =
  "On, a sub-department that has no weights of its own is scored on the weights of the nearest " +
  "department above it that has some, and on the company's if none does. Off, it is scored on the " +
  "company's. A sub-department with weights of its own keeps them either way. It is fixed for each " +
  "period when the period starts, and it decides nothing for a company with no department weights.";

export const FOLLOW_ON_TITLE =
  "Let sub-departments follow the department above?";

export const FOLLOW_ON_BODY =
  "From the next period you start, a sub-department with no weights of its own is scored on the " +
  "weights of the department above it, where that department has some, instead of the company's. " +
  "Scores in the two can then differ. A period that has already started keeps the rule it started with.";

export const FOLLOW_ON_CONFIRM = "Switch it on";

export function followSavedTitle(next: boolean): string {
  return next
    ? "Sub-departments follow the department above"
    : "Sub-departments follow the company";
}

export const FOLLOW_SAVED_DETAIL = "Applies to the next period you start.";

/* -------------------------------------------------------------------------- */
/* The list                                                                   */
/* -------------------------------------------------------------------------- */

export type DepartmentListRow = {
  state: ApiDepartmentWeightsState;
  /** 0 for a department at the top, 1 under its parent, and so on. */
  depth: number;
};

/**
 * The departments in the order they are shown: each parent, then the departments under it, in the
 * order the server sent them. A department whose parent is not in the list (archived and holding no
 * set, so not sent) is shown at the top rather than lost. Nothing is inherited by being nested: the
 * indent is where the department sits, and the server's sentence says what it follows.
 */
export function departmentRows(
  departments: readonly ApiDepartmentWeightsState[],
): DepartmentListRow[] {
  const ids = new Set(departments.map((one) => one.departmentId));
  const children = new Map<string, ApiDepartmentWeightsState[]>();
  const roots: ApiDepartmentWeightsState[] = [];
  for (const department of departments) {
    if (department.parentId !== null && ids.has(department.parentId)) {
      const under = children.get(department.parentId) ?? [];
      under.push(department);
      children.set(department.parentId, under);
    } else roots.push(department);
  }
  const rows: DepartmentListRow[] = [];
  const seen = new Set<string>();
  const visit = (department: ApiDepartmentWeightsState, depth: number) => {
    /* A department listed under itself, through a loop in the data, is drawn once. */
    if (seen.has(department.departmentId)) return;
    seen.add(department.departmentId);
    rows.push({ state: department, depth });
    for (const child of children.get(department.departmentId) ?? [])
      visit(child, depth + 1);
  };
  for (const root of roots) visit(root, 0);
  /* Anything a loop in the data left out is still listed. */
  for (const department of departments) visit(department, 0);
  return rows;
}

/** The words that say where a department stands, in order. Plain text, never a ranking. */
export function stateWords(state: ApiDepartmentWeightsState): string[] {
  if (state.state === "COMPANY") return [STATE_FOLLOWS];
  if (state.state === "PARENT")
    return [
      state.follows !== null ? `Follows ${state.follows.name}` : STATE_FOLLOWS,
      ...(state.differs ? [STATE_DIFFERS] : []),
    ];
  return [STATE_OWN, ...(state.differs ? [STATE_DIFFERS] : [])];
}

/* -------------------------------------------------------------------------- */
/* What a department is scored on                                             */
/* -------------------------------------------------------------------------- */

/** A key per row the server says a department is never asked. Sections and subsections cannot clash. */
export const sectionKey = (id: string): string => `section:${id}`;
export const subsectionKey = (id: string): string => `subsection:${id}`;

/** The greyed rows by key, each with the server's sentence. */
export function unavailableMap(
  unavailable: ApiDepartmentWeightsState["unavailable"],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const one of unavailable) {
    if (one.competencyId !== null)
      map.set(subsectionKey(one.competencyId), one.sentence);
    else if (one.sectionId !== null)
      map.set(sectionKey(one.sectionId), one.sentence);
  }
  return map;
}

/**
 * What the department is scored on, as the editor holds it: its own set, or the company's while it
 * follows the company.
 *
 * `editing` is **starting a set**: a section or subsection the department is never asked is then given
 * no weight, because it cannot carry one there and the editor is about to send a whole set. Read only,
 * the weights are exactly what the server sent, the company's included, and the unavailable rows are
 * greyed beside them. `useSubsections` and `weightSubsections` are the company's switches: a
 * department sets neither, and the server does not send them with a department.
 */
export function departmentStructure(args: {
  state: ApiDepartmentWeightsState;
  company: ApiDepartmentCompany;
  useSubsections: boolean;
  weightSubsections: boolean;
  editing: boolean;
}): Structure {
  const { state, company, editing } = args;
  const structure = fromWire({
    model: 2,
    origin: "edited",
    editedAt: null,
    editable: false,
    useSubsections: args.useSubsections,
    weightSubsections: args.weightSubsections,
    appraisals: state.appraisals ?? company.appraisals,
    /* The server's own sum, carried and not read: the editor adds up what is typed. */
    appraisalsTotalBp:
      state.appraisals === null
        ? company.appraisalsTotalBp
        : (state.appraisalsTotalBp ?? 0),
    conversion: null,
    problems: state.problems,
  });
  if (!editing) return structure;
  const never = unavailableMap(state.unavailable);
  if (never.size === 0) return structure;
  return {
    ...structure,
    appraisals: structure.appraisals.map((appraisal) => ({
      ...appraisal,
      sections: appraisal.sections.map((section) => {
        if (never.has(sectionKey(section.id)))
          return {
            ...section,
            weightBp: 0,
            otherBp: 0,
            subsections: section.subsections.map((sub) => ({
              ...sub,
              weightBp: 0,
            })),
          };
        return {
          ...section,
          subsections: section.subsections.map((sub) =>
            never.has(subsectionKey(sub.id)) ? { ...sub, weightBp: 0 } : sub,
          ),
        };
      }),
    })),
  };
}

/**
 * The whole set that is checked and saved: the editor's own body without what a department does not
 * set (what a section or subsection is worked out from, and whether subsections are weighted), and
 * without every section and subsection the department is never asked. The server treats a missing one
 * as having no weight, and refuses a weight on one that is not asked, so leaving them out is the one
 * thing that cannot be refused.
 *
 * Integers in basis points, copied as they were built: nothing here adds, rounds or balances them.
 */
export function departmentBody(
  body: ApiStructureBody,
  unavailable: ReadonlyMap<string, string>,
): ApiDepartmentBody {
  return {
    appraisals: {
      RESULTS: { ...body.appraisals.RESULTS },
      MANAGER: { weightBp: body.appraisals.MANAGER.weightBp },
      SELF: { weightBp: body.appraisals.SELF.weightBp },
    },
    sections: body.sections
      .filter((section) => !unavailable.has(sectionKey(section.sectionId)))
      .map((section) => ({
        sectionId: section.sectionId,
        weights: section.weights,
        subsections: section.subsections
          .filter((sub) => !unavailable.has(subsectionKey(sub.competencyId)))
          .map((sub) => ({
            competencyId: sub.competencyId,
            weights: sub.weights,
          })),
      })),
  };
}
