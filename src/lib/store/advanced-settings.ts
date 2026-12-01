"use client";

import { useCallback } from "react";
import {
  advancedSettingsApi,
  type AdvancedChange,
  type ApiAdvancedCheck,
  type ApiAdvancedSettings,
  type ApiHowItWorks,
} from "@/lib/api/advanced-settings";
import { kindOf } from "@/lib/api/failure";
import type { ApiError } from "@/lib/api/client";
import { useSession } from "@/lib/store/session";
import { useFetched } from "@/lib/use-fetched";
import { useHeld } from "@/lib/use-held";

/**
 * A period's Advanced settings, as one read the period page and the popup share.
 *
 * ## What the read can be, and what the page does with each
 *
 * | Read | Meaning | The page |
 * |---|---|---|
 * | `read` | a server that has it | the button, and the popup |
 * | `oldMaths` | a started period scored before the structure existed (409, with the server's sentence) | the button, and the popup says why there is nothing to show |
 * | `predates` | a server that does not have the route (404) | **no button**: absent is not "off" |
 * | `error` | anything else | the button, and the popup says the read failed, with a retry |
 *
 * A shape this side cannot read (no keys, no structure) is treated as `predates`: a button that opens a
 * popup of nothing would be a control with no outcome.
 *
 * ## It holds the last answer while the next one is on its way
 *
 * Saving or resetting reads the period again, and `useFetched` blanks its data while it does. The popup
 * keeps its form, so what it shows must not flicker to a skeleton under the person who just pressed
 * Save. The last complete answer is held for the length of a read and **dropped the moment a read
 * fails**: a held answer is never shown in place of a failed one.
 *
 * ## Writes read it again whether they worked or not
 *
 * A refusal usually means what is on screen is not what the server holds (somebody started the period in
 * another window), so the read is asked again either way and the caller shows the server's own sentence.
 */

type Readable = ApiAdvancedSettings;

/** Whether an answer has what the popup draws from. */
const readable = (data: unknown): data is Readable => {
  if (typeof data !== "object" || data === null) return false;
  const row = data as Partial<ApiAdvancedSettings>;
  return (
    Array.isArray(row.keys) &&
    typeof row.structure === "object" &&
    row.structure !== null &&
    Array.isArray(row.structure.appraisals) &&
    typeof row.cycle === "object" &&
    row.cycle !== null
  );
};

export function useAdvancedSettings(cycleId: string): {
  read: Readable | null;
  loading: boolean;
  /** A server that does not have the route, or sent something this side cannot read. */
  predates: boolean;
  /** The server's sentence for a started period scored on the old maths. */
  oldMaths: string | null;
  error: ApiError | null;
  reload: () => void;
  check: (
    changes: AdvancedChange[],
    signal: AbortSignal,
  ) => Promise<ApiAdvancedCheck>;
  save: (changes: AdvancedChange[]) => Promise<void>;
  reset: (key: string) => Promise<void>;
} {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) => advancedSettingsApi.read(cycleId, signal),
    [cycleId],
  );
  const fetched = useFetched<ApiAdvancedSettings>(
    `advanced-settings|${cycleId}`,
    isConnected,
    load,
  );
  const { reload } = fetched;

  const held = useHeld<ApiAdvancedSettings | null>(
    fetched.data,
    fetched.data !== null,
  );
  const error = isConnected ? fetched.error : null;
  const missing = error !== null && kindOf(error) === "missing";
  const oldMaths =
    error !== null && error.status === 409 && error.message.length > 0
      ? error.message
      : null;
  /* Held only for the length of a read, and for this period. */
  const shown =
    isConnected &&
    error === null &&
    held !== null &&
    held.cycle.id === cycleId
      ? held
      : null;
  const unreadable = shown !== null && !readable(shown);

  /* A write reads the period again whether it worked or not: a refusal usually means the screen is
     out of date. */
  const save = useCallback(
    async (changes: AdvancedChange[]) => {
      try {
        await advancedSettingsApi.save(cycleId, changes);
      } finally {
        reload();
      }
    },
    [cycleId, reload],
  );
  const reset = useCallback(
    async (key: string) => {
      try {
        await advancedSettingsApi.reset(cycleId, key);
      } finally {
        reload();
      }
    },
    [cycleId, reload],
  );
  const check = useCallback(
    (changes: AdvancedChange[], signal: AbortSignal) =>
      advancedSettingsApi.check(cycleId, changes, signal),
    [cycleId],
  );

  return {
    read: shown !== null && readable(shown) ? shown : null,
    loading: isConnected ? fetched.loading && shown === null : false,
    predates: isConnected && (missing || unreadable),
    oldMaths: isConnected ? oldMaths : null,
    error:
      isConnected && !missing && oldMaths === null ? error : null,
    reload,
    check,
    save,
    reset,
  };
}

/**
 * The server's explanation of how a score is made, for one period or, with none, the company's saved
 * settings. Mount it only where somebody is looking, so a reader who never opens it pays for no request.
 *
 * `absent` is every state in which there is no explanation to draw and nothing to wait for: no server,
 * a server that does not have the route (404), or an answer this side cannot read. The caller falls back
 * to the words it had. A failed read is `error` and is **not** absent, so a retry is offered instead of
 * the old words quietly standing in for a server that merely stumbled.
 */
export function useHowItWorks(cycleId: string | null): {
  data: ApiHowItWorks | null;
  loading: boolean;
  error: ApiError | null;
  absent: boolean;
  reload: () => void;
} {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) =>
      advancedSettingsApi.howItWorks(cycleId ?? undefined, signal),
    [cycleId],
  );
  const fetched = useFetched<ApiHowItWorks>(
    `how-it-works|${cycleId ?? "company"}`,
    isConnected,
    load,
  );
  const missing = fetched.error !== null && kindOf(fetched.error) === "missing";
  const usable =
    fetched.data !== null &&
    typeof fetched.data.summary === "string" &&
    Array.isArray(fetched.data.appraisals);
  return {
    data: isConnected && usable ? fetched.data : null,
    loading: isConnected ? fetched.loading : false,
    error: isConnected && !missing ? fetched.error : null,
    absent:
      !isConnected || missing || (fetched.data !== null && !usable),
    reload: fetched.reload,
  };
}
