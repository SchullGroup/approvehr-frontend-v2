import type {
  ApiConversionNote,
  ApiScoringStructure,
  ApiStructureAppraisal,
  ApiStructureProblem,
  ApiStructureSection,
  ApiStructureSubsection,
} from "@/lib/api/performance";

/**
 * A realistic scoring structure as the server sends it, for the tests of everything that reads one.
 *
 * Results 40, Manager appraisal 40, Self appraisal 20. Under Manager appraisal: Core 50, Behavioural
 * 30, Leadership 20 (managers only). Under Self appraisal: Core 60, Behavioural 40. Core has two
 * rated subsections; Behavioural has one rated and one answered in words. Both Core and Behavioural
 * are listed under both appraisals, with a weight under each, and a subsection's *worked out from* is
 * the same under both.
 */

const sub = (
  competencyId: string,
  name: string,
  weightBp: number,
  extra: Partial<ApiStructureSubsection> = {},
): ApiStructureSubsection => ({
  competencyId,
  name,
  answerKind: "RATING",
  workedOutFrom: "OVERALL_RATING",
  weightBp,
  ...extra,
});

export const SECTION_IDS = {
  core: "sec-core",
  behavioural: "sec-beh",
  leadership: "sec-lead",
} as const;

export const SUB_IDS = {
  problem: "cmp-problem",
  craft: "cmp-craft",
  collab: "cmp-collab",
  comments: "cmp-comments",
} as const;

type Opts = {
  useSubsections?: boolean;
  weightSubsections?: boolean;
  editable?: boolean;
  origin?: ApiScoringStructure["origin"];
  tasksAvailable?: boolean;
  notes?: ApiConversionNote[];
  problems?: ApiStructureProblem[];
  weights?: { RESULTS?: number; MANAGER?: number; SELF?: number };
  withSubsections?: boolean;
};

export function wireStructure(opts: Opts = {}): ApiScoringStructure {
  const weighted = opts.weightSubsections ?? false;
  const withSubs = opts.withSubsections ?? true;
  const w = (bp: number) => (weighted ? bp : 0);

  const core = (under: "MANAGER" | "SELF"): ApiStructureSection => ({
    sectionId: SECTION_IDS.core,
    name: "Core competencies",
    order: 0,
    askedOf: ["SELF", "MANAGER"],
    managersOnly: false,
    countsTowards: "CORE_COMPETENCY",
    weightBp: under === "MANAGER" ? 5000 : 6000,
    otherQuestionsBp: 0,
    workedOutFrom: "QUESTIONS",
    subsectionsTotalBp: w(10000),
    subsections: withSubs
      ? [
          sub(SUB_IDS.problem, "Problem solving", w(5000)),
          sub(SUB_IDS.craft, "Technical craft", w(5000)),
        ]
      : [],
  });
  const behavioural = (under: "MANAGER" | "SELF"): ApiStructureSection => ({
    sectionId: SECTION_IDS.behavioural,
    name: "Behavioural competencies",
    order: 1,
    askedOf: ["SELF", "MANAGER"],
    managersOnly: false,
    countsTowards: "BEHAVIOURAL_COMPETENCY",
    weightBp: under === "MANAGER" ? 3000 : 4000,
    otherQuestionsBp: 0,
    workedOutFrom: "QUESTIONS",
    subsectionsTotalBp: w(10000),
    subsections: withSubs
      ? [
          sub(SUB_IDS.collab, "Collaboration", w(10000)),
          sub(SUB_IDS.comments, "Comments", 0, {
            answerKind: "TEXT",
            workedOutFrom: "QUESTIONS",
          }),
        ]
      : [],
  });
  const leadership: ApiStructureSection = {
    sectionId: SECTION_IDS.leadership,
    name: "Leadership",
    order: 2,
    askedOf: ["MANAGER"],
    managersOnly: true,
    countsTowards: "LEADERSHIP",
    weightBp: 2000,
    otherQuestionsBp: 0,
    workedOutFrom: "QUESTIONS",
    subsectionsTotalBp: 0,
    subsections: [],
  };

  const weightOf = (key: "RESULTS" | "MANAGER" | "SELF", dflt: number) =>
    opts.weights?.[key] ?? dflt;
  const appraisals: ApiStructureAppraisal[] = [
    {
      appraisal: "RESULTS",
      label: "Results",
      weightBp: weightOf("RESULTS", 4000),
      workedOutFrom: "QUESTIONS",
      workedOutFromOptions: ["QUESTIONS"],
      results: {
        objectivesBp: opts.tasksAvailable === false ? 10000 : 7000,
        tasksBp: opts.tasksAvailable === false ? 0 : 3000,
        tasksAvailable: opts.tasksAvailable ?? true,
      },
      sectionsTotalBp: 0,
      sections: [],
    },
    {
      appraisal: "MANAGER",
      label: "Manager appraisal",
      weightBp: weightOf("MANAGER", 4000),
      workedOutFrom: "QUESTIONS",
      workedOutFromOptions: ["QUESTIONS", "OVERALL_RATING"],
      results: null,
      sectionsTotalBp: 10000,
      sections: [core("MANAGER"), behavioural("MANAGER"), leadership],
    },
    {
      appraisal: "SELF",
      label: "Self appraisal",
      weightBp: weightOf("SELF", 2000),
      workedOutFrom: "QUESTIONS",
      workedOutFromOptions: ["QUESTIONS", "OVERALL_RATING"],
      results: null,
      sectionsTotalBp: 10000,
      sections: [core("SELF"), behavioural("SELF")],
    },
  ];

  return {
    model: 2,
    origin: opts.origin ?? "default",
    editedAt: null,
    editable: opts.editable ?? true,
    useSubsections: opts.useSubsections ?? true,
    weightSubsections: weighted,
    appraisals,
    appraisalsTotalBp: appraisals.reduce((sum, one) => sum + one.weightBp, 0),
    conversion:
      opts.origin === "edited" || opts.notes === undefined
        ? null
        : { at: "2026-11-30T10:00:00.000Z", notes: opts.notes },
    problems: opts.problems ?? [],
  };
}
