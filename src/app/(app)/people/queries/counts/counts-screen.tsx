"use client";

import { GoHomeWhenOff } from "@/components/portal/go-home-when-off";
import { BackHome } from "@/components/portal/require-permission";
import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import {
  Callout,
  EmptyState,
  LedgerSection,
  LoadState,
  Select,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { isModuleOff } from "@/lib/api/queries";
import { QueriesOff } from "../queries-off";
import { STATUS_WORD } from "../words";
import {
  COUNT_STATUS_WORD,
  type ApiQueryCounts,
  type CountCell,
} from "@/lib/api/query-ties";
import { useCan } from "@/lib/permissions";
import {
  DEMO_QUERY_HEADING,
  DEMO_QUERY_REASON,
  useQueriesSwitch,
  useQueryCounts,
} from "@/lib/store/queries";

/**
 * How many queries were served in a year, and nothing that can name anybody.
 *
 * ## Counts, never rankings
 *
 * In a team of five, "queries per manager" identifies people and punishes the managers who act.
 * So there is no cut by person, manager or department here, no ranking, no chart and no trend:
 * the server has no parameter for any of them, and this screen offers a year and nothing else.
 *
 * ## A withheld figure is not a nought
 *
 * A cell below the floor is `null` from the server and is drawn as **Withheld**: a zero would be a
 * claim, and a one or a two is nearly a name. The server also withholds another cell beside any
 * it withholds, so none can be worked out by subtraction, which is why a withheld cell may be
 * three or more. **Nothing is added up or subtracted in the browser**: there is no total row,
 * no total column and no sum anywhere on this screen, because a sum is exactly the arithmetic that
 * would reveal a withheld cell. The server's own sentence about the floor is shown as it came.
 */
export function CountsScreen() {
  const canIssue = useCan("ISSUE_QUERIES");
  const canDecide = useCan("DECIDE_QUERIES");
  const canSettings = useCan("MANAGE_SETTINGS");
  const queries = useQueriesSwitch();
  const works = canIssue || canDecide;

  const [year, setYear] = useState<number | undefined>(undefined);
  const counts = useQueryCounts(year, works && queries.on);

  if (counts.unavailable) {
    return (
      <Callout tone="info" title={DEMO_QUERY_HEADING}>
        {DEMO_QUERY_REASON}
      </Callout>
    );
  }

  if (!works) {
    return (
      <EmptyState
        plain
        icon={<ShieldAlert aria-hidden="true" className="size-5" />}
        title="You cannot open the counts"
        description="Counts are for the people given the Issue queries or Decide queries permission."
        action={<BackHome />}
      />
    );
  }

  if (isModuleOff(counts.error) || (queries.known && !queries.on)) {
    return canSettings ? <QueriesOff /> : <GoHomeWhenOff />;
  }

  const data = counts.data;
  const shownYear = year ?? data?.year;

  return (
    <div className="flex flex-col gap-8">
      {shownYear !== undefined && (
        <div className="w-32">
          <Select
            aria-label="Year"
            value={String(shownYear)}
            onChange={(event) => setYear(Number(event.target.value))}
          >
            {yearsFrom(data?.year ?? shownYear).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
        </div>
      )}

      <LoadState
        loading={counts.loading}
        error={counts.error}
        subject="the counts"
        onRetry={counts.reload}
        hasData={data !== null}
        skeleton="list"
      >
        {data && <CountsBody data={data} />}
      </LoadState>
    </div>
  );
}

/** The year the server answered for and the three before it. */
function yearsFrom(latest: number): number[] {
  return [latest, latest - 1, latest - 2, latest - 3];
}

function CountsBody({ data }: { data: ApiQueryCounts }) {
  const anyWithheld =
    data.byStatus.some((cell) => cell.count === null) ||
    data.byMonth.some((cell) => cell.count === null);
  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
        <CountTable
          title="Where they stand now"
          head="Status"
          cells={data.byStatus.map((cell) => ({
            ...cell,
            label:
              cell.key === "ISSUED"
                ? STATUS_WORD.ISSUED
                : COUNT_STATUS_WORD[cell.key],
          }))}
        />
        <CountTable
          title="The month they were served"
          head="Month"
          cells={data.byMonth.map((cell) => ({
            ...cell,
            label: monthLabel(cell.key),
          }))}
        />
      </div>
      <div className="flex max-w-prose flex-col gap-1 text-body-sm text-muted">
        {/* The server's sentence, as it came. A fallback only for a server that sent none, and it
            states the floor the server gave and nothing else. */}
        <p>
          {data.note ??
            (data.floor !== null
              ? `A figure under ${data.floor} is never shown. There are no totals, and no breakdown by person, manager or department.`
              : "A small figure is never shown. There are no totals, and no breakdown by person, manager or department.")}
        </p>
        {anyWithheld && (
          <p>
            A cell reading Withheld is not a nought. It is hidden on purpose,
            and it may be three or more.
          </p>
        )}
      </div>
    </div>
  );
}

function CountTable<K extends string>({
  title,
  head,
  cells,
}: {
  title: string;
  head: string;
  cells: (CountCell<K> & { label: string })[];
}) {
  return (
    <LedgerSection title={title}>
      <TableWrap caption={title}>
        <THead>
          <TH>{head}</TH>
          <TH align="right">Queries</TH>
        </THead>
        <TBody>
          {cells.map((cell) => (
            <TR key={cell.key}>
              <TD>{cell.label}</TD>
              <TD className="text-right tabular-nums">
                {cell.count === null ? (
                  <span className="text-muted">Withheld</span>
                ) : (
                  cell.count
                )}
              </TD>
            </TR>
          ))}
        </TBody>
      </TableWrap>
    </LedgerSection>
  );
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-03" as "March 2026". Anything else is shown as sent, so a cell is never lost to a format. */
function monthLabel(key: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
  if (!match) return key;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : key;
}
