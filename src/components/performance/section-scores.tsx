"use client";

import {
  AttentionMark,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import type { ApiSectionScores } from "@/lib/api/performance";
import { cn } from "@/lib/cn";
import {
  sectionLinesOf,
  type SectionLine,
  type SubsectionLine,
} from "@/lib/performance/section-scores";
import { outOf5FromBp, outOf5Label } from "@/lib/api/performance";

type Side = "manager" | "self";
type Row = {
  key: string;
  name: string;
  under: boolean;
  manager: SectionLine | SubsectionLine | null;
  self: SectionLine | SubsectionLine | null;
};

/** Both sides' lines on one list, in the server's order, matched by section. */
function rowsOf(
  manager: readonly SectionLine[],
  self: readonly SectionLine[],
): Row[] {
  const order = [
    ...manager,
    ...self.filter((one) => !manager.some((other) => other.key === one.key)),
  ];
  return order.flatMap(({ key, name }) => {
    const mine = manager.find((one) => one.key === key) ?? null;
    const theirs = self.find((one) => one.key === key) ?? null;
    const subs = [
      ...(mine?.subsections ?? []),
      ...(theirs?.subsections ?? []).filter(
        (one) => !mine?.subsections?.some((other) => other.key === one.key),
      ),
    ];
    return [
      { key, name, under: false, manager: mine, self: theirs },
      ...subs.map((sub) => ({
        key: `${key}:${sub.key}`,
        name: sub.name,
        under: true,
        manager: mine?.subsections?.find((one) => one.key === sub.key) ?? null,
        self: theirs?.subsections?.find((one) => one.key === sub.key) ?? null,
      })),
    ];
  });
}

/**
 * A person's score by section: what the manager recorded beside what the person
 * answered themselves, in the order the settings give the sections.
 *
 * ## Display only, and an absence is never a figure
 *
 * Every figure is the server's and moves nothing: the parts above this are what
 * the score is made of, and a section is a closer look at one of them. A side
 * with nothing recorded is an empty cell, never 0. A section or subsection
 * nobody recorded anything for is not a row; it is named in the one tooltip,
 * with the server's own sentence for why.
 *
 * Nothing at all where the server sent no sections or none has a figure.
 */
export function SectionScores({
  sections,
}: {
  sections: ApiSectionScores | undefined;
}) {
  if (!sections) return null;
  const rows = rowsOf(
    sectionLinesOf(sections.manager),
    sectionLinesOf(sections.self),
  );
  const has = (side: Side) => rows.some((row) => row[side]?.scoreBp != null);
  const sides: { side: Side; label: string }[] = [
    ...(has("manager") ? [{ side: "manager" as const, label: "Manager" }] : []),
    ...(has("self") ? [{ side: "self" as const, label: "Employee" }] : []),
  ];
  if (sides.length === 0) return null;

  const drawn = rows.filter(
    (row) => row.manager?.scoreBp != null || row.self?.scoreBp != null,
  );
  const left = rows.flatMap((row) => {
    if (drawn.includes(row)) return [];
    const note = row.manager?.note ?? row.self?.note;
    return [note ? `${row.name}: ${note}` : row.name];
  });

  return (
    <LedgerSection title="By section">
      <TableWrap caption="Score by section, out of 5">
        <THead>
          <TH>
            <span className="inline-flex items-center gap-1.5">
              Section
              <AttentionMark text={left} label="Sections not in this list" />
            </span>
          </TH>
          {sides.map(({ side, label }) => (
            <TH key={side} align="right" className="w-28">
              {label}
            </TH>
          ))}
        </THead>
        <TBody>
          {drawn.map((row) => (
            <TR key={row.key}>
              <th
                scope="row"
                className={cn(
                  "px-4 py-3 text-left text-body-sm",
                  row.under
                    ? "font-normal text-body"
                    : "font-semibold text-ink",
                )}
              >
                {row.name}
              </th>
              {sides.map(({ side }) => (
                <TD
                  key={side}
                  align="right"
                  className={cn(
                    "tabular",
                    row.under ? "text-body" : "font-semibold text-ink",
                  )}
                >
                  <Figure line={row[side]} />
                </TD>
              ))}
            </TR>
          ))}
        </TBody>
      </TableWrap>
    </LedgerSection>
  );
}

/** The figure, and how many answers it is over where that is more than one. */
function Figure({ line }: { line: SectionLine | SubsectionLine | null }) {
  if (line === null || line.scoreBp === null) return null;
  return (
    <span {...(line.counted ? { title: `From ${line.counted}` } : {})}>
      {outOf5Label(outOf5FromBp(line.scoreBp))}
    </span>
  );
}
