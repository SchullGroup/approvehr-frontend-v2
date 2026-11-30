import type { ApiPlacement } from "@/lib/api/performance";

/**
 * Grouping a form's questions under the headings the company set up, and nothing else.
 *
 * A section's name is a heading above its questions, and a subsection's name is a smaller one under
 * it, **only while the company uses subsections**. The API says where each question sits
 * (`ApiFormQuestion.placement`); this puts the questions in the order a reader meets them and says
 * where the headings go. It decides nothing about who is asked and works out no score: a reader sees
 * only the sections they are asked, because the API has already left the rest off the form, and a
 * section with no questions left has no heading because it has no group.
 *
 * Kept apart from the screens that draw it so the ordering can be read, and tested, without mounting
 * anything. Both the page-by-page answer flow and the read-back of a sent review use it, and a second
 * copy of the order is how the two would come to show a form differently.
 *
 * ## The order
 *
 * Questions that sit in no section come first, under no heading. Then each section, by its own order
 * and then its name. Inside a section, the questions directly under it come first, then each
 * subsection in the order its questions first appear, and inside each the questions keep the order
 * the form already had. With subsections off the subsection groups are folded into the section, in
 * that same order, so a company that does not use them sees one heading per section and nothing finer.
 *
 * ## Absent is not "one list"
 *
 * A server one deploy behind sends no `placement` at all. Then every question reads as sitting in no
 * section, the result is one group with no heading, and the form is exactly the list it always was.
 */

/** What a question has to say for the form to place it. */
export type Placed = { placement?: ApiPlacement | undefined };

/** The questions directly under a section (`subsection: null`), or under one subsection. */
export type FormSubgroup<Q> = {
  /** The subsection's id, or `direct` for the questions directly under the section. */
  key: string;
  subsection: { id: string; name: string } | null;
  questions: Q[];
};

/** A section's questions, or the general ones (`section: null`). */
export type FormGroup<Q> = {
  /** The section's id, or `general`. */
  key: string;
  section: { id: string; name: string; order: number } | null;
  subgroups: FormSubgroup<Q>[];
};

const GENERAL = "general";
const DIRECT = "direct";

/**
 * The questions grouped under their section, and under their subsection where `subsections` is true.
 *
 * `subsections` is "the company uses them", and **null from the store (the server has not said) is
 * read as true by the caller**, because hiding a subsection heading on the strength of a server that
 * cannot say would change what a reader is shown.
 */
export function groupBySection<Q extends Placed>(
  questions: readonly Q[],
  options: { subsections: boolean },
): FormGroup<Q>[] {
  type Bucket = {
    group: FormGroup<Q>;
    index: Map<string, FormSubgroup<Q>>;
  };
  const buckets = new Map<string, Bucket>();

  const bucketFor = (section: FormGroup<Q>["section"]): Bucket => {
    const key = section ? section.id : GENERAL;
    const found = buckets.get(key);
    if (found) return found;
    const direct: FormSubgroup<Q> = {
      key: DIRECT,
      subsection: null,
      questions: [],
    };
    const made: Bucket = {
      group: { key, section, subgroups: [direct] },
      index: new Map([[DIRECT, direct]]),
    };
    buckets.set(key, made);
    return made;
  };

  for (const question of questions) {
    const placement = question.placement;
    const bucket = bucketFor(placement?.section ?? null);
    const subsection = options.subsections
      ? (placement?.subsection ?? null)
      : null;
    const key = subsection ? subsection.id : DIRECT;
    let subgroup = bucket.index.get(key);
    if (!subgroup) {
      subgroup = { key, subsection, questions: [] };
      bucket.index.set(key, subgroup);
      bucket.group.subgroups.push(subgroup);
    }
    subgroup.questions.push(question);
  }

  const groups = [...buckets.values()].map((bucket) => bucket.group);
  for (const group of groups) {
    /* The questions directly under the section are first because they were pushed first; an empty
       one is dropped so a section that holds only subsections has no heading-less gap. */
    group.subgroups = group.subgroups.filter(
      (subgroup) => subgroup.questions.length > 0,
    );
  }
  return groups
    .filter((group) => group.subgroups.length > 0)
    .sort((a, b) => {
      if (a.section === null) return b.section === null ? 0 : -1;
      if (b.section === null) return 1;
      return (
        a.section.order - b.section.order ||
        a.section.name.localeCompare(b.section.name) ||
        a.section.id.localeCompare(b.section.id)
      );
    });
}

/** The questions in the order the groups put them: what a page-by-page form walks through. */
export function inGroupOrder<Q extends Placed>(
  questions: readonly Q[],
  options: { subsections: boolean },
): Q[] {
  return groupBySection(questions, options).flatMap((group) =>
    group.subgroups.flatMap((subgroup) => subgroup.questions),
  );
}

/** The names a question's heading is drawn from. Null is no heading, never an empty one. */
export type Heading = { section: string | null; subsection: string | null };

/**
 * What to draw above one question: its section's name, and its subsection's only while the company
 * uses subsections. A name that is blank is no heading, so an empty string is never drawn.
 */
export function headingOf(
  placement: ApiPlacement | undefined,
  options: { subsections: boolean },
): Heading {
  const section = placement?.section?.name.trim() ?? "";
  const subsection = options.subsections
    ? (placement?.subsection?.name.trim() ?? "")
    : "";
  return {
    section: section === "" ? null : section,
    subsection: subsection === "" ? null : subsection,
  };
}

/** Whether two neighbouring questions sit under the same headings, so a form draws a heading only where it changes. */
export function sameHeading(a: Heading, b: Heading): boolean {
  return a.section === b.section && a.subsection === b.subsection;
}

/**
 * A form with its questions in the order the groups put them, and its subsection names left off
 * while the company does not use subsections.
 *
 * The page-by-page answer flow walks `review.questions` in the order it is handed, and the screens
 * under it read each question's own `placement`. Doing the arranging once, here, before the form
 * mounts, means the form needs no setting of its own: with subsections off a question carries no
 * subsection, so nothing draws one. A form from a server that sends no placement comes back with the
 * same order it had, because every question then sits in one group.
 */
export function arrangeForm<Q extends Placed, R extends { questions: Q[] }>(
  review: R,
  options: { subsections: boolean },
): R {
  const questions = inGroupOrder(review.questions, options).map((question) =>
    options.subsections || !question.placement?.subsection
      ? question
      : ({
          ...question,
          placement: { ...question.placement, subsection: null },
        } as Q),
  );
  return { ...review, questions };
}

/** One question with the headings to draw above it, each null where it is the same as the one before. */
export type Headed<Q> = {
  item: Q;
  section: string | null;
  subsection: string | null;
};

/**
 * What to draw above each question of a list that is already in group order: a section's name where
 * the section changes, and a subsection's under it where that changes (or the section did). The
 * first question draws its own, if it has any. A question that sits in no section draws nothing,
 * and a blank name is no heading (`headingOf`).
 */
export function withHeadings<Q extends Placed>(
  items: readonly Q[],
  options: { subsections: boolean },
): Headed<Q>[] {
  let before: Heading = { section: null, subsection: null };
  return items.map((item) => {
    const now = headingOf(item.placement, options);
    const section =
      now.section !== null && now.section !== before.section
        ? now.section
        : null;
    const subsection =
      now.subsection !== null &&
      (section !== null || now.subsection !== before.subsection)
        ? now.subsection
        : null;
    before = now;
    return { item, section, subsection };
  });
}
