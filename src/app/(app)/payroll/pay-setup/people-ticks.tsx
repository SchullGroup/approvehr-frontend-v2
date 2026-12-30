"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Button, Checkbox, Input } from "@/components/ui";

export type TickPerson = {
  id: string;
  name: string;
  /** Said quietly beside the name: a staff number, "Already on it". */
  note?: string | undefined;
  /** On it already, so ticked here and not offered again. */
  fixed?: boolean;
};

/** Below this the whole list can be read without searching it. */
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
  onChange: (next: Set<string>) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return people.filter(
      (person) =>
        needle === "" ||
        person.name.toLowerCase().includes(needle) ||
        (person.note ?? "").toLowerCase().includes(needle),
    );
  }, [people, query]);
  const open = shown.filter((person) => !person.fixed);
  const allShown =
    open.length > 0 && open.every((person) => ticked.has(person.id));

  const setAll = (on: boolean) => {
    const next = new Set(ticked);
    for (const person of open) {
      if (on) next.add(person.id);
      else next.delete(person.id);
    }
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {people.length > SEARCH_FROM ? (
          <Input
            type="search"
            aria-label="Find a person"
            placeholder="Find a person"
            icon={<Search aria-hidden="true" />}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="w-full sm:w-64"
          />
        ) : (
          <span />
        )}
        {open.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => setAll(!allShown)}
          >
            {`${allShown ? "Untick" : "Tick"} ${query.trim() ? "all shown" : "everybody"}`}
          </Button>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="py-2 text-body-sm text-muted">Nobody by that name.</p>
      ) : (
        <ul className="max-h-80 divide-y divide-line overflow-y-auto border-y border-line">
          {shown.map((person) => (
            <li
              key={person.id}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <Checkbox
                label={person.name}
                checked={person.fixed === true || ticked.has(person.id)}
                disabled={person.fixed === true || disabled}
                onChange={(event) => {
                  const next = new Set(ticked);
                  if (event.target.checked) next.add(person.id);
                  else next.delete(person.id);
                  onChange(next);
                }}
              />
              {person.note && (
                <span className="shrink-0 pr-2 text-meta text-muted">
                  {person.note}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
