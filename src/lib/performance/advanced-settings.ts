import type {
  AdvancedChange,
  ApiAdvancedKey,
  ApiAdvancedSettings,
} from "@/lib/api/advanced-settings";
import type { AppraisalKey, WorkedOutFrom } from "@/lib/api/performance";
import {
  bpFor,
  fromWire,
  workedFor,
  type Draft,
  type RowRef,
  type Structure,
} from "@/lib/performance/structure";

/**
 * A period's Advanced settings as the popup holds them: which setting each key is, what has been
 * typed over the period's resolved structure, and the whole value each changed key is sent as.
 *
 * ## What this file is, and is not
 *
 * The model of the popup, as `lib/performance/structure.ts` is the model of the company's editor, and it
 * reuses that file's rows, keys and draft so a weight is the same row in both. **It works out no score
 * and decides no rule.** Whether a set adds up, whether an appraisal has anything to score, what a
 * period may change: all of that is the server's, and is asked through the dry run and shown in its
 * own sentence. The one thing checked here is that a box holds a number.
 *
 * ## A key is a set, and a set is sent whole
 *
 * A change to one weight of a set sends the set (`valueOf`), built from the resolved structure with
 * what was typed laid over it, because the server replaces a set whole and refuses one that leaves a
 * section out. A key the draft does not touch is not sent at all, so it goes on following the company.
 *
 * ## Keys this code does not know
 *
 * `parseKey` answers null for one. It is still listed, by the server's name and with its source, and
 * has no control: a key this version cannot edit is never sent back a guess.
 */

export type AppraisalUnder = "MANAGER" | "SELF";

export type KeyKind =
  | { kind: "weightSubsections" }
  | { kind: "appraisalWeights" }
  | { kind: "resultsSplit" }
  | { kind: "appraisalWorked"; appraisal: AppraisalUnder }
  | { kind: "sections"; appraisal: AppraisalUnder }
  | { kind: "sectionWorked"; sectionId: string }
  | { kind: "subsections"; sectionId: string; appraisal: AppraisalUnder }
  | { kind: "subsectionWorked"; competencyId: string };

const isUnder = (text: string): text is AppraisalUnder =>
  text === "MANAGER" || text === "SELF";

/** Which setting a key names, or null for one this version does not know. */
export function parseKey(key: string): KeyKind | null {
  if (key === "weightSubsections") return { kind: "weightSubsections" };
  if (key === "appraisalWeights") return { kind: "appraisalWeights" };
  if (key === "resultsSplit") return { kind: "resultsSplit" };
  const appraisalWorked = /^appraisal\.([A-Z]+)\.workedOutFrom$/.exec(key);
  if (appraisalWorked?.[1] && isUnder(appraisalWorked[1]))
    return { kind: "appraisalWorked", appraisal: appraisalWorked[1] };
  const sections = /^sections\.([A-Z]+)$/.exec(key);
  if (sections?.[1] && isUnder(sections[1]))
    return { kind: "sections", appraisal: sections[1] };
  const sectionWorked = /^section\.([^.]+)\.workedOutFrom$/.exec(key);
  if (sectionWorked?.[1])
    return { kind: "sectionWorked", sectionId: sectionWorked[1] };
  const subsections = /^subsections\.([^.]+)\.([A-Z]+)$/.exec(key);
  if (subsections?.[1] && subsections[2] && isUnder(subsections[2]))
    return {
      kind: "subsections",
      sectionId: subsections[1],
      appraisal: subsections[2],
    };
  const subsectionWorked = /^subsection\.([^.]+)\.workedOutFrom$/.exec(key);
  if (subsectionWorked?.[1])
    return { kind: "subsectionWorked", competencyId: subsectionWorked[1] };
  return null;
}

/* -------------------------------------------------------------------------- */
/* The structure the popup draws                                               */
/* -------------------------------------------------------------------------- */

/**
 * The period's resolved structure as the editor's rows. The company-only fields a period does not send
 * (`origin`, `editedAt`, the conversion notes) are left out on purpose: the notes belong to the
 * company's own card, and a period has no first save to wait for.
 */
export function structureOf(read: ApiAdvancedSettings): Structure {
  return fromWire({
    model: read.structure.model ?? 2,
    origin: read.structure.origin ?? "edited",
    editedAt: read.structure.editedAt ?? null,
    editable: read.editable,
    useSubsections: read.structure.useSubsections,
    weightSubsections: read.structure.weightSubsections,
    appraisalsTotalBp: read.structure.appraisalsTotalBp,
    appraisals: read.structure.appraisals,
    conversion: null,
    problems: read.problems,
  });
}

/* -------------------------------------------------------------------------- */
/* The draft                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * What was typed or chosen over the resolved structure. A diff, never a copy. `draft` is the company
 * editor's own (typed weights by `rowKey`, worked out from for appraisals and subsections by
 * `workedKey`); the two things it has no place for are held beside it: the Weight subsections switch
 * (null is "not touched") and a section's own worked out from.
 */
export type AdvancedDraft = {
  draft: Draft;
  weightSubsections: boolean | null;
  sectionWorked: Record<string, WorkedOutFrom>;
};

export const EMPTY_ADVANCED_DRAFT: AdvancedDraft = {
  draft: { text: {}, worked: {} },
  weightSubsections: null,
  sectionWorked: {},
};

export function isAdvancedDirty(adv: AdvancedDraft): boolean {
  return (
    Object.keys(adv.draft.text).length > 0 ||
    Object.keys(adv.draft.worked).length > 0 ||
    adv.weightSubsections !== null ||
    Object.keys(adv.sectionWorked).length > 0
  );
}

/**
 * The structure with the Weight subsections switch as the draft has it. The rows a box exists for
 * follow the switch, so turning it on in the draft shows the boxes it makes meaningful.
 */
export function effectiveStructure(
  structure: Structure,
  adv: AdvancedDraft,
): Structure {
  return adv.weightSubsections === null
    ? structure
    : { ...structure, weightSubsections: adv.weightSubsections };
}

const touched = (adv: AdvancedDraft, prefix: string): boolean =>
  Object.keys(adv.draft.text).some((key) => key.startsWith(prefix));

/** The rows of a key's set, by `rowKey` prefix, so a key knows whether the draft has touched it. */
function prefixOf(kind: KeyKind): string | null {
  switch (kind.kind) {
    case "sections":
      return `section:${kind.appraisal}:`;
    case "subsections":
      return `subsection:${kind.appraisal}:${kind.sectionId}:`;
    default:
      return null;
  }
}

/**
 * Whether the draft has touched this key. A set is touched by any box in it; a choice by that choice.
 */
export function keyTouched(
  kind: KeyKind,
  adv: AdvancedDraft,
  structure: Structure,
): boolean {
  switch (kind.kind) {
    case "weightSubsections":
      return (
        adv.weightSubsections !== null &&
        adv.weightSubsections !== structure.weightSubsections
      );
    case "appraisalWeights":
      return touched(adv, "appraisal:");
    case "resultsSplit":
      return "objectives" in adv.draft.text || "tasks" in adv.draft.text;
    case "appraisalWorked":
      return `appraisal:${kind.appraisal}` in adv.draft.worked;
    case "sections":
      return touched(adv, prefixOf(kind) ?? "");
    case "sectionWorked":
      return kind.sectionId in adv.sectionWorked;
    case "subsections":
      return (
        touched(adv, prefixOf(kind) ?? "") ||
        `other:${kind.appraisal}:${kind.sectionId}` in adv.draft.text
      );
    case "subsectionWorked":
      return `subsection:${kind.competencyId}` in adv.draft.worked;
  }
}

/** The appraisal rows by name, as the editor lists them. */
const appraisalOf = (structure: Structure, appraisal: AppraisalKey) =>
  structure.appraisals.find((one) => one.appraisal === appraisal);

/** Where a subsection sits, for its worked out from: whichever appraisal lists it first. */
function subsectionRef(
  structure: Structure,
  competencyId: string,
): RowRef | null {
  for (const appraisal of structure.appraisals)
    for (const section of appraisal.sections)
      if (section.subsections.some((sub) => sub.id === competencyId))
        return {
          kind: "subsection",
          appraisal: appraisal.appraisal,
          id: competencyId,
          parent: section.id,
        };
  return null;
}

/**
 * The whole value of one key, from the resolved structure with what was typed laid over it, or null
 * where this structure has nothing to build it from (the key names a section that is not listed).
 * Integers in basis points only.
 */
export function valueOf(
  kind: KeyKind,
  structure: Structure,
  adv: AdvancedDraft,
): unknown {
  const { draft } = adv;
  switch (kind.kind) {
    case "weightSubsections":
      return adv.weightSubsections ?? structure.weightSubsections;
    case "appraisalWeights": {
      const weight = (appraisal: AppraisalKey) => {
        const row = appraisalOf(structure, appraisal);
        return row
          ? bpFor(draft, { kind: "appraisal", appraisal }, row.weightBp)
          : 0;
      };
      return {
        RESULTS: weight("RESULTS"),
        MANAGER: weight("MANAGER"),
        SELF: weight("SELF"),
      };
    }
    case "resultsSplit": {
      const split = appraisalOf(structure, "RESULTS")?.split ?? null;
      if (split === null) return null;
      return {
        objectivesBp: bpFor(draft, { kind: "objectives" }, split.objectivesBp),
        /* Tasks done is not offered while Projects is off, so it goes back as it was read. */
        tasksBp: split.tasksAvailable
          ? bpFor(draft, { kind: "tasks" }, split.tasksBp)
          : split.tasksBp,
      };
    }
    case "appraisalWorked": {
      const row = appraisalOf(structure, kind.appraisal);
      return row
        ? workedFor(
            draft,
            { kind: "appraisal", appraisal: kind.appraisal },
            row.workedOutFrom,
          )
        : null;
    }
    case "sections": {
      const row = appraisalOf(structure, kind.appraisal);
      if (!row) return null;
      return row.sections.map((section) => ({
        sectionId: section.id,
        weightBp: bpFor(
          draft,
          { kind: "section", appraisal: kind.appraisal, id: section.id },
          section.weightBp,
        ),
      }));
    }
    case "sectionWorked": {
      const chosen = adv.sectionWorked[kind.sectionId];
      if (chosen !== undefined) return chosen;
      for (const appraisal of structure.appraisals) {
        const section = appraisal.sections.find(
          (one) => one.id === kind.sectionId,
        );
        if (section) return section.workedOutFrom;
      }
      return null;
    }
    case "subsections": {
      const section = appraisalOf(structure, kind.appraisal)?.sections.find(
        (one) => one.id === kind.sectionId,
      );
      if (!section) return null;
      return {
        otherQuestionsBp: bpFor(
          draft,
          { kind: "other", appraisal: kind.appraisal, id: section.id },
          section.otherBp,
        ),
        subsections: section.subsections.map((sub) => ({
          competencyId: sub.id,
          weightBp: bpFor(
            draft,
            {
              kind: "subsection",
              appraisal: kind.appraisal,
              id: sub.id,
              parent: section.id,
            },
            sub.weightBp,
          ),
        })),
      };
    }
    case "subsectionWorked": {
      const ref = subsectionRef(structure, kind.competencyId);
      if (ref === null || ref.kind !== "subsection") return null;
      const sub = appraisalOf(structure, ref.appraisal)
        ?.sections.find((one) => one.id === ref.parent)
        ?.subsections.find((one) => one.id === ref.id);
      return sub ? workedFor(draft, ref, sub.workedOutFrom) : null;
    }
  }
}

/**
 * The changes a save sends: the whole value of every key the draft touched, and only those. A key the
 * server does not list is never sent (it would be refused as a key this code does not know), and a
 * value this structure cannot build is left out rather than guessed.
 */
export function changesFrom(
  keys: readonly ApiAdvancedKey[],
  structure: Structure,
  adv: AdvancedDraft,
): AdvancedChange[] {
  const effective = effectiveStructure(structure, adv);
  const changes: AdvancedChange[] = [];
  for (const one of keys) {
    const kind = parseKey(one.key);
    if (kind === null || !keyTouched(kind, adv, structure)) continue;
    const value = valueOf(kind, effective, adv);
    if (value === null) continue;
    changes.push({ key: one.key, value });
  }
  return changes;
}

/**
 * Drops what the draft holds for one key, as a reset does: the key is going back to the company's
 * value, so what was typed over it is not wanted any more.
 */
export function withoutKey(adv: AdvancedDraft, kind: KeyKind): AdvancedDraft {
  const text = { ...adv.draft.text };
  const worked = { ...adv.draft.worked };
  const sectionWorked = { ...adv.sectionWorked };
  let weightSubsections = adv.weightSubsections;
  const dropText = (prefix: string) => {
    for (const key of Object.keys(text))
      if (key.startsWith(prefix)) delete text[key];
  };
  switch (kind.kind) {
    case "weightSubsections":
      weightSubsections = null;
      break;
    case "appraisalWeights":
      dropText("appraisal:");
      break;
    case "resultsSplit":
      delete text["objectives"];
      delete text["tasks"];
      break;
    case "appraisalWorked":
      delete worked[`appraisal:${kind.appraisal}`];
      break;
    case "sections":
      dropText(prefixOf(kind) ?? "");
      break;
    case "sectionWorked":
      delete sectionWorked[kind.sectionId];
      break;
    case "subsections":
      dropText(prefixOf(kind) ?? "");
      delete text[`other:${kind.appraisal}:${kind.sectionId}`];
      break;
    case "subsectionWorked":
      delete worked[`subsection:${kind.competencyId}`];
      break;
  }
  return { draft: { text, worked }, weightSubsections, sectionWorked };
}

/** A stable string for the whole set of changes: the key a check is matched against. */
export function changesKey(changes: readonly AdvancedChange[]): string {
  return JSON.stringify(changes);
}

/* -------------------------------------------------------------------------- */
/* The rows a key holds                                                        */
/* -------------------------------------------------------------------------- */

/** One weight box of a key's set: what it is called, what it is saved at, and what is shown beside it. */
export type RowSpec = {
  ref: RowRef;
  name: string;
  /** What the period holds now. A box shows this until something is typed over it. */
  bp: number;
  /** Where the box sits, for its accessible name ("weight under Manager appraisal"). Null for a top row. */
  under: string | null;
  managersOnly?: boolean;
};

/**
 * The weight boxes a key holds, in the order the set is listed. The same rows the company's editor draws
 * for the same set, so a weight is the same row in both. Empty for a key that has no weights (a choice,
 * a switch), and for a subsection set while subsections are not weighted: the server ignores those
 * weights then, and a box would claim something that is not so.
 */
export function weightRowsOf(kind: KeyKind, structure: Structure): RowSpec[] {
  switch (kind.kind) {
    case "appraisalWeights":
      return structure.appraisals.map((one) => ({
        ref: { kind: "appraisal", appraisal: one.appraisal },
        name: one.label,
        bp: one.weightBp,
        under: null,
      }));
    case "resultsSplit": {
      const split = appraisalOf(structure, "RESULTS")?.split ?? null;
      if (split === null) return [];
      return [
        {
          ref: { kind: "objectives" },
          name: "Objectives",
          bp: split.objectivesBp,
          under: "Results",
        },
        ...(split.tasksAvailable
          ? [
              {
                ref: { kind: "tasks" } as RowRef,
                name: "Tasks done",
                bp: split.tasksBp,
                under: "Results",
              },
            ]
          : []),
      ];
    }
    case "sections": {
      const row = appraisalOf(structure, kind.appraisal);
      if (!row) return [];
      return row.sections.map((section) => ({
        ref: {
          kind: "section",
          appraisal: kind.appraisal,
          id: section.id,
        } as RowRef,
        name: section.name,
        bp: section.weightBp,
        under: row.label,
        managersOnly: section.managersOnly,
      }));
    }
    case "subsections": {
      if (!(structure.useSubsections && structure.weightSubsections)) return [];
      const row = appraisalOf(structure, kind.appraisal);
      const section = row?.sections.find((one) => one.id === kind.sectionId);
      /* A section with no subsections has all its scored questions as its figure, whatever the other
         questions' weight says, so there is nothing to weigh inside it. */
      if (!row || !section || section.subsections.length === 0) return [];
      return [
        ...section.subsections
          .filter((sub) => sub.kind !== "TEXT")
          .map((sub) => ({
            ref: {
              kind: "subsection",
              appraisal: kind.appraisal,
              id: sub.id,
              parent: section.id,
            } as RowRef,
            name: sub.name,
            bp: sub.weightBp,
            under: row.label,
          })),
        {
          ref: {
            kind: "other",
            appraisal: kind.appraisal,
            id: section.id,
          } as RowRef,
          name: `Other questions in ${section.name}`,
          bp: section.otherBp,
          under: row.label,
        },
      ];
    }
    default:
      return [];
  }
}

/**
 * Whether a section's own worked out from is offered as a choice. **One switch-point.** Today the server
 * refuses a section worked out from an overall rating of its own ("A section is worked out from its
 * subsections"), so a choice here would be a control whose only outcome is a refusal, and the row reads as
 * text. When a section may be worked out from its own overall rating (phase 4c), turn this on: the rest
 * (the draft, the select, the key) is built and tested.
 */
export const SECTION_OWN_RATING_OFFERED = false;

/** A section's name, wherever it is listed. */
export function sectionNameOf(
  structure: Structure,
  sectionId: string,
): string | null {
  for (const appraisal of structure.appraisals) {
    const section = appraisal.sections.find((one) => one.id === sectionId);
    if (section) return section.name;
  }
  return null;
}

/** A subsection's name and what it is worked out from, wherever it is listed. */
export function subsectionOf(
  structure: Structure,
  competencyId: string,
): { name: string; kind: string; workedOutFrom: WorkedOutFrom } | null {
  for (const appraisal of structure.appraisals)
    for (const section of appraisal.sections) {
      const sub = section.subsections.find((one) => one.id === competencyId);
      if (sub)
        return {
          name: sub.name,
          kind: sub.kind,
          workedOutFrom: sub.workedOutFrom,
        };
    }
  return null;
}

/** A section's own worked out from, wherever it is listed. */
export function sectionWorkedOf(
  structure: Structure,
  sectionId: string,
): WorkedOutFrom | null {
  for (const appraisal of structure.appraisals) {
    const section = appraisal.sections.find((one) => one.id === sectionId);
    if (section) return section.workedOutFrom;
  }
  return null;
}

/**
 * The keys that sit inside a section, apart from the three top-level weights and the choices of each
 * appraisal: a section's own worked out from, its subsections' weights and their worked out from. They
 * can be many, so the popup keeps them in one closed group.
 */
export function isInsideSection(kind: KeyKind | null): boolean {
  return (
    kind !== null &&
    (kind.kind === "sectionWorked" ||
      kind.kind === "subsections" ||
      kind.kind === "subsectionWorked")
  );
}
