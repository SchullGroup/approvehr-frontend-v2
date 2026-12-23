import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar } from "./misc";
import { SuccessMark } from "./success";

/**
 * The small pictures at the top of a `SuccessDialog`: the thing that was just
 * finished, being finished. Each plays once, in about a second, then rests.
 * Decoration only, so all of them are hidden from a screen reader; the words
 * underneath say the same thing.
 */
const after = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/** The tick, landing once the picture has arrived. */
function LandingMark({ at, className }: { at: number; className?: string }) {
  return (
    <span
      className={cn("absolute", className)}
      style={{ "--mark-delay": `${at}ms` } as CSSProperties}
    >
      <SuccessMark
        size="md"
        className="bg-accent text-white shadow-md ring-4 ring-surface"
      />
    </span>
  );
}

function Lines({ rows }: { rows: number }) {
  return (
    <span className="flex flex-col gap-2.5">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="flex items-center gap-2">
          <span className="size-3 rounded-full bg-accent-line" />
          <span className="h-1.5 flex-1 rounded-full bg-line" />
          <span className="h-1.5 w-6 rounded-full bg-accent-line" />
        </span>
      ))}
    </span>
  );
}

/** The payroll sheet comes up and is ticked. */
export function ApprovedScene() {
  return (
    <span aria-hidden="true" className="relative block">
      <span className="ahr-scene-up block w-44 rounded-lg border border-line bg-surface p-4 shadow-lg">
        <span className="mb-3.5 block h-2 w-16 rounded-full bg-accent" />
        <Lines rows={4} />
      </span>
      <LandingMark at={320} className="-right-5 -bottom-4" />
    </span>
  );
}

/** The people arrive one by one, and each is ticked. */
export function PaidScene({
  names,
  total,
}: {
  names: readonly string[];
  total: number;
}) {
  const shown = names.slice(0, 5);
  const more = total - shown.length;
  return (
    <span aria-hidden="true" className="flex items-center gap-2 sm:gap-3">
      {shown.map((name, i) => (
        <span
          key={`${name}-${String(i)}`}
          className="ahr-scene-up relative block"
          style={after(i * 60)}
        >
          <Avatar name={name} size="xl" className="ring-2 ring-surface" />
          <span
            className="ahr-success-mark absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-accent text-white ring-2 ring-surface"
            style={{ "--mark-delay": `${420 + i * 70}ms` } as CSSProperties}
          >
            <Check className="size-3" strokeWidth={3} />
          </span>
        </span>
      ))}
      {more > 0 && (
        <span
          className="ahr-scene-up tabular flex size-11 items-center justify-center rounded-full bg-surface text-body-sm font-semibold text-accent-text ring-1 ring-line"
          style={after(shown.length * 60)}
        >
          +{more}
        </span>
      )}
    </span>
  );
}

/** A payslip slides into its envelope, and the envelope is ticked. */
export function SentScene() {
  return (
    <span aria-hidden="true" className="relative block h-28 w-44">
      <span className="absolute inset-x-0 bottom-0 h-24 rounded-lg bg-accent" />
      <span className="ahr-scene-slip absolute inset-x-4 top-0 block h-24 rounded-md border border-line bg-surface p-3 shadow-sm">
        <span className="mb-3 block h-2 w-12 rounded-full bg-accent" />
        <Lines rows={2} />
      </span>
      <svg
        viewBox="0 0 176 66"
        className="absolute inset-x-0 bottom-0 h-[4.125rem] w-full text-cat-2"
      >
        <path
          fill="currentColor"
          d="M0 0 80 40q8 4 16 0L176 0v58a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8Z"
        />
      </svg>
      <LandingMark at={620} className="-right-5 -bottom-4" />
    </span>
  );
}
