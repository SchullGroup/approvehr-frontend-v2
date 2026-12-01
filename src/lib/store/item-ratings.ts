"use client";

import { useCallback } from "react";
import type { ApiError } from "@/lib/api/client";
import type {
  ApiCompetency,
  ApiSection,
  SubsectionAudience,
} from "@/lib/api/performance";
import {
  sectionRatingApi,
  type SectionRateBody,
} from "@/lib/api/section-rating";
import { useFetched } from "@/lib/use-fetched";
import { useSession } from "./session";

/**
 * The reads and writes of a section's own overall rating (Phase 4c).
 *
 * ## Connected only, and nothing is claimed offline
 *
 * A section worked out from its overall rating is a setting that changes a score, and a rating
 * recorded for it is the assessment of record about a named person. There is no demo version of
 * either: a locally kept one would move no score on any screen and would be the green "Paid" over money
 * nobody moved. Offline every read here is empty and every write refuses, with the reason, and an
 * empty read is "the server has not said", never "there are none".
 */

const OFFLINE = (what: string) =>
  new Error(
    `${what} needs the API: it changes how a score is worked out, and one kept in this browser would reach nobody's.`,
  );

/**
 * What Record a level reads about a period's items: the sections and the subsections, each with what it
 * is worked out from and whether the period already asks it on the review form.
 *
 * Read **for the period** when there is one (`cycleId`), because the flags are the period's own, and
 * for the company's saved setting when there is not. `null` while a read has not answered or failed
 * and offline: a screen that is told nothing offers what it always offered, and says nothing about a
 * flag it was not given.
 */
export function useRecordableItems(
  cycleId: string | null,
  /**
   * Whether to ask at all. The dialog that reads this stays mounted while it is closed, so it asks only
   * while it is open: a screen that never opens it should not read two lists for it.
   */
  open = true,
): {
  sections: ApiSection[] | null;
  competencies: ApiCompetency[] | null;
  loading: boolean;
  error: ApiError | null;
} {
  const session = useSession();
  const isConnected = session.isConnected && open;
  const key = cycleId ?? "none";

  const loadSections = useCallback(
    (signal: AbortSignal) => sectionRatingApi.sections(cycleId, signal),
    [cycleId],
  );
  const loadCompetencies = useCallback(
    async (signal: AbortSignal) =>
      (await sectionRatingApi.competencies(cycleId, signal)).data,
    [cycleId],
  );
  const sections = useFetched<ApiSection[]>(
    `recordable-sections|${key}`,
    isConnected,
    loadSections,
  );
  const competencies = useFetched<ApiCompetency[]>(
    `recordable-competencies|${key}`,
    isConnected,
    loadCompetencies,
  );

  return {
    sections: isConnected ? sections.data : null,
    competencies: isConnected ? competencies.data : null,
    loading: isConnected && (sections.loading || competencies.loading),
    error: isConnected ? (sections.error ?? competencies.error) : null,
  };
}

/**
 * The sections as one period reads them: what each is worked out from, and whether the period asks
 * its overall rating on the review form. For the period page, which offers the sections that have
 * an overall rating to ask.
 */
export function usePeriodSections(cycleId: string | null): {
  sections: ApiSection[];
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
} {
  const { isConnected } = useSession();
  const active = isConnected && cycleId !== null;
  const load = useCallback(
    (signal: AbortSignal) => sectionRatingApi.sections(cycleId, signal),
    [cycleId],
  );
  const fetched = useFetched<ApiSection[]>(
    `period-sections|${cycleId ?? "none"}`,
    active,
    load,
  );
  return {
    sections: active ? (fetched.data ?? []) : [],
    loading: active ? fetched.loading : false,
    error: active ? fetched.error : null,
    reload: fetched.reload,
  };
}

/** Recording a section's overall rating. Connected only. */
export function useSectionRating() {
  const { isConnected } = useSession();
  return {
    editable: isConnected,
    rate: useCallback(
      async (sectionId: string, body: SectionRateBody) => {
        if (!isConnected) throw OFFLINE("Recording a section's overall rating");
        return sectionRatingApi.rate(sectionId, body);
      },
      [isConnected],
    ),
  };
}

/** Putting a section's overall rating on a draft period's review form, and taking it off. */
export function useSectionAsk() {
  const { isConnected } = useSession();
  return {
    editable: isConnected,
    ask: useCallback(
      async (
        cycleId: string,
        sectionId: string,
        askedOf: SubsectionAudience[],
      ) => {
        if (!isConnected) throw OFFLINE("Asking a section's overall rating");
        return sectionRatingApi.ask(cycleId, sectionId, askedOf);
      },
      [isConnected],
    ),
    stop: useCallback(
      async (cycleId: string, sectionId: string) => {
        if (!isConnected) throw OFFLINE("Asking a section's overall rating");
        return sectionRatingApi.stopAsking(cycleId, sectionId);
      },
      [isConnected],
    ),
  };
}
