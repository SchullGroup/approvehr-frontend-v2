"use client";

import type { ApiGoal } from "@/lib/api/performance";
import {
  declineByline,
  declineEntries,
  type DeclineEntry,
} from "@/lib/performance/declines";
import { useOrgTimezone } from "@/lib/store/session";

/**
 * Who declined an objective, and when, as one quiet line.
 *
 * Nothing for an entry that carries neither a name nor a date: there is then
 * only the words, and a line saying "by" and nothing would be a claim about
 * somebody.
 */
export function DeclineByline({ entry }: { entry: DeclineEntry }) {
  const timeZone = useOrgTimezone();
  const line = declineByline(entry, timeZone);
  if (!line) return null;
  return <span className="block text-meta text-muted">{line}</span>;
}

/**
 * Every decline, newest first, for a place that has room (an objective's own
 * window, an approver's history).
 */
export function DeclineList({
  goal,
}: {
  goal: Pick<ApiGoal, "declines" | "approvalNote" | "approval">;
}) {
  const entries = declineEntries(goal);
  if (entries.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {entries.map((entry, index) => (
        <li
          key={`${entry.at ?? "x"}-${String(index)}`}
          className="border-l-2 border-line-strong pl-3"
        >
          <DeclineByline entry={entry} />
          <span className="mt-0.5 block whitespace-pre-line text-body-sm leading-relaxed text-body">
            {entry.reason}
          </span>
        </li>
      ))}
    </ul>
  );
}
