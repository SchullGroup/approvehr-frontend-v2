import { Check } from "lucide-react";
import { InfoTooltip } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { Streak, WeekDot } from "@/lib/wellness/streak";
import { WellnessArt } from "./art";

/**
 * Your streak, which leads the page: how many days in a row, and this week as
 * seven dots.
 *
 * ## Yours alone, and never a debt
 *
 * A streak is derived from the person's own log and shown only to them: there
 * is no board of streaks, no share button and no comparison with anybody. The
 * words encourage and never threaten. A run that has ended is a run you had; the
 * page says a new one can start today, and nothing about what was lost. This is
 * a health-adjacent feature, not a loyalty scheme.
 *
 * The week's dots are a calendar week, Monday to Sunday. A day after today is
 * drawn as not yet, which is not the same as missed.
 */

export function WeekDots({
  dots,
  className,
}: {
  dots: readonly WeekDot[];
  className?: string;
}) {
  return (
    <ol
      aria-label="This week"
      className={cn("flex items-end justify-between gap-1.5", className)}
    >
      {dots.map((dot) => (
        <li key={dot.day} className="flex flex-1 flex-col items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn(
              "text-meta",
              dot.isToday ? "font-semibold text-ink" : "text-muted",
            )}
          >
            {dot.initial}
          </span>
          <span
            aria-hidden="true"
            className={cn(
              "flex size-7 items-center justify-center rounded-full",
              dot.logged
                ? "bg-check text-well-ink"
                : dot.isToday
                  ? "border-[1.5px] border-accent-text"
                  : dot.upcoming
                    ? "border border-dashed border-line-strong"
                    : "bg-sunken",
            )}
          >
            {dot.logged && <Check className="size-4" strokeWidth={3} />}
          </span>
          <span className="sr-only">
            {dot.name}
            {dot.isToday ? " (today)" : ""}:{" "}
            {dot.logged
              ? "you logged something"
              : dot.upcoming
                ? "not yet"
                : "nothing logged"}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function StreakLead({
  streak,
  last,
  dots,
  lastRunText,
  className,
}: {
  streak: Streak;
  /** The run before, when there is no current one. */
  last: { days: number } | null;
  dots: readonly WeekDot[];
  /** When the last run ended, worded: `3 days ago`. */
  lastRunText?: string;
  className?: string;
}) {
  const running = streak.days > 0;
  const mood = streak.days >= 3 ? "cheering" : running ? "happy" : "sleepy";
  const count = streak.capped ? `${String(streak.days)}+` : String(streak.days);

  const line = running
    ? streak.includesToday
      ? "You have logged today. Nicely done."
      : "Log something today and the run grows by a day."
    : last
      ? `Your last run was ${String(last.days)} ${last.days === 1 ? "day" : "days"}${lastRunText ? `, ending ${lastRunText}` : ""}.`
      : "Log water or steps and your first run begins.";

  return (
    <section
      aria-label="Your streak"
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-12 gap-y-6",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-5">
        <WellnessArt
          name={streak.days >= 3 ? "avocado" : "flame"}
          mood={mood}
          size={92}
          className="max-sm:size-18"
        />
        <div className="min-w-0">
          {running ? (
            <p className="flex flex-wrap items-baseline gap-x-2.5">
              <span className="tabular text-h1 text-ink">{count}</span>
              <span className="inline-flex items-center gap-2 text-body-md text-body">
                {streak.days === 1 ? "day in a row" : "days in a row"}
                <InfoTooltip
                  label="About your streak"
                  text="A day counts when you log water or steps."
                />
              </span>
            </p>
          ) : (
            <p className="text-h3 text-ink">A new run can start today</p>
          )}
          <p className="mt-1 text-body-sm text-muted">
            {line} Only you can see this.
          </p>
        </div>
      </div>
      <WeekDots dots={dots} className="w-full max-w-sm sm:w-80" />
    </section>
  );
}
