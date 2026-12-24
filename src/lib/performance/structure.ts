import type {
  AnswerKind,
  ApiConversionNote,
  ApiScoringStructure,
  ApiStructureBody,
  ApiStructureCheck,
  ApiStructureProblem,
  AppraisalKey,
  SubsectionAudience,
  WorkedOutFrom,
} from "@/lib/api/performance";
import { appraisalWords } from "@/lib/performance/stage-words";
import {
  bpToText,
  toBp,
  typedSum,
  weightTextProblem,
} from "@/lib/performance/weight-text";

export type { WorkedOutFrom } from "@/lib/api/performance";

/**
 * The company's scoring structure as the editor holds it: three appraisals, each with the sections
 * asked under it, each section with its subsections, and a weight at every level.
 *
 * ## What this file is, and is not
 *
 * It is the editor's **model**: what a row is, how it is keyed, what typing over it does, the whole
 * set that is sent, and which row a server sentence is about. **It works out no score and decides no
 * rule.** Whether the weights add up, whether an appraisal has anything to work out from, which
 * section counts where: all of that is the server's, asked through the dry run and shown in its own
 * sentence. The one thing checked here is that a box holds a number, because a box that does not
 * cannot be sent at all.
 *
 * ## A weight under an appraisal, never on a section alone
 *
 * A section asked of both the person and their manager is listed under Manager appraisal **and**
 * under Self appraisal, with a weight under each. So a weight row is keyed by what it is *and where
 * it sits* (`rowKey`). What is **not** per appraisal is a subsection's *worked out from*: it is one
 * value for the subsection, shown under both, so changing it under one changes it under the other
 * (`workedKey`).
 */

export type SubsectionRow = {
  id: string;
  name: string;
  /** A `TEXT` subsection is read by people and never scored: it has no weight and no choice to make. */
  kind: AnswerKind;
  workedOutFrom: WorkedOutFrom;
  /** Its weight inside its section under the appraisal it is listed under. */
  weightBp: number;
};

export type SectionRow = {
  id: string;
  name: string;
  managersOnly: boolean;
  askedOf: SubsectionAudience[];
  /** Its weight under the appraisal it is listed under. */
  weightBp: number;
  /**
   * The weight of the scored questions that sit in no subsection, inside this section under the
   * appraisal it is listed under. Read by the server only while subsections are weighted; with that
   * off it is ignored and kept, and the editor shows no figure for it.
   */
  otherBp: number;
  /** A section's own *worked out from*: what it is saved on, and what the editor changes. */
  workedOutFrom: WorkedOutFrom;
  /**
   * What it may be worked out from (4c). Empty when the server sent none, and then **no picker is
   * drawn**: absent is not "its questions", it is a server that cannot take the choice.
   */
  options: WorkedOutFrom[];
  subsections: SubsectionRow[];
};

/** Results has one weight, split inside it between Objectives and Tasks done. */
export type ResultsSplit = {
  objectivesBp: number;
  tasksBp: number;
  /** False while Projects is off: Tasks done drops out and is not offered. */
  tasksAvailable: boolean;
};

export type AppraisalRow = {
  appraisal: AppraisalKey;
  /** The server's name: "Results", "Manager appraisal", "Self appraisal". */
  label: string;
  weightBp: number;
  workedOutFrom: WorkedOutFrom;
  /** What it may be worked out from. One option means there is no choice to offer. */
  options: WorkedOutFrom[];
  sections: SectionRow[];
  /** Results only. */
  split: ResultsSplit | null;
};

/** What a server sentence is about: the rows it concerns, or none (a total, or something wider). */
export type Said = {
  sentence: string;
  refs: RowRef[];
};

export type StructureProblem = Said & { severity: "BLOCKER" | "WARNING" };

export type StructureCheck = { ok: boolean; problems: StructureProblem[] };

export type Structure = {
  appraisals: AppraisalRow[];
  /** `useSubsections` and `weightSubsections` as the server holds them. */
  useSubsections: boolean;
  weightSubsections: boolean;
  /** The reader holds the permission to change it (the server's say). */
  editable: boolean;
  origin: "converted" | "default" | "edited";
  /** The conversion notes, until the first save. */
  notes: Said[];
  /** What the server found in what is saved, warnings included. */
  problems: StructureProblem[];
};

/* -------------------------------------------------------------------------- */
/* Rows are named by what they are and where they sit                          */
/* -------------------------------------------------------------------------- */

export type RowRef =
  | { kind: "appraisal"; appraisal: AppraisalKey }
  | { kind: "section"; appraisal: AppraisalKey; id: string }
  | { kind: "subsection"; appraisal: AppraisalKey; id: string; parent: string }
  /** The scored questions of a section that sit in no subsection, with a weight beside the subsections. */
  | { kind: "other"; appraisal: AppraisalKey; id: string }
  | { kind: "objectives" }
  | { kind: "tasks" };

/** One string per weight row: stable, and the same on every render. */
export function rowKey(ref: RowRef): string {
  switch (ref.kind) {
    case "appraisal":
      return `appraisal:${ref.appraisal}`;
    case "section":
      return `section:${ref.appraisal}:${ref.id}`;
    case "subsection":
      return `subsection:${ref.appraisal}:${ref.parent}:${ref.id}`;
    case "other":
      return `other:${ref.appraisal}:${ref.id}`;
    case "objectives":
      return "objectives";
    case "tasks":
      return "tasks";
  }
}

/**
 * One string per *worked out from* choice. A subsection has one, whichever appraisal it is listed
 * under; an appraisal has its own. Null for a row with no such choice to make.
 */
export function workedKey(ref: RowRef): string | null {
  if (ref.kind === "appraisal") return `appraisal:${ref.appraisal}`;
  /* A section has one too, whichever appraisal it is listed under: it is one value for the section,
     so changing it under Manager appraisal changes it under Self appraisal. */
  if (ref.kind === "section") return `section:${ref.id}`;
  if (ref.kind === "subsection") return `subsection:${ref.id}`;
  return null;
}

/* -------------------------------------------------------------------------- */
/* From the wire                                                               */
/* -------------------------------------------------------------------------- */

type Scope = {
  appraisal?: AppraisalKey;
  sectionId?: string;
  competencyId?: string;
};

/**
 * The rows a server sentence is about. A sentence that names a subsection or a section **and the
 * appraisal** is about that one row; one that names none, or names a section or subsection without
 * saying under which appraisal, is shown beside Save rather than guessed onto a row.
 */
export function refsOf(
  appraisals: readonly AppraisalRow[],
  scope: Scope,
): RowRef[] {
  const { appraisal, sectionId, competencyId } = scope;
  if (competencyId !== undefined) {
    if (appraisal === undefined) return [];
    const under = appraisals.find((one) => one.appraisal === appraisal);
    const parent = under?.sections.find((section) =>
      section.subsections.some((sub) => sub.id === competencyId),
    );
    return parent
      ? [{ kind: "subsection", appraisal, id: competencyId, parent: parent.id }]
      : [];
  }
  if (sectionId !== undefined) {
    if (appraisal === undefined) return [];
    const listed = appraisals
      .find((one) => one.appraisal === appraisal)
      ?.sections.some((section) => section.id === sectionId);
    return listed ? [{ kind: "section", appraisal, id: sectionId }] : [];
  }
  if (appraisal !== undefined) return [{ kind: "appraisal", appraisal }];
  return [];
}

function noteRefs(
  appraisals: readonly AppraisalRow[],
  note: ApiConversionNote,
): RowRef[] {
  if (note.sectionIds && note.sectionIds.length > 0) {
    const refs: RowRef[] = [];
    for (const sectionId of note.sectionIds) {
      /* Where the note names no appraisal, it is about the section wherever it is listed. */
      const under =
        note.appraisal !== undefined
          ? [note.appraisal]
          : appraisals
              .filter((one) =>
                one.sections.some((section) => section.id === sectionId),
              )
              .map((one) => one.appraisal);
      for (const appraisal of under)
        refs.push(...refsOf(appraisals, { appraisal, sectionId }));
    }
    return refs;
  }
  return refsOf(appraisals, {
    ...(note.appraisal !== undefined ? { appraisal: note.appraisal } : {}),
  });
}

function problemRow(
  appraisals: readonly AppraisalRow[],
  problem: ApiStructureProblem,
): StructureProblem {
  return {
    sentence: appraisalWords(problem.message),
    severity: problem.severity,
    refs: refsOf(appraisals, {
      ...(problem.appraisal !== undefined
        ? { appraisal: problem.appraisal }
        : {}),
      ...(problem.sectionId !== undefined
        ? { sectionId: problem.sectionId }
        : {}),
      ...(problem.competencyId !== undefined
        ? { competencyId: problem.competencyId }
        : {}),
    }),
  };
}

/** The server's structure as the editor holds it. */
export function fromWire(api: ApiScoringStructure): Structure {
  const appraisals: AppraisalRow[] = api.appraisals.map((one) => ({
    appraisal: one.appraisal,
    label: appraisalWords(one.label),
    weightBp: one.weightBp,
    workedOutFrom: one.workedOutFrom,
    options: one.workedOutFromOptions,
    split: one.results
      ? {
          objectivesBp: one.results.objectivesBp,
          tasksBp: one.results.tasksBp,
          tasksAvailable: one.results.tasksAvailable,
        }
      : null,
    sections: one.sections.map((section) => ({
      id: section.sectionId,
      name: section.name,
      managersOnly: section.managersOnly,
      askedOf: section.askedOf,
      weightBp: section.weightBp,
      otherBp: section.otherQuestionsBp,
      workedOutFrom: section.workedOutFrom,
      options: section.workedOutFromOptions ?? [],
      subsections: section.subsections.map((sub) => ({
        id: sub.competencyId,
        name: sub.name,
        kind: sub.answerKind,
        workedOutFrom: sub.workedOutFrom,
        weightBp: sub.weightBp,
      })),
    })),
  }));
  return {
    appraisals,
    useSubsections: api.useSubsections,
    weightSubsections: api.weightSubsections,
    editable: api.editable,
    origin: api.origin,
    notes: (api.conversion?.notes ?? []).map((note) => ({
      sentence: appraisalWords(note.message),
      refs: noteRefs(appraisals, note),
    })),
    problems: api.problems.map((problem) => problemRow(appraisals, problem)),
  };
}

/** The server's dry run as the editor holds it. */
export function checkFromWire(
  structure: Structure,
  api: ApiStructureCheck,
): StructureCheck {
  return {
    ok: api.ok,
    problems: api.problems.map((problem) =>
      problemRow(structure.appraisals, problem),
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* The draft: what was typed over what is saved                               */
/* -------------------------------------------------------------------------- */

/**
 * What was typed or chosen over the saved structure. A **diff**, never a copy: a row the structure
 * gains while the editor is open comes in at its saved value, and a draft is never seeded from the
 * saved structure in an effect (the cascading render the rest of this module avoids).
 */
export type Draft = {
  /** Typed weights, by `rowKey`. */
  text: Record<string, string>;
  /** Chosen *worked out from*, by `workedKey`. */
  worked: Record<string, WorkedOutFrom>;
};

export const EMPTY_DRAFT: Draft = { text: {}, worked: {} };

export function isDirty(draft: Draft): boolean {
  return (
    Object.keys(draft.text).length > 0 || Object.keys(draft.worked).length > 0
  );
}

/** Every weight row of the structure that has a box, with its saved weight, in the order listed. */
export function weightRows(
  structure: Structure,
): { ref: RowRef; bp: number }[] {
  const rows: { ref: RowRef; bp: number }[] = [];
  for (const appraisal of structure.appraisals) {
    rows.push({
      ref: { kind: "appraisal", appraisal: appraisal.appraisal },
      bp: appraisal.weightBp,
    });
    if (appraisal.split) {
      rows.push({
        ref: { kind: "objectives" },
        bp: appraisal.split.objectivesBp,
      });
      if (appraisal.split.tasksAvailable)
        rows.push({ ref: { kind: "tasks" }, bp: appraisal.split.tasksBp });
    }
    for (const section of appraisal.sections) {
      rows.push({
        ref: {
          kind: "section",
          appraisal: appraisal.appraisal,
          id: section.id,
        },
        bp: section.weightBp,
      });
      if (structure.useSubsections && structure.weightSubsections) {
        for (const sub of section.subsections)
          if (sub.kind !== "TEXT")
            rows.push({
              ref: {
                kind: "subsection",
                appraisal: appraisal.appraisal,
                id: sub.id,
                parent: section.id,
              },
              bp: sub.weightBp,
            });
        /* Beside the subsections, only where there are some: a section with none has all its scored
           questions as its figure, whatever this says. */
        if (section.subsections.length > 0)
          rows.push({
            ref: {
              kind: "other",
              appraisal: appraisal.appraisal,
              id: section.id,
            },
            bp: section.otherBp,
          });
      }
    }
  }
  return rows;
}

/** What a weight box shows: what was typed, else the saved weight. */
export function textFor(draft: Draft, ref: RowRef, savedBp: number): string {
  return draft.text[rowKey(ref)] ?? bpToText(savedBp);
}

/** The weight a row will be saved at, in basis points. */
export function bpFor(draft: Draft, ref: RowRef, savedBp: number): number {
  return toBp(textFor(draft, ref, savedBp));
}

/** What a *worked out from* control shows: what was chosen, else what is saved. */
export function workedFor(
  draft: Draft,
  ref: RowRef,
  saved: WorkedOutFrom,
): WorkedOutFrom {
  const key = workedKey(ref);
  return (key !== null ? draft.worked[key] : undefined) ?? saved;
}

/** The rows whose typed text is not a usable weight, by key, with the reason. */
export function typedProblems(
  structure: Structure,
  draft: Draft,
): Map<string, string> {
  const problems = new Map<string, string>();
  for (const { ref, bp } of weightRows(structure)) {
    const problem = weightTextProblem(textFor(draft, ref, bp));
    if (problem) problems.set(rowKey(ref), problem);
  }
  return problems;
}

/**
 * The plain sum of what is typed in a set of rows, or null while any box is not a number. It is the
 * sum **as typed**, said to be that: the server's check is what says whether a set is valid.
 */
export function typedSumOf(
  draft: Draft,
  rows: readonly { ref: RowRef; bp: number }[],
): number | null {
  return typedSum(rows.map((row) => textFor(draft, row.ref, row.bp)));
}

/** Weights that are weighed against each other and do not make 100%. */
export type TotalOff = {
  /** What they are inside of. Null for the parts of the score themselves. */
  where: string | null;
  /** Above nought is left to give out, below it is too much. In basis points. */
  leftBp: number;
  /** The row to go to, to put it right. */
  first: RowRef;
};

const WHOLE_BP = 10_000;

/**
 * Every set of weights that has to make 100% and does not, in the order they are read.
 *
 * The same totals the server refuses a save for, and only where it does: the parts of the
 * score, the split inside Results, the sections of a part that counts and is worked out
 * from its questions, and what is inside a section while subsections are weighted. The
 * server still has the last word: this is what lets the page say "5% left to give out"
 * as it is typed. `asked` is a department's: a subsection it is never asked carries no
 * weight there, and a section with none left has nothing to add up.
 */
export function totalsOff(
  structure: Structure,
  draft: Draft,
  asked: (competencyId: string) => boolean = () => true,
): TotalOff[] {
  const off: TotalOff[] = [];
  const add = (
    where: string | null,
    rows: { ref: RowRef; bp: number }[],
    kept = 0,
  ) => {
    const [first] = rows;
    if (!first) return;
    const sum = rows.reduce(
      (total, row) => total + bpFor(draft, row.ref, row.bp),
      kept,
    );
    if (sum !== WHOLE_BP)
      off.push({ where, leftBp: WHOLE_BP - sum, first: first.ref });
  };

  add(
    null,
    structure.appraisals.map((one) => ({
      ref: { kind: "appraisal", appraisal: one.appraisal },
      bp: one.weightBp,
    })),
  );
  for (const one of structure.appraisals) {
    const { appraisal } = one;
    if (one.split)
      add(
        one.label,
        [
          { ref: { kind: "objectives" }, bp: one.split.objectivesBp },
          ...(one.split.tasksAvailable
            ? [{ ref: { kind: "tasks" } as RowRef, bp: one.split.tasksBp }]
            : []),
        ],
        /* Not offered while Projects is off, and still sent as it was read. */
        one.split.tasksAvailable ? 0 : one.split.tasksBp,
      );
    const sections = one.sections.map((section) => ({
      section,
      ref: { kind: "section", appraisal, id: section.id } as RowRef,
      bp: section.weightBp,
    }));
    const counted = sections.filter((row) => bpFor(draft, row.ref, row.bp) > 0);
    const ref: RowRef = { kind: "appraisal", appraisal };
    if (
      counted.length > 0 &&
      bpFor(draft, ref, one.weightBp) > 0 &&
      workedFor(draft, ref, one.workedOutFrom) === "QUESTIONS"
    )
      add(one.label, sections);
    if (!structure.useSubsections || !structure.weightSubsections) continue;
    for (const row of counted) {
      const { section } = row;
      if (workedFor(draft, row.ref, section.workedOutFrom) !== "QUESTIONS")
        continue;
      const other: RowRef = { kind: "other", appraisal, id: section.id };
      const subs = section.subsections.filter((sub) => asked(sub.id));
      /* With no subsections all of a section's questions are its figure. */
      if (
        section.subsections.length === 0 ||
        (subs.length === 0 && bpFor(draft, other, section.otherBp) === 0)
      )
        continue;
      add(`${section.name} under ${one.label}`, [
        ...subs
          .filter((sub) => sub.kind !== "TEXT")
          .map((sub) => ({
            ref: {
              kind: "subsection",
              appraisal,
              id: sub.id,
              parent: section.id,
            } as RowRef,
            bp: sub.weightBp,
          })),
        { ref: other, bp: section.otherBp },
      ]);
    }
  }
  return off;
}

/* -------------------------------------------------------------------------- */
/* The whole set                                                               */
/* -------------------------------------------------------------------------- */

type Under = "MANAGER" | "SELF";

/**
 * The body the check and Save take: **every** section of the company and every live subsection of
 * each, with what was typed laid over what is saved. The server refuses a set that leaves one out
 * (so nothing is dropped by mistake), so nothing here omits a row: a section listed under both
 * appraisals is sent once, with a weight under each; a subsection listed under both has one *worked
 * out from* and a weight under each. A weight the draft does not touch goes back as it was read.
 *
 * Integers in basis points only, never a float. A box that is not a usable number is read as 0 here,
 * and the caller does not send while any box is one (`typedProblems`).
 */
export function toBody(structure: Structure, draft: Draft): ApiStructureBody {
  const results = structure.appraisals.find(
    (one) => one.appraisal === "RESULTS",
  );
  const manager = structure.appraisals.find(
    (one) => one.appraisal === "MANAGER",
  );
  const self = structure.appraisals.find((one) => one.appraisal === "SELF");
  const weightOf = (row: AppraisalRow | undefined) =>
    row
      ? bpFor(
          draft,
          { kind: "appraisal", appraisal: row.appraisal },
          row.weightBp,
        )
      : 0;
  const workedOf = (row: AppraisalRow | undefined): WorkedOutFrom =>
    row
      ? workedFor(
          draft,
          { kind: "appraisal", appraisal: row.appraisal },
          row.workedOutFrom,
        )
      : "QUESTIONS";

  const split = results?.split ?? null;
  const sections = new Map<string, ApiStructureBody["sections"][number]>();
  for (const appraisal of structure.appraisals) {
    if (appraisal.appraisal === "RESULTS") continue;
    const under = appraisal.appraisal as Under;
    for (const section of appraisal.sections) {
      let entry = sections.get(section.id);
      if (!entry) {
        entry = {
          sectionId: section.id,
          workedOutFrom: workedFor(
            draft,
            { kind: "section", appraisal: appraisal.appraisal, id: section.id },
            section.workedOutFrom,
          ),
          weights: {},
          subsections: [],
        };
        sections.set(section.id, entry);
      }
      entry.weights[under] = {
        weightBp: bpFor(
          draft,
          { kind: "section", appraisal: appraisal.appraisal, id: section.id },
          section.weightBp,
        ),
        otherQuestionsBp: bpFor(
          draft,
          { kind: "other", appraisal: appraisal.appraisal, id: section.id },
          section.otherBp,
        ),
      };
      for (const sub of section.subsections) {
        let subEntry = entry.subsections.find(
          (one) => one.competencyId === sub.id,
        );
        if (!subEntry) {
          subEntry = {
            competencyId: sub.id,
            workedOutFrom: workedFor(
              draft,
              {
                kind: "subsection",
                appraisal: appraisal.appraisal,
                id: sub.id,
                parent: section.id,
              },
              sub.workedOutFrom,
            ),
            weights: {},
          };
          entry.subsections.push(subEntry);
        }
        subEntry.weights[under] = bpFor(
          draft,
          {
            kind: "subsection",
            appraisal: appraisal.appraisal,
            id: sub.id,
            parent: section.id,
          },
          sub.weightBp,
        );
      }
    }
  }

  return {
    weightSubsections: structure.weightSubsections,
    appraisals: {
      RESULTS: {
        weightBp: weightOf(results),
        objectivesBp: split
          ? bpFor(draft, { kind: "objectives" }, split.objectivesBp)
          : 10_000,
        tasksBp: split
          ? split.tasksAvailable
            ? bpFor(draft, { kind: "tasks" }, split.tasksBp)
            : split.tasksBp
          : 0,
      },
      MANAGER: {
        weightBp: weightOf(manager),
        workedOutFrom: workedOf(manager),
      },
      SELF: { weightBp: weightOf(self), workedOutFrom: workedOf(self) },
    },
    sections: [...sections.values()],
  };
}
