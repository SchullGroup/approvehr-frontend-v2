"use client";

import { request, requestPaged, type Paged } from "@/lib/api/client";
import type {
  ApiCompetency,
  ApiQuestion,
  ApiSection,
  SubsectionAudience,
  WorkedOutFrom,
} from "@/lib/api/performance";

/**
 * A section's own overall rating, and the reads Record a level makes about it (Phase 4c).
 *
 * A section can be **worked out from one overall rating of its own** instead of from what is under
 * it (`WorkedOutFrom`), as an appraisal and a subsection already could. That rating is a level on the
 * company's five rating names. It is given in one of two places: on the review form, where a period
 * asks it as a question (`ApiQuestion.answersSection`), or under Record a level, where a manager
 * records it for a period or as a standing record. Everything here is the wire's shape and nothing
 * more: this file works out no score and decides no rule.
 *
 * ## Every field is additive, and absent means the server did not say
 *
 * A server that predates 4c sends none of `workedOutFrom`, `answeredOnForm`, `sectionRows` or
 * `answersSection`, and every screen then behaves as it did: it offers a section nothing to record,
 * and says nothing about where a figure came from. Absent is **not** "worked out from its questions"
 * and **not** "not asked on the form".
 *
 * ## `answeredOnForm`
 *
 * Sent only on a list read for a period (`?cycleId=`). True means the period asks the item on its
 * review form, which is also exactly when a rating recorded for it here is refused (decision 6, kept
 * in one function on the server). The screen draws it as "Answered on the review form" and offers
 * nothing; it never works the flag out itself.
 */

/** What the two lists Record a level reads say about an item, for a period. */
export type ItemFlags = {
  /**
   * What the item's figure is worked out from: the period's own when the list was read for a period
   * (and absent for a period the new scoring rules do not apply to), the company's saved setting
   * otherwise. Absent means the server did not say.
   */
  workedOutFrom?: WorkedOutFrom;
  /** The period asks it on the review form. Present only on a list read for a period. */
  answeredOnForm?: boolean;
};

/**
 * One section worked out from its overall rating, on a person's own list, with the latest rating
 * recorded for it (`null` when none). `summary` still counts the competency rows only.
 */
export type ApiSectionRow = {
  sectionId: string;
  name: string;
  order: number;
  managersOnly: boolean;
  workedOutFrom: WorkedOutFrom;
  /** Always the company's five rating names. */
  scaleMax: number;
  /** `null` while nothing is recorded: never a nought. */
  level: number | null;
  note: string | null;
  ratedAt: string | null;
  answeredOnForm?: boolean;
};

/** What recording a section's rating answers with. */
export type ApiSectionRating = {
  id: string;
  sectionId: string;
  sectionName: string;
  employeeId: string;
  level: number;
  scaleMax: number;
  note: string | null;
  reviewCycleId: string | null;
  /** True when it replaced a rating recorded for the same person and period. */
  corrected: boolean;
  recordedAt: string;
};

export type SectionRateBody = {
  employeeId: string;
  /** 1 to the company's five rating names. A section has no target and no other kind of answer. */
  level: number;
  reviewCycleId?: string;
  note?: string;
};

export const sectionRatingApi = {
  /**
   * The sections, each with the period's `workedOutFrom` and `answeredOnForm` when a period is given
   * and the company's saved setting otherwise.
   */
  sections: (cycleId: string | null, signal?: AbortSignal) =>
    request<ApiSection[]>("/performance/sections", {
      ...(cycleId ? { query: { cycleId } } : {}),
      ...(signal ? { signal } : {}),
    }),

  /** The subsections (competencies), read the same way. */
  competencies: (
    cycleId: string | null,
    signal?: AbortSignal,
  ): Promise<Paged<ApiCompetency>> =>
    requestPaged<ApiCompetency>("/performance/competencies", {
      query: { pageSize: 100, ...(cycleId ? { cycleId } : {}) },
      ...(signal ? { signal } : {}),
    }),

  /**
   * Record a section's overall rating. The server checks the standing (a manager rates their own
   * reports, `EDIT_RECORDS` anybody, nobody themselves) and refuses, in its own sentence, a section
   * worked out from its questions, one the period asks on the review form, a managers-only section
   * for somebody who leads nobody, and one limited to other departments.
   */
  rate: (sectionId: string, body: SectionRateBody) =>
    request<ApiSectionRating>(`/performance/sections/${sectionId}/rate`, {
      method: "POST",
      body,
    }),

  /**
   * Put a section's overall rating on this period's review form, or change who is asked. Idempotent,
   * as asking a subsection is: it creates the question or moves `askedOf`. Only while the period is a
   * draft, and only by somebody who may manage settings.
   */
  ask: (cycleId: string, sectionId: string, askedOf: SubsectionAudience[]) =>
    request<ApiQuestion>(
      `/performance/cycles/${cycleId}/section-questions/${sectionId}`,
      { method: "PUT", body: { askedOf } },
    ),

  /** Stop asking it. Refused once anybody has answered it. The section and any rating are untouched. */
  stopAsking: (cycleId: string, sectionId: string) =>
    request<{ id: string; removed: boolean }>(
      `/performance/cycles/${cycleId}/section-questions/${sectionId}`,
      { method: "DELETE" },
    ),
};
