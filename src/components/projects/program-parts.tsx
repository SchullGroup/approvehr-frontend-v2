"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { StatusLine } from "@/components/ui/ledger";
import { READ_ONLY_PROGRAM, TASK, count } from "@/lib/projects/terms";
import type { Metrics, Program, WorkBucket } from "@/lib/projects/programs";
import { PROJECT_COLORS, PROJECT_COLOR_NAMES } from "@/lib/projects/types";

/**
 * The small pieces every program screen shares: the colour dot, how much is
 * left, who has it, the colour choice, and the sentence that says what a person
 * has here.
 */

/** A program's colour, as a dot beside its name. Never the only thing that names it. */
export function ProgramDot({
  color,
  className,
}: {
  color: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: color }}
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
    />
  );
}

const QUIET_LINK =
  "rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text";

/**
 * How much is left, said once and large, and under it what is late, due this
 * week and finished this week. Each opens the list it counts, in the same words
 * the API counts under, so a figure and its list always agree. A nought is not
 * said.
 */
export function WorkSummary({
  metrics,
  hrefFor,
}: {
  metrics: Metrics;
  hrefFor: (bucket: WorkBucket) => string;
}) {
  /* No tasks, nothing to add up. */
  if (metrics.total === 0) return null;
  const { open, overdue, dueThisWeek, doneThisWeek } = metrics;
  return (
    <div>
      <p className="tabular text-h3 font-semibold text-ink">
        {open === 0 ? (
          "All done"
        ) : (
          <Link href={hrefFor("open")} className={QUIET_LINK}>
            {count(open, "task")} left
          </Link>
        )}
      </p>
      {overdue + dueThisWeek + doneThisWeek > 0 && (
        <p className="tabular mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-body-sm text-muted">
          {overdue > 0 && (
            <Link href={hrefFor("overdue")} className={QUIET_LINK}>
              <StatusLine tone="waiting">{overdue} late</StatusLine>
            </Link>
          )}
          {dueThisWeek > 0 && (
            <Link href={hrefFor("dueThisWeek")} className={QUIET_LINK}>
              {dueThisWeek} due this week
            </Link>
          )}
          {doneThisWeek > 0 && (
            <Link href={hrefFor("doneThisWeek")} className={QUIET_LINK}>
              {doneThisWeek} finished this week
            </Link>
          )}
        </p>
      )}
    </div>
  );
}

/** The colours a program (or a project) can take, as a row of swatches. */
export function ColorChoice({
  value,
  onChange,
  disabled = false,
  labelledBy,
}: {
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
  labelledBy?: string;
}) {
  return (
    <div
      role="radiogroup"
      {...(labelledBy ? { "aria-labelledby": labelledBy } : {})}
      className="flex flex-wrap gap-3"
    >
      {PROJECT_COLORS.map((color) => {
        const on = value.toLowerCase() === color.toLowerCase();
        return (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={PROJECT_COLOR_NAMES[color] ?? color}
            title={PROJECT_COLOR_NAMES[color] ?? color}
            disabled={disabled}
            onClick={() => {
              if (!on) onChange(color);
            }}
            style={{ backgroundColor: color }}
            className={cn(
              "size-6 rounded-full ring-2 ring-offset-2 ring-offset-surface transition-shadow max-sm:size-10",
              "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-text",
              "disabled:cursor-not-allowed disabled:opacity-60",
              on ? "ring-ink" : "ring-transparent hover:ring-line-strong",
            )}
          />
        );
      })}
    </div>
  );
}

/**
 * One plain sentence about what the reader has in this program, or nothing.
 *
 * Read-only people are told once, quietly, and are not shown a control that
 * would refuse them. A person who reaches the program only through a project of
 * theirs is told that the program shows them just that.
 */
export function programNote(program: Program): string | null {
  if (program.access === "READ") return READ_ONLY_PROGRAM;
  if (program.access === null) {
    return `You can see the ${TASK.many} and projects you are on in this program.`;
  }
  return null;
}

/** People drawn before "more". */
const FIRST_PEOPLE = 8;

/**
 * Who has the open work, the busiest first, a hair of a bar beside each so a
 * long list can be scanned. The numbers are said in words; the bar only repeats
 * them. `hrefFor` makes a name a link to that person's tasks.
 */
export function WorkloadBars({
  people,
  unassigned,
  others,
  hrefFor,
}: {
  people: readonly {
    employeeId: string;
    name: string;
    open: number;
    overdue: number;
  }[];
  unassigned?: number;
  others?: { people: number; open: number; overdue: number };
  hrefFor?: (employeeId: string) => string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? people : people.slice(0, FIRST_PEOPLE);
  const more = people.length - shown.length;
  const top = Math.max(1, ...people.map((p) => p.open));
  return (
    <div>
      <ul className="divide-y divide-line border-y border-line">
        {shown.map((person) => {
          const href = hrefFor?.(person.employeeId);
          return (
            <li
              key={person.employeeId}
              className="relative flex min-h-11 items-center gap-4 text-body-sm"
            >
              {href ? (
                <Link
                  href={href}
                  className="min-w-0 flex-1 truncate py-2.5 font-medium text-ink after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text"
                >
                  {person.name}
                </Link>
              ) : (
                <span className="min-w-0 flex-1 truncate font-medium text-ink">
                  {person.name}
                </span>
              )}
              {person.overdue > 0 && (
                <StatusLine tone="waiting">{person.overdue} late</StatusLine>
              )}
              <span
                aria-hidden="true"
                className="hidden h-1 w-24 overflow-hidden rounded-full bg-sunken sm:block"
              >
                <span
                  className="block h-full rounded-full bg-accent"
                  style={{
                    width: `${String(Math.round((person.open / top) * 100))}%`,
                  }}
                />
              </span>
              <span className="tabular w-16 shrink-0 text-right text-muted">
                {person.open} left
              </span>
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-3 rounded-sm text-body-sm text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent-text"
        >
          {more} more {more === 1 ? "person" : "people"}
        </button>
      ) : (
        others &&
        others.people > 0 && (
          <p className="mt-3 text-body-sm text-muted">
            {others.people} more {others.people === 1 ? "person" : "people"}{" "}
            with {others.open} left
            {others.overdue > 0 ? `, ${others.overdue} late` : ""}
          </p>
        )
      )}
      {unassigned !== undefined && unassigned > 0 && (
        <p className="mt-3 text-body-sm text-muted">
          {count(unassigned, "task")} with nobody on{" "}
          {unassigned === 1 ? "it" : "them"}
        </p>
      )}
    </div>
  );
}
