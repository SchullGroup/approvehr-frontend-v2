"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Button,
  FactStrip,
  IconButton,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  Pagination,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { weekStart } from "@/lib/api/shifts";
import {
  gradedCount,
  rateText,
  type ApiDeliveryCounts,
  type ApiDeliveryMeta,
  type ApiDeliveryRow,
} from "@/lib/api/delivery-report";
import { TASK_GRADE_LABEL } from "@/lib/performance/task-grade";
import { addDays } from "@/lib/projects/dates";
import {
  DELIVERY_PAGE_SIZE,
  useDeliveryReport,
} from "@/lib/store/delivery-report";
import { useToday } from "@/lib/use-today";
import { weekLabel } from "@/lib/wellness/format";

/**
 * The weekly delivery report: what was logged against objectives in a week, and
 * how it was graded.
 *
 * ## Logged and graded are two facts, and the screen keeps them apart
 *
 * A task somebody logged and nobody has looked at yet is a reviewer's backlog,
 * not the person's shortfall. An earlier headline in this product blamed staff
 * for exactly that, so here "logged" and "graded" are separate figures, the
 * ungraded count is worded as waiting for review, and the rate is said to be over
 * what has been graded. With nothing graded there is no rate and the screen says
 * "Nothing graded yet": it never prints 0%, which would be a verdict nobody gave.
 * The four outcomes appear only once something has been graded, for the same
 * reason: a row of four noughts reads as four judgements.
 *
 * ## A week from Projects has nothing to grade
 *
 * Weekly tasks were retired, so a week without any is read from Projects: the
 * tasks each person finished. The API says which kind a week is (`week.source`),
 * and such a week says how many were finished and not a word about grades. It
 * used to say "Graded 6" beside "Nothing graded yet".
 *
 * ## Nobody is ranked
 *
 * People are listed by name, in the order the API sends them, and the table has
 * no sortable column. There is no best, no worst and nothing built from grades
 * that could be read as a leaderboard. A rate sits beside a name as a fact about
 * that person's week and nothing more.
 *
 * ## Who is shown is the API's decision
 *
 * Everybody sees "Your week". The team section is drawn only when the API sent a
 * `scope`, never from a permission held: it is the API that went by the reporting
 * line and the department head, and a screen guessing from a permission could
 * draw a team that was not sent or hide one that was.
 *
 * ## "Logged nothing" is said for a team, never for the company
 *
 * The API counts the people in scope who logged nothing. For a manager's team
 * that is a fact about a handful of people they lead. For everyone it is every
 * current employee with nothing logged, which includes everybody who has no
 * objectives to log against, so it reads as blame it cannot support. It is drawn
 * only when the scope is `REPORTS`; the figure is still the API's, and still
 * there, it is just not shown.
 *
 * ## An empty week is a week
 *
 * No tasks logged is an answer, and the API says so with an empty report, not an
 * error. A week that has not been opened has nothing in it, and asking does not
 * open it.
 */

const OUTCOMES = [
  ["completed", "COMPLETED"],
  ["partial", "PARTIALLY_COMPLETED"],
  ["notCompleted", "NOT_COMPLETED"],
  ["rejected", "REJECTED"],
] as const;

const plural = (n: number, one: string, many: string) =>
  `${String(n)} ${n === 1 ? one : many}`;

export function DeliveryScreen() {
  const today = useToday();
  const thisMonday = weekStart(today);
  /* A Monday somebody stepped to, or null for "this week", which follows the
     clock: a screen left open over midnight on Sunday moves with it. */
  const [picked, setPicked] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const monday = picked ?? thisMonday;

  const report = useDeliveryReport(monday, page);
  const meta = report.data?.meta;

  const go = (next: string) => {
    setPicked(next);
    setPage(1);
  };

  return (
    <div className="flex flex-col gap-10">
      <WeekBar
        monday={monday}
        isThisWeek={monday === thisMonday}
        closed={meta && meta.week.start === monday ? meta.week.closed : null}
        onPrevious={() => go(addDays(monday, -7))}
        onNext={() => go(addDays(monday, 7))}
        onThisWeek={() => go(thisMonday)}
      />

      <LoadState
        loading={report.loading}
        error={report.error}
        onRetry={report.reload}
        hasData={report.data !== null}
        subject="the weekly delivery report"
        skeleton="list"
      >
        {report.data && meta && (
          <>
            <YourWeek
              me={meta.me}
              finished={meta.week.source === "PROJECT_TASKS"}
            />
            {meta.scope !== null && (
              <Team
                meta={meta}
                scope={meta.scope}
                rows={report.data.data}
                total={report.data.meta.total}
                page={page}
                onPage={setPage}
                busy={report.loading}
              />
            )}
          </>
        )}
      </LoadState>
    </div>
  );
}

/* ----------------------------------------------------------------- the week */

function WeekBar({
  monday,
  isThisWeek,
  closed,
  onPrevious,
  onNext,
  onThisWeek,
}: {
  monday: string;
  isThisWeek: boolean;
  /** Whether the week has ended, once the API has said. Unknown while loading. */
  closed: boolean | null;
  onPrevious: () => void;
  onNext: () => void;
  onThisWeek: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-2">
        <IconButton
          variant="secondary"
          label="Previous week"
          onClick={onPrevious}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
        </IconButton>
        <p
          aria-live="polite"
          className="tabular min-w-0 px-1 text-body-md font-medium text-ink"
        >
          <span className="sr-only">Week of </span>
          {weekLabel(monday, addDays(monday, 6))}
        </p>
        <IconButton
          variant="secondary"
          label="Next week"
          disabled={isThisWeek}
          onClick={onNext}
        >
          <ChevronRight aria-hidden="true" className="size-4" />
        </IconButton>
      </div>
      {closed !== null && (
        <span className="text-body-sm text-muted">
          {closed ? "Ended" : "In progress"}
        </span>
      )}
      {!isThisWeek && (
        <Button size="sm" variant="ghost" onClick={onThisWeek}>
          This week
        </Button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- your week */

const RATE_TEXT =
  "Taken over what has been graded. Done counts as one, partly done as half. A task still waiting for review is not counted against anybody.";

function YourWeek({
  me,
  finished,
}: {
  me: ApiDeliveryCounts | null;
  finished: boolean;
}) {
  return (
    <section aria-labelledby="delivery-yours">
      <h2 id="delivery-yours" className="text-body-sm font-medium text-muted">
        Your week
      </h2>
      {me === null ? (
        <>
          <p className="text-h3 text-ink">No week of your own to show</p>
          <p className="mt-1 max-w-prose text-body-sm text-muted">
            This sign-in is not linked to a staff record, so there are no tasks
            of yours to count.
          </p>
        </>
      ) : me.logged === 0 ? (
        <p className="text-h3 text-ink">
          {finished ? "No tasks finished" : "Nothing logged"}
        </p>
      ) : finished ? (
        <p className="tabular text-h2 text-ink">
          {plural(me.logged, "task finished", "tasks finished")}
        </p>
      ) : (
        <Graded counts={me} />
      )}
    </section>
  );
}

/** What was logged, then how it was graded once there is anything graded. */
function Graded({ counts }: { counts: ApiDeliveryCounts }) {
  const graded = gradedCount(counts);
  return (
    <>
      <p className="tabular text-h2 text-ink">
        {plural(counts.logged, "task logged", "tasks logged")}
      </p>
      <p className="mt-1 text-body-sm text-muted">
        {[
          graded > 0 ? `${String(graded)} graded` : rateText(null),
          counts.ungraded > 0
            ? `${String(counts.ungraded)} waiting for review`
            : null,
        ]
          .filter((part) => part !== null)
          .join(", ")}
      </p>
      {graded > 0 && (
        <div className="mt-6">
          <FactStrip
            facts={[
              {
                label: "Delivery rate",
                value: (
                  <span className="inline-flex items-center gap-2">
                    {rateText(counts.rate)}
                    <InfoTooltip
                      id="delivery-rate"
                      label="About the delivery rate"
                      text={RATE_TEXT}
                    />
                  </span>
                ),
              },
              ...OUTCOMES.map(([field, grade]) => ({
                label: TASK_GRADE_LABEL[grade],
                value: counts[field],
              })),
            ]}
          />
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------------- team */

function Team({
  meta,
  scope,
  rows,
  total,
  page,
  onPage,
  busy,
}: {
  meta: ApiDeliveryMeta;
  scope: "ALL" | "REPORTS";
  rows: ApiDeliveryRow[];
  total: number;
  page: number;
  onPage: (page: number) => void;
  busy: boolean;
}) {
  const { summary } = meta;
  const finished = meta.week.source === "PROJECT_TASKS";
  /* Only for somebody's own team. Company-wide it is every current employee
     who logged nothing, including everybody who has no objectives, and set
     under a table of names it reads as a list of who did not do their work. */
  const silent = scope === "REPORTS" ? meta.silent : null;
  return (
    <LedgerSection
      title={scope === "ALL" ? "Everyone" : "Your team"}
      action={
        <InfoTooltip
          id="delivery-who"
          label="Who is listed"
          text={
            scope === "ALL"
              ? `Everyone at the company who ${finished ? "finished" : "logged"} tasks this week, by name.`
              : `The people who report to you, or sit in a department you head, who ${finished ? "finished" : "logged"} tasks this week, by name.`
          }
        />
      }
    >
      {rows.length === 0 ? (
        <p className="border-t border-line pt-3 text-body-sm text-body">
          {finished
            ? "Nobody finished tasks this week."
            : "Nobody logged tasks this week."}
          {silent && !finished
            ? ` ${plural(silent, "person has", "people have")} not logged any yet.`
            : null}
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          {summary && summary.logged > 0 && !finished && (
            <FactStrip
              facts={[
                { label: "People who logged", value: summary.people },
                { label: "Tasks logged", value: summary.logged },
                {
                  label: "Waiting for review",
                  value: summary.logged - summary.graded,
                },
                {
                  label: "Delivery rate",
                  value: <RateText rate={summary.rate} />,
                },
              ]}
            />
          )}
          <div
            aria-busy={busy}
            className={
              busy ? "opacity-60 transition-opacity" : "transition-opacity"
            }
          >
            <People rows={rows} finished={finished} />
            <Pagination
              page={page}
              pageSize={DELIVERY_PAGE_SIZE}
              total={total}
              onPageChange={onPage}
              noun={["person", "people"]}
              loading={busy}
            />
          </div>
          {silent ? (
            <p className="text-body-sm text-muted">
              {plural(silent, "other person", "other people")}{" "}
              {finished ? "finished" : "logged"} nothing this week.
            </p>
          ) : null}
        </div>
      )}
    </LedgerSection>
  );
}

/** `2 done, 1 partly done, 1 rejected`: only what there is. */
function gradesText(counts: ApiDeliveryCounts): string {
  return OUTCOMES.filter(([field]) => counts[field] > 0)
    .map(
      ([field, grade]) =>
        `${String(counts[field])} ${TASK_GRADE_LABEL[grade].toLowerCase()}`,
    )
    .join(", ");
}

function RateText({ rate }: { rate: number | null }) {
  return rate === null ? (
    <span className="font-normal text-muted">{rateText(null)}</span>
  ) : (
    <>{rateText(rate)}</>
  );
}

/**
 * In the order the API sends: by name. There is no sort control and the rows are
 * not re-ordered here.
 */
function People({
  rows,
  finished,
}: {
  rows: ApiDeliveryRow[];
  finished: boolean;
}) {
  if (finished) {
    return (
      <TableWrap
        className={LEDGER_TABLE}
        caption="Tasks finished this week, by person"
      >
        <THead>
          <TH>Person</TH>
          <TH align="right">Tasks finished</TH>
        </THead>
        <TBody>
          {rows.map((row) => (
            <TR key={row.employeeId}>
              <TDPrimary title={row.name} />
              <TD align="right" className="tabular">
                {row.logged}
              </TD>
            </TR>
          ))}
        </TBody>
      </TableWrap>
    );
  }
  return (
    <TableWrap
      className={LEDGER_TABLE}
      caption="Tasks logged and graded this week, by person"
    >
      <THead>
        <TH>Person</TH>
        <TH align="right">Logged</TH>
        <TH align="right" className="hidden sm:table-cell">
          Waiting for review
        </TH>
        <TH className="hidden pl-10 md:table-cell">Grades</TH>
        <TH align="right">Delivery rate</TH>
      </THead>
      <TBody>
        {rows.map((row) => (
          <TR key={row.employeeId}>
            <TDPrimary
              title={row.name}
              subtitle={
                <span className="sm:hidden">
                  {[
                    gradesText(row),
                    row.ungraded > 0
                      ? `${String(row.ungraded)} waiting for review`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              }
            />
            <TD align="right" className="tabular">
              {row.logged}
            </TD>
            <TD align="right" className="tabular hidden sm:table-cell">
              {row.ungraded}
            </TD>
            <TD className="hidden pl-10 md:table-cell">{gradesText(row)}</TD>
            <TD align="right" className="tabular font-medium text-ink">
              <RateText rate={row.rate} />
            </TD>
          </TR>
        ))}
      </TBody>
    </TableWrap>
  );
}
