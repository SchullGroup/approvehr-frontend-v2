"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  FilterBar,
  Pagination,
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
import { scoreWords, type ApiScoreRow } from "@/lib/api/performance";
import type { ApiCycleInsights } from "@/lib/api/performance-insights";
import { changeWords } from "@/lib/performance/insights";
import { averageWords } from "@/lib/performance/results";

const PAGE = 25;

/** Everybody's result, by name. A row opens that person's summary. */
export function PeopleResults({
  cycleId,
  rows,
  before,
  showDepartment = false,
}: {
  cycleId: string;
  rows: readonly ApiScoreRow[];
  before: ApiCycleInsights["before"];
  showDepartment?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{
    column: "name" | "score";
    order: "asc" | "desc";
  }>({ column: "name", order: "asc" });

  const wanted = query.trim().toLowerCase();
  const found = rows
    .filter((row) =>
      `${row.employeeName} ${row.jobTitle} ${row.departmentName ?? ""}`
        .toLowerCase()
        .includes(wanted),
    )
    .sort((a, b) =>
      sort.column === "score"
        ? (a.scoreBp ?? -1) - (b.scoreBp ?? -1)
        : a.employeeName.localeCompare(b.employeeName),
    );
  if (sort.order === "desc") found.reverse();
  const shown = found.slice((page - 1) * PAGE, page * PAGE);
  const onSort = (column: string, startDescending = false) => {
    const next = column === "score" ? "score" : "name";
    setPage(1);
    setSort((was) =>
      was.column === next
        ? { column: next, order: was.order === "asc" ? "desc" : "asc" }
        : { column: next, order: startDescending ? "desc" : "asc" },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {rows.length > 8 && (
        <FilterBar
          search={query}
          onSearchChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          searchPlaceholder="Find a person"
          searchLabel="Find a person"
        />
      )}
      {found.length === 0 ? (
        <p className="text-body-sm text-muted">Nobody matches</p>
      ) : (
        <TableWrap caption="Everybody's result">
          <THead>
            <SortableTH
              column="name"
              active={sort.column}
              order={sort.order}
              onSort={onSort}
            >
              Person
            </SortableTH>
            {showDepartment && (
              <TH className="hidden md:table-cell">Department</TH>
            )}
            {before && (
              <TH align="right" className="hidden sm:table-cell">
                Since {before.cycleName}
              </TH>
            )}
            <SortableTH
              column="score"
              active={sort.column}
              order={sort.order}
              onSort={onSort}
              align="right"
              startDescending
            >
              Score
            </SortableTH>
          </THead>
          <TBody>
            {shown.map((row) => {
              const href = `/performance/periods/${cycleId}/people/${row.employeeId}`;
              return (
                <TR
                  key={row.employeeId}
                  interactive
                  onClick={rowClick(() => router.push(href))}
                >
                  <TDPrimary
                    avatar={row.employeeName}
                    avatarTone="auto"
                    personId={row.employeeId}
                    title={<TextLink href={href}>{row.employeeName}</TextLink>}
                    subtitle={row.jobTitle}
                  />
                  {showDepartment && (
                    <TD className="hidden md:table-cell">
                      {row.departmentName}
                    </TD>
                  )}
                  {before && (
                    <TD align="right" className="tabular hidden sm:table-cell">
                      {changeWords(row.scoreBp, before.scores[row.employeeId])}
                    </TD>
                  )}
                  <TD align="right" className="tabular text-ink">
                    {row.scoreBp === null ? (
                      <span className="text-muted">No score</span>
                    ) : (
                      <>
                        <span className="hidden sm:inline">
                          {scoreWords(row)}
                        </span>
                        <span
                          className="font-semibold sm:hidden"
                          title={scoreWords(row) ?? undefined}
                        >
                          {averageWords(row.scoreBp)}
                        </span>
                      </>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </TableWrap>
      )}
      {found.length > PAGE && (
        <Pagination
          page={page}
          pageSize={PAGE}
          total={found.length}
          onPageChange={setPage}
          noun={["person", "people"]}
        />
      )}
    </div>
  );
}
