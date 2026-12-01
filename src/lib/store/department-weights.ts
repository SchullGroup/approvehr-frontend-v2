"use client";

import { useCallback, useState } from "react";
import type { ApiError } from "@/lib/api/client";
import {
  departmentWeightsApi,
  type ApiDepartmentBody,
  type ApiDepartmentWeights,
  type ApiDepartmentWeightsState,
} from "@/lib/api/department-weights";
import { kindOf } from "@/lib/api/failure";
import type { ApiStructureCheck } from "@/lib/api/performance";
import { useSession } from "@/lib/store/session";
import { useFetched } from "@/lib/use-fetched";
import { useHeld } from "@/lib/use-held";

/**
 * Weights per department: the company's set, each department's state, and the three things HR can do
 * to a department (check a set, save it, go back to the company's).
 *
 * ## Three states that are not "every department follows the company"
 *
 * `view` is `null` while the read is on its way, when it failed, **and on a server that predates it**
 * (the read is a 404, `predates`), and with no server at all. A screen draws a list for none of them:
 * a department that is not there is not one that follows the company. `LoadState` says which of
 * loading and failed it is; `predates` is the one a settings tab words differently.
 *
 * ## No demo version
 *
 * Weights per department move a score, and a set kept in a browser would move none: the same
 * reasoning that keeps every other setting that changes a score off the demo. Not connected means no
 * request and no list.
 *
 * ## A write never blanks the screen
 *
 * A save, or a reset, answers the department's own new state. That answer is **published** into the
 * view the screen is drawing at once, so the page the person is on shows what the server says without
 * a loading state, and the whole view is then read again (the comparability sentence and every other
 * department's state may have moved). The last complete view is held while that read is on its way, and
 * the published one stands in only until it lands: the moment a fresh read arrives it replaces both, so
 * an older answer never covers a newer one.
 *
 * Failures are thrown, for the screen that asked to say in the server's own words.
 */
export function useDepartmentWeights(): {
  view: ApiDepartmentWeights | null;
  loading: boolean;
  error: ApiError | null;
  /** A server that has no department weights: its 404. */
  predates: boolean;
  /** Connected: the only way to have any. */
  connected: boolean;
  reload: () => void;
  check: (
    departmentId: string,
    body: ApiDepartmentBody,
    signal?: AbortSignal,
  ) => Promise<ApiStructureCheck>;
  save: (
    departmentId: string,
    body: ApiDepartmentBody,
  ) => Promise<ApiDepartmentWeightsState | null>;
  reset: (departmentId: string) => Promise<ApiDepartmentWeightsState | null>;
} {
  const { isConnected } = useSession();
  const load = useCallback(async (signal: AbortSignal) => {
    const read = await departmentWeightsApi.read(signal);
    /* An answer this side cannot read is a failed read, not an empty company. */
    if (read === null)
      throw new Error("The department weights were unreadable.");
    return read;
  }, []);
  const fetched = useFetched<ApiDepartmentWeights>(
    "department-weights",
    isConnected,
    load,
  );
  const { reload } = fetched;
  const live = fetched.data;
  const held = useHeld(live, live !== null);
  /* What a write answered, and the read it was made over. It stands in only while no read has arrived
     since: a fresh one is a different `held`, and this no longer applies. */
  const [published, setPublished] = useState<{
    over: ApiDepartmentWeights | null;
    view: ApiDepartmentWeights;
  } | null>(null);
  const view =
    live ??
    (published !== null && published.over === held ? published.view : held);

  const predates =
    fetched.error !== null && kindOf(fetched.error) === "missing";

  const publish = useCallback(
    (state: ApiDepartmentWeightsState | null) => {
      if (state === null) {
        reload();
        return;
      }
      if (held !== null) {
        setPublished({
          over: held,
          view: {
            ...held,
            departments: held.departments.map((one) =>
              one.departmentId === state.departmentId ? state : one,
            ),
          },
        });
      }
      reload();
    },
    [held, reload],
  );

  return {
    view: isConnected ? view : null,
    loading: isConnected ? fetched.loading && view === null : false,
    error: isConnected && !predates ? fetched.error : null,
    predates: isConnected && predates,
    connected: isConnected,
    reload,
    check: useCallback(
      (departmentId: string, body: ApiDepartmentBody, signal?: AbortSignal) =>
        departmentWeightsApi.check(departmentId, body, signal),
      [],
    ),
    save: useCallback(
      async (departmentId: string, body: ApiDepartmentBody) => {
        const state = await departmentWeightsApi.save(departmentId, body);
        publish(state);
        return state;
      },
      [publish],
    ),
    reset: useCallback(
      async (departmentId: string) => {
        const state = await departmentWeightsApi.reset(departmentId);
        publish(state);
        return state;
      },
      [publish],
    ),
  };
}
