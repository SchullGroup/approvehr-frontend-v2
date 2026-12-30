"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ApiOrgNode } from "@/lib/api/endpoints";
import { cn } from "@/lib/cn";

/**
 * The reporting line on a phone: the same tree, as an indented list.
 *
 * A drawing of cards needs a wide window to be read. On a phone it is one card and a great deal of
 * scrolling in two directions, so a narrow screen gets lines instead: tap the arrow to open a
 * person's team, tap the name for their record. What is open is the drawing's own state, handed in,
 * so turning a tablet on its side loses nothing.
 */
export function ReportingOutline({
  roots,
  visible,
  matches,
  isOpen,
  onToggle,
  opens,
}: {
  roots: readonly ApiOrgNode[];
  /** Set by a search: only these people are listed. */
  visible: ReadonlySet<string> | null;
  matches: ReadonlySet<string> | null;
  isOpen: (id: string, depth: number) => boolean;
  onToggle: (id: string) => void;
  /** Whether the reader may open this person's record. */
  opens: (id: string) => boolean;
}) {
  const kept = (people: readonly ApiOrgNode[]) =>
    visible === null ? people : people.filter((one) => visible.has(one.id));

  const line = (person: ApiOrgNode, depth: number): React.ReactNode => {
    const reports = kept(person.reports);
    const searching = visible !== null;
    const open = reports.length > 0 && (searching || isOpen(person.id, depth));
    return (
      <li key={person.id}>
        <div
          className="flex min-h-12 items-center gap-1 border-b border-line py-2 text-body-sm"
          /* Six levels in, the name would have no room left. */
          style={{ paddingLeft: `${String(Math.min(depth, 6) * 1.125)}rem` }}
        >
          {reports.length > 0 && !searching ? (
            <button
              type="button"
              aria-expanded={open}
              aria-label={
                open
                  ? `Hide the people under ${person.name}`
                  : `Show the ${person.totalBelow === 1 ? "person" : `${person.totalBelow.toLocaleString()} people`} under ${person.name}`
              }
              onClick={() => onToggle(person.id)}
              className="-my-2 flex h-11 w-8 shrink-0 items-center justify-center rounded-md text-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text"
            >
              <ChevronRight
                aria-hidden="true"
                className={cn(
                  "size-4 transition-transform duration-150",
                  open && "rotate-90",
                )}
              />
            </button>
          ) : (
            <span aria-hidden="true" className="w-8 shrink-0" />
          )}
          <span className="min-w-0 flex-1">
            <span
              className={cn(
                "block text-ink",
                matches?.has(person.id) ? "font-semibold" : "font-medium",
              )}
            >
              {opens(person.id) ? (
                <Link href={`/people/${person.id}`}>{person.name}</Link>
              ) : (
                person.name
              )}
            </span>
            <span className="block truncate text-muted">{person.jobTitle}</span>
          </span>
          {person.totalBelow > 0 && (
            <span aria-hidden="true" className="tabular-nums text-muted">
              {person.totalBelow.toLocaleString()}
            </span>
          )}
        </div>
        {open && (
          <ul aria-label={`Under ${person.name}`}>
            {reports.map((report) => line(report, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <ul aria-label="Reporting lines" className="border-t border-line">
      {kept(roots).map((root) => line(root, 0))}
    </ul>
  );
}
