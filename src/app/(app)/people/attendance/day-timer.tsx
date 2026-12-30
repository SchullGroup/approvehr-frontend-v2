"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { cn } from "@/lib/cn";
import type { ApiAttendancePolicy } from "@/lib/api/attendance";

/**
 * How long you have been on the clock, ticking.
 *
 * ## Why this counts up rather than down
 *
 * The obvious build is a countdown to closing time, and it is the wrong one for
 * three reasons.
 *
 * **It counts down to leaving, not to having worked.** Nobody's pay depends on
 * when the office closes; it depends on hours put in. A number that treats the
 * end of the day as the goal is a slightly grim thing to put in front of
 * somebody, and it is not the figure the company cares about either.
 *
 * **It is wrong the moment somebody arrives late.** On an 08:00–17:00 shift,
 * clocking in at 10:00 and reading "7 hours until closing" implies a full day
 * on leaving. It is seven hours, not nine. The honest milestone counts from
 * when *this person* started, which is what `fullDayAt` does.
 *
 * **A shift is optional in this product.** A company can leave `shiftStart` and
 * `shiftEnd` unset, and inventing nine-to-five to have something to count
 * against would be exactly the invented figure this codebase refuses
 * everywhere else. With no shift, the elapsed time still ticks and no milestone
 * is claimed.
 *
 * So: **elapsed, with the next real milestone named.** "2h 14m on the clock ·
 * a full day at 16:52" rather than "6h 32m until 17:00".
 *
 * ## What it is actually for
 *
 * The reported problem was that clocking in looked like nothing had happened.
 * The first job of this component is therefore **confirmation** — a number that
 * moves is proof the press registered, in a way a static "Still clocked in" was
 * not. The milestone is the second job.
 *
 * ## The clock it trusts, and the hour this got wrong
 *
 * Both `clockIn` and `serverTime` come from the server, which renders every
 * attendance time in UTC as "the organisation's day" (see `timeOf` in
 * `modules/attendance/service.ts`). The first build of this component ticked
 * off `new Date()` in the browser and read **"1h on the clock" one minute after
 * clocking in** — the browser was UTC+1, and the difference went straight into
 * the figure.
 *
 * So the offset between the two clocks is measured once, on mount, and every
 * tick after that is browser elapsed *plus* that offset. The browser is a good
 * stopwatch and a bad calendar; this uses it only as the former.
 *
 * A readout an hour wrong is worse than no readout, and it is exactly the kind
 * of plausible wrong number this codebase exists to refuse. Nothing here is
 * paid on — the timesheet and payroll read the stored entry, computed
 * server-side — but a figure somebody glances at and trusts has to be right.
 *
 * ## When the day ends under it
 *
 * Every figure here comes from one roster read, and a roster is one day. The
 * anchor is the server's time at that read plus the browser's stopwatch since,
 * so in a window nobody touched it runs straight past midnight — and it used
 * to keep counting, printing "27h 58m" for an 08:26 clock-in the morning after.
 *
 * Two things stop that. The exported `DayTimer` is keyed on the roster's own
 * date and time, so every fresh answer re-anchors it instead of inheriting the
 * last one. And once the stopwatch passes the end of the organisation's day it
 * says so rather than ticking on: `useAttendanceRoster` asks again at midnight
 * and the new answer replaces this one.
 *
 * A night shift is the exception that proves it. Its clock-in is today's until
 * midnight and yesterday's after, and the server's `HH:MM` wraps from 23:59 to
 * 00:00 underneath it. `overnight` lets the stopwatch run on through midnight
 * rather than calling a running shift out of date, and `carried` says the
 * clock-in is a day behind the server's time, so 22:03 at 03:00 is five hours in
 * and not a negative number.
 */

/** Minutes since midnight, from `HH:MM`. Null on anything else. */
function minutesOf(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours > 23 || mins > 59) return null;
  return hours * 60 + mins;
}

const clock = (totalMinutes: number): string => {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

/**
 * "2h 14m", "46m", "8h".
 *
 * No seconds. A second-by-second readout is a stopwatch, and a stopwatch on
 * somebody's working day reads as surveillance rather than as feedback — the
 * minute is the unit the timesheet stores and the unit anybody cares about.
 * It still ticks every thirty seconds so the change is visible.
 */
function spell(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(m / 60);
  const mins = m % 60;
  if (hours === 0) return `${String(mins)}m`;
  if (mins === 0) return `${String(hours)}h`;
  return `${String(hours)}h ${String(mins)}m`;
}

type DayTimerProps = {
  /** `HH:MM` from the roster row. */
  clockIn: string;
  /** `HH:MM` from the roster itself — the server's clock, not the browser's. */
  serverTime: string;
  /** `YYYY-MM-DD`, the roster's own day. Used only to tell one day's answer from the next. */
  date: string;
  policy: ApiAttendancePolicy | null;
  className?: string;
  /**
   * The clock-in was on the day before, so `clockIn` reads later in the day than
   * the server's `time`: a night shift still running at 03:00 began at 22:03.
   */
  carried?: boolean;
  /**
   * The shift finishes the next morning. Passing midnight is then part of the
   * shift, so the timer counts on instead of saying a new day has started.
   */
  overnight?: boolean;
  /**
   * `inline` sits in a sentence, `page` is the figure at the top of a page, and
   * `hero` is that figure in white on the blue card. The same numbers from the
   * same anchor: only the dress changes.
   */
  look?: "inline" | "page" | "hero";
};

export function DayTimer(props: DayTimerProps) {
  /* A key, not an effect: a new answer is a new anchor, and remounting is the
     one way to get that which cannot be forgotten by whoever adds the next
     call site. `date` is in it because `HH:MM` alone repeats every day — the
     same minute tomorrow would otherwise look like the same answer. */
  return (
    <RunningTimer
      key={`${props.date}|${props.serverTime}|${props.clockIn}`}
      {...props}
    />
  );
}

function RunningTimer({
  clockIn,
  serverTime,
  policy,
  className,
  carried = false,
  overnight = false,
  look = "inline",
}: DayTimerProps) {
  const onAccent = look === "hero";
  /* Thirty seconds, not one. The readout is in minutes, so a per-second timer
     would re-render sixty times to change the display twice — and this sits on
     a screen that also holds a roster and a timesheet. `tick` only ever
     measures elapsed milliseconds against `anchor.at` below, never a
     calendar day. */
  const [tick, setTick] = useState(() => Date.now()); // reads-the-clock: an elapsed-time tick, never a calendar day
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 30_000); // reads-the-clock: refreshes the elapsed-time tick above
    return () => clearInterval(id);
  }, []);

  /* The browser's clock at the moment the server told us its own. Everything
     after this is a difference between two browser readings, which is sound
     however far the browser is from the truth in absolute terms. `at` is
     compared only to `tick` above, never read as a calendar day. */
  const [anchor] = useState(() => ({
    server: minutesOf(serverTime),
    at: Date.now(), // reads-the-clock: an elapsed-time anchor, compared only to `tick`
  }));

  const clockedAt = minutesOf(clockIn);
  if (clockedAt === null || anchor.server === null) return null;
  /* A clock-in from the day before is a day's worth of minutes earlier. */
  const started = carried ? clockedAt - 1440 : clockedAt;

  /* `tick` is read a moment before `anchor.at`, so on the first render the
     difference can be -1ms, which floors to a minute that has not passed. */
  const nowMinutes =
    anchor.server + Math.floor(Math.max(0, tick - anchor.at) / 60_000);

  /* The organisation's day ends at 1440. Past it, the roster this was built
     from describes a day that is over, and today's has no such clock-in.
     Counting on would print a figure a day wrong — a number worse than none —
     so this says so and waits for the roster hook's midnight answer. */
  if (nowMinutes >= 1440 && !(overnight && !carried)) {
    return (
      <div className={cn("flex items-center gap-1.5", className)}>
        <Timer
          aria-hidden="true"
          className={cn("size-4", onAccent ? "text-white" : "text-muted")}
        />
        <span
          className={cn(
            "text-body-sm",
            onAccent ? "text-white/90" : "text-muted",
          )}
        >
          Out of date: a new day has started.
        </span>
      </div>
    );
  }
  /* Clocked in later than the server's own clock says it is. Not a state a day
     can be in, so no figure rather than a made-up one. */
  if (nowMinutes < started) return null;
  const elapsed = nowMinutes - started;

  const shiftStart = minutesOf(policy?.shiftStart);
  const shiftEnd = minutesOf(policy?.shiftEnd);

  /**
   * A full working day, in minutes, from the company's own shift.
   *
   * Null when the shift is not set — and null means the milestone is simply not
   * claimed, rather than a default day being assumed. An overnight shift
   * (`shiftEnd` before `shiftStart`) wraps rather than coming out negative.
   */
  const fullDay =
    shiftStart !== null && shiftEnd !== null
      ? shiftEnd > shiftStart
        ? shiftEnd - shiftStart
        : shiftEnd + 1440 - shiftStart
      : null;

  const fullDayAt = fullDay === null ? null : clock(started + fullDay);
  const reachedFullDay = fullDay !== null && elapsed >= fullDay;
  const remaining = fullDay === null ? null : Math.max(0, fullDay - elapsed);

  if (look !== "inline") {
    return (
      <div className={cn("flex flex-col gap-1.5", className)}>
        {/* `aria-live="polite"` for the same reason as below: it changes twice
            an hour and must not interrupt. */}
        <span
          aria-live="polite"
          className={cn(
            "tabular font-semibold",
            onAccent
              ? "text-[3.5rem] leading-none text-white"
              : "text-h2 tracking-[-0.03em] text-ink sm:text-[2.75rem] sm:leading-[1.15]",
          )}
        >
          {spell(elapsed)}
        </span>
        <span
          className={cn(
            "text-body-sm",
            onAccent ? "text-white/90" : "text-muted",
          )}
        >
          on the clock
          {fullDayAt !== null && (
            <>
              {" "}
              &middot;{" "}
              {reachedFullDay
                ? `a full day was ${fullDayAt}`
                : `a full day at ${fullDayAt}`}
              {!reachedFullDay && remaining !== null && remaining > 0 && (
                <> &middot; {spell(remaining)} to go</>
              )}
              {reachedFullDay && elapsed > (fullDay ?? 0) && (
                <> &middot; {spell(elapsed - (fullDay ?? 0))} over</>
              )}
            </>
          )}
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-1", className)}
    >
      <span className="flex items-center gap-1.5">
        <Timer aria-hidden="true" className="size-4 text-accent-text" />
        {/* `aria-live="polite"` and not `assertive`: it changes twice an hour
            and must not interrupt somebody reading the rest of the page. */}
        <span
          aria-live="polite"
          className="tabular text-body-sm font-semibold text-ink"
        >
          {spell(elapsed)}
        </span>
        <span className="text-body-sm text-muted">on the clock</span>
      </span>

      {/* The milestone, only where the company has said what a day is. */}
      {fullDayAt !== null && (
        <span className="text-meta text-muted">
          {reachedFullDay ? (
            <>
              &middot; a full day was {fullDayAt}
              {/* Past the line, this is the actionable fact — this product has
                  an overtime module, and extra hours are claimed rather than
                  assumed. Stated, not totalled: what counts as overtime is the
                  overtime screen's rule and not this readout's. */}
              {elapsed > (fullDay ?? 0) && (
                <>
                  {" "}
                  &middot;{" "}
                  <span className="font-medium text-warning-text">
                    {spell(elapsed - (fullDay ?? 0))} over
                  </span>
                </>
              )}
            </>
          ) : (
            <>
              &middot; a full day at {fullDayAt}
              {remaining !== null && remaining > 0 && (
                <> &middot; {spell(remaining)} to go</>
              )}
            </>
          )}
        </span>
      )}
    </div>
  );
}
