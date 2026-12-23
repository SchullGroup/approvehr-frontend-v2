/**
 * Every date and time on every screen, in the company's zone.
 *
 * ## Why one module
 *
 * There were dozens of formatting call sites across the app and they
 * disagreed. Some passed `timeZone: "UTC"`; the rest passed no zone at all,
 * which formats in the *viewer's browser* — so two colleagues in different
 * countries read different dates off the same payslip. Neither showed the
 * company's own day.
 *
 * The zone is a parameter rather than something read from a store inside
 * here, so these stay pure and testable, and so a later per-location zone is
 * a change of caller rather than a rewrite of this file.
 */

const DATE = new Map<string, Intl.DateTimeFormat>();
const TIME = new Map<string, Intl.DateTimeFormat>();
const DAY = new Map<string, Intl.DateTimeFormat>();
const SHORT_DATE = new Map<string, Intl.DateTimeFormat>();
const WEEKDAY = new Map<string, Intl.DateTimeFormat>();
const HOUR = new Map<string, Intl.DateTimeFormat>();
const WEEKDAY_TIME = new Map<string, Intl.DateTimeFormat>();

function dateFormat(timeZone: string): Intl.DateTimeFormat {
  const cached = DATE.get(timeZone);
  if (cached) return cached;
  const made = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  DATE.set(timeZone, made);
  return made;
}

function timeFormat(timeZone: string): Intl.DateTimeFormat {
  const cached = TIME.get(timeZone);
  if (cached) return cached;
  const made = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  TIME.set(timeZone, made);
  return made;
}

/** `en-CA` is the locale whose default output shape is `YYYY-MM-DD`. */
function dayFormat(timeZone: string): Intl.DateTimeFormat {
  const cached = DAY.get(timeZone);
  if (cached) return cached;
  const made = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  DAY.set(timeZone, made);
  return made;
}

function shortDateFormat(timeZone: string): Intl.DateTimeFormat {
  const cached = SHORT_DATE.get(timeZone);
  if (cached) return cached;
  const made = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  SHORT_DATE.set(timeZone, made);
  return made;
}

/**
 * `19 Aug 2026` — `shortDateFormat`'s parts, with the month truncated to
 * three characters.
 *
 * `en-GB`'s CLDR short month for September is `"Sept"` — four letters,
 * the only one of the twelve that isn't three. `lib/audit/language.ts`'s
 * `MONTHS` array says `"Sep"` for all twelve, and backs `readableDate`,
 * which reads a `@db.Date` calendar value and is deliberately untouched by
 * this file. Left alone, a change dated in September rendered two ways on
 * the same audit-entry panel: `readableDate` printing "15 Sep 2026" beside
 * `fullStamp` printing "15 Sept 2026, 11:00" for the same day.
 *
 * Ruled out: switching this formatter to a US locale instead.
 * `en-US`/`en-CA` do give the three-letter `"Sep"`, but they also put the
 * month before the day — `"Sep 15, 2026"` — the wrong order for every
 * other date this app renders. Truncating keeps `en-GB`'s day-month-year
 * order and only touches the one month CLDR spells differently, via
 * `formatToParts` rather than string-slicing the formatted output (which
 * would also cut into the day or year on a locale/width combination this
 * function doesn't use today, but might if `shortDateFormat`'s options
 * ever change).
 */
function shortDateString(date: Date, timeZone: string): string {
  return shortDateFormat(timeZone)
    .formatToParts(date)
    .map((part) =>
      part.type === "month" ? part.value.slice(0, 3) : part.value,
    )
    .join("");
}

function weekdayFormat(timeZone: string): Intl.DateTimeFormat {
  const cached = WEEKDAY.get(timeZone);
  if (cached) return cached;
  const made = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
  });
  WEEKDAY.set(timeZone, made);
  return made;
}

/**
 * `Wed 19 Aug, 10:32` — weekday, day, short month, time. No year: this
 * matters for a value stripped of it, `en-GB`'s `"Sept"` truncated the same
 * way `shortDateString` truncates it.
 */
function weekdayTimeFormat(timeZone: string): Intl.DateTimeFormat {
  const cached = WEEKDAY_TIME.get(timeZone);
  if (cached) return cached;
  const made = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  WEEKDAY_TIME.set(timeZone, made);
  return made;
}

/** Matches `timeFormat`'s `hour12: false`, so midnight reads `0`, not `24`. */
function hourFormat(timeZone: string): Intl.DateTimeFormat {
  const cached = HOUR.get(timeZone);
  if (cached) return cached;
  const made = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "numeric",
    hour12: false,
  });
  HOUR.set(timeZone, made);
  return made;
}

/** Null, empty and unparseable all render as an em dash, never "Invalid Date". */
function parse(value: string | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(
  value: string | Date | null | undefined,
  timeZone: string,
): string {
  const date = parse(value);
  return date ? dateFormat(timeZone).format(date) : "—";
}

export function formatTime(
  value: string | Date | null | undefined,
  timeZone: string,
): string {
  const date = parse(value);
  return date ? timeFormat(timeZone).format(date) : "—";
}

export function formatDateTime(
  value: string | Date | null | undefined,
  timeZone: string,
): string {
  const date = parse(value);
  if (!date) return "—";
  return `${dateFormat(timeZone).format(date)}, ${timeFormat(timeZone).format(date)}`;
}

/** `19 Aug 2026` — the short form, for dense logs. `"—"` when unparseable. */
export function formatDateShort(
  value: string | Date | null | undefined,
  timeZone: string,
): string {
  const date = parse(value);
  return date ? shortDateString(date, timeZone) : "—";
}

/** `19 Aug 2026, 14:30`. `"—"` when unparseable. */
export function formatDateTimeShort(
  value: string | Date | null | undefined,
  timeZone: string,
): string {
  const date = parse(value);
  if (!date) return "—";
  return `${shortDateString(date, timeZone)}, ${timeFormat(timeZone).format(date)}`;
}

/**
 * `Wed 19 Aug, 10:32` — for a near-term scheduled moment (an interview slot),
 * where the weekday is the load-bearing half of the date — it is what
 * somebody checks against their own week — and the year is not, since
 * nothing shown this way is scheduled far enough out to need one.
 * `"—"` when unparseable.
 */
export function formatWeekdayTime(
  value: string | Date | null | undefined,
  timeZone: string,
): string {
  const date = parse(value);
  if (!date) return "—";
  return weekdayTimeFormat(timeZone)
    .formatToParts(date)
    .map((part) =>
      part.type === "month" ? part.value.slice(0, 3) : part.value,
    )
    .join("");
}

/** `YYYY-MM-DD` for an instant, in the given zone. `null` when unparseable. */
export function dayIn(
  value: string | Date | null | undefined,
  timeZone: string,
): string | null {
  const date = parse(value);
  return date ? dayFormat(timeZone).format(date) : null;
}

/** `YYYY-MM-DD` for right now, in the given zone. */
export function todayIn(timeZone: string): string {
  return dayFormat(timeZone).format(new Date());
}

/**
 * Whole calendar days from `from` to `to`, counted in the given zone.
 *
 * Each side is reduced to its `YYYY-MM-DD` in the zone first, then the two
 * are compared as UTC calendar dates — never as elapsed milliseconds, and
 * never through a local `new Date(y, m, d)` constructor, which would read the
 * parts back out in the *browser's* zone and reintroduce the exact bug this
 * function exists to close.
 *
 * Returns `0` if either side is unparseable — the same answer as "no time
 * has passed", not a distinguishable "invalid" sentinel. Both current
 * callers already guard against this — `dayHeading` with `isValidInstant`,
 * `lib/api/approvals.ts`'s `deadlineLabel` with its own `Number.isNaN` check
 * — and any new caller that cannot guarantee valid input must do the same
 * rather than trust a `0` here to mean "same day".
 */
export function daysBetweenIn(
  from: string | Date,
  to: string | Date,
  timeZone: string,
): number {
  const fromDay = dayIn(from, timeZone);
  const toDay = dayIn(to, timeZone);
  if (!fromDay || !toDay) return 0;

  const [fy, fm, fd] = fromDay.split("-").map(Number);
  const [ty, tm, td] = toDay.split("-").map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/** "Monday". The weekday an instant falls on, in the given zone. */
export function weekdayIn(
  value: string | Date | null | undefined,
  timeZone: string,
): string {
  const date = parse(value);
  return date ? weekdayFormat(timeZone).format(date) : "—";
}

/** Whether a value is a real instant. Lets callers branch without matching "—". */
export function isValidInstant(
  value: string | Date | null | undefined,
): boolean {
  return parse(value) !== null;
}

/**
 * The hour (0–23) an instant falls in, in the given zone.
 *
 * For the dashboard greeting, which has to pick "Good morning" against the
 * company's clock rather than the reader's — see `dashboard/header.tsx`.
 *
 * Returns `0` (midnight) if `value` is unparseable — the same answer as a
 * real midnight instant, not a distinguishable "invalid" sentinel. Only
 * safe to call with a value already known to be valid; `dashboard/
 * header.tsx` only ever passes `new Date()`. A caller that cannot make
 * that guarantee must check `isValidInstant` first.
 */
export function hourIn(value: string | Date, timeZone: string): number {
  const date = parse(value);
  return date ? Number(hourFormat(timeZone).format(date)) : 0;
}

/* -------------------------------------------------------------------------- */
/* The wall clock in a zone, and back.                                        */
/*                                                                            */
/* A time somebody types into a form means "on the company's clock", not "on  */
/* the clock of the laptop they are typing on". These turn a day and a time   */
/* read off a wall in `timeZone` into the one instant it names, and an        */
/* instant into what that wall reads, so a form can show and send the         */
/* company's time whatever the browser thinks it is.                          */
/* -------------------------------------------------------------------------- */

const WALL = new Map<string, Intl.DateTimeFormat>();

/** Numeric parts in the zone, 24-hour, so midnight is `00` and never `24`. */
function wallFormat(timeZone: string): Intl.DateTimeFormat {
  const cached = WALL.get(timeZone);
  if (cached) return cached;
  const made = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  WALL.set(timeZone, made);
  return made;
}

/** What the wall clock in `timeZone` reads at `date`, as a UTC millisecond count. */
function wallAsUtc(date: Date, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const part of wallFormat(timeZone).formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return Date.UTC(
    parts.year ?? 0,
    (parts.month ?? 1) - 1,
    parts.day ?? 1,
    parts.hour ?? 0,
    parts.minute ?? 0,
  );
}

/** `{ day: "2026-10-20", time: "10:00" }` as the wall in `timeZone` reads at the instant. */
export function wallClockIn(
  value: string | Date | null | undefined,
  timeZone: string,
): { day: string; time: string } | null {
  const date = parse(value);
  if (!date) return null;
  const day = dayFormat(timeZone).format(date);
  return { day, time: timeFormat(timeZone).format(date) };
}

/**
 * The instant at which the wall in `timeZone` reads `day` at `time`, as ISO text.
 *
 * `null` for anything that is not a real date and time, and for a wall time that
 * does not exist in the zone (the hour a clock skips going forward), so a form can
 * say so instead of quietly booking a different time.
 */
export function instantFromWall(
  day: string,
  time: string,
  timeZone: string,
): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const [year, month, date] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [hour, minute] = [Number(t[1]), Number(t[2])];
  if (month < 1 || month > 12 || date < 1 || date > 31) return null;
  if (hour > 23 || minute > 59) return null;

  const wanted = Date.UTC(year, month - 1, date, hour, minute);
  /* The calendar must agree (31 February is not 3 March). */
  const check = new Date(wanted);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== date)
    return null;

  /* Start from "the wall is UTC" and correct by how far off the zone made it. A
     second pass settles the hours around a clock change. */
  let guess = wanted;
  for (let pass = 0; pass < 3; pass += 1) {
    const off = wanted - wallAsUtc(new Date(guess), timeZone);
    if (off === 0) break;
    guess += off;
  }
  if (wallAsUtc(new Date(guess), timeZone) !== wanted) return null;
  return new Date(guess).toISOString();
}

/** What a zone is called when the browser would say "GMT+1". The ones this product's companies live in. */
const ZONE_ABBREVIATION: Record<string, string> = {
  "Africa/Lagos": "WAT",
  "Africa/Abuja": "WAT",
  "Africa/Accra": "GMT",
  "Africa/Abidjan": "GMT",
  "Africa/Dakar": "GMT",
  "Africa/Freetown": "GMT",
  "Africa/Nairobi": "EAT",
  "Africa/Kampala": "EAT",
  "Africa/Dar_es_Salaam": "EAT",
  "Africa/Addis_Ababa": "EAT",
  "Africa/Kigali": "CAT",
  "Africa/Lusaka": "CAT",
  "Africa/Harare": "CAT",
  "Africa/Maputo": "CAT",
  "Africa/Johannesburg": "SAST",
  "Africa/Cairo": "EET",
  "Europe/London": "UK",
  UTC: "UTC",
};

/** `Lagos time (WAT)` for the company's zone: the label that goes beside a time on a form. */
export function zoneLabel(timeZone: string): string {
  const abbreviation = ZONE_ABBREVIATION[timeZone];
  if (timeZone === "UTC") return "UTC";
  const city = (timeZone.split("/").pop() ?? timeZone).replace(/_/g, " ");
  if (abbreviation) return `${city} time (${abbreviation})`;
  /* Not one of the known names: the browser's own short form, e.g. "GMT+1". */
  const name = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    timeZoneName: "short",
  })
    .formatToParts(new Date())
    .find((part) => part.type === "timeZoneName")?.value;
  return name ? `${city} time (${name})` : `${city} time`;
}

/* ------------------------------------------------------------ calendar days */

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** `2026-11-28` (or the API's `2026-11-28T00:00:00.000Z`) → [2026, 11, 28]. */
function dayParts(day: string): [number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!match) return null;
  const [year, month, date] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
  if (month < 1 || month > 12 || date < 1 || date > 31) return null;
  return [year, month, date];
}

/**
 * A calendar day, the one way every screen writes it: `28 Nov 2026`.
 *
 * For a **day** (a leave date, a pay date, a due date), which has no time zone,
 * so nothing here is converted. An instant, a moment something happened, is
 * `formatDateShort(value, timeZone)` above, read in the company's zone. One
 * format across both, where screens used to show "2026-11-28" beside
 * "21 Oct 2026" (UAT 23 Nov, L16). Absent is "—"; text that is not a date is
 * shown as it came rather than as "Invalid Date".
 */
export function formatDay(day: string | null | undefined): string {
  if (!day) return "—";
  const parts = dayParts(day);
  if (!parts) return day;
  const [year, month, date] = parts;
  return `${date} ${SHORT_MONTHS[month - 1]} ${year}`;
}

/** `10 Dec – 15 Dec 2026`; `28 Dec 2026 – 2 Jan 2027` across a year; one day once. */
export function formatDayRange(
  from: string | null | undefined,
  to: string | null | undefined,
): string {
  const start = from ? dayParts(from) : null;
  const end = to ? dayParts(to) : null;
  if (!start || !end) return `${formatDay(from)} – ${formatDay(to)}`;
  if (start.join() === end.join()) return formatDay(from);
  if (start[0] === end[0]) {
    return `${start[2]} ${SHORT_MONTHS[start[1] - 1]} – ${formatDay(to)}`;
  }
  return `${formatDay(from)} – ${formatDay(to)}`;
}

/** A month: `2026-11` (or any day in it) → `Nov 2026`. */
export function formatMonth(month: string | null | undefined): string {
  if (!month) return "—";
  const match = /^(\d{4})-(\d{2})/.exec(month);
  const index = match ? Number(match[2]) - 1 : -1;
  if (!match || index < 0 || index > 11) return month;
  return `${SHORT_MONTHS[index]} ${match[1]}`;
}

/**
 * "Due 2026-12-08" as "Due 8 Dec 2026", and "2026-11 payroll" as "Nov 2026
 * payroll". The sentence comes written from the API, dates and all.
 */
export function readableDates(text: string): string {
  return text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (day) => formatDay(day))
    .replace(/(?<![-\w])\d{4}-(?:0[1-9]|1[0-2])\b(?!-)/g, (month) =>
      formatMonth(month),
    );
}
