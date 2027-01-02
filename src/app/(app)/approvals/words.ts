import { formatDay } from "@/lib/time";
import type { QueueItem } from "@/lib/workflows/queue";

/**
 * What a request says, taken apart for the screen. The queue sends one title
 * and one summary for every kind; these turn them into a heading and rows.
 */

/** "Loan for Halima Sani" is two things: what it is, and who it is for. */
export function headingOf(
  item: Pick<QueueItem, "kind" | "kindLabel" | "title">,
): {
  what: string;
  who: string;
} {
  /* A vacancy's title is a job, and "Driver for Lagos" is all one. */
  const at = item.kind === "requisition" ? -1 : item.title.lastIndexOf(" for ");
  return at > 0
    ? { what: item.title.slice(0, at), who: item.title.slice(at + 5) }
    : { what: item.kindLabel, who: item.title };
}

const DAY = /\b\d{4}-\d{2}-\d{2}\b/g;

/** The API writes days as `2026-11-01`. People read "1 Nov 2026". */
export const readable = (text: string): string =>
  text.replace(DAY, (day) => formatDay(day));

export type SummaryParts = {
  /** What it says in words. */
  lines: string[];
  /** What it changes, one row each. */
  changes: { label: string; from: string | null; to: string }[];
};

const CLOCK: Record<string, string> = { in: "Clock in", out: "Clock out" };

/**
 * "Bank: nothing → GTBank · Account number: nothing → ••••6789" is two rows,
 * and "2026-11-24 to 2026-11-25 · 2 days" is one line.
 */
export function summaryParts(item: Pick<QueueItem, "summary">): SummaryParts {
  const parts: SummaryParts = { lines: [], changes: [] };
  /* A corrected day puts both sides in one piece: "in 08:05 → 08:05, out nothing
     → 17:10". Each is its own row, and a side nobody changed is not a change. */
  for (const piece of item.summary.split(/ · |(?<=→ \S+), (?=out .+ → )/)) {
    const text = readable(piece.trim());
    if (text === "") continue;
    const change = /^(?:([^:→]+): |(in|out) )(.+?) → (.+)$/.exec(text);
    const to = change?.[4];
    if (!change || !to) {
      parts.lines.push(text);
      continue;
    }
    const from = change[3] ?? "";
    if (from === to && change[2]) continue;
    parts.changes.push({
      label: change[1] ?? CLOCK[change[2] ?? ""] ?? "",
      from: from === "" || from === "nothing" ? null : from,
      to,
    });
  }
  return parts;
}

/**
 * Under the title in the list: the one thing worth knowing before opening it,
 * which for a day at work or a holiday is the day. Two corrections for one person
 * were the same row twice, and Eid's two days one holiday entered twice.
 */
export function sublineOf(item: QueueItem): string {
  if (item.kind === "holiday" || item.kind === "attendance_correction") {
    /* A correction from an older server still writes its day at the front of its
       own summary. */
    const day =
      item.aboutOn ??
      (item.kind === "attendance_correction"
        ? /^\d{4}-\d{2}-\d{2}/.exec(item.summary)?.[0]
        : undefined);
    if (day) return formatDay(day);
  }
  if (item.kind === "payroll_run" || item.kind === "leave") {
    const first = summaryParts(item).lines[0];
    if (first) return first;
  }
  return item.deadline ?? `Raised ${item.requestedAt}`;
}

/** What a reason for saying no might look like, for the kinds where one fits them all. */
export const DECLINE_EXAMPLE: Partial<Record<QueueItem["kind"], string>> = {
  leave: "Two people are already off that week. Can you move it?",
};
