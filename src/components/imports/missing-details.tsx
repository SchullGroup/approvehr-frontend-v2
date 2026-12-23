"use client";

import { useMemo, useState } from "react";
import { Button, Disclosure } from "@/components/ui";
import type { Dictionary } from "@/lib/imports/spec";
import type { RowLine } from "@/lib/store/imports";
import { AnswerRow, FixInput, LineButton, Step } from "./parts";

/**
 * What the file left empty that stops nothing.
 *
 * Two tiers, the same two a payroll run would recognise (`ColumnSpec.recommended.important`), so this
 * cannot drift from what the run enforces. Somebody with no pay or no account number **cannot be paid**:
 * every one is named, and it is put right on their record, which has the proper form for it. Everything
 * else is a single value that can be typed here or left for later.
 */

type Props = {
  dictionary: Dictionary<string>;
  rows: readonly RowLine[];
  fixes: Readonly<Record<string, string>>;
  onFix: (row: number, heading: string, value: string) => void;
  onDone: () => void;
  busy: boolean;
  error: string | null;
};

const PAGE = 25;
const nameOf = (row: RowLine): string =>
  row.name ?? row.employeeNo ?? `Row ${String(row.row)}`;

/** Rows missing something a payroll run cannot pay them without. */
export const unpayable = (rows: readonly RowLine[]): RowLine[] =>
  rows.filter((row) => row.missing.some((item) => item.important));

/** Rows missing only something that can wait. */
export const lacking = (rows: readonly RowLine[]): RowLine[] =>
  rows.filter((row) => row.missing.some((item) => !item.important));

export function CannotBePaid({ dictionary, rows, onDone, error }: Props) {
  const [showAll, setShowAll] = useState(false);
  const all = unpayable(rows);
  const shown = showAll ? all : all.slice(0, PAGE);
  return (
    <Step
      title={`${String(all.length)} ${all.length === 1 ? dictionary.noun.one : dictionary.noun.many} cannot be paid yet`}
      line="They are still added. Put these on each record before payroll."
      error={error}
      actions={
        <Button variant="accent" onClick={onDone}>
          Done
        </Button>
      }
    >
      <ul className="border-t border-line">
        {shown.map((row) => (
          <AnswerRow
            key={row.row}
            title={nameOf(row)}
            detail={`Missing ${row.missing
              .filter((item) => item.important)
              .map((item) => item.column)
              .join(" and ")}`}
          />
        ))}
      </ul>
      {all.length > shown.length && (
        <LineButton
          className="mt-2"
          onClick={() => {
            setShowAll(true);
          }}
        >
          Show all {all.length}
        </LineButton>
      )}
    </Step>
  );
}

export function OptionalDetails({
  dictionary,
  rows,
  fixes,
  onFix,
  onDone,
  busy,
  error,
}: Props) {
  /* By detail and not by row: a TIN for everybody is one thing to look up. */
  const fields = useMemo(() => {
    const byField = new Map<string, { heading: string; rows: RowLine[] }>();
    for (const row of lacking(rows))
      for (const item of row.missing) {
        if (item.important) continue;
        const known = byField.get(item.field) ?? {
          heading: dictionary.heading[item.field] ?? item.column,
          rows: [],
        };
        known.rows.push(row);
        byField.set(item.field, known);
      }
    return [...byField.values()];
  }, [rows, dictionary]);

  return (
    <Step
      title="Optional details"
      line="Fill in what you have. The rest can wait."
      error={error}
      actions={
        <Button variant="accent" loading={busy} onClick={onDone}>
          Done
        </Button>
      }
    >
      <div className="border-t border-line">
        {fields.map((field) => (
          <DetailField
            key={field.heading}
            dictionary={dictionary}
            heading={field.heading}
            rows={field.rows}
            fixes={fixes}
            onFix={onFix}
          />
        ))}
      </div>
    </Step>
  );
}

function DetailField({
  dictionary,
  heading,
  rows,
  fixes,
  onFix,
}: Pick<Props, "dictionary" | "rows" | "fixes" | "onFix"> & {
  heading: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? rows : rows.slice(0, PAGE);
  return (
    <Disclosure
      className="rounded-none border-0! border-b! border-line bg-transparent"
      buttonClassName="px-0"
      title={heading}
      meta={
        <span className="text-body-sm tabular-nums text-muted">
          {rows.length.toLocaleString("en-NG")}
        </span>
      }
    >
      <ul className="[&>li:last-child]:border-0">
        {shown.map((row) => (
          <AnswerRow key={row.row} title={nameOf(row)}>
            <FixInput
              dictionary={dictionary}
              heading={heading}
              label={`${heading} for ${nameOf(row)}`}
              value={fixes[`${String(row.row)}:${heading}`] ?? ""}
              onFix={(value) => {
                onFix(row.row, heading, value);
              }}
            />
          </AnswerRow>
        ))}
      </ul>
      {rows.length > shown.length && (
        <LineButton
          onClick={() => {
            setShowAll(true);
          }}
        >
          Show all {rows.length.toLocaleString("en-NG")}
        </LineButton>
      )}
    </Disclosure>
  );
}
