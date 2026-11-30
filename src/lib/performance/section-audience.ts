import type { ReviewAudience, SubsectionAudience } from "@/lib/api/performance";
import { namesInWords } from "@/lib/performance/scored-groups";

/**
 * Who a section or subsection is asked of, and what a screen may offer for it.
 *
 * A decision about a value, kept apart from the component that draws it so it can be read, and tested,
 * without mounting anything. It works out no rule of the product: **the API holds the rules and writes the
 * sentences**. A child that is wider than its section, a section narrowed while a child is wider, a peer, an
 * empty list: each is refused there, in a sentence this side shows as it comes. All that is decided here is
 * which choices are drawn *enabled*, so a person is not offered a button whose one outcome is that refusal,
 * and the missing ones stay visible and greyed with the reason beside them.
 *
 * Three words everywhere, **Employee, Manager, Both**, because the word is one idea and a screen that said
 * "Person" in one place and "Employee" in another would be two (the question form's Who answers already says
 * "The employee", and the owner chose that word for all of them). The values underneath are unchanged
 * (`"person"`, `SELF`): only what a reader sees is. `whoIsAsked` in `who-is-asked.ts` phrases a question's
 * audience for a list; this is the picker's choice for a section, which is never anybody else.
 */

export type AudienceChoice = "person" | "manager" | "both";

export const AUDIENCE_CHOICES: readonly {
  value: AudienceChoice;
  label: string;
}[] = [
  { value: "person", label: "Employee" },
  { value: "manager", label: "Manager" },
  { value: "both", label: "Both" },
];

/**
 * What the control shows for what the API holds. **`null` is "the server did not say"** and never "both":
 * a server one deploy behind sends no audience at all, and a control over a value that server does not
 * have would look saved and change nothing. A list the API would never send (a colleague among them, or
 * nobody) is read for the two audiences it can mean and nothing else.
 */
export function audienceChoiceOf(
  askedOf: readonly ReviewAudience[] | null | undefined,
): AudienceChoice | null {
  if (!askedOf) return null;
  const person = askedOf.includes("SELF");
  const manager = askedOf.includes("MANAGER");
  if (person && manager) return "both";
  if (manager) return "manager";
  if (person) return "person";
  return null;
}

/** The body a write takes for a choice. The employee comes before their manager, the order the API stores. */
export function audienceOf(choice: AudienceChoice): SubsectionAudience[] {
  switch (choice) {
    case "person":
      return ["SELF"];
    case "manager":
      return ["MANAGER"];
    case "both":
      return ["SELF", "MANAGER"];
  }
}

/**
 * The choices a child may be set to under its parent. A child can narrow its parent and never widen it, so
 * under a parent asked of the employee only, only "Employee" is open; a parent asked of both (or one the
 * server did not say anything about) leaves all three open.
 */
export function allowedUnder(
  parent: AudienceChoice | null,
): readonly AudienceChoice[] {
  if (parent === "person") return ["person"];
  if (parent === "manager") return ["manager"];
  return ["person", "manager", "both"];
}

/** The reason beside a greyed choice, or null when nothing is greyed. Said before any request is made. */
export function limitedBy(
  parentName: string,
  parent: AudienceChoice | null,
): string | null {
  if (parent === "person")
    return `${parentName} is asked of the employee only.`;
  if (parent === "manager")
    return `${parentName} is asked of the manager only.`;
  return null;
}

/** How a choice reads in a sentence. */
export function audienceWords(choice: AudienceChoice): string {
  switch (choice) {
    case "person":
      return "the employee";
    case "manager":
      return "the manager";
    case "both":
      return "the employee and the manager";
  }
}

/** The one-line meaning of the Managers only switch, written once so every screen says the same thing. */
export const MANAGERS_ONLY_MEANING =
  "Only people who lead others are asked, and only they see it. It is separate from who is asked.";

/* ------------------------------------------------------------------ departments */

/**
 * Which departments a section, subsection or question is asked of.
 *
 * The same kind of decision as the audience above and the same limit on what this side works out:
 * **the API holds the rules and writes the sentences**, among them that a child may narrow its
 * parent's departments and never widen them. What is decided here is which departments a picker
 * offers, and how a list of ids reads in a sentence.
 *
 * Three states, never collapsed. **Absent** (`null` here) is a server one deploy behind, and a screen
 * then offers no control and says nothing, because it would be changing something that server does not
 * have. **Empty** is every department, said as such. A list is those departments, named from the
 * company's own list, and an id that list does not hold is "a department that is not listed" and is
 * never dropped and never shown as an empty name.
 */
export type DepartmentChoice = { id: string; name: string };

export const ALL_DEPARTMENTS = "All departments";

/** `null` is "the server did not say", and never "every department". */
export function departmentScopeOf(
  ids: readonly string[] | null | undefined,
): readonly string[] | null {
  return Array.isArray(ids) ? (ids as readonly string[]) : null;
}

/** Whether two lists name the same departments, in any order, so an unchanged choice is not a write. */
export function sameDepartments(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return set.size === new Set(b).size && b.every((id) => set.has(id));
}

/**
 * Names for a list of ids, in the order given. An id the company's list does not hold is counted, not
 * dropped: one such reads "a department that is not listed", several "3 departments that are not
 * listed". `null` when the company's list is not in, because naming from nothing would call every
 * department unlisted.
 */
export function departmentNames(
  ids: readonly string[],
  known: readonly DepartmentChoice[] | null,
): string[] | null {
  if (known === null) return null;
  const byId = new Map(
    known.map((department) => [department.id, department.name]),
  );
  const names: string[] = [];
  let unlisted = 0;
  for (const id of ids) {
    const name = byId.get(id)?.trim();
    if (name) names.push(name);
    else unlisted += 1;
  }
  if (unlisted === 1) names.push("a department that is not listed");
  else if (unlisted > 1)
    names.push(`${String(unlisted)} departments that are not listed`);
  return names;
}

/**
 * How a scope reads on a control: "All departments", or the departments' names. With the company's list
 * not in yet a list is still a true count ("2 departments"), and an absent scope is nothing at all.
 */
export function departmentScopeLabel(
  ids: readonly string[] | null | undefined,
  known: readonly DepartmentChoice[] | null,
): string | null {
  const scope = departmentScopeOf(ids);
  if (scope === null) return null;
  if (scope.length === 0) return ALL_DEPARTMENTS;
  const names = departmentNames(scope, known);
  if (names === null)
    return `${String(scope.length)} ${scope.length === 1 ? "department" : "departments"}`;
  return namesInWords(names);
}

/** "Asked of Sales and Support", for a heading or a list, or null where it is asked of every department or the server did not say. */
export function askedOfDepartmentsWords(
  ids: readonly string[] | null | undefined,
  known: readonly DepartmentChoice[] | null,
): string | null {
  const scope = departmentScopeOf(ids);
  if (scope === null || scope.length === 0) return null;
  const label = departmentScopeLabel(scope, known);
  return label === null ? null : `Asked of ${label}`;
}

/**
 * The departments a child may be given under its parent: all of them where the parent is asked of
 * every department or did not say, and only the parent's own where it is narrowed. A child can narrow
 * and never widen, so the others are not drawn at all, and the reason is `limitedByDepartments`.
 */
export function offeredDepartments(
  all: readonly DepartmentChoice[],
  parentIds: readonly string[] | null | undefined,
): readonly DepartmentChoice[] {
  const parent = departmentScopeOf(parentIds);
  if (parent === null || parent.length === 0) return all;
  return all.filter((department) => parent.includes(department.id));
}

/** The reason beside a child's narrower list, or null where its parent leaves every department open. */
export function limitedByDepartments(
  parentName: string,
  parentIds: readonly string[] | null | undefined,
  known: readonly DepartmentChoice[] | null,
): string | null {
  const parent = departmentScopeOf(parentIds);
  if (parent === null || parent.length === 0) return null;
  const names = departmentNames(parent, known);
  const words = names === null ? null : namesInWords(names);
  return words === null
    ? `${parentName} is asked of some departments only.`
    : `${parentName} is asked of ${words} only.`;
}

/* ------------------------------------------------------------------ in sentences */

/**
 * What a section or subsection says about who answers it, as sentences for the How it works page.
 *
 * Built only from what the server sent, and nothing is said where it sent nothing: an audience it did
 * not send, a Managers only flag it did not send, a department list it did not send. A section asked of
 * every department says nothing about departments, which is the ordinary case. The words are the ones the
 * pickers use (the employee, the manager), and `MANAGERS_ONLY_MEANING` is not repeated here because the
 * page says it once.
 */
export function whoAnswersSentence(
  askedOf: readonly ReviewAudience[] | null | undefined,
): string | null {
  const choice = audienceChoiceOf(askedOf);
  if (choice === null) return null;
  if (choice === "both") return "The employee and the manager answer it.";
  return `Only ${audienceWords(choice)} answers it.`;
}

export function sectionSentences(
  item: {
    askedOf?: readonly ReviewAudience[] | undefined;
    managersOnly?: boolean | undefined;
    departmentIds?: readonly string[] | undefined;
  },
  known: readonly DepartmentChoice[] | null,
): string[] {
  const out: string[] = [];
  const who = whoAnswersSentence(item.askedOf);
  if (who) out.push(who);
  if (item.managersOnly === true)
    out.push("Only people who lead others are asked it.");
  const where = askedOfDepartmentsWords(item.departmentIds, known);
  if (where) out.push(`${where} only.`);
  return out;
}
