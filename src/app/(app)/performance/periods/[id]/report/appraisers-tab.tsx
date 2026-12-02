"use client";

import { useMemo, useState } from "react";
import { UserX } from "lucide-react";
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  FilterBar,
  LoadState,
  SortableTH,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
} from "@/components/ui";
import { ExportButton } from "@/components/portal/export-button";
import { periodTableExported } from "@/lib/api/exports";
import {
  ratingWordsFrom,
  scoreWords,
  type ApiScoreRow,
} from "@/lib/api/performance";
import {
  appraiserCsv,
  appraiserRows,
  filterAppraisers,
  signOffWordsOf,
  sortAppraisers,
  type AppraiserColumn,
  type AppraiserRow,
} from "@/lib/performance/appraiser-table";
import { fileStem } from "@/lib/performance/period-table";
import { useAppraiserMap, useRatingScale } from "@/lib/store/performance";

/**
 * The people who wrote appraisals in this period: how many they were given, how
 * many they have sent, how they rated their people overall, and how those people
 * came out.
 *
 * ## What the two averages are, and are not
 *
 * **Average overall rating** is the mean of the overall ratings this appraiser has
 * sent (the manager's own mark on the company's scale). **Their people's average
 * score** is the mean of the scores of the people they appraise who have one. They
 * are two different things and are labelled as two, each with what it is over in
 * its hint. Neither is a verdict on the appraiser: a team that scores high is not
 * proof of a generous manager, and the page says nothing about which is which. A
 * figure with nothing behind it is "Not rated" and "Not scored", never `0`, and is
 * last when the table is sorted by it.
 *
 * ## The drawer is the analysis of one appraiser
 *
 * A row opens their people: each person's form from this appraiser, the overall
 * rating given, the score they ended on and where the sign-off stands, with a way to
 * the person's own page. The table is the overview and this is the click-through.
 *
 * ## Read once and filtered here
 *
 * The appraiser map and the register already cover everybody and are not paged, so
 * searching, sorting and exporting are done on the rows held.
 */
export function AppraisersTab({
  cycleId,
  periodName,
  register,
  canExport,
}: {
  cycleId: string;
  periodName: string;
  register: { rows: readonly ApiScoreRow[] } | null;
  canExport: boolean;
}) {
  const state = useAppraiserMap(cycleId);
  const { scale } = useRatingScale();
  const ratingWords = ratingWordsFrom(scale.levels);
  const outOf = scale.levels.length;

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{
    column: AppraiserColumn;
    order: "asc" | "desc";
  }>({ column: "name", order: "asc" });
  const [openId, setOpenId] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      state.map
        ? appraiserRows(state.map, register?.rows ?? null, (row) =>
            scoreWords(row),
          )
        : [],
    [state.map, register],
  );
  const shown = useMemo(
    () =>
      sortAppraisers(filterAppraisers(rows, query), sort.column, sort.order),
    [rows, query, sort],
  );
  const opened = rows.find((row) => row.appraiserId === openId) ?? null;

  const onSort = (column: string, startDescending = false) => {
    const next = column as AppraiserColumn;
    setSort((current) =>
      current.column === next
        ? { column: next, order: current.order === "asc" ? "desc" : "asc" }
        : { column: next, order: startDescending ? "desc" : "asc" },
    );
  };

  /* Not read at all (demo mode): the sentence the hook carries, and no table. */
  if (!state.map && !state.loading && !state.error) {
    return (
      <Card>
        <p className="px-5 py-4 text-body-sm text-muted">{state.refusal}</p>
      </Card>
    );
  }

  return (
    <LoadState
      loading={state.loading}
      error={state.error}
      subject="the appraisers"
      onRetry={state.reload}
      skeleton="list"
    >
      {!state.map?.started ? (
        <Card>
          <EmptyState
            compact
            plain
            icon={<UserX aria-hidden="true" />}
            title="Nobody has been given an appraisal yet"
            description="Appraisals are handed out when the period starts."
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <FilterBar
            search={query}
            onSearchChange={setQuery}
            searchLabel="Search the appraisers"
            searchPlaceholder="Search by appraiser or by the person they appraise"
            count={shown.length}
            noun={["appraiser", "appraisers"]}
            {...(query.trim() !== ""
              ? {
                  applied: [
                    {
                      label: "Search",
                      value: query.trim(),
                      onClear: () => setQuery(""),
                    },
                  ],
                  onClearAll: () => setQuery(""),
                }
              : {})}
            actions={
              canExport ? (
                <ExportButton
                  label="Export"
                  disabled={shown.length === 0}
                  download={async () => {
                    /* The server hears about it first, and no file is made if
                       it refuses: see `periodTableExported`. */
                    await periodTableExported(
                      cycleId,
                      "appraisers",
                      shown.length,
                    );
                    return {
                      filename: `${fileStem(periodName)}-appraisers.csv`,
                      body: appraiserCsv(shown),
                    };
                  }}
                />
              ) : undefined
            }
          />

          {shown.length === 0 ? (
            <EmptyState
              compact
              mood="search"
              icon={<UserX aria-hidden="true" />}
              title={
                query.trim() === ""
                  ? "Nobody has written an appraisal"
                  : "Nobody matches that"
              }
              {...(query.trim() !== ""
                ? {
                    action: (
                      <Button variant="ghost" onClick={() => setQuery("")}>
                        Clear the search
                      </Button>
                    ),
                  }
                : {})}
            />
          ) : (
            <>
              <div className="hidden sm:block">
                <TableWrap caption="Everybody who wrote an appraisal in this period, what they have sent and how their people came out">
                  <THead>
                    <SortableTH
                      column="name"
                      active={sort.column}
                      order={sort.order}
                      onSort={onSort}
                    >
                      Appraiser
                    </SortableTH>
                    <SortableTH
                      column="people"
                      active={sort.column}
                      order={sort.order}
                      onSort={onSort}
                      align="right"
                      startDescending
                    >
                      People
                    </SortableTH>
                    <SortableTH
                      column="sent"
                      active={sort.column}
                      order={sort.order}
                      onSort={onSort}
                      align="right"
                    >
                      Reviews sent
                    </SortableTH>
                    <TH align="right">Final</TH>
                    <SortableTH
                      column="rating"
                      active={sort.column}
                      order={sort.order}
                      onSort={onSort}
                      align="right"
                      startDescending
                    >
                      Average overall rating
                    </SortableTH>
                    <SortableTH
                      column="score"
                      active={sort.column}
                      order={sort.order}
                      onSort={onSort}
                      align="right"
                      startDescending
                    >
                      Their people&rsquo;s average score
                    </SortableTH>
                  </THead>
                  <TBody>
                    {shown.map((row) => (
                      <TR key={row.appraiserId}>
                        <TD>
                          <button
                            type="button"
                            aria-haspopup="dialog"
                            onClick={() => setOpenId(row.appraiserId)}
                            className="rounded-sm text-left font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                          >
                            {row.name}
                          </button>
                          <span className="mt-0.5 block text-meta text-muted">
                            {row.jobTitle}
                            {row.unavailable ? " · Has left" : ""}
                          </span>
                        </TD>
                        <TD align="right" className="tabular">
                          {row.of}
                        </TD>
                        <TD align="right" className="tabular">
                          {row.sent} of {row.of}
                        </TD>
                        <TD align="right" className="tabular">
                          {row.final}
                        </TD>
                        <TD align="right">
                          <Average
                            value={row.averageRating}
                            over={row.ratedCount}
                            of={outOf}
                            empty="Not rated"
                            noun="rating"
                          />
                        </TD>
                        <TD align="right">
                          <Average
                            value={row.averageScore}
                            over={row.scoredCount}
                            of={5}
                            empty="Not scored"
                            noun="score"
                          />
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </TableWrap>
              </div>
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface sm:hidden">
                {shown.map((row) => (
                  <li key={row.appraiserId} className="flex flex-col gap-2 p-4">
                    <div className="min-w-0">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => setOpenId(row.appraiserId)}
                        className="rounded-sm text-left font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        {row.name}
                      </button>
                      <p className="text-meta text-muted">
                        {row.jobTitle}
                        {row.unavailable ? " · Has left" : ""}
                      </p>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-body-sm">
                      <dt className="text-muted">People</dt>
                      <dd className="tabular text-ink">{row.of}</dd>
                      <dt className="text-muted">Reviews sent</dt>
                      <dd className="tabular text-ink">
                        {row.sent} of {row.of}
                      </dd>
                      <dt className="text-muted">Final</dt>
                      <dd className="tabular text-ink">{row.final}</dd>
                      <dt className="text-muted">Average overall rating</dt>
                      <dd className="text-ink">
                        <Average
                          value={row.averageRating}
                          over={row.ratedCount}
                          of={outOf}
                          empty="Not rated"
                          noun="rating"
                        />
                      </dd>
                      <dt className="text-muted">
                        Their people&rsquo;s average score
                      </dt>
                      <dd className="text-ink">
                        <Average
                          value={row.averageScore}
                          over={row.scoredCount}
                          of={5}
                          empty="Not scored"
                          noun="score"
                        />
                      </dd>
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      <Drawer
        open={opened !== null}
        onClose={() => setOpenId(null)}
        title={opened?.name ?? "Appraiser"}
        {...(opened
          ? {
              description: `${opened.jobTitle} · ${String(opened.sent)} of ${String(opened.of)} reviews sent`,
            }
          : {})}
      >
        {opened && (
          <AppraiserPeople
            row={opened}
            cycleId={cycleId}
            ratingWords={ratingWords}
          />
        )}
      </Drawer>
    </LoadState>
  );
}

/**
 * An average and what it is over, or a plain "Not rated" where there is nothing to
 * average. The count is in the title, so a reader can see an average of one rating
 * for what it is without a second line in every cell.
 */
function Average({
  value,
  over,
  of,
  empty,
  noun,
}: {
  value: number | null;
  over: number;
  of: number;
  empty: string;
  noun: string;
}) {
  if (value === null) return <span className="text-muted">{empty}</span>;
  return (
    <span
      className="tabular font-medium text-ink"
      title={`The mean of ${String(over)} ${over === 1 ? noun : `${noun}s`}`}
    >
      {value.toFixed(1)}
      <span className="font-normal text-muted"> of {of}</span>
    </span>
  );
}

/** One appraiser's people, each with the form they wrote and where it stands. */
function AppraiserPeople({
  row,
  cycleId,
  ratingWords,
}: {
  row: AppraiserRow;
  cycleId: string;
  ratingWords: (level: number | null | undefined) => string | null;
}) {
  const people = [...row.people].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  return (
    <ul className="flex flex-col divide-y divide-line">
      {people.map((person) => {
        const rating = person.sent ? ratingWords(person.rating) : null;
        const sign = signOffWordsOf(person.signOff);
        return (
          <li key={person.employeeId} className="flex flex-col gap-1 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <TextLink
                href={`/performance/periods/${cycleId}/people/${person.employeeId}`}
                className="text-body-md"
              >
                {person.name}
              </TextLink>
              <span className="text-body-sm text-ink">
                {person.sent ? "Sent" : "Not sent"}
                {person.sent && sign ? (
                  <span className="text-muted"> · {sign}</span>
                ) : null}
              </span>
            </div>
            <p className="text-meta text-muted">
              {[person.jobTitle, person.departmentName]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-body-sm">
              {rating && (
                <>
                  <dt className="text-muted">Overall rating given</dt>
                  <dd className="text-ink">{rating}</dd>
                </>
              )}
              <dt className="text-muted">Score</dt>
              <dd className="text-ink">
                {person.score?.words ?? (
                  <span className="text-muted">Not recorded</span>
                )}
              </dd>
            </dl>
            {person.reviewId && (
              <TextLink
                href={`/performance/reviews/${person.reviewId}`}
                aria-label={`Open, review of ${person.name} by ${row.name}`}
                className="mt-1 self-start text-body-sm"
              >
                Open
              </TextLink>
            )}
          </li>
        );
      })}
    </ul>
  );
}
