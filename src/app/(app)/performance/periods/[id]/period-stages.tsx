import { ProgressMeter } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ReviewCycleStage } from "@/lib/api/performance";
import type { StageCounts } from "@/lib/performance/stage-fill";

/** Which of the four a period is on. Score review is where scores are made final. */
const ON: Partial<Record<ReviewCycleStage, number>> = {
  SELF: 0,
  MANAGER: 1,
  CALIBRATION: 2,
  PUBLISHED: 3,
};

/**
 * The four steps every appraisal goes through and how many have been through
 * each, with the one the period is on in ink.
 */
export function PeriodStages({
  stage,
  counts,
}: {
  stage: ReviewCycleStage;
  counts: StageCounts;
}) {
  const steps = [
    { label: "Self-appraisals", count: counts.self },
    { label: "Manager appraisals", count: counts.manager },
    { label: "Final", count: counts.finalised },
    { label: "Acknowledged", count: counts.acknowledged },
  ];
  /* A period brought in from before the product has scores and no forms, and four
     empty bars over it would say nobody did anything. */
  if (steps.every(({ count }) => count.done === 0) && stage === "PUBLISHED") {
    return null;
  }
  const on = ON[stage];
  return (
    <ol
      aria-label="How far this period has got"
      className="grid gap-x-6 gap-y-3 sm:grid-cols-4"
    >
      {steps.map(({ label, count }, index) => {
        const now = index === on;
        return (
          <li
            key={label}
            {...(now ? { "aria-current": "step" as const } : {})}
            className="grid grid-cols-[minmax(0,1fr)_auto] content-start items-baseline gap-x-3 gap-y-2"
          >
            <span
              className={cn(
                "truncate text-body-sm",
                now ? "font-semibold text-ink" : "text-muted",
              )}
            >
              {label}
            </span>
            {count.of > 0 && (
              <span className="tabular text-body-sm text-muted sm:order-last sm:col-span-2">
                <span className="font-medium text-ink">{count.done}</span> of{" "}
                {count.of}
              </span>
            )}
            <span aria-hidden="true" className="col-span-2">
              <ProgressMeter
                size="sm"
                value={count.done}
                max={Math.max(count.of, 1)}
              />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
