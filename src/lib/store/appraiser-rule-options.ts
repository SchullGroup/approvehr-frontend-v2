"use client";

import { useCallback, useState } from "react";
import type { ApiError } from "@/lib/api/client";
import {
  appraiserRuleOptionsApi,
  type ApiAppraiserRuleOptions,
  type ApiAppraiserRuleOptionsBody,
} from "@/lib/api/appraiser-rule-options";
import { kindOf } from "@/lib/api/failure";
import { useCan } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import { useFetched } from "@/lib/use-fetched";
import { useHeld } from "@/lib/use-held";

/**
 * The two company settings for the appraiser rules, and the one thing a person can do to them: change one.
 *
 * ## Four states that are not "both are at their defaults"
 *
 * `view` is `null` while the read is on its way, when it failed, **on a server that predates it** (the
 * read is a 404, `predates`), for somebody who may not change settings (the server refuses the read to
 * them, so it is not asked for), and with no server at all. A screen draws a control for none of them: a switch over a value nobody sent would look saved and
 * decide nothing. `LoadState` says which of loading and failed it is.
 *
 * ## The settings are the server's, never kept here
 *
 * They are not in `useFeatureSettings`, because they are not in `PATCH /setup/features`: they have their
 * own route, whose answer carries the sentences and the counts that say what a setting changes today. There
 * is no demo version either: a rule kept in a browser would reach no period.
 *
 * ## A write never blanks the screen
 *
 * A change answers the new state of both settings. That answer is **published** into the view the screen is
 * drawing at once, so the card shows what the server says without a loading state, and the whole view is
 * then read again. The published answer stands in only while no read has arrived since: a fresh read
 * replaces it, so an older answer never covers a newer one.
 *
 * A refusal is thrown, for the screen that asked to say it in the server's own words (the guard says who may
 * not change a setting and why).
 */
export function useAppraiserRuleOptions(): {
  view: ApiAppraiserRuleOptions | null;
  loading: boolean;
  error: ApiError | null;
  /** A server that has no such route: its 404. */
  predates: boolean;
  /** Connected: the only way to have any. */
  connected: boolean;
  /** May this person see and change them? The server decides again. Without it nothing is asked. */
  editable: boolean;
  reload: () => void;
  save: (
    body: ApiAppraiserRuleOptionsBody,
  ) => Promise<ApiAppraiserRuleOptions | null>;
} {
  const { isConnected } = useSession();
  const editable = useCan("MANAGE_SETTINGS");
  const active = isConnected && editable;

  const load = useCallback(async (signal: AbortSignal) => {
    const read = await appraiserRuleOptionsApi.read(signal);
    /* An answer this side cannot read is a failed read, not a company on its defaults. */
    if (read === null)
      throw new Error("The appraiser rule settings were unreadable.");
    return read;
  }, []);
  const fetched = useFetched<ApiAppraiserRuleOptions>(
    "appraiser-rule-options",
    active,
    load,
  );
  const { reload } = fetched;
  const live = fetched.data;
  const held = useHeld(live, live !== null);
  const [published, setPublished] = useState<{
    over: ApiAppraiserRuleOptions | null;
    view: ApiAppraiserRuleOptions;
  } | null>(null);
  const view =
    live ??
    (published !== null && published.over === held ? published.view : held);

  const predates =
    fetched.error !== null && kindOf(fetched.error) === "missing";

  return {
    view: active ? view : null,
    loading: active ? fetched.loading && view === null : false,
    error: active && !predates ? fetched.error : null,
    predates: active && predates,
    connected: isConnected,
    editable,
    reload,
    save: useCallback(
      async (body: ApiAppraiserRuleOptionsBody) => {
        const next = await appraiserRuleOptionsApi.save(body);
        if (next !== null && held !== null) {
          setPublished({ over: held, view: next });
        }
        reload();
        return next;
      },
      [held, reload],
    ),
  };
}
