"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Checkbox, Input } from "@/components/ui";

export type TickPerson = {
  employeeId: string;
  name: string;
  employeeNo: string;
};

/** Past this many people, a way to find one is quicker than scrolling. */
const SEARCH_FROM = 8;

/** A list of people to tick, with a search once it is long. */
export function PeopleTicks({
  people,
  ticked,
  onChange,
  disabled = false,
}: {
  people: readonly TickPerson[];
  ticked: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      needle
        ? people.filter(
            (person) =>
              person.name.toLowerCase().includes(needle) ||
              person.employeeNo.toLowerCase().includes(needle),
          )
        : people,
    [people, needle],
  );
  const all = ticked.size === people.length;

  function toggle(employeeId: string) {
    const next = new Set(ticked);
    if (next.has(employeeId)) next.delete(employeeId);
    else next.add(employeeId);
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-3">
      {people.length > SEARCH_FROM && (
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search"
          aria-label="Search people"
          icon={<Search aria-hidden="true" />}
          disabled={disabled}
        />
      )}
      <div className="flex items-center justify-between gap-3 text-body-sm text-muted">
        <span role="status" className="tabular-nums">
          {ticked.size} of {people.length} chosen
        </span>
        <button
          type="button"
          className="rounded-sm font-medium text-accent-text underline-offset-4 hover:underline disabled:opacity-50"
          disabled={disabled}
          onClick={() =>
            onChange(
              all
                ? new Set()
                : new Set(people.map((person) => person.employeeId)),
            )
          }
        >
          {all ? "Clear" : "Choose everyone"}
        </button>
      </div>
      <ul className="max-h-[46vh] divide-y divide-line overflow-y-auto border-y border-line">
        {shown.map((person) => (
          <li key={person.employeeId} className="py-2.5">
            <Checkbox
              checked={ticked.has(person.employeeId)}
              onChange={() => toggle(person.employeeId)}
              disabled={disabled}
              label={
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate text-ink">{person.name}</span>
                  <span className="shrink-0 text-meta tabular-nums text-muted">
                    {person.employeeNo}
                  </span>
                </span>
              }
            />
          </li>
        ))}
        {shown.length === 0 && (
          <li className="py-6 text-center text-body-sm text-muted">
            Nobody by that name.
          </li>
        )}
      </ul>
    </div>
  );
}
