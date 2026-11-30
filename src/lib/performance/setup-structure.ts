import type { ApiStructureBody, AppraisalKey } from "@/lib/api/performance";
import {
  toBody,
  type Draft,
  type Structure,
} from "@/lib/performance/structure";
import { splitEvenly } from "./setup-weights";

/**
 * What the set-up wizard offers when the server has a scoring structure: the three appraisals, where
 * it starts, and the whole set it saves.
 *
 * Pure, so each rule is asserted rather than believed. It works out no score: the weights it sends
 * are the three appraisal weights and nothing else, and everything under them (the sections, their
 * weights, what each is worked out from) goes back exactly as it was read, so the wizard never
 * rewrites something it did not ask about. Whether the set is valid is the server's to say.
 */

/** The order the appraisals are asked and listed in. */
export const APPRAISAL_ORDER: readonly AppraisalKey[] = [
  "RESULTS",
  "MANAGER",
  "SELF",
];

/**
 * What a new company starts with when the server has not said (decision 8): Results 40, Manager
 * appraisal 40, Self appraisal 20. Only used for a structure whose three weights are all nothing,
 * which the server's own default never is; a company's own weights are never replaced by it.
 */
export const DEFAULT_PERCENTS: Record<AppraisalKey, number> = {
  RESULTS: 40,
  MANAGER: 40,
  SELF: 20,
};

/**
 * One line each, in the product's words. The server names the appraisals and describes none of them,
 * so these say what each is *about*, never how it is worked out.
 */
export const APPRAISAL_WORDS: Record<AppraisalKey, string> = {
  RESULTS:
    "What somebody delivered: their agreed objectives and the tasks they finished.",
  MANAGER: "How their manager rates them, section by section.",
  SELF: "How they rate themselves. It is read beside their manager's.",
};

export type AppraisalChoice = {
  appraisal: AppraisalKey;
  /** The server's name for it. */
  name: string;
  description: string;
};

/** The three appraisals, in order, named as the server names them. */
export function appraisalChoices(structure: Structure): AppraisalChoice[] {
  return APPRAISAL_ORDER.flatMap((appraisal) => {
    const row = structure.appraisals.find((one) => one.appraisal === appraisal);
    return row
      ? [
          {
            appraisal,
            name: row.label,
            description: APPRAISAL_WORDS[appraisal],
          },
        ]
      : [];
  });
}

export type Start = {
  ticked: AppraisalKey[];
  /** Whole percents as typed, by appraisal. */
  percents: Partial<Record<AppraisalKey, string>>;
};

/**
 * Where the wizard opens: on what the company is scored on today. An appraisal counts when its
 * weight is above nothing. With none counting (which a saved structure never is) it opens on the
 * new-company default rather than on an empty page.
 */
export function startingPoint(structure: Structure): Start {
  const counted = structure.appraisals.filter((row) => row.weightBp > 0);
  if (counted.length === 0) {
    return {
      ticked: [...APPRAISAL_ORDER],
      percents: Object.fromEntries(
        APPRAISAL_ORDER.map((one) => [one, String(DEFAULT_PERCENTS[one])]),
      ),
    };
  }
  return {
    ticked: APPRAISAL_ORDER.filter((one) =>
      counted.some((row) => row.appraisal === one),
    ),
    percents: Object.fromEntries(
      counted.map((row) => [
        row.appraisal,
        String(Math.round(row.weightBp / 100)),
      ]),
    ),
  };
}

/** 100 shared evenly over these, as typed text. */
export function evenly(
  appraisals: readonly AppraisalKey[],
): Partial<Record<AppraisalKey, string>> {
  return Object.fromEntries(
    Object.entries(splitEvenly(appraisals)).map(([appraisal, percent]) => [
      appraisal,
      String(percent),
    ]),
  );
}

/**
 * The whole set the wizard saves, in one write. An appraisal that is not ticked is 0 and one that is
 * takes its percent; everything else is as it was read.
 */
export function structureBody(
  structure: Structure,
  ticked: readonly AppraisalKey[],
  percentOf: (appraisal: AppraisalKey) => number,
): ApiStructureBody {
  const draft: Draft = {
    text: Object.fromEntries(
      APPRAISAL_ORDER.map((appraisal) => [
        `appraisal:${appraisal}`,
        String(ticked.includes(appraisal) ? percentOf(appraisal) : 0),
      ]),
    ),
    worked: {},
  };
  return toBody(structure, draft);
}

/** The first ticked appraisal with nothing to count for, in the order they are listed. */
export function firstWithoutShare(
  ticked: readonly AppraisalKey[],
  percentOf: (appraisal: AppraisalKey) => number,
): AppraisalKey | undefined {
  return APPRAISAL_ORDER.find(
    (appraisal) => ticked.includes(appraisal) && percentOf(appraisal) < 1,
  );
}

/**
 * The sections the wizard asks what is rated under: those listed under a ticked appraisal that has
 * sections (Results has none), each once, in the order the company lists them. **None while subsections
 * are not in use**: what is rated under a section is a subsection, and a subsection made while they
 * are off would be one nothing on screen offers.
 */
export function sectionsToAsk(
  structure: Structure,
  ticked: readonly AppraisalKey[],
): { id: string; name: string }[] {
  if (!structure.useSubsections) return [];
  const seen = new Set<string>();
  const out: { id: string; name: string }[] = [];
  for (const appraisal of structure.appraisals) {
    if (!ticked.includes(appraisal.appraisal)) continue;
    for (const section of appraisal.sections) {
      if (seen.has(section.id)) continue;
      seen.add(section.id);
      out.push({ id: section.id, name: section.name });
    }
  }
  return out;
}
