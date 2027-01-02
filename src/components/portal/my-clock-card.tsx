"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { LogIn, LogOut, Undo2 } from "lucide-react";
import {
  Button,
  ButtonLink,
  HeroBackdrop,
  LoadFailure,
  Select,
  Skeleton,
  StatusLine,
  loadPhase,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { ApiError } from "@/lib/api/client";
import {
  clockedInAt,
  clockedOutAt,
  expectedHours,
  expectedLabel,
  geofenceRefusal,
  policyForRow,
  startedEarlier,
} from "@/lib/api/attendance";
import { PositionError } from "@/lib/geolocation";
import {
  defaultClockLocationId,
  nearestOfficeLine,
  useHomeLocationId,
  STATUS_LABEL,
  useAttendanceMutations,
  useAttendanceRoster,
  useLastClockLocation,
  useMyCorrections,
  useWorkLocations,
} from "@/lib/store/attendance";
import { useCan } from "@/lib/permissions";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatTime } from "@/lib/time";
import { shortDate } from "@/lib/today";
import { HERO_FROM } from "@/components/ui/hero-backdrop";
import { DayTimer } from "@/app/(app)/people/attendance/day-timer";
import { RequestCorrectionDialog } from "@/app/(app)/people/attendance/my-attendance-history";

/** Where a clock was turned down, in the words of whoever turned it down. */
type Refusal = { title: string; detail: string };

/**
 * Somebody's own clock-in, one implementation for every place it is shown, so
 * two screens cannot disagree about what "clocked in" means.
 *
 * - `hero`: the staff home's blue card (`HeroBackdrop`), the time large and a
 *   white button.
 * - `page`: the top of the Attendance page, in that page's own look.
 * - `line`: one line and one button, for somebody whose page is about other
 *   people's day and who still has to clock in.
 *
 * It takes no "and now refresh that too" callback and refreshes nothing itself:
 * `announceClock()` inside the mutation does. See the note in `run`.
 */
export function MyClockCard({
  showFailure = true,
  hero = false,
  look = hero ? "hero" : "page",
}: {
  /** The same as `look="hero"`. */
  hero?: boolean;
  look?: "hero" | "page" | "line";
  /**
   * Whether a failed read is explained here. A screen that already says so
   * beside it passes false, so one failed request is not announced twice.
   */
  showFailure?: boolean;
} = {}) {
  const roster = useAttendanceRoster();
  const locations = useWorkLocations();
  const { clockIn, clockOut, undoClockOut } = useAttendanceMutations();
  const session = useSession();
  /* Creating an employee is `EDIT_RECORDS` on `POST /employees`. Read here so
     the card offers the fix only to somebody the API would let perform it. */
  const canAddPeople = useCan("EDIT_RECORDS");

  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const policy = roster.policy;

  /* Attributing an action to a person needs an employee id, and the id in the
     session is an *account* id when connected. `employeeId` is the one that
     matches a roster row; `displayName` is the one to print. */
  const myRow = roster.rows.find(
    (row) => row.employeeId === session.employeeId,
  );
  /* Their own hours for the day, which differ from the company's for somebody
     on a schedule or a special day. The company's where the row says nothing. */
  const own = policy ? expectedHours(policy, myRow) : null;

  /* A night shift still running, or only just finished, this morning began on
     the day before, and its clock-in is that day's. Nothing else on this card
     changes for it: the one button is still Clock in or Clock out. */
  const carried = startedEarlier(myRow?.startedOn, roster.date);
  /* `22:03`, or `22:03 yesterday` where the shift began on an earlier day. */
  const inAt = myRow?.clockIn
    ? clockedInAt(myRow.clockIn, myRow.startedOn, roster.date)
    : "";
  /* Still derived rather than stored, so a location arriving late becomes the
     default without a setState in an effect. The ids differ between the two
     modes — uuids from the API, `loc-hq` from the seed — so nothing may
     hardcode one, and the remembered id is checked against the live list
     rather than trusted. `defaultClockLocationId` is shared with `ClockMenu`:
     two copies of "which one is preselected" is how the navbar and this card
     come to disagree about where somebody is about to clock in. */
  const remembered = useLastClockLocation();
  const home = useHomeLocationId();
  const locationId = defaultClockLocationId(
    locations.locations,
    remembered,
    picked,
    home,
  );
  /* The row, not the id: `clockIn` needs to know whether this location's fence
     is enforced before it decides to ask the browser where the device is. */
  const selected = locations.locations.find((l) => l.id === locationId) ?? null;

  /* Working away counts as being at work, so there is nothing to press. */
  const site = myRow?.offsite && !myRow.clockIn ? myRow.offsite : null;
  const nothingToClock =
    site !== null ||
    myRow?.status === "ON_LEAVE" ||
    myRow?.status === "HOLIDAY" ||
    myRow?.status === "REST_DAY";
  const whyNothing =
    site && myRow?.status !== "ON_LEAVE"
      ? `${site.place}${site.until ? ` to ${shortDate(site.until)}` : ""}`
      : myRow
        ? `${STATUS_LABEL[myRow.status]} today`
        : "";

  /**
   * Whether the roster has answered, which is the only thing that lets this card
   * say anything about today.
   *
   * It used to read `myRow` straight off an empty list, so for as long as the
   * request was in flight — and for good, if it failed — the card said **"You
   * have not clocked in today"** beside a live Clock in button. Both were claims
   * about the person's day that nobody had checked, and the button invited a
   * second clock-in on top of a first that simply had not loaded. `policy` is
   * null only until the first connected answer, which makes it the honest "has
   * it ever answered" signal; `rows` cannot be, because a real answer for a
   * person with no record is also empty.
   */
  const phase = loadPhase({
    loading: roster.loading,
    error: roster.error,
    hasData: roster.policy !== null,
  });

  /**
   * Both clock actions, and every way they can be turned down.
   *
   * One that goes through says nothing: the clock on this card changes, which is
   * the answer. A refusal is said beside the button that was pressed, and three
   * sources of it are not interchangeable:
   *
   * 1. **The browser**: a `PositionError`, when the device would not say where
   *    it is. Permission denied, position unavailable and timeout have three
   *    different next steps, and it carries the wording for each. No request was
   *    made, so there is no API message to fall back on.
   * 2. **The geofence**: a 422 carrying the distance, the location and the
   *    radius. `summary` is the API's own one-line phrasing of the fact and is
   *    the heading. No distance is formatted here: that would be a second
   *    formatter drifting from the API's.
   * 3. **Everything else**: an `ApiError`, whose message already names the time
   *    and the fix ("Already clocked in at 08:12…").
   *
   * "Clock-in failed" is the one thing none of them may become.
   */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setRefusal(null);
    try {
      await action();
      /* Nothing is reloaded here on purpose. `announceClock()` inside the
         mutation has already asked every attendance read again, by a generation
         in each effect's dependency list. A `reload()` changes the key those
         hooks compare during render instead, which aborts the request the
         announcement just started and holds the old row until a second round
         trip is back: 937ms on this screen rather than 650ms, and five roster
         reads for one clock-out. */
    } catch (error) {
      const position = error instanceof PositionError ? error : null;
      const fence = geofenceRefusal(error);
      const nearest = fence
        ? nearestOfficeLine(error, locations.locations, locationId)
        : null;
      setRefusal({
        title: position?.title ?? fence?.summary ?? "That did not go through",
        detail:
          position?.message ??
          (error instanceof ApiError
            ? nearest
              ? `${error.message} ${nearest}`
              : error.message
            : "Something went wrong. Try again."),
      });
    } finally {
      setBusy(false);
    }
  };

  const clockedIn = Boolean(myRow?.clockIn);
  const running = clockedIn && !myRow?.clockOut;
  const selfService = !policy || policy.selfServiceClockIn;
  /* Somebody with one place to clock in has nothing to choose. */
  const askWhere = selfService && !clockedIn && locations.locations.length > 1;
  /* Said before the click: an unexplained browser prompt is the one people
     dismiss, and a dismissal is remembered. Nothing is said where no fence is
     enforced, because nothing will be asked. The demo asks for no position and
     judges no fence, so it says that instead of promising a prompt. */
  const siteOnly = !(!clockedIn && selected?.geofenceEnforced)
    ? null
    : session.isConnected || !DEMO_ENABLED
      ? `${selected.name} is on site only, so your browser will ask where you are.`
      : `${selected.name} is on site only. The demo does not check where you are.`;

  const goIn = () => void run(() => clockIn(selected));
  const goOut = () => void run(() => clockOut());
  const undo = () => void run(() => undoClockOut());

  /* Not a member of staff: nobody is waiting for them to clock in. */
  if (roster.callerNotStaff) return null;

  /**
   * An account with no employee record cannot clock in, and saying so here is
   * two clicks earlier than the API does.
   *
   * Registering a company creates a `User`, not an `Employee`, so this is usually
   * the owner on day one. Usually, not always: a plain employee whose account was
   * never linked is here too, and `/people/new` is gated by `EDIT_RECORDS`, so
   * only somebody who may use that link is offered it.
   */
  if (!session.employeeId) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-muted">
          {canAddPeople
            ? "You are not on the staff list, so there is nothing here for you to clock."
            : "This account is not linked to an employee record, so there is nothing here to clock. Whoever looks after your people records can link it."}
        </p>
        {canAddPeople && (
          <ButtonLink href="/people/new" variant="outline" size="sm">
            Add yourself as an employee
          </ButtonLink>
        )}
      </div>
    );
  }

  const where = (
    <Select
      aria-label="Where you are clocking in"
      value={locationId}
      onChange={(event) => setPicked(event.target.value)}
    >
      {locations.locations.map((location) => (
        <option key={location.id} value={location.id}>
          {location.name}
        </option>
      ))}
    </Select>
  );

  if (look === "hero") {
    /* White on the gradient, with the label above it in the same white: the
       button the page is for. Its disabled state fades rather than greys, so it
       still reads as the same button. */
    const heroButton =
      "inline-flex h-12 cursor-pointer items-center justify-center gap-2.5 rounded-md bg-white px-6 font-medium whitespace-nowrap shadow-sm transition-colors hover:bg-white/90 active:bg-white/80 disabled:cursor-not-allowed disabled:opacity-60";

    return (
      <div
        className="relative overflow-hidden rounded-xl text-white shadow-sm"
        style={{ backgroundColor: HERO_FROM }}
      >
        <HeroBackdrop />
        <div className="relative flex flex-col gap-6 p-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            {phase === "loading" ? (
              <div aria-hidden="true" className="flex flex-col gap-3">
                <div className="h-4 w-40 rounded bg-white/20" />
                <div className="h-14 w-56 rounded bg-white/20" />
              </div>
            ) : phase === "ready" ? (
              running ? (
                <>
                  <p className="mb-2 text-body-sm text-white/90">
                    {carried
                      ? `On shift since ${inAt}`
                      : `Clocked in at ${myRow?.clockIn ?? ""}`}
                  </p>
                  <DayTimer
                    look="hero"
                    clockIn={myRow?.clockIn ?? ""}
                    serverTime={roster.time}
                    date={roster.date}
                    policy={policy && policyForRow(policy, myRow)}
                    carried={carried}
                    overnight={myRow?.overnight === true}
                  />
                </>
              ) : clockedIn ? (
                <>
                  <p className="mb-2 text-body-sm text-white/90">
                    In at {inAt}, {myRow && clockedOutAt(myRow)}
                  </p>
                  <p className="text-[2.5rem] leading-none font-semibold">
                    Clocked out
                  </p>
                </>
              ) : nothingToClock && myRow ? (
                <>
                  <p className="mb-2 text-body-sm text-white/90">
                    {whyNothing}
                  </p>
                  <p className="text-[2.5rem] leading-none font-semibold">
                    Nothing to clock
                  </p>
                </>
              ) : (
                <>
                  <p className="mb-2 text-body-sm text-white/90">
                    You have not clocked in today
                  </p>
                  <LiveTime />
                  {policy && own && (
                    <p className="mt-3 text-body-sm whitespace-nowrap text-white/90">
                      {expectedLabel(own, myRow?.overnight)}
                      {policy.graceMinutes > 0 &&
                        ` · ${policy.graceMinutes} min grace`}
                    </p>
                  )}
                </>
              )
            ) : null}

            {/* An earlier day still open, in a white box: the warning colour
                is chosen for a light ground and would not read on the blue. */}
            {roster.earlierOpen && (
              <div className="mt-3 rounded-md bg-surface px-3 py-2">
                <EarlierOpenNotice earlier={roster.earlierOpen} />
              </div>
            )}
          </div>

          {phase === "ready" &&
            !nothingToClock &&
            (selfService ? (
              <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:items-end">
                {askWhere && (
                  <label className="flex flex-col gap-1">
                    <span className="text-body-sm text-white/90">Where</span>
                    {where}
                  </label>
                )}
                {siteOnly && (
                  <p className="max-w-xs text-meta text-white/90">{siteOnly}</p>
                )}
                {!clockedIn ? (
                  <button
                    type="button"
                    disabled={busy}
                    className={cn(heroButton, "text-[#1c2872]")}
                    onClick={goIn}
                  >
                    <LogIn aria-hidden="true" className="size-4" />
                    Clock in
                  </button>
                ) : running ? (
                  <button
                    type="button"
                    disabled={busy}
                    className={cn(heroButton, "text-[#1c2872]")}
                    onClick={goOut}
                  >
                    <LogOut aria-hidden="true" className="size-4" />
                    Clock out
                  </button>
                ) : (
                  /* Offered always, as on the plain card: the window is the
                     server's rule, and a second copy of it here would drift. */
                  <button
                    type="button"
                    disabled={busy}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-body-sm font-medium text-white underline underline-offset-4 disabled:opacity-60"
                    onClick={undo}
                  >
                    <Undo2 aria-hidden="true" className="size-3.5" />
                    Undo clock-out
                  </button>
                )}
              </div>
            ) : (
              <p className="text-body-sm text-white/90">
                Your HR team records attendance for everybody.
              </p>
            ))}
        </div>

        {refusal && (
          <div className="relative px-6 pb-6">
            <div className="rounded-md bg-surface p-3">
              <RefusalLine refusal={refusal} />
            </div>
          </div>
        )}

        {phase === "failed" && showFailure && (
          <div className="relative px-6 pb-6">
            <div className="rounded-md bg-surface p-3 text-ink">
              <LoadFailure
                subject="today's clock"
                error={roster.error}
                onRetry={roster.reload}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  /* The one sentence about today, the same on both of the looks below. */
  const today = myRow?.clockIn
    ? myRow.clockOut
      ? `In at ${inAt}, ${clockedOutAt(myRow)}.`
      : carried
        ? `On shift since ${inAt}.`
        : `In at ${myRow.clockIn}.`
    : nothingToClock && myRow
      ? `${whyNothing}: nothing to clock.`
      : "You have not clocked in today.";
  const expected =
    phase === "ready" && !clockedIn && !nothingToClock && policy && own ? (
      <span className="whitespace-nowrap">
        {expectedLabel(own, myRow?.overnight)}
      </span>
    ) : null;

  const button = !clockedIn ? (
    <Button variant="accent" loading={busy} onClick={goIn}>
      Clock in
    </Button>
  ) : running ? (
    <Button
      variant={look === "line" ? "outline" : "accent"}
      loading={busy}
      onClick={goOut}
    >
      Clock out
    </Button>
  ) : (
    /* A mis-click is the common case, and reversing one used to need HR. Offered
       always rather than only inside the window: the window is the server's
       rule, and past it the API refuses and names the correction instead. */
    <Button variant="ghost" size="sm" disabled={busy} onClick={undo}>
      <Undo2 aria-hidden="true" className="size-3.5" />
      Undo clock-out
    </Button>
  );
  const control =
    phase !== "ready" || nothingToClock ? null : !selfService ? (
      <p className="text-body-sm text-muted">
        Your HR team records attendance for everybody.
      </p>
    ) : (
      button
    );
  const under = (
    <>
      {siteOnly && phase === "ready" && !nothingToClock && (
        <p className="text-meta text-muted">{siteOnly}</p>
      )}
      {refusal && <RefusalLine refusal={refusal} />}
      {roster.earlierOpen && <EarlierOpenNotice earlier={roster.earlierOpen} />}
      {phase === "failed" && showFailure && (
        <LoadFailure
          subject="today's clock"
          error={roster.error}
          onRetry={roster.reload}
        />
      )}
    </>
  );

  if (look === "line") {
    if (phase === "failed" && !showFailure) return null;
    return (
      <section
        aria-label="Your clock"
        className="flex flex-col gap-2 border-y border-line py-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          {phase === "loading" ? (
            <Skeleton className="h-5 w-56" />
          ) : (
            <p className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-muted">
              <StatusLine
                tone={running ? "good" : clockedIn ? "quiet" : "waiting"}
                strong
                className="whitespace-normal"
              >
                {today}
              </StatusLine>
              {expected}
            </p>
          )}
          <div className="flex items-center gap-3 max-sm:w-full max-sm:[&>*]:flex-1">
            {askWhere && phase === "ready" && !nothingToClock && (
              <span className="sm:w-52">{where}</span>
            )}
            {phase === "loading" ? <Skeleton className="h-10 w-28" /> : control}
          </div>
        </div>
        {under}
      </section>
    );
  }

  return (
    <section
      aria-label="Your clock"
      className="flex flex-col gap-4 border-b border-line pb-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
        <div className="min-w-0">
          {phase === "loading" ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-12 w-40" />
            </div>
          ) : phase === "ready" ? (
            <>
              <p
                className={
                  nothingToClock && !clockedIn
                    ? "text-h4 font-semibold text-ink"
                    : "text-body-sm font-medium text-muted"
                }
              >
                {today}
              </p>
              {running ? (
                <DayTimer
                  look="page"
                  clockIn={myRow?.clockIn ?? ""}
                  serverTime={roster.time}
                  date={roster.date}
                  policy={policy && policyForRow(policy, myRow)}
                  carried={carried}
                  overnight={myRow?.overnight === true}
                  className="mt-1"
                />
              ) : clockedIn ? (
                <p className="mt-1 text-h2 font-semibold tracking-[-0.03em] text-ink sm:text-[2.75rem] sm:leading-[1.15]">
                  Clocked out
                </p>
              ) : nothingToClock ? null : (
                <>
                  <LiveTime className="mt-1 text-h2 tracking-[-0.03em] text-ink sm:text-[2.75rem] sm:leading-[1.15]" />
                  <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-muted">
                    {expected}
                    {policy && policy.graceMinutes > 0 && (
                      <span className="whitespace-nowrap">
                        {policy.graceMinutes} min grace
                      </span>
                    )}
                  </p>
                </>
              )}
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3 max-sm:w-full max-sm:[&>*]:flex-1">
          {askWhere && phase === "ready" && !nothingToClock && (
            <span className="sm:w-56">{where}</span>
          )}
          {control}
        </div>
      </div>
      {under}
    </section>
  );
}

/** Why the clock was turned down, under the button that was pressed. */
function RefusalLine({ refusal }: { refusal: Refusal }) {
  return (
    <p role="alert" className="text-body-sm text-body">
      <span className="font-medium text-ink">
        {refusal.title.replace(/\.$/, "")}.
      </span>{" "}
      {refusal.detail}
    </p>
  );
}

/**
 * An earlier day nobody clocked out of, and the way to put it right from here.
 *
 * The request form is the attendance page's own `RequestCorrectionDialog`,
 * opened in place rather than linked to. That page offers the form to everybody
 * with a staff record now (`MyAttendanceHistoryPanel`, below the roster for a
 * manager or HR), but it lists the last 30 days and this notice is for the one
 * day that is wrong, so it is asked here without a trip there.
 *
 * Somebody who holds `EDIT_RECORDS` is the one who would decide the request, so
 * they are sent to that day on the attendance calendar instead, where HR's own
 * form changes the record directly.
 *
 * Mounted only when there is such a day, so `useMyCorrections` costs nothing
 * for everybody else. A request already waiting for HR replaces the button
 * rather than sitting beside it, or the card would keep asking for something
 * that has been asked for.
 */
function EarlierOpenNotice({
  earlier,
}: {
  earlier: { date: string; clockIn: string };
}) {
  const corrections = useMyCorrections();
  const canEditRecords = useCan("EDIT_RECORDS");
  const [asking, setAsking] = useState(false);

  const asked = corrections.requests.some(
    (request) =>
      request.workDate === earlier.date && request.status === "PENDING",
  );

  return (
    <div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body-sm text-body">
        {`You did not clock out on ${shortDate(earlier.date)} (in at ${earlier.clockIn}).`}
        {canEditRecords ? (
          <Link
            href={`/people/attendance/history?date=${earlier.date}`}
            className="font-medium text-accent-text underline-offset-4 hover:underline"
          >
            Correct it
          </Link>
        ) : asked ? (
          <span className="text-muted">You have asked HR to correct it.</span>
        ) : (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="min-h-8 cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline"
          >
            Ask for a correction
          </button>
        )}
      </p>

      {asking && (
        <RequestCorrectionDialog
          row={{ date: earlier.date, clockIn: earlier.clockIn, clockOut: null }}
          onClose={() => setAsking(false)}
          onSent={() => {
            setAsking(false);
            corrections.reload();
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------- live time */

const tickEverySecond = (onChange: () => void) => {
  const id = window.setInterval(onChange, 1000);
  return () => window.clearInterval(id);
};

/** A whole-second timestamp, or null on the server so the first paint matches. */
function useNowSecond(): number | null {
  return useSyncExternalStore(
    tickEverySecond,
    () => Math.floor(Date.now() / 1000), // reads-the-clock: a display tick for the hero band, never a calendar day
    () => null,
  );
}

/**
 * The time now, large, in the organisation's zone.
 *
 * The organisation's, not the browser's: "09:02" on a phone set to another zone
 * is the kind of wrong that makes somebody think they are late.
 */
function LiveTime({
  className = "text-[3.5rem] leading-none",
}: {
  className?: string;
}) {
  const timeZone = useOrgTimezone();
  const second = useNowSecond();
  const now = second === null ? null : new Date(second * 1000);
  return (
    <p
      className={cn("font-semibold tabular-nums", className)}
      aria-label="Current time"
    >
      {now === null ? "--:--" : formatTime(now, timeZone)}
    </p>
  );
}
