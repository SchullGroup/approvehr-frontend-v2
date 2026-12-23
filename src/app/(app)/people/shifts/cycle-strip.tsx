import { cn } from "@/lib/cn";
import type { ApiPattern } from "@/lib/api/shifts";
import { colourFor, type ShiftColour } from "./palette";

/** One cycle, day by day. What tells you it really is four on, four off. */
export function CycleStrip({
  pattern,
  colours,
}: {
  pattern: Pick<ApiPattern, "days">;
  colours: Map<string, ShiftColour>;
}) {
  return (
    <ul className="flex flex-wrap gap-1">
      {pattern.days.map((day) => (
        <li key={day.day}>
          <span
            className={cn(
              "flex h-7 min-w-7 items-center justify-center rounded-sm border px-1 text-meta font-medium",
              day.shiftId
                ? colourFor(colours, day.shiftId).block
                : "border-transparent bg-canvas text-faint",
            )}
          >
            <span aria-hidden="true">{day.shortName ?? ""}</span>
            <span className="sr-only">
              {`Day ${String(day.day)}, ${day.name ?? "off"}`}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
