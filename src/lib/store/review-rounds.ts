"use client";

import { useCallback, useMemo } from "react";
import {
  reviewRoundsApi,
  type ApiMyRound,
  type ApiReviewRounds,
  type ApiRound,
  type ApiRoundDetail,
  type ApiRoundFile,
  type ForwardRoundBody,
  type SendRoundBody,
} from "@/lib/api/review-rounds";
import { useFetched } from "@/lib/use-fetched";
import { useSession } from "./session";

/**
 * Sending a manager's appraisal to the person it is about, and what comes back.
 *
 * ## Demo mode has none, and a production build could not have one
 *
 * A round is HR's note about a named person, that person's own words back, and files that are
 * evidence in a dispute about a rating, all kept on the server. A copy in this browser would reach
 * nobody, and a seeded one would be an invented dispute. So there is no local store: every hook asks
 * the API, every write refuses without one, and a screen says so in the sentence below.
 *
 * ## Nothing is cached between screens
 *
 * Reads go through `useFetched`, not a shared resource: a shared resource keeps its answer for the
 * life of the tab and across sign-ins, and what somebody said about a rating is the last thing that
 * should outlive the screen that showed it.
 *
 * ## An absence is not an answer
 *
 * Every read is `null` until the server has answered, when it cannot be asked (offline, or a reader
 * the screen does not offer it to), and when the answer cannot be read. A screen draws nothing for
 * `null` and never says "no rounds" from it.
 */

export const DEMO_ROUND_HEADING =
  "Sending an appraisal to the employee needs the API";

export const DEMO_ROUND_REASON =
  "HR's note, the person's own words back and their files are kept on the server, and a copy kept " +
  "in this browser would reach nobody. There is no demo of it, because an invented dispute about an " +
  "invented rating would teach the wrong thing.";

/** The rounds of one review, as the caller may read them. Asked for only while `enabled`. */
export function useReviewRounds(reviewId: string | null, enabled: boolean) {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) =>
      reviewId === null
        ? Promise.resolve(null)
        : reviewRoundsApi.forReview(reviewId, signal),
    [reviewId],
  );
  const result = useFetched<ApiReviewRounds | null>(
    `performance.rounds:${reviewId ?? ""}`,
    isConnected && enabled && reviewId !== null,
    load,
  );
  return { ...result, rounds: result.data ?? null, unavailable: !isConnected };
}

/** One round, for the page that reads it. */
export function useRoundDetail(roundId: string | null) {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) =>
      roundId === null
        ? Promise.resolve(null)
        : reviewRoundsApi.read(roundId, signal),
    [roundId],
  );
  const result = useFetched<ApiRoundDetail | null>(
    `performance.round:${roundId ?? ""}`,
    isConnected && roundId !== null,
    load,
  );
  return { ...result, detail: result.data ?? null, unavailable: !isConnected };
}

/**
 * What is waiting on the signed-in person, oldest first. `rounds` is `null` until answered and
 * when it cannot be read, never an empty list standing in for either.
 */
export function useMyRounds(enabled = true) {
  const { isConnected } = useSession();
  const load = useCallback(
    (signal: AbortSignal) => reviewRoundsApi.mine(signal),
    [],
  );
  const result = useFetched<ApiMyRound[] | null>(
    "performance.rounds.mine",
    isConnected && enabled,
    load,
  );
  return { ...result, rounds: result.data ?? null, unavailable: !isConnected };
}

/** Every write, each refusing without a server. A refusal is the server's own sentence. */
export function useRoundActions() {
  const { isConnected } = useSession();

  const guard = useCallback(() => {
    if (!isConnected)
      throw new Error(`${DEMO_ROUND_HEADING}. ${DEMO_ROUND_REASON}`);
  }, [isConnected]);

  return useMemo(
    () => ({
      readOnly: !isConnected,
      send: async (
        reviewId: string,
        body: SendRoundBody,
      ): Promise<ApiRound | null> => {
        guard();
        return reviewRoundsApi.send(reviewId, body);
      },
      sendAgain: async (
        roundId: string,
        body: SendRoundBody,
      ): Promise<ApiRound | null> => {
        guard();
        return reviewRoundsApi.sendAgain(roundId, body);
      },
      forward: async (
        roundId: string,
        body: ForwardRoundBody,
      ): Promise<ApiRound | null> => {
        guard();
        return reviewRoundsApi.forward(roundId, body);
      },
      close: async (
        roundId: string,
        note?: string,
      ): Promise<ApiRound | null> => {
        guard();
        return reviewRoundsApi.close(roundId, note);
      },
      respond: async (
        roundId: string,
        comment?: string,
      ): Promise<ApiRound | null> => {
        guard();
        return reviewRoundsApi.respond(roundId, comment);
      },
      addFile: async (
        roundId: string,
        body: { filename: string; contentBase64: string },
      ): Promise<ApiRoundFile | null> => {
        guard();
        return reviewRoundsApi.addFile(roundId, body);
      },
      removeFile: async (roundId: string, fileId: string): Promise<void> => {
        guard();
        return reviewRoundsApi.removeFile(roundId, fileId);
      },
      /** The bytes of one file: fetched on a click, audited by the server before it serves them. */
      fileContent: async (roundId: string, fileId: string) => {
        guard();
        return reviewRoundsApi.fileContent(roundId, fileId);
      },
    }),
    [isConnected, guard],
  );
}
