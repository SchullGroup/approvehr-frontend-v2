import { cn } from "@/lib/cn";

/**
 * The one list row of the Queries module: a reference, a document asked for, a linked record, a
 * file. They had five hand-copied versions of the same bordered row with slightly different edges
 * and padding; this is the shared one.
 *
 * A row is plain: a hairline border and a divider between rows, no fill. `lead` is the line that
 * says what it is, `meta` a quiet line under it, `trailing` what can be done to it (a link, a
 * button, a status word), and `children` is whatever hangs under the row (a reference's copy
 * behind its disclosure).
 */
export function QueryRows({
  label,
  className,
  children,
}: {
  /** Names the list to a screen reader: "References". */
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <ul
      aria-label={label}
      className={cn(
        "flex flex-col divide-y divide-line rounded-lg border border-line",
        className,
      )}
    >
      {children}
    </ul>
  );
}

export function QueryRow({
  lead,
  meta,
  trailing,
  children,
}: {
  lead: React.ReactNode;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <div className="min-w-0 break-words text-body-sm text-ink">
            {lead}
          </div>
          {meta && <div className="mt-0.5 text-meta text-muted">{meta}</div>}
        </div>
        {trailing && (
          <div className="flex shrink-0 items-center gap-2">{trailing}</div>
        )}
      </div>
      {children && <div className="mt-2">{children}</div>}
    </li>
  );
}
