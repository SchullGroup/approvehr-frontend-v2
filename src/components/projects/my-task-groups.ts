import type { PersonalTask } from "@/lib/api/projects";
import { addDays, dayToMs } from "@/lib/projects/dates";
import { END_OF_DAY, dueLabel, isPastDue } from "@/lib/projects/due";
import { PRIORITY_WEIGHT } from "@/lib/projects/types";

/**
 * A person's open tasks in the order they have to be done: late, today, the rest
 * of this week, later, and the ones with no date.
 *
 * By when, not by stage: "what do I do next" is a question about time, and the
 * stage is already on the row's own tick. A group with nothing in it is not
 * listed.
 */

export type WhenGroup = "late" | "today" | "week" | "later" | "none";

export const WHEN_LABEL: Record<WhenGroup, string> = {
  late: "Late",
  today: "Today",
  week: "This week",
  later: "Later",
  none: "No date",
};

const ORDER: readonly WhenGroup[] = ["late", "today", "week", "later", "none"];

type Dated = Pick<PersonalTask, "dueDate" | "dueTime">;

/** The Sunday that ends the week `today` is in. */
export function endOfWeek(today: string): string {
  const ms = dayToMs(today);
  if (ms === null) return today;
  const weekday = new Date(ms).getUTCDay();
  return addDays(today, weekday === 0 ? 0 : 7 - weekday);
}

export function whenOf(task: Dated, today: string, nowHHMM: string): WhenGroup {
  if (!task.dueDate) return "none";
  if (isPastDue(task, today, nowHHMM)) return "late";
  if (task.dueDate <= today) return "today";
  return task.dueDate <= endOfWeek(today) ? "week" : "later";
}

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * The date on a row, without the part its group already says: only the time
 * today, only the weekday this week, and the date everywhere else.
 */
export function dueInGroup(
  task: Dated,
  group: WhenGroup,
  today: string,
): string {
  if (group === "today") return task.dueTime ?? "";
  if (group === "week") {
    const ms = dayToMs(task.dueDate);
    const day = ms === null ? "" : (DAYS[new Date(ms).getUTCDay()] ?? "");
    return task.dueTime ? `${day} ${task.dueTime}` : day;
  }
  return dueLabel(task, today, "card");
}

/** Soonest first, then the most urgent, then the order the server gave. */
function byDeadline<T extends PersonalTask>(a: T, b: T): number {
  const at = `${a.dueDate ?? "9999"} ${a.dueTime ?? END_OF_DAY}`;
  const bt = `${b.dueDate ?? "9999"} ${b.dueTime ?? END_OF_DAY}`;
  if (at !== bt) return at < bt ? -1 : 1;
  return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
}

export function groupByWhen<T extends PersonalTask>(
  tasks: readonly T[],
  today: string,
  nowHHMM: string,
): { when: WhenGroup; tasks: T[] }[] {
  const found = new Map<WhenGroup, T[]>();
  for (const task of tasks) {
    const when = whenOf(task, today, nowHHMM);
    const rows = found.get(when);
    if (rows) rows.push(task);
    else found.set(when, [task]);
  }
  return ORDER.flatMap((when) => {
    const rows = found.get(when);
    return rows ? [{ when, tasks: rows.sort(byDeadline) }] : [];
  });
}
