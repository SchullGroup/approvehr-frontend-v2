"use client";

import { useCallback, useEffect, useState } from "react";
import { meApi, sectionData, type ProfileToday } from "@/lib/api/me";
import { useRevalidation } from "@/lib/revalidate";
import { useSession } from "./session";

/**
 * The caller's own "Complete your profile" line, as My profile needs it.
 *
 * One section of `GET /me/today` (`?sections=profile`), not the whole panel: this
 * screen wants one fact, whether HR sent the profile back and with what note.
 *
 * Nothing is said when nobody is connected, the API has no such section (an older
 * one), or the read fails: a profile that cannot say whether it was sent back is
 * not a reason to put an error on a page whose job is to let somebody edit it. The
 * bell carries the same words, and the API is the source of truth either way.
 *
 * ## A save answers it
 *
 * Saving details clears a send-back on the server. `profileSaved()` tells every
 * mounted copy of this hook to read again, so the notice goes the moment the save
 * lands and not at the next window focus.
 */

const listeners = new Set<() => void>();

/** Call after a successful save of the caller's own details. */
export function profileSaved(): void {
  for (const listener of listeners) listener();
}

export type MyProfileTask = {
  /** The open line, or null: no onboarding, finished, complete, or not known. */
  task: ProfileToday["task"];
  reload: () => void;
};

export function useMyProfileTask(): MyProfileTask {
  const { isConnected, isLoading } = useSession();
  const [task, setTask] = useState<ProfileToday["task"]>(null);
  const [nonce, setNonce] = useState(0);
  const revalidation = useRevalidation();

  useEffect(() => {
    if (isLoading || !isConnected) return;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      try {
        const answer = await meApi.today(["profile"], controller.signal);
        if (!cancelled) {
          setTask(sectionData(answer.sections.profile)?.task ?? null);
        }
      } catch {
        /* Nothing to say. See the note at the head of this file. */
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isConnected, isLoading, nonce, revalidation]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    listeners.add(reload);
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);

  return { task: isConnected ? task : null, reload };
}
