import { dayLabel } from "@/lib/api/performance";

/**
 * The time of day a period's answers are due.
 *
 * A period's due date was a whole day. It now also carries a **time on that day, in the company's own
 * timezone**: "17:00" is five in the afternoon where the company is, for everybody, wherever they read
 * it. The server owns the default (11:59 pm, the end of the day) and the rule that uses it; this file
 * only says it in words and checks what is typed.
 *
 * ## A server that does not say makes no claim
 *
 * `dueTime` is optional on the wire. A server that predates it sends none, and then a due date is the
 * day alone: nothing here invents "11:59 pm" for a period whose server never said it. `null` is the
 * server saying there is no due date, and has no time either.
 */

/** What a period with no chosen time is due at, for a form that shows it before anything is typed. */
export const DEFAULT_DUE_TIME = "23:59";

/** 24-hour "HH:mm", 00:00 to 23:59. What the server accepts. */
export const DUE_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isDueTime = (value: string): boolean =>
  DUE_TIME_PATTERN.test(value);

/** "17:00" as a person reads it: "5:00 pm". Midnight is "12:00 am", noon is "12:00 pm". */
export function timeLabel(time: string): string {
  const [hourPart = "0", minutePart = "00"] = time.split(":");
  const hour = Number(hourPart);
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(twelve)}:${minutePart} ${hour < 12 ? "am" : "pm"}`;
}

/**
 * The deadline in a phrase: "14 Dec 2026, 11:59 pm", or "14 Dec 2026" where the server sent no time,
 * or null for a period with no due date at all.
 */
export function dueLabel(due: {
  dueDate?: string | null;
  dueTime?: string | null;
}): string | null {
  if (!due.dueDate) return null;
  return due.dueTime
    ? `${dayLabel(due.dueDate)}, ${timeLabel(due.dueTime)}`
    : dayLabel(due.dueDate);
}
