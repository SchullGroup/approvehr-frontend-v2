"use client";

import { request } from "@/lib/api/client";
import type {
  ApiScoringPreview,
  ApiScoringStructure,
  ApiStructureAppraisal,
  ApiStructureProblem,
  ReviewCycleStage,
} from "@/lib/api/performance";

/**
 * A period's Advanced settings and the server's explanation of how a score is made
 * (`/api/v1/performance/cycles/:id/advanced-settings` and `/api/v1/performance/how-it-works`).
 *
 * Typed wrappers only: no React, no state, no rule. **The server writes every sentence in this file's
 * types** (`lockedWords`, `companyOnlyWords`, `startRefusal`, every problem, the whole explanation) and
 * the screens draw them as they came. Nothing here works out whether a set of weights is valid or what
 * a score comes to.
 *
 * ## A period holds sets, not single weights
 *
 * A setting that has to add up (the three appraisal weights, the sections under one appraisal, the
 * subsections inside one section) is changed **as a whole set**: a weight on its own cannot be left to
 * follow the company, because the company moving one of three would make the period's three add up to
 * something else. So a key is the set, and a change sends the set.
 *
 * ## Absent is not "company"
 *
 * `source` is `COMPANY`, `PERIOD`, or **null** (a started period that began before the server recorded
 * what it had changed). Null is "the server does not know", and it is never drawn as either word.
 */

/** Whose value a key reads: the company's, or one this period changed. Null when the server does not know. */
export type AdvancedSource = "COMPANY" | "PERIOD" | null;

/** One setting a period can change, with what it reads now and (on a draft) what a reset goes back to. */
export type ApiAdvancedKey = {
  /** The same string in the read, the write and the reset. */
  key: string;
  /** The server's name for it. */
  label: string;
  source: AdvancedSource;
  /** Its value, in the shape the write takes. Held as `unknown`: `lib/performance/advanced-settings.ts` reads it. */
  value: unknown;
  /** Only while the period follows a changed key on a draft: what a reset goes back to. */
  companyValue?: unknown;
};

/**
 * The resolved structure, in the shape `GET /scoring-structure` sends, without the company-only
 * fields. Everything the company's own structure carries that a period does not is optional.
 */
export type ApiAdvancedStructure = {
  useSubsections: boolean;
  weightSubsections: boolean;
  appraisalsTotalBp: number;
  appraisals: ApiStructureAppraisal[];
} & Partial<
  Pick<ApiScoringStructure, "model" | "origin" | "editedAt" | "conversion">
>;

export type ApiAdvancedSettings = {
  cycle: { id: string; name: string; stage: ReviewCycleStage };
  /** A draft, and the caller holds `MANAGE_SETTINGS`. */
  editable: boolean;
  /** The server's sentence once the period has started; null while it is a draft. */
  lockedWords: string | null;
  /** `period`: the company's live settings with this period's changes on top. `snapshot`: frozen at Start. */
  from: "period" | "snapshot";
  structure: ApiAdvancedStructure;
  keys: ApiAdvancedKey[];
  /** How many keys are `PERIOD`. */
  overridden: number;
  /** The server's one sentence about what a period cannot change. */
  companyOnlyWords: string;
  /** The server's problems with the resolved set. */
  problems: ApiStructureProblem[];
  /** What pressing Start would say right now, on a draft. */
  startRefusal: string | null;
  /** What counts towards the score. Null without `MANAGE_SETTINGS`. */
  preview: ApiScoringPreview | null;
};

/** One change in a write: a key and its whole value. */
export type AdvancedChange = { key: string; value: unknown };

export type ApiAdvancedCheck = {
  /** No blocker. A warning does not stop a save. */
  ok: boolean;
  problems: ApiStructureProblem[];
  /** What pressing Start would say for what a save would leave. */
  startRefusal: string | null;
};

/* ------------------------------------------------------------- how it works */

/** The server's explanation of how a score is made. Every sentence is its own and is drawn verbatim. */
export type ApiHowSubsection = {
  competencyId: string;
  name: string;
  sentences: string[];
};

export type ApiHowSection = {
  sectionId: string;
  name: string;
  weightBp?: number;
  sentences: string[];
  subsections: ApiHowSubsection[];
};

export type ApiHowAppraisal = {
  appraisal: "RESULTS" | "MANAGER" | "SELF";
  label: string;
  weightBp: number;
  sentences: string[];
  sections: ApiHowSection[];
};

export type ApiHowItWorks = {
  scope: "company" | "period";
  cycle: { id: string; name: string; stage: ReviewCycleStage } | null;
  /** `saved` the company's saved settings; `period` a draft with its changes; `snapshot` frozen at Start; `oldMaths` a period scored before the structure existed. */
  basis: "saved" | "period" | "snapshot" | "oldMaths";
  summary: string;
  appraisals: ApiHowAppraisal[];
  /** A period scored on the old maths: the parts it was scored on, each with the share it had. Absent otherwise. */
  parts?: { label: string; weightBp: number }[];
  /** What holds everywhere. */
  rules: string[];
  /**
   * What a period changed from the company, one sentence for each ("Changed for this period: ..."). Empty
   * for the company. **Null when a started period's record does not say**, which is not "nothing changed".
   */
  changed: string[] | null;
};

const signalOf = (signal?: AbortSignal) => (signal ? { signal } : {});

export const advancedSettingsApi = {
  /** Any signed-in user. A 404 is a server that predates it; a 409 is a started period on the old maths. */
  read: (cycleId: string, signal?: AbortSignal) =>
    request<ApiAdvancedSettings>(
      `/performance/cycles/${encodeURIComponent(cycleId)}/advanced-settings`,
      signalOf(signal),
    ),

  /** `MANAGE_SETTINGS`. Changes one or more keys, each as a whole value; answers the read. A 422 is the check's own sentence. */
  save: (cycleId: string, changes: AdvancedChange[]) =>
    request<ApiAdvancedSettings>(
      `/performance/cycles/${encodeURIComponent(cycleId)}/advanced-settings`,
      { method: "PUT", body: { changes } },
    ),

  /** A dry run of Save: the same body, nothing written. */
  check: (cycleId: string, changes: AdvancedChange[], signal?: AbortSignal) =>
    request<ApiAdvancedCheck>(
      `/performance/cycles/${encodeURIComponent(cycleId)}/advanced-settings/check`,
      { method: "POST", body: { changes }, ...signalOf(signal) },
    ),

  /** Makes one key follow the company again. Never refused for what is wrong elsewhere. */
  reset: (cycleId: string, key: string) =>
    request<ApiAdvancedSettings>(
      `/performance/cycles/${encodeURIComponent(cycleId)}/advanced-settings/${encodeURIComponent(key)}`,
      { method: "DELETE" },
    ),

  /** Any signed-in user. With a period it describes that period; without one, the company's saved settings. */
  howItWorks: (cycleId?: string, signal?: AbortSignal) =>
    request<ApiHowItWorks>(
      cycleId
        ? `/performance/how-it-works?cycleId=${encodeURIComponent(cycleId)}`
        : "/performance/how-it-works",
      signalOf(signal),
    ),
};
