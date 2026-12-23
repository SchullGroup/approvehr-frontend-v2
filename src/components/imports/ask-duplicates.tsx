"use client";

import { useMemo, useState } from "react";
import { Button, Checkbox } from "@/components/ui";
import type { Dictionary } from "@/lib/imports/spec";
import type { RowLine } from "@/lib/store/imports";
import { namesAgree } from "@/lib/imports/duplicate-default";
import { AnswerRow, LineButton, Step } from "./parts";

const SAME = {
  email: "Same work email",
  nameAndDateOfBirth: "Same name and date of birth",
  tag: "Same tag",
  serialNumber: "Same serial number",
} as const;

/** Rows drawn before "Show all". */
const PAGE = 25;

/**
 * Rows that look like somebody already on file.
 *
 * What matched is shown and not summarised: "possible duplicate" is a verdict nobody can check, and "same
 * work email" beside a name is a fact they can. A different name says so, and ticking it says exactly what
 * that does to the person whose record it is (U12). Those come first: a staff list imported a second time
 * matches everybody, and the one that is somebody else is the only one worth reading.
 */
export function AskDuplicates({
  dictionary,
  rows,
  decisions,
  onDecide,
  onDecideAll,
  after,
  back,
  busy,
  error,
  onSettle,
}: {
  dictionary: Dictionary<string>;
  rows: readonly RowLine[];
  decisions: Readonly<Record<number, "skip" | "update">>;
  onDecide: (row: number, action: "skip" | "update") => void;
  onDecideAll: (rows: readonly number[], action: "skip" | "update") => void;
  after: string | undefined;
  back: { label: string; onSelect: () => void };
  busy: boolean;
  error: string | null;
  onSettle: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const ordered = useMemo(() => {
    const same = (row: RowLine) =>
      namesAgree(row.name, row.duplicate?.name ?? null) ? 1 : 0;
    return [...rows].sort((a, b) => same(a) - same(b));
  }, [rows]);
  const shown = showAll ? ordered : ordered.slice(0, PAGE);
  const numbers = rows.map((row) => row.row);
  const allTicked = numbers.every((row) => decisions[row] !== "skip");
  const { noun, keyLabel } = dictionary;

  return (
    <Step
      title={`${String(rows.length)} ${rows.length === 1 ? noun.one : noun.many} may already be on your list`}
      line={`Tick to update the record that is there, which keeps its ${keyLabel}. Anything not ticked is left out.`}
      after={after}
      back={back}
      error={error}
      actions={
        <Button variant="accent" loading={busy} onClick={onSettle}>
          Carry on
        </Button>
      }
    >
      <ul className="border-t border-line">
        {shown.map((row) => {
          const match = row.duplicate;
          if (!match) return null;
          const updating = decisions[row.row] !== "skip";
          const sameName = namesAgree(row.name, match.name);
          return (
            <AnswerRow
              key={row.row}
              title={row.name ?? `Row ${String(row.row)}`}
              detail={
                <>
                  <p>
                    {SAME[match.on]} as{" "}
                    <span className="text-ink">{match.name}</span>,{" "}
                    {match.employeeNo}
                    {match.archived ? ", archived" : ""}
                  </p>
                  {!sameName &&
                    (updating && row.name ? (
                      <p className="text-ink">
                        {match.name}&apos;s record is renamed {row.name}, and
                        the rest of this row replaces what is on their record.
                      </p>
                    ) : (
                      <p className="text-ink">Different name</p>
                    ))}
                </>
              }
            >
              <div className="sm:flex sm:justify-end">
                <Checkbox
                  label="Update"
                  aria-label={`Update ${match.name}`}
                  checked={updating}
                  onChange={(event) => {
                    onDecide(row.row, event.target.checked ? "update" : "skip");
                  }}
                />
              </div>
            </AnswerRow>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-x-5">
        {ordered.length > shown.length && (
          <LineButton
            onClick={() => {
              setShowAll(true);
            }}
          >
            Show all {ordered.length.toLocaleString("en-NG")}
          </LineButton>
        )}
        {rows.length > 3 && (
          <LineButton
            onClick={() => {
              onDecideAll(numbers, allTicked ? "skip" : "update");
            }}
          >
            {allTicked ? "Untick all" : "Tick all"}
          </LineButton>
        )}
      </div>
    </Step>
  );
}
