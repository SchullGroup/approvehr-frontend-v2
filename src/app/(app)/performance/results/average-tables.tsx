"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  SortableTH,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TextLink,
  rowClick,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import {
  averageWords,
  listOf,
  NO_DEPARTMENT,
  type DepartmentResult,
} from "@/lib/performance/results";

/**
 * An average on the scale it is read on. The bar runs the whole way from 1.0 to
 * 5.0, so a 3.7 is never a full one, and the figure is always beside it.
 */
export function AverageBar({ bp }: { bp: number }) {
  return (
    <span className="flex items-center justify-end gap-4">
      <span
        aria-hidden="true"
        className="block h-1.5 min-w-14 max-w-80 flex-1 overflow-hidden rounded-full bg-sunken"
      >
        <span
          data-average-bar=""
          className="block h-full rounded-full bg-accent-text"
          style={{ width: `${String(bp / 100)}%` }}
        />
      </span>
      <span className="tabular w-8 shrink-0 font-semibold text-ink">
        {averageWords(bp)}
      </span>
    </span>
  );
}

/**
 * Each department's average, A to Z until the reader sorts it: departments
 * differ in size and in weights, so none is put above another to begin with. A
 * department where nobody has a score is named underneath, never drawn as a low
 * one.
 */
export function DepartmentTable({
  departments,
  note,
  hrefOf,
}: {
  departments: readonly DepartmentResult[];
  /** The server's sentence about departments on weights of their own. */
  note?: string | null;
  /** Where a department's own page is, or null for none. */
  hrefOf?: (name: string) => string | null;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<{
    column: "name" | "average";
    order: "asc" | "desc";
  }>({ column: "name", order: "asc" });
  const onSort = (column: string, startDescending = false) => {
    const next = column === "average" ? "average" : "name";
    setSort((was) =>
      was.column === next
        ? { column: next, order: was.order === "asc" ? "desc" : "asc" }
        : { column: next, order: startDescending ? "desc" : "asc" },
    );
  };
  const scored = departments.filter((one) => one.meanBp !== null);
  const without = departments.filter((one) => one.meanBp === null);
  if (scored.length === 0) return null;
  /* They arrive A to Z with the people in no department last. */
  const shown =
    sort.column === "average"
      ? [...scored].sort((a, b) => (a.meanBp ?? 0) - (b.meanBp ?? 0))
      : [...scored];
  if (sort.order === "desc") shown.reverse();

  return (
    <LedgerSection title="By department">
      {note && <p className="mb-3 text-body-sm text-muted">{note}</p>}
      <TableWrap caption="Average score of each department">
        <THead>
          <SortableTH
            column="name"
            active={sort.column}
            order={sort.order}
            onSort={onSort}
          >
            Department
          </SortableTH>
          <TH align="right" className="hidden sm:table-cell">
            With a score
          </TH>
          <SortableTH
            column="average"
            active={sort.column}
            order={sort.order}
            onSort={onSort}
            align="right"
            startDescending
            className="w-1/2"
          >
            Average
          </SortableTH>
        </THead>
        <TBody>
          {shown.map((one) => {
            const href = hrefOf?.(one.name) ?? null;
            return (
              <TR
                key={one.name}
                {...(href
                  ? {
                      interactive: true,
                      onClick: rowClick(() => router.push(href)),
                    }
                  : {})}
              >
                <TDPrimary
                  title={
                    href ? (
                      <TextLink href={href}>{one.name}</TextLink>
                    ) : (
                      one.name
                    )
                  }
                  subtitle={
                    <span className="sm:hidden">
                      {one.scored} of {one.people} with a score
                    </span>
                  }
                />
                <TD align="right" className="tabular hidden sm:table-cell">
                  {one.scored} of {one.people}
                </TD>
                <TD align="right">
                  <AverageBar bp={one.meanBp ?? 0} />
                </TD>
              </TR>
            );
          })}
        </TBody>
      </TableWrap>
      {without.length > 0 && (
        <p className="mt-3 text-body-sm text-muted">
          No scores yet:{" "}
          {listOf(
            without.map((one) =>
              one.name === NO_DEPARTMENT
                ? "people with no department"
                : one.name,
            ),
          )}
        </p>
      )}
    </LedgerSection>
  );
}
