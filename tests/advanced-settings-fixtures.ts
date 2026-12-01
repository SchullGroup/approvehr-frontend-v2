import type {
  AdvancedChange,
  ApiAdvancedKey,
  ApiAdvancedSettings,
  ApiHowItWorks,
} from "@/lib/api/advanced-settings";
import type { ApiStructureProblem } from "@/lib/api/performance";
import { SECTION_IDS, SUB_IDS, wireStructure } from "./structure-fixtures";

/**
 * A period's Advanced settings as the server sends them, for the tests of everything that reads one.
 *
 * Built on the company structure fixture (Results 40, Manager appraisal 40, Self appraisal 20, with the
 * sections and subsections under them), with one key per setting a period can change, every one of them
 * still following the company until a test says otherwise.
 */

type Opts = Parameters<typeof wireStructure>[0] & {
  stage?: ApiAdvancedSettings["cycle"]["stage"];
  /** The server's own say: a draft, and a caller who may manage settings. */
  editable?: boolean;
  lockedWords?: string | null;
  from?: ApiAdvancedSettings["from"];
  problems?: ApiStructureProblem[];
  startRefusal?: string | null;
  preview?: ApiAdvancedSettings["preview"];
  /** Keys that read `PERIOD`, with the company value a reset goes back to. */
  changed?: Record<string, unknown>;
  /** Replace a key's source (including with null) or drop keys the server does not list. */
  sources?: Record<string, ApiAdvancedKey["source"]>;
  dropKeys?: string[];
  extraKeys?: ApiAdvancedKey[];
};

export const COMPANY_ONLY =
  "Who is asked, Managers only and Use subsections are set for the whole company in Settings, under Appraisal scoring. A period follows them.";

export function wireRead(opts: Opts = {}): ApiAdvancedSettings {
  const wire = wireStructure({ weightSubsections: true, ...opts });
  const stage = opts.stage ?? "DRAFT";
  const started = stage !== "DRAFT";
  const editable = opts.editable ?? !started;

  const manager = wire.appraisals.find((one) => one.appraisal === "MANAGER")!;
  const self = wire.appraisals.find((one) => one.appraisal === "SELF")!;
  const results = wire.appraisals.find((one) => one.appraisal === "RESULTS")!;

  const key = (
    name: string,
    label: string,
    value: unknown,
  ): ApiAdvancedKey => ({
    key: name,
    label,
    source:
      opts.sources && name in opts.sources ? opts.sources[name]! : "COMPANY",
    value,
  });

  const setsOf = (appraisal: typeof manager, under: "MANAGER" | "SELF") =>
    appraisal.sections
      .filter((section) => section.subsections.length > 0)
      .map((section) =>
        key(
          `subsections.${section.sectionId}.${under}`,
          `${section.name} under ${appraisal.label}: weights of its subsections`,
          {
            otherQuestionsBp: section.otherQuestionsBp,
            subsections: section.subsections.map((sub) => ({
              competencyId: sub.competencyId,
              weightBp: sub.weightBp,
            })),
          },
        ),
      );

  const keys: ApiAdvancedKey[] = [
    key("weightSubsections", "Weight subsections", wire.weightSubsections),
    key(
      "appraisalWeights",
      "The weights of Results, Manager appraisal and Self appraisal",
      {
        RESULTS: results.weightBp,
        MANAGER: manager.weightBp,
        SELF: self.weightBp,
      },
    ),
    key("resultsSplit", "The split inside Results", {
      objectivesBp: results.results!.objectivesBp,
      tasksBp: results.results!.tasksBp,
    }),
    key(
      "appraisal.MANAGER.workedOutFrom",
      "What Manager appraisal is worked out from",
      manager.workedOutFrom,
    ),
    key(
      "appraisal.SELF.workedOutFrom",
      "What Self appraisal is worked out from",
      self.workedOutFrom,
    ),
    key(
      "sections.MANAGER",
      "The weights of the sections under Manager appraisal",
      manager.sections.map((s) => ({
        sectionId: s.sectionId,
        weightBp: s.weightBp,
      })),
    ),
    key(
      "sections.SELF",
      "The weights of the sections under Self appraisal",
      self.sections.map((s) => ({
        sectionId: s.sectionId,
        weightBp: s.weightBp,
      })),
    ),
    ...manager.sections.map((s) =>
      key(
        `section.${s.sectionId}.workedOutFrom`,
        `What ${s.name} is worked out from`,
        s.workedOutFrom,
      ),
    ),
    ...setsOf(manager, "MANAGER"),
    ...setsOf(self, "SELF"),
    ...[SUB_IDS.problem, SUB_IDS.craft, SUB_IDS.collab].map((id) =>
      key(
        `subsection.${id}.workedOutFrom`,
        `What ${id} is worked out from`,
        "OVERALL_RATING",
      ),
    ),
    ...(opts.extraKeys ?? []),
  ].filter((one) => !(opts.dropKeys ?? []).includes(one.key));

  for (const [name, companyValue] of Object.entries(opts.changed ?? {})) {
    const found = keys.find((one) => one.key === name);
    if (found) {
      found.source = "PERIOD";
      if (!started) found.companyValue = companyValue;
    }
  }

  return {
    cycle: { id: "cycle-1", name: "H1 2027", stage },
    editable,
    lockedWords:
      opts.lockedWords !== undefined
        ? opts.lockedWords
        : started
          ? `"H1 2027" has started, so the settings it scores on are fixed.`
          : null,
    from: opts.from ?? (started ? "snapshot" : "period"),
    structure: {
      useSubsections: wire.useSubsections,
      weightSubsections: wire.weightSubsections,
      appraisalsTotalBp: wire.appraisalsTotalBp,
      appraisals: wire.appraisals,
    },
    keys,
    overridden: keys.filter((one) => one.source === "PERIOD").length,
    companyOnlyWords: COMPANY_ONLY,
    problems: opts.problems ?? [],
    startRefusal: opts.startRefusal ?? null,
    preview: opts.preview ?? null,
  };
}

export const ids = { ...SECTION_IDS, ...SUB_IDS };

export const changeOf = (
  changes: readonly AdvancedChange[],
  key: string,
): AdvancedChange | undefined => changes.find((one) => one.key === key);

export const wireHow = (over: Partial<ApiHowItWorks> = {}): ApiHowItWorks => ({
  scope: "period",
  cycle: { id: "cycle-1", name: "H1 2027", stage: "DRAFT" },
  basis: "period",
  summary:
    "The score is made of three appraisals: Results (40%), Manager appraisal (40%) and Self appraisal (20%).",
  appraisals: [
    {
      appraisal: "RESULTS",
      label: "Results",
      weightBp: 4000,
      sentences: ["Results is worked out from objectives and tasks done."],
      sections: [],
    },
    {
      appraisal: "MANAGER",
      label: "Manager appraisal",
      weightBp: 4000,
      sentences: ["Manager appraisal is asked of managers about their people."],
      sections: [
        {
          sectionId: SECTION_IDS.core,
          name: "Core competencies",
          weightBp: 5000,
          sentences: [
            "Core competencies counts for half of Manager appraisal.",
          ],
          subsections: [
            {
              competencyId: SUB_IDS.problem,
              name: "Problem solving",
              sentences: [
                "Problem solving is worked out from its overall rating.",
              ],
            },
          ],
        },
      ],
    },
  ],
  rules: [
    "Weights make 100% exactly.",
    "Nothing recorded is never counted as zero.",
  ],
  changed: ["Changed for this period: the weights of the three appraisals."],
  ...over,
});
