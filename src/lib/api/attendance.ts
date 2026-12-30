"use client";

import { ApiError, request } from "@/lib/api/client";
import { shortDate } from "@/lib/today";

/**
 * Attendance — `/api/v1/attendance`.
 *
 * ## The server decides the status. This module never does.
 *
 * `GET /roster` returns a status per person per day, resolved in one fixed
 * order: **holiday, then rest day, then approved leave, then no clock-in, then
 * late or present.** That order is the product decision — somebody with
 * approved leave is never reported as a no-show — and it lives in
 * `attendance/service.ts` beside the same order in `payroll/assemble.ts`'s
 * `unpaidDaysFor`.
 *
 * So there is no status arithmetic in this file and none in the screen. A second
 * implementation on the client is how the timesheet and the payslip end up
 * disagreeing about the same day, and the person holding the payslip is the one
 * who finds out.
 *
 * ## Overtime is not here
 *
 * `hours` on a timesheet row is time between a clock-in and its clock-out, and
 * that is all it is. Overtime is a separate record derived by
 * `/api/v1/overtime` from clock-outs later than the scheduled end, with a grace
 * period, a daily cap and a rate per kind of day. Do not subtract a shift length
 * from `hours` and call the remainder overtime — link to `/people/overtime`,
 * which owns it.
 *
 * ## A shift worker is measured against their rota
 *
 * Nothing in this module knows about rotas, and that is a real gap the screen
 * has to cover rather than hide. `/roster` and `/timesheet` measure everybody
 * against the office week in `AttendancePolicy.workingWeekdays`; payroll's
 * `unpaidDaysFor` measures anyone with rostered days against **their rota**,
 * where an unrostered day is a rest day whatever the office calendar says.
 *
 * For a four-on-four-off crew the two answers differ by most of a month. So a
 * screen showing `daysUnexplained` or `proration` for somebody on a rota must
 * read `/shifts/rota` for the same window and say which basis applies —
 * see `useRotaContext` in `lib/store/attendance.ts`.
 *
 * ## Money
 *
 * The wire carries integer **kobo**; everything this module returns is in
 * **naira**, converted once in `toTimesheetRow`. That is the boundary rule, and
 * it is why `WireTimesheetRow` is not exported: nothing downstream should be
 * able to reach a kobo figure and divide it a second time. (`lib/api/overtime.ts`
 * chose the opposite — it hands screens kobo and exports a `naira()` helper.
 * Either is defensible; mixing them inside one screen is not, which is why this
 * one converts here and says so.)
 *
 * ## Two things the wire says that are easy to get backwards
 *
 * - **`workingWeekdays` is ISO: 1 is Monday, 7 is Sunday.** The demo policy in
 *   `lib/mock/attendance.ts` uses JavaScript's `getUTCDay`, where 0 is Sunday.
 *   They are different numbers for the same days. Never pass one where the
 *   other is expected.
 * - **Times are `HH:MM` clock strings, dates are `YYYY-MM-DD`.** Nothing here is
 *   a timestamp. "Clocked in at 07:52" is a fact about a wall clock, and putting
 *   it through a `Date` in one timezone and out in another moves it.
 *
 * ## Who can do what, so a screen can gate before it asks
 *
 * | Action | Needs |
 * |---|---|
 * | Reading the roster, the timesheet, the policy, the locations | nothing |
 * | Clocking **yourself** in or out, now | nothing — it is the most-used action in the product |
 * | Clocking somebody else in, or at a time you typed | `EDIT_RECORDS` |
 * | Correcting a record | `EDIT_RECORDS`, **and a note** |
 * | Changing the policy | `MANAGE_SETTINGS` |
 * | Adding, changing or switching off a work location | `MANAGE_SETTINGS` |
 * | Reading schedules and special days | nothing beyond opening Settings → Attendance |
 * | Adding, changing or removing a schedule or a special day | `MANAGE_SETTINGS` |
 *
 * ## Refusals worth showing verbatim
 *
 * The API names the time and the fix. Show its message; do not replace it with
 * "could not save".
 *
 * - "Already clocked in at 08:12. Use a correction to change it." (409)
 * - "There is no clock-in for that day to close." (409)
 * - "That is before the clock-in time." (422)
 * - "Say why this changed — payroll pays against this record." (422, on `note`)
 */

/* ------------------------------------------------------------------- shapes */

/**
 * Where a person's day stands.
 *
 * Resolved by the server in the order listed at the top of this file. Treat it
 * as opaque: render the label, never re-derive the value.
 */
export type AttendanceStatus =
  "PRESENT" | "LATE" | "ABSENT" | "ON_LEAVE" | "HOLIDAY" | "REST_DAY";

/**
 * The company's working pattern.
 *
 * Company settings rather than constants for the same reason
 * `workingDaysPerMonth` is: an office and a site crew do not share a start
 * time, and a product that hardcodes 09:00 has decided which kind of company it
 * is for. Materialised on first read by the API, so it always exists.
 */
export type ApiAttendancePolicy = {
  id: string;
  /** `HH:MM`. Anything after this plus `graceMinutes` is late. */
  shiftStart: string;
  shiftEnd: string;
  graceMinutes: number;
  /** **ISO weekdays: 1 = Monday, 7 = Sunday.** Not `getUTCDay`. */
  workingWeekdays: number[];
  /** False means only HR records attendance, and the screen hides the button. */
  selfServiceClockIn: boolean;
};

/**
 * A place people clock in at, and the fence around it.
 *
 * ## The three geofence fields are set together or not at all
 *
 * A latitude with no radius decides nothing, so the API refuses two thirds of a
 * fence in both directions — on a create and on a patch, where it validates the
 * row it would *end up with* rather than the fields it was sent. `null` on all
 * three is a location with no fence, which is the common case: most companies
 * never draw one, and clocking in from anywhere stays accepted.
 *
 * **Absent is absent.** A missing radius is not a radius of zero — zero metres
 * would be a fence nobody on earth could stand inside. Render these as blank.
 */
export type ApiWorkLocation = {
  id: string;
  name: string;
  addressLine: string | null;
  /** Whether a clock-in from off-site is accepted for this location. */
  remoteAllowed: boolean;
  /** Decimal degrees, six places. Null when no fence is set. */
  latitude: number | null;
  longitude: number | null;
  /** How far from that point a clock-in is accepted. Null when no fence is set. */
  radiusMetres: number | null;
  /**
   * Whether a clock-in here is actually checked against the fence.
   *
   * A fence plus `remoteAllowed` is a fence nothing applies — a real
   * arrangement, and one a screen must say out loud rather than showing a radius
   * that does nothing. Computed by the API so this side never re-derives it.
   */
  geofenceEnforced: boolean;
  /** Null while the location is on. An ISO timestamp once switched off. */
  archivedAt: string | null;
  /**
   * Active people whose record names this location.
   *
   * **Nullable because demo mode cannot know it.** The API always sends a
   * number; offline, `Employee.location` is a city string ("Lagos, NG") and
   * nothing joins it to a work location, so any figure derived from it would be
   * a guess. Absent data renders as absent — a headcount of 0 beside a branch
   * that four people work at is the exact claim this product is sold against.
   */
  assigned: number | null;
};

/**
 * The API's own words for a half-filled fence, character for character.
 *
 * Demo mode has to refuse the same thing the server refuses, in the same
 * sentence — same reasoning as `scoringWeightProblem` in `lib/api/performance.ts`.
 * A screen that only behaves correctly against the real thing is a screen nobody
 * tested. The source is `GEOFENCE_ALL_OR_NOTHING` in
 * `approvehr-api/src/modules/attendance/schemas.ts`.
 */
export const GEOFENCE_ALL_OR_NOTHING =
  "A geofence needs latitude, longitude and a radius together, or none of them.";

export type NewWorkLocationInput = {
  name: string;
  addressLine?: string;
  remoteAllowed?: boolean;
  latitude?: number;
  longitude?: number;
  radiusMetres?: number;
};

/**
 * A change. Absent leaves a field alone; `null` clears it.
 *
 * The distinction is the whole reason this is not `Partial<ApiWorkLocation>`:
 * sending all three fence parts as `null` is how a company removes a fence it
 * drew by mistake, and omitting them keeps the fence that is there. A sentinel
 * value would make those the same request.
 */
export type WorkLocationPatch = {
  name?: string;
  addressLine?: string | null;
  remoteAllowed?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  radiusMetres?: number | null;
};

/* --------------------------------------------------- biometric terminals */

/**
 * A terminal registered against this company.
 *
 * The reading rules on this shape are the two this codebase keeps restating,
 * and both are load-bearing here:
 *
 * - **`secret` is masked, and null offline.** The API always sends a masked
 *   `whsec_…abcd`; the plaintext comes back exactly twice, from `registerDevice`
 *   and `rotateDeviceSecret`, and never again. Demo mode sends **null** rather
 *   than inventing one — a locally generated secret would look exactly like a
 *   real credential and would sign deliveries nothing on earth would accept, so
 *   somebody would hand it to a site engineer and lose an afternoon. Absent is
 *   absent.
 * - **`unmappedPunches` is null offline** for the same reason `assigned` is null
 *   on a work location: there is no ingestion endpoint without a server, so no
 *   tap can ever arrive, and a confident 0 would read as "everybody on this
 *   device is mapped".
 *
 * `lastSeenAt` is null until a delivery is accepted, in both modes. A terminal
 * that has gone quiet is the failure nobody notices, because no punches looks
 * exactly like nobody clocking in.
 */
export type ApiAttendanceDevice = {
  id: string;
  /** The manufacturer's serial, as printed on the unit. The agent sends this. */
  serialNumber: string;
  label: string;
  workLocationId: string | null;
  workLocationName: string | null;
  /** Switched off without archiving — a unit away for repair, say. */
  active: boolean;
  lastSeenAt: string | null;
  /** Masked, or null in demo mode. Never the plaintext. See above. */
  secret: string | null;
  enrolments: number;
  /** Taps attributed to nobody. Null in demo mode — no tap can arrive. */
  unmappedPunches: number | null;
  archivedAt: string | null;
  createdAt: string;
  /**
   * Who talks to us for this device. An AGENT box signs deliveries with a
   * secret; a TUYA (Smart Life) door is polled from the cloud and has none.
   */
  provider: "AGENT" | "TUYA";
  /** Every scan is an arrival; nothing on this device counts as a clock-out. */
  entryOnly: boolean;
  /** A Smart Life device that has not synced for five days. */
  syncStale: boolean;
};

/**
 * One terminal number in words. Smart Life ids arrive as `fp:3`, `card:12` and
 * `face:7`; a person choosing who they belong to should not have to decode
 * them. Anything else (an agent's `0047`) is shown exactly as it came.
 */
export function deviceUserLabel(deviceUserId: string): string {
  const match = /^(fp|card|face):(.+)$/.exec(deviceUserId);
  if (!match) return deviceUserId;
  const word = { fp: "Fingerprint", card: "Card", face: "Face" }[
    match[1] as "fp" | "card" | "face"
  ];
  return `${word} ${match[2]}`;
}

/** A number the device has sent taps for that nobody is mapped to yet. */
export type ApiUnmappedNumber = {
  deviceUserId: string;
  /** What Smart Life calls them, when it says. */
  deviceUserName: string | null;
  punches: number;
};

/**
 * One door scan outside working hours, waiting for HR.
 */
export type ApiAfterHoursScan = {
  punchId: string;
  employeeId: string;
  employeeName: string;
  deviceLabel: string;
  punchedAt: string;
  /** `YYYY-MM-DD`, company-local. */
  workDate: string;
  /** A weekend or confirmed public holiday. */
  nonWorkingDay: boolean;
  review: "PENDING" | "DISMISSED" | "COUNTED";
  reviewedAt: string | null;
  reviewedByName: string | null;
  reviewNote: string | null;
};

/**
 * The one response that carries a readable secret.
 *
 * Returned by registering and by rotating, and by nothing else. `secretNote` is
 * the API's own sentence about what to do with it — rendered verbatim, because
 * it is the only warning somebody gets that this will not be shown again.
 */
export type ApiDeviceSecret = ApiAttendanceDevice & {
  /** The plaintext, this once. */
  secret: string;
  secretNote: string;
};

export type ApiDeviceEnrolment = {
  id: string;
  /** What the terminal calls them. A string: some devices write `0047`. */
  deviceUserId: string;
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  createdAt: string;
};

/**
 * What mapping an enrolment number did, including what it went back for.
 *
 * `punches` and `days` are the backlog it claimed. Mapping a number is the
 * moment a pile of unattributed taps becomes somebody's timesheet, and a screen
 * that did not say how much it had just absorbed would be hiding a change to
 * somebody's pay.
 */
export type ApiEnrolmentResult = {
  deviceUserId: string;
  employeeId: string;
  employeeName: string;
  punches: number;
  days: number;
  note: string;
};

export type NewDeviceInput = {
  serialNumber: string;
  label: string;
  workLocationId?: string;
};

/** Sparse. Absent leaves a field alone; `null` detaches the office. */
export type DevicePatch = {
  label?: string;
  workLocationId?: string | null;
  active?: boolean;
  entryOnly?: boolean;
};

/**
 * Why demo mode cannot issue one.
 *
 * Rendered wherever the plaintext would be. The reason matters more than the
 * refusal: a locally generated string would be indistinguishable from a real
 * credential.
 */
export const DEVICE_SECRET_NEEDS_API =
  "A signing secret is issued by the server. One made up in this browser would look exactly like a real one and would sign deliveries nothing would accept, so none is shown here.";

/** One person, one day. */
export type ApiRosterRow = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  /** Server-resolved. See the note at the top of this file. */
  status: AttendanceStatus;
  /** `HH:MM`, or null when they never clocked. */
  clockIn: string | null;
  clockOut: string | null;
  /**
   * The app closed the day because nobody clocked out, so `clockOut` is the end of
   * the shift and not a time anybody left. Absent on an older server.
   */
  clockOutByApp?: boolean;
  /** Minutes past the grace period. Zero unless the status is `LATE`. */
  lateByMinutes: number;
  /**
   * Minutes clocked out before the shift's grace-adjusted end. Zero unless
   * they left early — independent of `status`: somebody can be `LATE` and
   * still leave early, the same way `lateByMinutes` sits beside `LATE`
   * rather than being folded into a seventh status.
   */
  earlyByMinutes: number;
  /** The location's name, already resolved. There is no id on this row. */
  workLocation: string | null;
  /** The approved leave explaining an absence, where there is one. */
  leave: { id: string; type: string; endDate: string } | null;
  /**
   * Where they are working away, and their last day there when it is known. The
   * status is `PRESENT` with no clock-in. Absent from an older API.
   */
  offsite?: { place: string; until: string | null } | null;
  /**
   * A clock-in that contradicts the day's status — somebody on approved leave
   * or a public holiday who turned up anyway. Worth showing rather than
   * silently resolving: it is either unrecorded cancelled leave or somebody
   * owed extra pay.
   */
  anomaly: string | null;
  /** Set when HR corrected this entry. The reason travels with the change. */
  correctionNote: string | null;
  /**
   * When **this person** is expected that day, `HH:MM`: their own schedule's
   * hours, or a special day's, or the company's. Absent from an older API, and
   * null when the day is not a working day for them.
   *
   * Read it with `expectedHours` rather than printing the company policy beside
   * a person who works different hours — somebody on a Saturday schedule is not
   * expected at 08:00.
   */
  expectedStart?: string | null;
  expectedEnd?: string | null;
  /** The schedule those hours came from, when one did. Null for the company's own. */
  scheduleName?: string | null;
  /**
   * The expected shift finishes the next morning: `expectedEnd` is earlier than
   * `expectedStart`. Absent from an older API, which reads as a day shift.
   */
  overnight?: boolean;
  /**
   * `YYYY-MM-DD`, set when this row's clock-in belongs to an earlier day: a night
   * shift still running at 03:00 began yesterday, and is carried onto today's row
   * so the ordinary Clock out button closes it. Null for everybody else, and
   * absent from an older API.
   */
  startedOn?: string | null;
};

export type ApiRoster = {
  /** `YYYY-MM-DD`. The server's answer, not the browser's clock. */
  date: string;
  /**
   * The server's own `HH:MM`, in the organisation's day.
   *
   * The same fact as `date`, one unit finer, and needed for the same reason.
   * Attendance times are UTC-rendered throughout, so a client working out how
   * long somebody has been clocked in from its own wall clock is out by its own
   * UTC offset — a whole hour in Lagos. Anchor on this instead.
   */
  time: string;
  policy: ApiAttendancePolicy;
  /** Exceptions first: absent, late, on leave, present, holiday, rest day. */
  rows: ApiRosterRow[];
  /**
   * Clock-ins on file for the day.
   *
   * Zero is a **presence check**, never a count of absences. Together with
   * `tracked` below it is how a screen looking at a past day tells "nobody
   * clocked in" from "we have no record for that day" — two different claims,
   * and reading the second as the first is what paid everybody ₦0.
   */
  recorded: number;
  /**
   * Whether the organisation was recording attendance at all by this date.
   *
   * False for every day before its first clock-in ever, where the rows are all
   * `ABSENT` and none of them means anything. The rows still carry their
   * statuses — the server does not suppress one — so it is the screen's job to
   * refuse to render a wall of absences it has been told not to believe.
   */
  tracked: boolean;
  /**
   * The caller's most recent day **before** this one with a clock-in and no
   * clock-out, or `null`.
   *
   * The roster is one day, so an unclosed day drops off it at midnight and the
   * card would otherwise say only "you have not clocked in today". This is how
   * somebody finds out yesterday is still open. Only ever set for a roster of
   * today, and only about the caller.
   *
   * Optional, not just nullable: an API that predates it does not send the key
   * at all, and a screen has to read that as "nothing to say".
   */
  earlierOpen?: { date: string; clockIn: string } | null;
  /**
   * The caller's record is marked as not a member of staff, so nobody is waiting for
   * them to clock in. Absent from an API that predates it, which reads as staff.
   */
  callerNotStaff?: boolean;
};

/**
 * One day of a month, for a calendar cell. Every figure is the server's.
 *
 * `GET /attendance/summary?month=YYYY-MM` answers the whole month in one
 * request. Reading `/roster` thirty times to draw a calendar is thirty round
 * trips, a rate limit, and a grid slower to appear than the table under it.
 *
 * The counts come from the same resolver `/roster` uses
 * (`attendance/day-status.ts` in the API), which is why a cell and the day table
 * beneath it cannot disagree — and why nothing on this side re-derives a status.
 */
export type ApiAttendanceDay = {
  /** `YYYY-MM-DD`. */
  date: string;
  /** Holiday, then rest day, then working — the roster's own first two steps. */
  kind: "HOLIDAY" | "REST_DAY" | "WORKING";
  /**
   * The public holiday on this date, if any.
   *
   * Present for an ungazetted date too, where `kind` stays `WORKING`. See
   * `UNCONFIRMED_HOLIDAY_EFFECT` in `lib/api/leave.ts`: attendance filters to
   * confirmed dates while payroll proration and the overtime rate read every
   * row, so an expected date already costs money and is still a working day
   * here. Mark it differently rather than resolving the disagreement.
   */
  holiday: { name: string; confirmed: boolean } | null;
  /** People on the payroll that day. Not the same figure all month. */
  people: number;
  /** Clock-ins on file. Zero is the presence check. */
  recorded: number;
  /** Whether the organisation was recording attendance by this date. */
  tracked: boolean;
  /**
   * Later than the server's today.
   *
   * The server's answer, not the browser's, because the browser's clock is not
   * the one the records were written against — and in demo mode it is not even
   * the same year. A calendar must not offer a day that has not happened.
   */
  future: boolean;
  present: number;
  late: number;
  /** Approved leave — a fact from the leave table, whoever clocked in. */
  onLeave: number;
  /**
   * People the roster reports `ABSENT`.
   *
   * **Null on an untracked day, and on a day still ahead**, and `number | null`
   * on purpose: a formatter that accepted a plain number here would have to print
   * something for a day nothing is known about, and the number it would print is
   * 0 out of N. That is the zero-pay bug wearing a calendar. Say "no attendance
   * recorded" instead.
   */
  absent: number | null;
};

export type ApiAttendanceSummary = {
  /** `YYYY-MM`, echoed back so a stale answer can be recognised. */
  month: string;
  from: string;
  to: string;
  policy: ApiAttendancePolicy;
  /** The server's today, so a calendar marks it from the same clock. */
  today: string;
  /**
   * The organisation's earliest clock-in ever, or null if it has never recorded
   * one. The boundary every day's `tracked` is measured against.
   */
  firstRecordedDate: string | null;
  days: ApiAttendanceDay[];
};

/** Kobo, as the wire has it. Deliberately not exported — see the money note. */
type WireTimesheetRow = {
  employeeId: string;
  employeeName: string;
  workingDays: number;
  daysPresent: number;
  daysLate: number;
  daysEarly: number;
  /** Days clocked in and out for less than the shift is worth. */
  daysShort: number;
  daysOnLeave: number;
  daysUnexplained: number;
  /**
   * The days that need looking at, named by the API.
   *
   * Every figure above already existed as a column; what did not exist was the
   * product saying which of them is a problem. A row of six numbers leaves the
   * reader to decide, and on a month of a hundred people nobody does.
   *
   * Render `label` — a second copy of these four names here is how the screen
   * and the export come to describe the same day differently.
   */
  exceptions: { code: string; label: string; days: number }[];
  hours: number;
  proration: {
    unpaidDays: number;
    workingDaysPerMonth: number;
    amountKobo: number;
  };
};

type WireTimesheet = {
  from: string;
  to: string;
  workingDays: number;
  rows: WireTimesheetRow[];
  /**
   * How many rows have something on them, **whether or not the filter is on**.
   *
   * Computed before narrowing on purpose: a count of exceptions that shrank
   * when you filtered to exceptions would be describing the filter rather than
   * the month.
   */
  withExceptions: number;
};

export type ApiTimesheetRow = Omit<WireTimesheetRow, "proration"> & {
  /**
   * What payroll would withhold for unexplained absence.
   *
   * `workingDaysPerMonth` is payroll's own divisor read from `PayrollSettings`,
   * not an assumption made here — so a company on a 26-day month prorates
   * against 26 and this figure is the one the run will actually use.
   *
   * **Except for somebody on a rota**, where payroll counts their rostered days
   * instead. See the rota note at the top of this file.
   */
  proration: {
    unpaidDays: number;
    workingDaysPerMonth: number;
    /** **Naira.** Converted once, here. */
    /** Null where no pay is set: there is no figure to withhold a share of. */
    amount: number | null;
  };
};

export type ApiTimesheet = {
  /** `YYYY-MM-DD`. The first working day the window actually covered. */
  from: string;
  to: string;
  /** Working days in the window, public holidays excluded. */
  workingDays: number;
  rows: ApiTimesheetRow[];
  /**
   * How many rows have something on them, **before** any narrowing.
   *
   * So the figure describes the month rather than the view: a count that
   * shrank when you filtered to exceptions would be reporting the filter back
   * at you.
   */
  withExceptions: number;
};

/** What a clock-in or clock-out answers with. A write returns the fact, not a row. */
export type ApiClockResult = {
  employeeId: string;
  date: string;
  /** `HH:MM`, the time actually recorded. Show it back rather than guessing. */
  time: string;
  /**
   * The location the clock-in was recorded against, where there is one.
   *
   * Resolved by the API from what was sent, else from the employee's own
   * record — so it is the location a fence was judged against, and the name to
   * show back. Null on a clock-out, and for anybody with no location assigned.
   */
  workLocation?: { id: string; name: string } | null;
  /**
   * Metres from that location when a position was sent, else null.
   *
   * **Absent is absent.** Null means no position was taken, not that somebody
   * clocked in at the centre of the fence — so render it as nothing, never as
   * "0m away".
   */
  distanceMetres?: number | null;
};

/* ----------------------------------------------------------------- geofence */

/**
 * A clock-in the API turned down on location grounds.
 *
 * Four reasons, and they are four different situations rather than four
 * wordings of one:
 *
 * - `outside` — the device's whole accuracy circle is beyond the radius. They
 *   are not there.
 * - `unproven` — the circle straddles the boundary, so the fix is too coarse to
 *   decide it. They may well be standing in reception; their phone cannot show
 *   it. The API refuses rather than guessing, and says so.
 * - `position_required` — the location has an enforced fence and no position
 *   came with the request.
 * - `assigned_location` — their own office has an enforced fence and they
 *   picked a remote-allowed or unfenced location instead. `locationName` is
 *   their own office, and `distanceMetres`/`accuracyMetres` are null.
 *
 * `summary` is the API's own one-line phrasing of the fact — "You are 340m from
 * Lagos HQ". Show it as the heading and `ApiError.message` underneath, which
 * carries the way forward. **Do not reformat the distance here**: phrasing it in
 * the browser means a second distance formatter that drifts from the API's, and
 * the whole reason `summary` is on the wire is so this side formats nothing.
 */
export type GeofenceRefusal = {
  reason: "outside" | "unproven" | "position_required" | "assigned_location";
  summary: string;
  locationName: string;
  radiusMetres: number;
  distanceMetres: number | null;
  accuracyMetres: number | null;
};

const GEOFENCE_REASONS = [
  "outside",
  "unproven",
  "position_required",
  "assigned_location",
] as const;

/**
 * The geofence facts on an error, or null when it is some other refusal.
 *
 * Switches on `details.reason` rather than on the message, per the rule the API's
 * `lib/errors.ts` states: codes and structured details are stable, wording is
 * free to improve.
 */
export function geofenceRefusal(error: unknown): GeofenceRefusal | null {
  if (!(error instanceof ApiError)) return null;
  const details = error.details;
  if (details === undefined || details === null || Array.isArray(details))
    return null;
  const reason = (details as Record<string, unknown>)["reason"];
  if (typeof reason !== "string") return null;
  if (!GEOFENCE_REASONS.some((known) => known === reason)) return null;
  return details as unknown as GeofenceRefusal;
}

export type ApiCorrection = {
  id: string;
  employeeId: string;
  date: string;
  clockIn: string | null;
  clockOut: string | null;
  workLocation: string | null;
  correctionNote: string | null;
};

/** What `HistoryQuery.status` may narrow a range down to. */
export type HistoryStatusFilter = AttendanceStatus | "EARLY";

/** One day of one person's own attendance. */
export type ApiHistoryRow = {
  /** `YYYY-MM-DD`. */
  date: string;
  status: AttendanceStatus;
  clockIn: string | null;
  clockOut: string | null;
  /**
   * The app closed the day because nobody clocked out, so `clockOut` is the end of
   * the shift and not a time anybody left. Absent on an older server.
   */
  clockOutByApp?: boolean;
  lateByMinutes: number;
  earlyByMinutes: number;
  workLocation: string | null;
  leave: { id: string; type: string } | null;
  /** Where they were working away, so there was nothing to clock. Absent from an older API. */
  offsite?: string | null;
  correctionNote: string | null;
};

export type ApiHistory = {
  employeeId: string;
  from: string;
  to: string;
  /** Newest first. A day before the organisation's first-ever clock-in, or
      one that has not happened yet, is not in this list at all — not present,
      not absent. See `ApiRoster.tracked` for the same discipline elsewhere. */
  rows: ApiHistoryRow[];
};

/**
 * An employee's own account of what a day's attendance should say, waiting
 * on HR.
 *
 * Distinct from `ApiCorrection`, which is the *result* of an HR-typed fix
 * applied immediately. This is a **proposal** — the same shape
 * `EmployeeChangeRequest` uses for a bank account: held until somebody with
 * `EDIT_RECORDS` agrees, and only then applied through the very function an
 * HR-typed correction uses. `status` other than `PENDING` means it is
 * settled. `WITHDRAWN` means the person took it back, or a newer request for
 * the same day replaced it (`decisionNote` says which).
 *
 * `decisionNote` is what the approver wrote, and is the reason a request was
 * declined. For `WITHDRAWN` it is a line the server wrote, not a person's words.
 */
export type ApiCorrectionRequest = {
  id: string;
  employeeId: string;
  /** `YYYY-MM-DD`. */
  workDate: string;
  requestedAt: string;
  /** What the record said when this was raised — the snapshot, not a live read. */
  clockInBefore: string | null;
  clockOutBefore: string | null;
  /** What was asked for. Null means "no change asked to this side". */
  clockInAfter: string | null;
  clockOutAfter: string | null;
  reason: string;
  status: "PENDING" | "APPROVED" | "DECLINED" | "WITHDRAWN";
  decidedAt: string | null;
  decisionNote: string | null;
};

/* ------------------------------------------------------------------- bodies */

/**
 * Omit `employeeId` to clock yourself in — the API reads it off the session.
 *
 * Sending it, or sending `at`, is an HR action and needs `EDIT_RECORDS`. This
 * matters in connected mode: the browser's idea of who is signed in is a *user*
 * id, and passing one where an employee id belongs looks up nothing.
 */
export type ClockInBody = {
  employeeId?: string;
  workLocationId?: string;
  /** `HH:MM`. Needs `EDIT_RECORDS`; omit it and the API uses now. */
  at?: string;
  /** `YYYY-MM-DD`. Omit for today. */
  date?: string;
  /**
   * Where the device says it is. Only worth sending for a location whose fence
   * is enforced — `useAttendanceMutations` decides that and asks for it there.
   *
   * `accuracyMetres` is not decoration. The API accepts the fence only when the
   * whole accuracy circle falls inside the radius, and refuses to judge one it
   * cannot decide, so dropping it would turn "your device cannot tell" into a
   * confident answer nobody could defend.
   */
  position?: {
    latitude: number;
    longitude: number;
    accuracyMetres?: number;
  };
};

export type ClockOutBody = {
  employeeId?: string;
  at?: string;
  date?: string;
};

/**
 * A correction. `note` is required by the schema, not by convention.
 *
 * `null` clears a time; `undefined` leaves it alone. The two are different
 * requests and the difference is the whole reason this is not `string | null`
 * with a sentinel.
 */
export type CorrectionBody = {
  clockIn?: string | null;
  clockOut?: string | null;
  workLocationId?: string | null;
  /** At least three characters. The API refuses a blank one. */
  note: string;
};

export type PolicyBody = Partial<{
  shiftStart: string;
  shiftEnd: string;
  graceMinutes: number;
  /** ISO weekdays, 1–7. */
  workingWeekdays: number[];
  selfServiceClockIn: boolean;
}>;

/**
 * One working day of a schedule. **ISO weekday: 1 = Monday, 7 = Sunday**, the
 * same numbering as `ApiAttendancePolicy.workingWeekdays`. A weekday that is
 * missing from a schedule's `days` is a day off, so there is no "off" entry.
 */
export type ScheduleDay = {
  weekday: number;
  /** `HH:MM`. */
  start: string;
  end: string;
};

/**
 * A named week: which days somebody works and when.
 *
 * Assigned to departments and to people. Resolved on the server in one order,
 * **a person's own schedule, then their department's, then the company's hours**,
 * and a special day beats all of them — so nothing on this side works out whose
 * hours apply. `ApiRosterRow.expectedStart` carries the answer.
 */
export type ApiWorkSchedule = {
  id: string;
  name: string;
  days: ScheduleDay[];
  departments: { id: string; name: string }[];
  people: { id: string; name: string; departmentId: string | null }[];
};

/**
 * Creating a schedule. `departmentIds` and `employeeIds` are optional, and a
 * schedule nobody is assigned to is allowed: it simply applies to no one yet.
 */
export type WorkScheduleBody = {
  name: string;
  days: ScheduleDay[];
  departmentIds?: string[];
  employeeIds?: string[];
};

/**
 * A change. Every field is optional, but **`departmentIds` and `employeeIds`
 * replace the whole set** rather than adding to it: send the full list, or omit
 * the field to leave it alone. The same is true of `days`.
 */
export type WorkSchedulePatch = Partial<WorkScheduleBody>;

/** Who a special day is for: everybody, one department, or one person. */
export type SpecialDayScope = "COMPANY" | "DEPARTMENT" | "PERSON";

/**
 * One date that does not follow the usual week: off, or a custom time range.
 * Beats every schedule and the company hours.
 */
export type ApiSpecialDay = {
  id: string;
  /** `YYYY-MM-DD`. */
  date: string;
  scope: SpecialDayScope;
  departmentId: string | null;
  departmentName: string | null;
  employeeId: string | null;
  employeeName: string | null;
  /** False is a day off. True carries `start` and `end`. */
  working: boolean;
  /** `HH:MM`. Null on a day off. */
  start: string | null;
  end: string | null;
  note: string | null;
};

/**
 * Neither `departmentId` nor `employeeId` is everybody. `working: true` needs
 * `start` and `end`; `working: false` is a day off and carries neither.
 */
export type SpecialDayBody = {
  date: string;
  departmentId?: string;
  employeeId?: string;
  working: boolean;
  start?: string;
  end?: string;
  note?: string;
};

export type SpecialDayPatch = Partial<SpecialDayBody>;

/** `YYYY-MM-DD` bounds, both inclusive and both optional. */
export type SpecialDayParams = { from?: string; to?: string };

/**
 * The hours somebody is expected on a roster day: their own where the row
 * carries them, the company's where it does not.
 *
 * One function so the clock card, the clock menu and the attendance page cannot
 * come to disagree about what "expected" means for the same person. Each end is
 * read on its own, so an API that sends only one of them still gets the company's
 * for the other rather than a blank.
 */
export function expectedHours(
  policy: Pick<ApiAttendancePolicy, "shiftStart" | "shiftEnd">,
  row?: Pick<ApiRosterRow, "expectedStart" | "expectedEnd"> | null,
): { start: string; end: string } {
  return {
    start: row?.expectedStart ?? policy.shiftStart,
    end: row?.expectedEnd ?? policy.shiftEnd,
  };
}

/**
 * What a card says is expected: the hours, or for a night shift the shift.
 *
 * `Expected 08:00–17:00` for everybody on day hours, exactly as it always read;
 * `Night shift 20:00 to 06:00` where the end is the next morning, because the
 * first of those would read as a mistake there.
 */
export function expectedLabel(
  hours: { start: string; end: string },
  overnight: boolean | undefined,
): string {
  return overnight
    ? `Night shift ${hours.start} to ${hours.end}`
    : `Expected ${hours.start}–${hours.end}`;
}

/** The day before a `YYYY-MM-DD`. A date label has no zone, so this is UTC arithmetic. */
function dayBefore(iso: string): string {
  const day = new Date(`${iso}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

/**
 * Whether a clock-in belongs to an earlier day than the one on screen: a night
 * shift still running (or only just finished) this morning began yesterday.
 *
 * `today` is the roster's own day, the server's answer and not the browser's. A
 * row that says nothing, or says it began today, is an ordinary one.
 */
export function startedEarlier(
  startedOn: string | null | undefined,
  today: string,
): startedOn is string {
  return Boolean(startedOn) && startedOn !== today;
}

/**
 * When somebody clocked in, in words: `22:03`, and for a shift that began on an
 * earlier day `22:03 yesterday`, or `22:03 on 17 Dec` when it is older than that.
 * Unchanged for everybody who clocked in today.
 */
export function clockedInAt(
  time: string,
  startedOn: string | null | undefined,
  today: string,
): string {
  if (!startedEarlier(startedOn, today)) return time;
  return startedOn === dayBefore(today)
    ? `${time} yesterday`
    : `${time} on ${shortDate(startedOn)}`;
}

/**
 * A day nobody clocked out of, which the app closed at the end of its hours. Every
 * one of those reads 17:00, and shown bare it said everybody left on the dot.
 */
export const CLOSED_BY_APP = "Closed by the app";

/** When somebody clocked out, for the end of a sentence: `out at 17:24`. */
export function clockedOutAt(
  row: Pick<ApiRosterRow, "clockOut" | "clockOutByApp">,
): string {
  const time = row.clockOut ?? "";
  return row.clockOutByApp ? `closed by the app at ${time}` : `out at ${time}`;
}

/**
 * What the "Late" figure on the roster is late *after*, in words.
 *
 * One start time when everybody counted as late was due at the same one (the
 * company's, in a company with no schedules: exactly what it always said), each
 * person's own where the rows carry it. When the late people were due at
 * different times there is no single one to name, and naming the company's would
 * be wrong for most of them, so it says so.
 */
export function lateAfterLabel(
  policy: Pick<ApiAttendancePolicy, "shiftStart" | "shiftEnd">,
  rows: readonly Pick<
    ApiRosterRow,
    "status" | "expectedStart" | "expectedEnd"
  >[],
): string {
  const starts = new Set(
    rows
      .filter((row) => row.status === "LATE")
      .map((row) => expectedHours(policy, row).start),
  );
  const [only] = starts;
  return starts.size === 1 && only !== undefined
    ? `after ${only}`
    : starts.size === 0
      ? `after ${policy.shiftStart}`
      : "after their start";
}

/**
 * The policy as it reads for one person that day: the company's, with the shift
 * replaced by their own hours where the roster row carries them.
 *
 * For anything that measures a day against `shiftStart` and `shiftEnd` (the
 * running timer's "a full day at", its "over"). Handed the company's 08:00 to
 * 17:00, somebody on a 07:30 to 14:00 Saturday would be told their day was nine
 * hours long and that they had five hours to go.
 */
export function policyForRow<
  P extends Pick<ApiAttendancePolicy, "shiftStart" | "shiftEnd">,
>(policy: P, row?: Pick<ApiRosterRow, "expectedStart" | "expectedEnd"> | null) {
  const { start, end } = expectedHours(policy, row);
  return { ...policy, shiftStart: start, shiftEnd: end };
}

export type TimesheetParams = {
  /** Working days to look back over. The API caps this at 90. */
  days?: number;
  /** `YYYY-MM-DD`. Supplying both overrides `days` as the window. */
  from?: string;
  to?: string;
  /** One person's sheet, for a record page. */
  employeeId?: string;
  /**
   * One branch.
   *
   * From the standup: a company with several offices reads one timesheet and
   * cannot tell whose log is whose. Filters on where somebody **works**, not
   * where they clocked in from — a visitor to Abuja for a day is not the Abuja
   * office.
   */
  workLocationId?: string;
  /** Only the rows with something on them. */
  exceptionsOnly?: boolean;
};

export type HistoryParams = {
  /** Omit for your own. Reading somebody else's needs the same company-wide
      read `/roster` and `/timesheet` do — see `attendanceApi.history`. */
  employeeId?: string;
  /** `YYYY-MM-DD`. Omitted defaults to the last 30 days on the API. */
  from?: string;
  to?: string;
  status?: HistoryStatusFilter;
};

/**
 * At least one of `clockIn`/`clockOut` is required.
 *
 * Unlike `CorrectionBody`, neither side is nullable: this is a proposal, and
 * an employee asking to *clear* their own clock-in is not a request this
 * form expresses — only "it should have said something else".
 */
export type RequestCorrectionBody = {
  /** `YYYY-MM-DD`. */
  date: string;
  clockIn?: string;
  clockOut?: string;
  reason: string;
};

/* ------------------------------------------------------------------- the seam */

/** Kobo to naira. The only division by 100 on this side. */
const naira = (kobo: number): number => Math.round(kobo) / 100;

function toTimesheetRow(wire: WireTimesheetRow): ApiTimesheetRow {
  const { proration, ...rest } = wire;
  return {
    ...rest,
    proration: {
      unpaidDays: proration.unpaidDays,
      workingDaysPerMonth: proration.workingDaysPerMonth,
      amount: naira(proration.amountKobo),
    },
  };
}

/* -------------------------------------------------------------------- calls */

/**
 * One place the address search found: a line a person recognises and the point
 * the map pin goes to. `latitude` first, as people say it; the API has already
 * turned GeoJSON's longitude-first order round.
 */
export type ApiPlace = { label: string; latitude: number; longitude: number };

/**
 * Why an address search could not answer, as one sentence for under the search
 * box. Every case ends the same way on purpose: the map and the typed coordinates
 * still work, so the admin is never stuck.
 *
 * Read from the status alone. 404 is an API from before the search existed (the
 * frontend can deploy first) and reads the same as one that is down.
 */
export function geocodeFailure(error: unknown): string {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 503) {
    return "Address search is turned off. Click the map or enter the coordinates below.";
  }
  if (status === 429) {
    return "Search is busy. Try again in a minute, or enter the coordinates below.";
  }
  return "Address search isn't working right now. Click the map or enter the coordinates below.";
}

export const attendanceApi = {
  policy: (signal?: AbortSignal) =>
    request<ApiAttendancePolicy>("/attendance/policy", {
      ...(signal ? { signal } : {}),
    }),

  /** `MANAGE_SETTINGS`. Refuses a shift that ends before it starts. */
  updatePolicy: (body: PolicyBody) =>
    request<ApiAttendancePolicy>("/attendance/policy", {
      method: "PATCH",
      body,
    }),

  /**
   * Address search for the geofence map picker. `MANAGE_SETTINGS`. Up to five
   * places; `q` is 2 to 200 characters. The API calls Photon on our behalf (see
   * `modules/attendance/geocode.ts` there for why the browser does not).
   */
  geocodeSearch: (q: string, signal?: AbortSignal) =>
    request<{ results: ApiPlace[] }>("/attendance/geocode/search", {
      query: { q },
      ...(signal ? { signal } : {}),
    }).then((body) => body.results),

  /** A map point to its nearest address, for an Address field still empty. */
  geocodeReverse: (
    point: { latitude: number; longitude: number },
    signal?: AbortSignal,
  ) =>
    request<{ results: ApiPlace[] }>("/attendance/geocode/reverse", {
      query: { lat: point.latitude, lng: point.longitude },
      ...(signal ? { signal } : {}),
    }).then((body) => body.results[0] ?? null),

  /**
   * Every location, with its fence.
   *
   * `includeArchived` is for the settings screen, which has to be able to show a
   * switched-off branch in order to offer turning it back on. A picker asking
   * this question leaves it off and gets only the places somebody may clock in
   * at today.
   */
  locations: (
    params: { includeArchived?: boolean } = {},
    signal?: AbortSignal,
  ) =>
    request<ApiWorkLocation[]>("/attendance/locations", {
      query: params.includeArchived ? { includeArchived: true } : {},
      ...(signal ? { signal } : {}),
    }),

  /**
   * Add a place people clock in at. `MANAGE_SETTINGS`.
   *
   * Only the name is required. A geofence is the exception rather than the rule,
   * and the API refuses a partial one — latitude without a radius cannot decide
   * anything, and a fence that silently never matches refuses clock-ins with no
   * visible cause.
   *
   * **`body` takes the object, not a JSON string.** `request` stringifies it;
   * this call used to hand it `JSON.stringify(input)`, which was stringified
   * again and reached the API as a quoted string where an object belonged. Every
   * field came back as a validation failure and none of them named the cause.
   */
  createLocation: (input: NewWorkLocationInput) =>
    request<ApiWorkLocation>("/attendance/locations", {
      method: "POST",
      body: input,
    }),

  /**
   * Move a fence, widen it, rename a branch. `MANAGE_SETTINGS`.
   *
   * Sparse: what is absent is left alone. See `WorkLocationPatch` for why `null`
   * is a different request from omission.
   */
  updateLocation: (id: string, patch: WorkLocationPatch) =>
    request<ApiWorkLocation>(`/attendance/locations/${id}`, {
      method: "PATCH",
      body: patch,
    }),

  /** Off, not gone. Reports how many people are still assigned there. */
  archiveLocation: (id: string) =>
    request<{ name: string; assigned?: number }>(
      `/attendance/locations/${id}`,
      {
        method: "DELETE",
      },
    ),

  /**
   * Back on. Idempotent, so a double click is not an error.
   *
   * The route the create refusal names: an archived location keeps its name, so
   * "Head office exists but is switched off. Turn it back on rather than making
   * a second one." is only actionable because this exists.
   */
  restoreLocation: (id: string) =>
    request<{ id: string; name: string; alreadyOn: boolean }>(
      `/attendance/locations/${id}/restore`,
      { method: "POST" },
    ),

  /* ------------------------------------------------- biometric terminals */

  /**
   * Every registered terminal. `MANAGE_SETTINGS`.
   *
   * `includeArchived` is for this screen, which has to show a switched-off unit
   * in order to offer turning it back on. Nothing else asks.
   */
  devices: (params: { includeArchived?: boolean } = {}, signal?: AbortSignal) =>
    request<{ devices: ApiAttendanceDevice[] }>("/attendance/devices", {
      query: params.includeArchived ? { includeArchived: true } : {},
      ...(signal ? { signal } : {}),
    }).then((res) => res.devices),

  /**
   * Register a terminal. `MANAGE_SETTINGS`.
   *
   * **The response carries the plaintext secret, once.** Show it before the
   * dialog closes; there is no route that returns it again. 409 when the serial
   * is already registered, and the message says whether the existing one is live
   * or merely switched off.
   */
  registerDevice: (input: NewDeviceInput) =>
    request<ApiDeviceSecret>("/attendance/devices", {
      method: "POST",
      body: input,
    }),

  updateDevice: (id: string, patch: DevicePatch) =>
    request<ApiAttendanceDevice>(`/attendance/devices/${id}`, {
      method: "PATCH",
      body: patch,
    }),

  /**
   * Off, not gone. An archived device is refused at ingestion, so a stolen
   * terminal stops being believed the moment somebody says so — without erasing
   * what it reported while it was trusted.
   */
  archiveDevice: (id: string) =>
    request<ApiAttendanceDevice>(`/attendance/devices/${id}`, {
      method: "DELETE",
    }),

  restoreDevice: (id: string) =>
    request<ApiAttendanceDevice>(`/attendance/devices/${id}/restore`, {
      method: "POST",
    }),

  /**
   * A new secret, shown once. The old one stops working immediately.
   *
   * No grace period: a rotation is what somebody does when a secret has leaked,
   * and a window would leave the leaked one signing valid deliveries for the
   * length of it. Whatever the agent buffers meanwhile arrives when it is
   * updated.
   */
  rotateDeviceSecret: (id: string) =>
    request<ApiDeviceSecret>(`/attendance/devices/${id}/rotate-secret`, {
      method: "POST",
    }),

  deviceEnrolments: (id: string, signal?: AbortSignal) =>
    request<{
      enrolments: ApiDeviceEnrolment[];
      unmapped?: ApiUnmappedNumber[];
    }>(`/attendance/devices/${id}/enrolments`, {
      ...(signal ? { signal } : {}),
    }).then((res) => ({
      enrolments: res.enrolments,
      unmapped: res.unmapped ?? [],
    })),

  /** After-hours door scans. `EDIT_RECORDS`. Pending unless `status` says. */
  afterHours: (
    params: {
      status?: ApiAfterHoursScan["review"];
      from?: string;
      to?: string;
    },
    signal?: AbortSignal,
  ) =>
    request<{ scans: ApiAfterHoursScan[] }>("/attendance/after-hours", {
      query: params,
      ...(signal ? { signal } : {}),
    }).then((res) => res.scans),

  /** 409 when somebody already decided it. */
  dismissAfterHours: (punchId: string, body: { note?: string }) =>
    request<ApiAfterHoursScan>(`/attendance/after-hours/${punchId}/dismiss`, {
      method: "POST",
      body,
    }),

  /** Counts the scan toward the day's hours. The note is required, 3–300. */
  countAfterHours: (punchId: string, body: { note: string }) =>
    request<ApiAfterHoursScan>(`/attendance/after-hours/${punchId}/count`, {
      method: "POST",
      body,
    }),

  /**
   * Say which person an enrolment number means, and go back for its backlog.
   *
   * 409 when that number already belongs to somebody: every tap it has sent is
   * attributed to them, and moving the mapping would silently re-attribute
   * their attendance. Unmap first.
   */
  mapDeviceEnrolment: (
    id: string,
    body: { deviceUserId: string; employeeId: string },
  ) =>
    request<ApiEnrolmentResult>(`/attendance/devices/${id}/enrolments`, {
      method: "POST",
      body,
    }),

  /** Taps already collected keep the person they were attributed to. */
  unmapDeviceEnrolment: (deviceId: string, enrolmentId: string) =>
    request<{ removed: string; note: string }>(
      `/attendance/devices/${deviceId}/enrolments/${enrolmentId}`,
      { method: "DELETE" },
    ),

  /** Defaults to the server's today, which is the date to display. */
  roster: (date?: string, signal?: AbortSignal) =>
    request<ApiRoster>("/attendance/roster", {
      query: { date },
      ...(signal ? { signal } : {}),
    }),

  /**
   * A month of per-day counts. `YYYY-MM`; omitted means the server's month.
   *
   * One request per month, deliberately. A calendar drawn from thirty rosters is
   * thirty requests, and the rate limiter is the least of the problems with it.
   */
  summary: (month?: string, signal?: AbortSignal) =>
    request<ApiAttendanceSummary>("/attendance/summary", {
      query: { month },
      ...(signal ? { signal } : {}),
    }),

  timesheet: async (
    params: TimesheetParams = {},
    signal?: AbortSignal,
  ): Promise<ApiTimesheet> => {
    const wire = await request<WireTimesheet>("/attendance/timesheet", {
      query: {
        days: params.days,
        from: params.from,
        to: params.to,
        employeeId: params.employeeId,
        /* One branch, and only the days that need looking at. Both are
           filters the export takes too, because it validates against this
           same query — so "downloadable filtered report" needed the filters
           rather than a second endpoint. */
        workLocationId: params.workLocationId,
        exceptionsOnly: params.exceptionsOnly,
      },
      ...(signal ? { signal } : {}),
    });
    return { ...wire, rows: wire.rows.map(toTimesheetRow) };
  },

  /**
   * 409 when there is already a clock-in for that day. Show the message.
   *
   * Also 422 when the location has an enforced geofence and the position sent
   * does not satisfy it. That refusal carries structured details — read them
   * with `geofenceRefusal` and show `summary` above `message`, rather than
   * replacing either with "clock-in failed".
   */
  clockIn: async (body: ClockInBody = {}): Promise<ApiClockResult> => {
    const result = await request<{
      employeeId: string;
      date: string;
      clockIn: string;
      workLocation: { id: string; name: string } | null;
      distanceMetres: number | null;
    }>("/attendance/clock-in", { method: "POST", body });
    return {
      employeeId: result.employeeId,
      date: result.date,
      time: result.clockIn,
      workLocation: result.workLocation,
      distanceMetres: result.distanceMetres,
    };
  },

  /** 409 when there is no clock-in to close, or it is already closed. */
  clockOut: async (body: ClockOutBody = {}): Promise<ApiClockResult> => {
    const result = await request<{
      employeeId: string;
      date: string;
      clockOut: string;
    }>("/attendance/clock-out", { method: "POST", body });
    return {
      employeeId: result.employeeId,
      date: result.date,
      time: result.clockOut,
    };
  },

  /**
   * Undo your own clock-out, just after making it.
   *
   * No body: it acts on your entry for today and nothing else. Refused past a
   * short window on the API, because an unbounded undo is a way to manufacture
   * a working day on a product that turns these rows into pay — the refusal
   * names the HR correction as the way through, and this shows that sentence
   * verbatim rather than paraphrasing it.
   */
  undoClockOut: () =>
    request<{ employeeId: string; date: string; clockIn: string | null }>(
      "/attendance/clock-out/undo",
      { method: "POST" },
    ),

  /** `EDIT_RECORDS`. The note is part of the record, not of the request. */
  correct: (employeeId: string, date: string, body: CorrectionBody) =>
    request<ApiCorrection>(`/attendance/entries/${employeeId}/${date}`, {
      method: "PATCH",
      body,
    }),

  /**
   * One person's own day-by-day record. Omit `employeeId` for yourself;
   * naming somebody else needs the same company-wide read `/roster` and
   * `/timesheet` need, and a scoped caller who tries anyway gets their own
   * id back regardless of what they asked for — same as `/timesheet`.
   */
  history: (params: HistoryParams = {}, signal?: AbortSignal) =>
    request<ApiHistory>("/attendance/history", {
      query: {
        employeeId: params.employeeId,
        from: params.from,
        to: params.to,
        status: params.status,
      },
      ...(signal ? { signal } : {}),
    }),

  /** Your own pending or recently-decided correction requests, newest first. */
  myCorrections: (signal?: AbortSignal) =>
    request<ApiCorrectionRequest[]>("/attendance/corrections/mine", {
      ...(signal ? { signal } : {}),
    }),

  /**
   * Ask for your own attendance record to be put right.
   *
   * No permission beyond a staff record — the same door `/clock-in` and
   * `/clock-out` already open for yourself. Deciding it is HR's action, via
   * the shared `/approvals` queue, not this call.
   */
  requestCorrection: (body: RequestCorrectionBody) =>
    request<ApiCorrectionRequest>("/attendance/corrections", {
      method: "POST",
      body,
    }),

  /**
   * Take your own request back while nobody has decided it. The inbox entry
   * closes with it and the record is not touched. A 409 means somebody decided
   * it first, and its message says how.
   */
  withdrawCorrection: (id: string) =>
    request<ApiCorrectionRequest>(`/attendance/corrections/${id}/withdraw`, {
      method: "POST",
    }),

  /* ------------------------------------------------ schedules, special days */

  /** Every schedule, with the departments and people it applies to. */
  schedules: (signal?: AbortSignal) =>
    request<ApiWorkSchedule[]>("/attendance/schedules", {
      ...(signal ? { signal } : {}),
    }),

  /** `MANAGE_SETTINGS`. A weekday left out of `days` is a day off. */
  createSchedule: (body: WorkScheduleBody) =>
    request<ApiWorkSchedule>("/attendance/schedules", {
      method: "POST",
      body,
    }),

  /**
   * `MANAGE_SETTINGS`. Sparse, except that `departmentIds` and `employeeIds`
   * replace the whole set: see `WorkSchedulePatch`.
   */
  updateSchedule: (id: string, patch: WorkSchedulePatch) =>
    request<ApiWorkSchedule>(`/attendance/schedules/${id}`, {
      method: "PATCH",
      body: patch,
    }),

  /** `MANAGE_SETTINGS`. Everybody on it goes back to the company's hours. */
  deleteSchedule: (id: string) =>
    request<void>(`/attendance/schedules/${id}`, { method: "DELETE" }),

  /** Special days, optionally between two dates. */
  specialDays: (params: SpecialDayParams = {}, signal?: AbortSignal) =>
    request<ApiSpecialDay[]>("/attendance/special-days", {
      query: { from: params.from, to: params.to },
      ...(signal ? { signal } : {}),
    }),

  /** `MANAGE_SETTINGS`. See `SpecialDayBody` for what each scope needs. */
  createSpecialDay: (body: SpecialDayBody) =>
    request<ApiSpecialDay>("/attendance/special-days", {
      method: "POST",
      body,
    }),

  /** `MANAGE_SETTINGS`. */
  updateSpecialDay: (id: string, patch: SpecialDayPatch) =>
    request<ApiSpecialDay>(`/attendance/special-days/${id}`, {
      method: "PATCH",
      body: patch,
    }),

  /** `MANAGE_SETTINGS`. The day goes back to the usual hours. */
  deleteSpecialDay: (id: string) =>
    request<void>(`/attendance/special-days/${id}`, { method: "DELETE" }),
};
