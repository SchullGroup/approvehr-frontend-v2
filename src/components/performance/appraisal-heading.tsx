import { createElement } from "react";
import { cn } from "@/lib/cn";

/**
 * The heading over the parts of one appraisal: its name, and beside it the sum of
 * the weights under it.
 *
 * `figure` is whatever the caller has to say and nothing else: the server's sum
 * for a saved set, or the plain sum of what is typed (said to be typed) while a
 * weight is still being changed. Null draws the name alone, never a nought.
 *
 * The level is the caller's, because the same heading sits under a page heading
 * in Settings and under a card heading on a period.
 */
export function AppraisalHeading({
  id,
  label,
  figure,
  level = 3,
  className,
}: {
  id: string;
  label: string;
  figure: string | null;
  level?: 2 | 3 | 4;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5",
        className,
      )}
    >
      {createElement(
        `h${String(level)}`,
        { id, className: "text-body-sm font-semibold text-ink" },
        label,
      )}
      {figure && <p className="tabular text-body-sm text-muted">{figure}</p>}
    </div>
  );
}
