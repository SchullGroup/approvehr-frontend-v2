import {
  weightLabel,
  type ApiAppraisalGroup,
  type AppraisalKey,
  type ScoreComponent,
} from "@/lib/api/performance";
import { appraisalWords } from "@/lib/performance/stage-words";

/**
 * The parts of a score listed under the three appraisals the server groups them
 * in: Results, Manager appraisal and Self appraisal.
 *
 * ## Which appraisal a part is under is the server's, never decided here
 *
 * Each part arrives with its `appraisal` (or is named in a group's `components`),
 * and the groups arrive with their sums. This file keeps no table from a part to
 * its appraisal: a part the server did not place is **not** put in a group, and a
 * list in which any part is unplaced is not grouped at all. A server that predates
 * the grouping sends neither, and then every list is the flat list it always was.
 *
 * ## The sums are the server's too
 *
 * A group's figure on a saved set is `subtotalBp` and `shareBp` as sent. While a
 * weight is being typed the only figure that exists is the plain sum of what is
 * typed in that group, and it is said to be that (`typedFigure`) until it is saved.
 * Nothing here computes a score or a share.
 */

export type AppraisalSection<T> = {
  appraisal: AppraisalKey;
  /** The server's name for it: "Results", "Manager appraisal", "Self appraisal". */
  label: string;
  /** The server's sum of the weights under it, and its share of the whole score. */
  subtotalBp: number;
  shareBp: number;
  /** The items under it, in the order they were given. */
  items: T[];
};

/**
 * Splits `items` into the server's groups, in the server's order, leaving out a
 * group with nothing under it. Null where no grouping can be claimed:
 *
 * - the server sent no groups (an older one);
 * - there is nothing to list;
 * - an item the server did not place under any appraisal (so nothing is guessed).
 *
 * An item's own `appraisal`, when it carries one, decides; otherwise the group
 * that names its part in `components` does. An item that is not one of the old
 * parts (a section listed by its own name) has no part to be named by, so only
 * its own `appraisal` can place it.
 */
export function groupByAppraisal<T>(
  items: readonly T[],
  options: {
    componentOf: (item: T) => ScoreComponent | undefined;
    appraisalOf?: (item: T) => AppraisalKey | undefined;
    groups: readonly ApiAppraisalGroup[] | undefined | null;
  },
): AppraisalSection<T>[] | null {
  const { groups } = options;
  if (!groups || groups.length === 0 || items.length === 0) return null;

  const placed: { item: T; appraisal: AppraisalKey }[] = [];
  for (const item of items) {
    const own = options.appraisalOf?.(item);
    const component = options.componentOf(item);
    const named =
      component === undefined
        ? undefined
        : groups.find((group) => group.components.includes(component))
            ?.appraisal;
    const appraisal = own ?? named;
    if (appraisal === undefined) return null;
    if (!groups.some((group) => group.appraisal === appraisal)) return null;
    placed.push({ item, appraisal });
  }

  return groups
    .map((group) => ({
      appraisal: group.appraisal,
      label: appraisalWords(group.label),
      subtotalBp: group.subtotalBp,
      shareBp: group.shareBp,
      items: placed
        .filter((one) => one.appraisal === group.appraisal)
        .map((one) => one.item),
    }))
    .filter((section) => section.items.length > 0);
}

/**
 * A saved group's figure: the sum of its weights, and, only where the whole does
 * not add up to 100% (an older set), what that sum counts for.
 */
export function groupFigure(
  group: Pick<AppraisalSection<unknown>, "subtotalBp" | "shareBp">,
): string {
  return group.shareBp === group.subtotalBp
    ? weightLabel(group.subtotalBp)
    : `${weightLabel(group.subtotalBp)}, ${weightLabel(group.shareBp)} of the score`;
}

/**
 * A group's figure while its weights are being typed: the plain sum of what is
 * typed, said to be that. Null while any row in the group is not a number, so no
 * figure is claimed over a half-typed field.
 */
export function typedFigure(
  typedBp: readonly (number | null)[],
): string | null {
  if (typedBp.some((bp) => bp === null)) return null;
  const sum = typedBp.reduce<number>((total, bp) => total + (bp ?? 0), 0);
  return `${weightLabel(sum)} as typed`;
}
