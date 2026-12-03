"use client";

import { request } from "@/lib/api/client";
import { weightLabel } from "@/lib/api/performance";

/**
 * Appraiser tiers over the wire: the manager, the team lead and management.
 *
 * `GET /performance/appraiser-tiers/splits`, `PUT .../splits/:sectionId`, `PUT /performance/questions/:id/tier-split`,
 * `GET /performance/cycles/:id/appraiser-tiers` and `PUT .../appraiser-tiers/:employeeId`.
 *
 * ## What it is
 *
 * A person's manager-side figures can be answered by up to three kinds of appraiser, each a **tier**: their
 * manager, the lead of a team they belong to, and management (the manager's own manager). A section carries a
 * **split** (a share for each tier that counts, adding up to exactly 100%), and a question can carry one of its
 * own. A period **uses tiers** when some section, or some question of the period, has a split. Which people sit
 * in each tier starts from the reporting line and can be changed for one person in one period.
 *
 * ## Every sentence is the server's
 *
 * A warning for an empty spot, the sentence that says how a score was combined, the note about what the split does
 * not reach, and every refusal are shown **as they came**. Nothing on this side works out a tier, a share or a
 * score. The one rule written here is the sum of a split (`splitProblem`), in the server's own words, so a total
 * is said while somebody is still typing; the server checks it as well and its sentence is what is shown when it
 * refuses.
 *
 * ## Absent is not "no tiers"
 *
 * Everything is optional on the wire and a missing field claims nothing. A 404 is a server that predates tiers:
 * no control is drawn for it. A period whose read says `inUse: false` has no tiers and says why, in the server's
 * words, and a reader that cannot be read is a failed read and never "nobody is in a tier".
 */

export type Tier = "MANAGER" | "TEAM_LEAD" | "MANAGEMENT";

/** The fixed order the tiers are always listed in. */
export const TIERS: readonly Tier[] = ["MANAGER", "TEAM_LEAD", "MANAGEMENT"];

export const TIER_LABEL: Record<Tier, string> = {
  MANAGER: "Manager",
  TEAM_LEAD: "Team lead",
  MANAGEMENT: "Management",
};

/** A share for each tier that counts, in basis points. A tier left out does not count. */
export type ApiTierSplit = Partial<Record<Tier, number>>;

export const isTier = (value: unknown): value is Tier =>
  typeof value === "string" && (TIERS as readonly string[]).includes(value);

/* ------------------------------------------------------------ the splits */

export type ApiTierSectionState = {
  sectionId: string;
  name: string;
  order: number;
  /** A section not asked of the manager cannot have a split. */
  askedOfManager: boolean;
  /** `null` is no split: its figures combine by each appraiser's own share. */
  split: ApiTierSplit | null;
};

export type ApiTierSplits = {
  /** The reader holds `MANAGE_SETTINGS`. */
  editable: boolean;
  tiers: { tier: Tier; label: string; help: string | null }[];
  sections: ApiTierSectionState[];
};

/* ------------------------------------------------------------- a period */

export type ApiTierPerson = {
  appraiserId: string;
  name: string;
  jobTitle: string;
  /** Where they come from: the reporting line, their team, the head standing in, or somebody's choice. */
  from: "REPORTING_LINE" | "TEAM" | "DEPARTMENT_HEAD" | "CHOSEN";
  /** False for somebody the reporting line would put here on a draft, written when the period starts. */
  stored: boolean;
  reviewId: string | null;
  submitted: boolean;
  unavailable: boolean;
};

export type ApiTierInRow = {
  tier: Tier;
  label: string;
  people: ApiTierPerson[];
  /** Somebody chose the people here: the reporting line no longer decides this tier. */
  chosen: boolean;
  /** Nobody in it can answer. */
  empty: boolean;
};

export type ApiTierMapRow = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  tiers: ApiTierInRow[];
  /** Their appraisers were set one by one, so they count as the manager tier. */
  setOneByOne: boolean;
  warnings: { tier: Tier; message: string }[];
};

export type ApiTierMap = {
  cycleId: string;
  cycleName: string;
  stage: string;
  started: boolean;
  /** The reader may change a person's tiers: `MANAGE_SETTINGS`, and the period is not published. */
  editable: boolean;
  /** Whether this period uses tiers at all. */
  inUse: boolean;
  /** The tiers it uses, in the fixed order. */
  used: Tier[];
  tiers: { tier: Tier; label: string; help: string | null; used: boolean }[];
  /** The sections it splits, as it reads them: the company's while a draft, what it froze once started. */
  splits: { sectionId: string; name: string; split: ApiTierSplit }[];
  questionSplits: number;
  rows: ApiTierMapRow[];
  counts: {
    people: number;
    withWarnings: number;
    empty: Record<Tier, number>;
  } | null;
  /** One sentence for the whole period, or `null` when every spot is filled. The server's. */
  summary: string | null;
  /** What the split does not reach. The server's words. */
  notes: string[];
  /** When the period uses no tiers: why. The server's words. */
  sentence: string | null;
};

/** What `PUT .../appraiser-tiers/:employeeId` answers. */
export type ApiTierWrite = {
  subjectId: string;
  row: ApiTierMapRow | null;
  formsCreated: number;
  removed: number;
};

/** The body of that write: for each tier named, the people, or `null` to go back to the reporting line. */
export type ApiTierBody = Partial<Record<Tier, string[] | null>>;

/* -------------------------------------------------- on a score, and a review */

export type ApiTierShareLine = {
  tier: Tier;
  label: string;
  shareBp: number;
  /** What it counted for once a tier nobody answered had dropped out. */
  countedBp: number;
  answers: number;
};

/** How one section's (or one question's) figure was combined across its tiers: the server's words. */
export type ApiTierExplanation = {
  kind: "SECTION" | "QUESTION";
  sectionId: string;
  questionId: string | null;
  name: string;
  lines: ApiTierShareLine[];
  sentence: string;
};

/* --------------------------------------------------------------- the rule */

/**
 * The sentence a split is refused with, or `null` when it makes 100% exactly. **The server's words** (it checks
 * the same rule), so the refusal is the same sentence whether it is said here while somebody types or arrives
 * from the server.
 */
export function splitProblem(split: ApiTierSplit): string | null {
  const shares = TIERS.flatMap((tier) =>
    split[tier] === undefined ? [] : [split[tier] as number],
  );
  if (shares.length === 0)
    return "Choose at least one tier for the split, or remove it.";
  if (shares.some((share) => !Number.isInteger(share)))
    return "A tier's share has to be a whole number of basis points.";
  if (shares.some((share) => share <= 0))
    return "Each tier in a split needs a share above 0%. Leave a tier out to take it out of the split.";
  const total = shares.reduce((sum, share) => sum + share, 0);
  if (total === 10_000) return null;
  return `The tiers add up to ${weightLabel(total)}. They have to make 100% exactly, so a score can be explained. ${
    total < 10_000
      ? `Add ${weightLabel(10_000 - total)}.`
      : `Take off ${weightLabel(total - 10_000)}.`
  }`;
}

/** The tiers a split lists, in the fixed order. */
export const tiersOfSplit = (split: ApiTierSplit): Tier[] =>
  TIERS.filter((tier) => split[tier] !== undefined);

/** A split in words, in the fixed order: `Manager 30%, Team lead 30% and Management 40%`. */
export function splitWords(split: ApiTierSplit): string {
  const parts = tiersOfSplit(split).map(
    (tier) => `${TIER_LABEL[tier]} ${weightLabel(split[tier] as number)}`,
  );
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1] as string}`;
}

/* ------------------------------------------------------------- the readers */

type Raw = Record<string, unknown>;

const obj = (value: unknown): Raw =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Raw)
    : {};
const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? (value as unknown[]) : [];
const str = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

/** A split, or `null` for anything that is not one. A split that cannot be read is no split. */
export function toSplit(raw: unknown): ApiTierSplit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: ApiTierSplit = {};
  for (const [key, value] of Object.entries(raw as Raw)) {
    if (!isTier(key) || typeof value !== "number") return null;
    out[key] = value;
  }
  return tiersOfSplit(out).length > 0 ? out : null;
}

export function toTierSplits(raw: unknown): ApiTierSplits | null {
  const row = obj(raw);
  if (!Array.isArray(row["sections"])) return null;
  return {
    editable: row["editable"] === true,
    tiers: list(row["tiers"]).flatMap((item) => {
      const one = obj(item);
      return isTier(one["tier"]) && str(one["label"]) !== null
        ? [
            {
              tier: one["tier"],
              label: one["label"] as string,
              help: str(one["help"]),
            },
          ]
        : [];
    }),
    sections: list(row["sections"]).flatMap((item) => {
      const one = obj(item);
      const sectionId = str(one["sectionId"]);
      const name = str(one["name"]);
      if (sectionId === null || name === null) return [];
      return [
        {
          sectionId,
          name,
          order: typeof one["order"] === "number" ? one["order"] : 0,
          askedOfManager: one["askedOfManager"] === true,
          split: toSplit(one["split"]),
        },
      ];
    }),
  };
}

export function toSectionState(raw: unknown): ApiTierSectionState | null {
  const one = obj(raw);
  const sectionId = str(one["sectionId"]);
  const name = str(one["name"]);
  if (sectionId === null || name === null) return null;
  return {
    sectionId,
    name,
    order: typeof one["order"] === "number" ? one["order"] : 0,
    askedOfManager: one["askedOfManager"] === true,
    split: toSplit(one["split"]),
  };
}

function toPerson(raw: unknown): ApiTierPerson | null {
  const one = obj(raw);
  const appraiserId = str(one["appraiserId"]);
  const name = str(one["name"]);
  if (appraiserId === null || name === null) return null;
  const from = one["from"];
  return {
    appraiserId,
    name,
    jobTitle: typeof one["jobTitle"] === "string" ? one["jobTitle"] : "",
    from:
      from === "REPORTING_LINE" ||
      from === "TEAM" ||
      from === "DEPARTMENT_HEAD" ||
      from === "CHOSEN"
        ? from
        : "CHOSEN",
    stored: one["stored"] === true,
    reviewId: str(one["reviewId"]),
    submitted: one["submitted"] === true,
    unavailable: one["unavailable"] === true,
  };
}

export function toTierRow(raw: unknown): ApiTierMapRow | null {
  const row = obj(raw);
  const employeeId = str(row["employeeId"]);
  const employeeName = str(row["employeeName"]);
  if (employeeId === null || employeeName === null) return null;
  return {
    employeeId,
    employeeName,
    jobTitle: typeof row["jobTitle"] === "string" ? row["jobTitle"] : "",
    departmentId: str(row["departmentId"]),
    departmentName: str(row["departmentName"]),
    tiers: list(row["tiers"]).flatMap((item) => {
      const one = obj(item);
      const tier = one["tier"];
      if (!isTier(tier)) return [];
      return [
        {
          tier,
          label: str(one["label"]) ?? TIER_LABEL[tier],
          people: list(one["people"]).flatMap((p) => toPerson(p) ?? []),
          chosen: one["chosen"] === true,
          empty: one["empty"] === true,
        },
      ];
    }),
    setOneByOne: row["setOneByOne"] === true,
    warnings: list(row["warnings"]).flatMap((item) => {
      const one = obj(item);
      const message = str(one["message"]);
      return isTier(one["tier"]) && message !== null
        ? [{ tier: one["tier"], message }]
        : [];
    }),
  };
}

export function toTierMap(raw: unknown): ApiTierMap | null {
  const row = obj(raw);
  const cycleId = str(row["cycleId"]);
  if (cycleId === null || typeof row["inUse"] !== "boolean") return null;
  const counts = obj(row["counts"]);
  const empty = obj(counts["empty"]);
  return {
    cycleId,
    cycleName: str(row["cycleName"]) ?? "",
    stage: str(row["stage"]) ?? "",
    started: row["started"] === true,
    editable: row["editable"] === true,
    inUse: row["inUse"],
    used: list(row["used"]).filter(isTier),
    tiers: list(row["tiers"]).flatMap((item) => {
      const one = obj(item);
      return isTier(one["tier"])
        ? [
            {
              tier: one["tier"],
              label: str(one["label"]) ?? TIER_LABEL[one["tier"]],
              help: str(one["help"]),
              used: one["used"] === true,
            },
          ]
        : [];
    }),
    splits: list(row["splits"]).flatMap((item) => {
      const one = obj(item);
      const sectionId = str(one["sectionId"]);
      const name = str(one["name"]);
      const split = toSplit(one["split"]);
      return sectionId !== null && name !== null && split !== null
        ? [{ sectionId, name, split }]
        : [];
    }),
    questionSplits:
      typeof row["questionSplits"] === "number" ? row["questionSplits"] : 0,
    rows: list(row["rows"]).flatMap((item) => toTierRow(item) ?? []),
    counts:
      typeof counts["people"] === "number"
        ? {
            people: counts["people"],
            withWarnings:
              typeof counts["withWarnings"] === "number"
                ? counts["withWarnings"]
                : 0,
            empty: {
              MANAGER:
                typeof empty["MANAGER"] === "number" ? empty["MANAGER"] : 0,
              TEAM_LEAD:
                typeof empty["TEAM_LEAD"] === "number" ? empty["TEAM_LEAD"] : 0,
              MANAGEMENT:
                typeof empty["MANAGEMENT"] === "number"
                  ? empty["MANAGEMENT"]
                  : 0,
            },
          }
        : null,
    summary: str(row["summary"]),
    notes: list(row["notes"]).flatMap((item) => str(item) ?? []),
    sentence: str(row["sentence"]),
  };
}

/** How a figure was combined across tiers, or `null` where the server said nothing readable. */
export function toTierExplanations(raw: unknown): ApiTierExplanation[] {
  return list(raw).flatMap((item) => {
    const one = obj(item);
    const kind = one["kind"];
    const sectionId = str(one["sectionId"]);
    const name = str(one["name"]);
    const sentence = str(one["sentence"]);
    if ((kind !== "SECTION" && kind !== "QUESTION") || sectionId === null)
      return [];
    if (name === null || sentence === null) return [];
    return [
      {
        kind,
        sectionId,
        questionId: str(one["questionId"]),
        name,
        sentence,
        lines: list(one["lines"]).flatMap((line) => {
          const l = obj(line);
          return isTier(l["tier"]) &&
            typeof l["shareBp"] === "number" &&
            typeof l["countedBp"] === "number" &&
            typeof l["answers"] === "number"
            ? [
                {
                  tier: l["tier"],
                  label: str(l["label"]) ?? TIER_LABEL[l["tier"]],
                  shareBp: l["shareBp"],
                  countedBp: l["countedBp"],
                  answers: l["answers"],
                },
              ]
            : [];
        }),
      },
    ];
  });
}

/* --------------------------------------------------------------- the calls */

const signalOf = (signal?: AbortSignal) => (signal ? { signal } : {});

export const appraiserTiersApi = {
  /** The company's section splits. Open to everybody. A 404 is a server that predates tiers. */
  splits: async (signal?: AbortSignal): Promise<ApiTierSplits | null> =>
    toTierSplits(
      await request<unknown>("/performance/appraiser-tiers/splits", {
        ...signalOf(signal),
      }),
    ),

  /** Set one section's split whole, or remove it with `null`. Resolves the section's new state. */
  setSplit: async (
    sectionId: string,
    split: ApiTierSplit | null,
  ): Promise<ApiTierSectionState | null> =>
    toSectionState(
      await request<unknown>(
        `/performance/appraiser-tiers/splits/${sectionId}`,
        { method: "PUT", body: { split } },
      ),
    ),

  /** A question's own split, or `null` to use its section's. A draft period only. */
  setQuestionSplit: async (
    questionId: string,
    split: ApiTierSplit | null,
  ): Promise<{ questionId: string; split: ApiTierSplit | null }> => {
    const raw = obj(
      await request<unknown>(
        `/performance/questions/${questionId}/tier-split`,
        {
          method: "PUT",
          body: { split },
        },
      ),
    );
    return { questionId, split: toSplit(raw["split"]) };
  },

  /** Who is in each tier for each person in a period. A 404 is a server that predates tiers. */
  map: async (
    cycleId: string,
    params: { exceptionsOnly?: boolean } = {},
    signal?: AbortSignal,
  ): Promise<ApiTierMap | null> =>
    toTierMap(
      await request<unknown>(`/performance/cycles/${cycleId}/appraiser-tiers`, {
        ...(params.exceptionsOnly ? { query: { exceptionsOnly: "true" } } : {}),
        ...signalOf(signal),
      }),
    ),

  /** The people in each tier named, or `null` for a tier to go back to the reporting line. */
  setTiers: async (
    cycleId: string,
    employeeId: string,
    tiers: ApiTierBody,
  ): Promise<ApiTierWrite> => {
    const raw = obj(
      await request<unknown>(
        `/performance/cycles/${cycleId}/appraiser-tiers/${employeeId}`,
        { method: "PUT", body: { tiers } },
      ),
    );
    return {
      subjectId: str(raw["subjectId"]) ?? employeeId,
      row: toTierRow(raw["row"]),
      formsCreated:
        typeof raw["formsCreated"] === "number" ? raw["formsCreated"] : 0,
      removed: typeof raw["removed"] === "number" ? raw["removed"] : 0,
    };
  },
};
