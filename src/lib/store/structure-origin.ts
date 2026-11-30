"use client";

import { useCallback } from "react";
import { performanceApi } from "@/lib/api/performance";
import { useSession } from "@/lib/store/session";
import { useFetched } from "@/lib/use-fetched";

/**
 * Where the company's scoring structure came from, and nothing else about it.
 *
 * `converted` (made from the weights it had), `default` (a new company's own) or `edited` (somebody
 * has saved it in Settings). One screen needs only that: a **draft period's own weights** (the old
 * "How the mark is made up" card, and the same editor on the assistant's first page) are read at Start
 * only until the company has saved its structure. From then on the server ignores them, so the card
 * would be a control that looks saved and moves no score.
 *
 * ## Only a clear answer is a claim
 *
 * `null` is every other state: still reading, not connected, `enabled` off, a server that predates the
 * structure (404), a failed read, and an answer this side does not know. **Null keeps the card**, as
 * it was: hiding a control on the strength of something nobody said would take away what a company
 * not yet on its own structure can still use. It is never read as `default` or as `converted`; the
 * caller asks only whether the answer is `edited`.
 *
 * ## It reads again each time, and says nothing while it does
 *
 * Not a shared resource: the answer changes the moment somebody saves in Settings, and a cache that
 * outlives that would keep a card for somebody who has just made it pointless. The read is the same
 * `GET /performance/scoring-structure` the Settings tab makes (it may convert the company once, as
 * there), and nothing is drawn for it, so there is no loading screen to add to a page that already
 * has one. `enabled` is false for a period that has started, which shows frozen weights whatever the
 * origin, so it makes no request.
 */
export type StructureOrigin = "converted" | "default" | "edited";

const ORIGINS: readonly string[] = ["converted", "default", "edited"];

export function useStructureOrigin(enabled = true): StructureOrigin | null {
  const { isConnected } = useSession();
  const load = useCallback(async (signal: AbortSignal) => {
    const structure = await performanceApi.scoringStructure(signal);
    const origin: unknown = structure?.origin;
    return typeof origin === "string" && ORIGINS.includes(origin)
      ? (origin as StructureOrigin)
      : null;
  }, []);
  const fetched = useFetched<StructureOrigin | null>(
    "structure-origin",
    enabled && isConnected,
    load,
  );
  return enabled && isConnected ? fetched.data : null;
}
