import { cn } from "@/lib/cn";
import type { ApiProgressCount, ReviewCycleStage } from "@/lib/api/performance";
import {
  overallShare,
  stageFills,
  type StageCounts,
} from "@/lib/performance/stage-fill";

/**
 * How far along a period is, as one bar cut into its four stages.
 *
 * The same "Progress" and percentage the period card always had, with the line
 * cut into sections so the stage reads at a glance (owner, 27 Nov 2026). One
 * component for every place a period appears, so it looks the same on the
 * Periods list, the Overview and the period page.
 *
 * One word per stage: Self, Manager, Final, Acknowledged. The labels are the
 * visible text; the bar itself is a progressbar with the stage as its value text.
 *
 * A period that has not started is about to be at Self, so Self is the current
 * stage and is drawn as a soft tint, with no percentage: nothing claims progress.
 *
 * ## Where the fill comes from
 *
 * Given `counts`, each section fills by its own "done of how many" and the
 * percentage is the average of the four, so the bar moves as people answer, not
 * when somebody moves the stage. The stage is still the word that is bold. With no
 * counts (a reader who may not see the company's figures, or a server that sends
 * none) it is drawn from the stage alone, as it always was.
 */

/** The stages a period walks, in order, after it starts. */
const STAGES: ReviewCycleStage[] = [
  "SELF",
  "MANAGER",
  "CALIBRATION",
  "PUBLISHED",
];

/** The one word for each, in the same order. Also the HR rail's labels. */
export const STAGE_WORDS = [
  "Self",
  "Manager",
  "Final",
  "Acknowledged",
] as const;

/** How many of the four stages a period has reached. A draft has reached none. */
export function stagesReached(stage: ReviewCycleStage): number {
  const index = STAGES.indexOf(stage);
  return index < 0 ? 0 : index + 1;
}

/** The share of the way through, as the period card has always shown it. */
export function stageShare(stage: ReviewCycleStage): number {
  return stagesReached(stage) / STAGES.length;
}

/** "12 of 67" under a stage's word, and nothing where there is nothing to count. */
function HowMany({ count }: { count: ApiProgressCount | undefined }) {
  if (!count || count.of <= 0) return null;
  return (
    <span className="tabular block font-normal text-muted">
      {count.done} of {count.of}
    </span>
  );
}

export function StageProgress({
  stage,
  tone,
  label = "Progress",
  counts,
  detailed = false,
  className,
}: {
  stage: ReviewCycleStage;
  /**
   * The work done, so the bar follows it. Absent is "not known", which is the
   * stage-only bar, and never an empty one.
   */
  counts?: StageCounts | null;
  /** Say how many under each word, "12 of 67", with all four words on a phone too. */
  detailed?: boolean;
  /** The fill colour. The period's own on its card; the accent where there is none. */
  tone?: string;
  /** The word on the left of the header. A period's name makes a better one for a screen reader. */
  label?: string;
  className?: string;
}) {
  const reached = stagesReached(stage);
  const started = reached > 0;
  /* Not started: Self is the stage to come, so it is the current one. */
  const current = started ? reached - 1 : 0;
  const fill = tone ?? "var(--color-accent)";
  const soft = `color-mix(in srgb, ${fill} 30%, var(--color-sunken))`;
  const word = STAGE_WORDS[current] ?? STAGE_WORDS[0];
  const fills = started && counts ? stageFills(counts) : null;
  const each = counts && [
    counts.self,
    counts.manager,
    counts.finalised,
    counts.acknowledged,
  ];
  const percent = fills
    ? Math.round(overallShare(counts as StageCounts) * 100)
    : Math.round(stageShare(stage) * 100);

  return (
    <div className={cn("@container flex flex-col gap-3", className)}>
      <div className="flex items-baseline justify-between">
        <span className="text-body-sm text-muted">Progress</span>
        {started && (
          <span className="tabular text-h3 font-semibold text-ink">
            {percent}%
          </span>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div
          role="progressbar"
          aria-label={`${label} progress`}
          aria-valuemin={0}
          aria-valuemax={fills ? 100 : STAGES.length}
          aria-valuenow={fills ? percent : reached}
          aria-valuetext={
            !started
              ? "Not started"
              : fills
                ? `${word}, ${String(percent)}% of the work done`
                : `${word}, stage ${String(reached)} of ${String(STAGES.length)}`
          }
          className="grid grid-cols-4 gap-1.5"
        >
          {STAGE_WORDS.map((name, index) => {
            const share = fills?.[index] ?? 0;
            return (
              <span
                key={name}
                aria-hidden="true"
                className="h-2 overflow-hidden rounded-full bg-sunken transition-colors duration-300 motion-reduce:transition-none"
                style={
                  fills
                    ? undefined
                    : index < reached
                      ? { background: fill }
                      : !started && index === 0
                        ? { background: soft }
                        : undefined
                }
              >
                {share > 0 && (
                  <span
                    className="block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                    style={{
                      width: `${String(share * 100)}%`,
                      background: fill,
                    }}
                  />
                )}
              </span>
            );
          })}
        </div>

        {/* The word under each section. Where the bar is narrow (a phone, a small
            card) only the current one fits, so only it is shown; the others come
            in once the bar is wide enough to hold them. Measured on the bar's own
            width, not the screen's. */}
        <ol
          className="grid grid-cols-4 gap-1.5"
          {...(detailed
            ? { "aria-label": "How far this period has got" }
            : { "aria-hidden": true })}
        >
          {STAGE_WORDS.map((name, index) => (
            <li
              key={name}
              /* Pinned to its own column, so on a phone the one label that is
                 shown still sits under its section. */
              style={{ gridColumnStart: index + 1 }}
              {...(detailed && index === current
                ? { "aria-current": "step" as const }
                : {})}
              className={cn(
                "min-w-0 text-meta",
                /* The longest word is under the last section, with a short one
                   before it: it runs back into that room rather than being cut. */
                detailed && index === STAGE_WORDS.length - 1
                  ? "justify-self-end text-right whitespace-nowrap @sm:justify-self-auto @sm:text-left"
                  : "truncate",
                index === current
                  ? "block font-semibold text-ink"
                  : cn(
                      !detailed && "hidden @sm:block",
                      index < reached ? "text-body" : "text-faint",
                    ),
              )}
            >
              {name}
              {detailed && <HowMany count={each?.[index]} />}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
