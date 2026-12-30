"use client";

import { Check, Clock, X } from "lucide-react";
import { Money } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { DecidedRow } from "@/lib/store/approvals-api";
import { isHoliday, type QueueItem } from "@/lib/workflows/queue";
import { KindIcon } from "./kind-icon";
import { sublineOf } from "./words";

/** At a glance: "₦30.5m" and "₦100,000". The exact figure is beside it, open. */
function Glance({ amount }: { amount: number }) {
  return (
    <span className="shrink-0 text-body-sm font-semibold">
      <Money
        amount={amount}
        compact={Math.abs(amount) >= 1_000_000}
        size="inherit"
      />
    </span>
  );
}

const ROW = "flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left";

type Rows = {
  items: readonly QueueItem[];
  currentId: string | null;
  onOpen: (item: QueueItem) => void;
};

/**
 * What is waiting. The order is the server's: people's requests, the longest wait
 * first, then holidays, the nearest first and in a group of their own, because
 * nobody is waiting to be told about those.
 */
export function WaitingList({
  items,
  className,
  ...rest
}: Rows & { className?: string }) {
  const holidays = items.filter(isHoliday);
  const asked = items.filter((item) => !isHoliday(item));
  return (
    <div className={cn("flex flex-col gap-6", className)}>
      {asked.length > 0 && <WaitingRows items={asked} {...rest} />}
      {holidays.length > 0 && (
        <section aria-label="Holidays">
          <h2 className="mb-1.5 px-3 text-body-sm font-semibold text-muted">
            Holidays
          </h2>
          <WaitingRows items={holidays} {...rest} />
        </section>
      )}
    </div>
  );
}

function WaitingRows({ items, currentId, onOpen }: Rows) {
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map((item) => {
        const current = item.id === currentId;
        return (
          <li key={item.id}>
            <button
              type="button"
              data-queue-row={item.id}
              {...(current ? { "aria-current": "true" as const } : {})}
              onClick={() => onOpen(item)}
              className={cn(
                ROW,
                "rounded-lg transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
                current
                  ? "lg:bg-accent-soft"
                  : "hover:bg-canvas active:bg-sunken",
              )}
            >
              <KindIcon
                kind={item.kind}
                {...(current ? { className: "lg:bg-surface" } : {})}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-body-sm font-medium break-words text-ink">
                  {item.title}
                </span>
                <span className="block text-meta break-words text-muted">
                  {sublineOf(item)}
                </span>
              </span>
              {item.amount !== undefined && <Glance amount={item.amount} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Whether this one can be put back: the server says, row by row. One too old to
 * say can put back leave and holidays, and only pretended to with the rest: the
 * request returned to the list with its change still made. The demo keeps its own
 * rows, where a payroll, a loan and a corrected day are undone in their module.
 */
const canUndo = (item: QueueItem): boolean =>
  item.ref?.store === "approval"
    ? (item.undoable ?? (item.kind === "leave" || item.kind === "holiday"))
    : item.kind !== "attendance_correction" &&
      item.kind !== "payroll_run" &&
      item.kind !== "loan";

export function DecidedHere({
  rows,
  onUndo,
  className,
}: {
  rows: readonly DecidedRow[];
  onUndo: (item: QueueItem) => void;
  className?: string;
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-label="Just decided" className={className}>
      <h2 className="px-3 text-body-sm font-semibold text-muted">
        Just decided
      </h2>
      <ul className="mt-1.5 flex flex-col gap-0.5">
        {rows.map(({ item, decision, halfway }) => {
          const Mark = halfway ? Clock : decision === "approved" ? Check : X;
          return (
            <li key={item.id} className={cn(ROW, "motion-swap-in")}>
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full",
                  decision === "approved" && !halfway
                    ? "bg-check text-well-ink"
                    : "bg-sunken text-muted",
                )}
              >
                <Mark className="size-4" strokeWidth={2.25} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-body-sm font-medium break-words text-body">
                  {item.title}
                </span>
                <span className="block text-meta text-muted">
                  {halfway
                    ? "With HR"
                    : decision === "approved"
                      ? "Approved"
                      : "Declined"}
                </span>
              </span>
              {canUndo(item) ? (
                <button
                  type="button"
                  onClick={() => onUndo(item)}
                  aria-label={`Undo the decision on ${item.title}`}
                  className="-mr-2 inline-flex min-h-9 shrink-0 items-center rounded-md px-2 text-body-sm font-medium text-accent-text transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-accent pointer-coarse:min-h-11"
                >
                  Undo
                </button>
              ) : (
                item.amount !== undefined && <Glance amount={item.amount} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
