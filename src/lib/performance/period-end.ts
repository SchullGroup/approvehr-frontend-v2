import type { ApiCycle, ReviewCycleStage } from "@/lib/api/performance";

/**
 * Ending a period early, and putting one away.
 *
 * ## What "end" and "archive" are, and why they are two acts
 *
 * An administrator asked for a way to **end** an appraisal and a way to **archive** it. They are
 * different acts with different weight:
 *
 * - **End early** publishes the results now, from whatever has been sent, without stepping the
 *   period through the stages first. There is no separate "ended" state: a period that has ended
 *   is a published one. It is one-way, because publishing tells people their rating.
 * - **Archive** only tidies the list. Nothing is deleted or rewritten, it can be undone, and a
 *   period somebody is running cannot be archived (end it first).
 *
 * ## What happens to a form nobody sent
 *
 * It is left out, not deleted. The server counts only what was sent, nobody can fill a form in
 * once the period is published, and the form drops out of everybody's list of things to do. So the
 * words here say "left out" and never "deleted" or "discarded": the row is still on record, and a
 * word that claimed more would be a claim the database does not back.
 *
 * Whether the period can be ended at all is still the server's call: a fairness flag that has not
 * been decided, or a review that is with its subject for a response, refuses the publish in its own
 * sentence, and that sentence is shown as it comes.
 */

/** The stages at which a running period can be ended before the score review. */
export function canEndEarly(stage: ReviewCycleStage | undefined): boolean {
  return stage === "SELF" || stage === "MANAGER";
}

/**
 * Whether the period can be archived: it is not already, and nobody is running it. `null` for the
 * answer "this server does not have an archive", which draws no control at all.
 */
export function archiveOffer(
  period: Pick<ApiCycle, "stage" | "archivedAt">,
): "archive" | "restore" | null {
  /* Absent is not "not archived": a server that predates the archive says nothing. */
  if (period.archivedAt === undefined) return null;
  if (typeof period.archivedAt === "string") return "restore";
  return period.stage === "DRAFT" || period.stage === "PUBLISHED"
    ? "archive"
    : null;
}

export const END_EARLY_LABEL = "End early";

export function endEarlyTitle(name: string): string {
  return `End ${name} now?`;
}

export const END_EARLY_CONFIRM = "End and publish";

/**
 * The paragraphs of the question asked before a period is ended.
 *
 * `owing` is how many people still have a form to send, or `null` when this reader cannot see who
 * owes what: then it says what happens to any form not sent and names no number, because "0
 * people" would read as nobody being late.
 */
export function endEarlyBody(owing: number | null): string[] {
  const lines = [
    "This publishes the results now, from what has been sent. It cannot be undone.",
  ];
  if (owing === null) {
    lines.push(
      "Any form not sent by now is left out. Nobody can fill it in after this, and it counts towards nobody's score.",
    );
  } else if (owing === 0) {
    lines.push("Everything that was asked for has been sent.");
  } else {
    lines.push(
      `${String(owing)} ${owing === 1 ? "person has" : "people have"} not sent everything they owe. Their forms that are not sent are left out. Nobody can fill them in after this, and they count towards nobody's score.`,
    );
  }
  lines.push(
    "Everybody whose manager has sent a review is told it is ready to read. Anybody with no score finishes with none.",
  );
  return lines;
}

/** The toast after a period was ended. */
export function endedWords(
  name: string,
  unscored: readonly string[],
): { title: string; detail: string } {
  return {
    title: `${name} ended and published`,
    detail:
      unscored.length > 0
        ? `${String(unscored.length)} ${unscored.length === 1 ? "person finishes" : "people finish"} with no score: ${unscored.join(", ")}.`
        : "People can now read what their manager wrote about them.",
  };
}

export const ARCHIVE_LABEL = "Archive period";
export const RESTORE_LABEL = "Restore period";

export function archiveTitle(name: string): string {
  return `Archive ${name}?`;
}

export const ARCHIVE_CONFIRM = "Archive";

/** What archiving does and does not do. */
export const ARCHIVE_BODY =
  "It leaves the list of periods and nothing else changes. Its forms and scores are kept, a link to it still opens it, and you can restore it from Archived on the Periods tab.";

export function archivedToast(name: string): { title: string; detail: string } {
  return {
    title: `${name} archived`,
    detail: "It is under Archived on the Periods tab. Restore it from there.",
  };
}

export function restoredToast(name: string): string {
  return `${name} is back in the list`;
}

export const ARCHIVED_EMPTY = "Nothing is archived";
