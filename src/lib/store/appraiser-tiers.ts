"use client";

import { useCallback, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { kindOf } from "@/lib/api/failure";
import {
  appraiserTiersApi,
  type ApiTierBody,
  type ApiTierMap,
  type ApiTierSectionState,
  type ApiTierSplit,
  type ApiTierSplits,
  type ApiTierWrite,
} from "@/lib/api/appraiser-tiers";
import { useSession } from "@/lib/store/session";
import { createSharedResource } from "@/lib/shared-resource";
import { useFetched } from "@/lib/use-fetched";
import { useHeld } from "@/lib/use-held";

/**
 * The company's section splits, fetched once per session however many section cards ask, and a period's tiers.
 *
 * ## The splits: one cache, and the value is the outcome
 *
 * Every section on the Sections page shows its own split, so a card per section asking for it would be a request
 * per section. One shared answer, and a write publishes the server's own reply into it so every card updates in the
 * same tick without a loading state. The fetcher resolves `{ view, error }` rather than rejecting, because a
 * shared resource caches what it resolves and a rejection would arrive as `null`, and `null` here would read as
 * "no section has a split": a false claim about how a company's scores are made. The server's own sentence has to
 * survive, so it travels in the value.
 *
 * ## No demo version
 *
 * A split moves a score, and one kept in a browser would move none: the same reasoning that keeps every other
 * setting that changes a score off the demo. Not connected means no request and nothing drawn.
 *
 * Failures are thrown, for the screen that asked to say in the server's own words.
 */

export type TierSplitsOutcome = {
  view: ApiTierSplits | null;
  error: ApiError | null;
};

const SPLITS_KEY = "splits";

export const tierSplitsResource = createSharedResource<TierSplitsOutcome>(
  async (_key, signal) => {
    try {
      const view = await appraiserTiersApi.splits(signal);
      if (view === null)
        return {
          view: null,
          error: new ApiError(
            0,
            "unreadable",
            "The appraiser tiers could not be read. Try again.",
          ),
        };
      return { view, error: null };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        throw error;
      return {
        view: null,
        error:
          error instanceof ApiError
            ? error
            : new ApiError(0, "unknown", "Something went wrong. Try again."),
      };
    }
  },
);

export function useTierSplits(): {
  view: ApiTierSplits | null;
  /** The answer is on its way. */
  loading: boolean;
  /** A server that has no tiers: its 404. Nothing is drawn for it. */
  predates: boolean;
  error: ApiError | null;
  connected: boolean;
  reload: () => void;
  /** The state of one section, or `null` for one the server did not list. */
  sectionOf: (sectionId: string) => ApiTierSectionState | null;
  /** Whether any section has a split. `null` while that is not known. */
  anySplit: boolean | null;
  /** Set one section's split whole, or remove it with `null`. */
  save: (
    sectionId: string,
    split: ApiTierSplit | null,
  ) => Promise<ApiTierSectionState | null>;
} {
  const { isConnected } = useSession();
  const outcome = tierSplitsResource.use(isConnected ? SPLITS_KEY : null);
  const view = outcome?.view ?? null;
  const error = outcome?.error ?? null;
  const predates = error !== null && kindOf(error) === "missing";

  const reload = useCallback(() => tierSplitsResource.refresh(SPLITS_KEY), []);
  const save = useCallback(
    async (sectionId: string, split: ApiTierSplit | null) => {
      const state = await appraiserTiersApi.setSplit(sectionId, split);
      if (state === null || view === null) {
        reload();
        return state;
      }
      tierSplitsResource.set(SPLITS_KEY, {
        view: {
          ...view,
          sections: view.sections.map((one) =>
            one.sectionId === state.sectionId ? state : one,
          ),
        },
        error: null,
      });
      return state;
    },
    [view, reload],
  );

  return {
    view: isConnected ? view : null,
    loading: isConnected && outcome === null,
    predates: isConnected && predates,
    error: isConnected && !predates ? error : null,
    connected: isConnected,
    reload,
    sectionOf: (sectionId: string) =>
      view?.sections.find((one) => one.sectionId === sectionId) ?? null,
    anySplit:
      view === null ? null : view.sections.some((one) => one.split !== null),
    save,
  };
}

/**
 * Who is in each tier for each person in one period, and the one write that changes it.
 *
 * `map` is `null` while the read is on its way, when it failed, **and on a server that predates it** (a 404,
 * `predates`), and with no server at all: a screen draws nobody for any of them, and `LoadState` says which of
 * loading and failed it is. A write answers the person's own new row; it is **published** into the map the screen
 * is drawing at once, so the page does not flash a loading state, and the whole map is then read again (the
 * warnings count and every other row may have moved). The last complete map is held while that read is on its
 * way, and the published one stands in only until the fresh read lands.
 */
export function useAppraiserTiers(cycleId: string | null): {
  map: ApiTierMap | null;
  loading: boolean;
  error: ApiError | null;
  predates: boolean;
  reload: () => void;
  setTiers: (employeeId: string, tiers: ApiTierBody) => Promise<ApiTierWrite>;
} {
  const { isConnected } = useSession();
  const active = isConnected && cycleId !== null;
  const load = useCallback(
    async (signal: AbortSignal) => {
      const read = await appraiserTiersApi.map(cycleId as string, {}, signal);
      if (read === null)
        throw new Error("The appraiser tiers could not be read.");
      return read;
    },
    [cycleId],
  );
  const fetched = useFetched<ApiTierMap>(
    `appraiser-tiers:${cycleId ?? ""}`,
    active,
    load,
  );
  const { reload } = fetched;
  const live = fetched.data;
  const held = useHeld(live, live !== null);
  const [published, setPublished] = useState<{
    over: ApiTierMap | null;
    map: ApiTierMap;
  } | null>(null);
  const map =
    live ??
    (published !== null && published.over === held ? published.map : held);
  const predates =
    fetched.error !== null && kindOf(fetched.error) === "missing";

  const setTiers = useCallback(
    async (employeeId: string, tiers: ApiTierBody) => {
      const written = await appraiserTiersApi.setTiers(
        cycleId as string,
        employeeId,
        tiers,
      );
      if (held !== null && written.row !== null) {
        const row = written.row;
        setPublished({
          over: held,
          map: {
            ...held,
            rows: held.rows.map((one) =>
              one.employeeId === row.employeeId ? row : one,
            ),
          },
        });
      }
      reload();
      return written;
    },
    [cycleId, held, reload],
  );

  return {
    map: active ? map : null,
    loading: active ? fetched.loading && map === null : false,
    error: active && !predates ? fetched.error : null,
    predates: active && predates,
    reload,
    setTiers,
  };
}
