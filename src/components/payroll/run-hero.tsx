"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { Money } from "@/components/ui";
import { naira } from "@/lib/api/payroll";

export type TrackPoint = {
  label: string;
  /** Who, or when, for the step a payroll is on. */
  detail?: string | undefined;
  state: "done" | "now" | "next";
};

const STATE_WORD = { done: "Done", now: "Now", next: "Next" } as const;

/** Review, approve, pay, on one line. */
export function RunTrack({ points }: { points: readonly TrackPoint[] }) {
  return (
    <ol className="flex items-center" aria-label="Where this payroll is">
      {points.map((point, i) => (
        <li
          key={point.label}
          className={cn("flex items-center", i > 0 && "flex-1")}
          {...(point.state === "now" ? { "aria-current": "step" } : {})}
        >
          {i > 0 && (
            <span
              aria-hidden="true"
              className={cn(
                "mx-2.5 h-0.5 min-w-4 flex-1 rounded-full sm:min-w-8",
                points[i - 1]?.state === "done"
                  ? "bg-accent"
                  : "bg-line-strong",
              )}
            />
          )}
          <span
            aria-hidden="true"
            className={cn(
              "mr-2 flex size-5 shrink-0 items-center justify-center rounded-full text-meta font-semibold tabular",
              point.state === "done" && "bg-accent text-white",
              point.state === "now" &&
                "bg-surface text-accent-text ring-2 ring-accent",
              point.state === "next" &&
                "bg-surface text-muted ring-1 ring-line-strong",
            )}
          >
            {point.state === "done" ? (
              <Check className="size-3" />
            ) : (
              String(i + 1)
            )}
          </span>
          <span
            className={cn(
              "text-body-sm font-medium",
              point.state === "next" ? "text-muted" : "text-ink",
            )}
          >
            {point.label}
            <span className="sr-only">: {STATE_WORD[point.state]}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

const TONE = {
  indigo: "bg-well-peri-soft",
  green: "bg-well-green-soft",
} as const;

export type HeroTone = keyof typeof TONE;

/**
 * The one card a payroll page is about: how much, to how many, by when, where it
 * has got to, and the button for what comes next. One row on a wide screen.
 */
export function RunHero({
  tone = "indigo",
  title,
  amountKobo,
  facts,
  payDay,
  track,
  action,
}: {
  tone?: HeroTone;
  title: string;
  /** Null before anything has been worked out. */
  amountKobo: number | null;
  /** "11 people". */
  facts: readonly string[];
  /** The planned day. The real one is asked for when it is marked as paid. */
  payDay?: string | undefined;
  track?: readonly TrackPoint[] | undefined;
  action?: React.ReactNode;
}) {
  /* Who has it now, or the day it was paid. The other steps are only names. */
  const note = (
    track?.find((point) => point.state === "now") ??
    track?.findLast((point) => point.state === "done")
  )?.detail;
  const line = [...facts, payDay && `Pay day ${payDay}`, note].filter(Boolean);

  return (
    <section
      aria-label={title}
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-line px-5 py-4 lg:flex-row lg:items-center lg:gap-8",
        TONE[tone],
      )}
    >
      <div className="min-w-0">
        <h2 className="text-body-sm font-medium text-body">{title}</h2>
        {amountKobo !== null && (
          <Money amount={naira(amountKobo)} decimals size="xl" />
        )}
        <p className="mt-0.5 flex flex-wrap gap-x-4 text-body-sm text-muted">
          {line.map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </p>
      </div>
      {track && (
        <div className="lg:ml-auto lg:w-88">
          <RunTrack points={track} />
        </div>
      )}
      {action && (
        /* The grey button's own fill disappears on a tinted card. */
        <div
          className={cn(
            "flex shrink-0 flex-wrap items-center gap-3 max-sm:w-full max-sm:[&>*]:w-full [&>.bg-sunken]:bg-surface [&>.bg-sunken]:ring-1 [&>.bg-sunken]:ring-line-strong",
            !track && "lg:ml-auto",
          )}
        >
          {action}
        </div>
      )}
    </section>
  );
}
