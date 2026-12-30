"use client";

import {
  Button,
  LEDGER_TABLE,
  Money,
  StatusLine,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
  type RowActionItem,
} from "@/components/ui";
import {
  KIND_LABEL,
  STATUS_LABEL,
  dayLabel,
  hoursLabel,
  naira,
  spokenHours,
} from "@/lib/api/overtime";
import type { OvertimePolicy } from "@/lib/overtime/derive";
import { useCan } from "@/lib/permissions";
import type { OvertimeRow } from "@/lib/store/overtime";
import { RowMenu } from "../attendance/page-menu";
import { STATUS_TONE } from "./tone";
import { useOpensRecord } from "@/lib/opens-record";

/**
 * Everybody's overtime for a month: who, the hours, what they come to, and the
 * decision.
 *
 * Below `sm` the same rows are a list, because the amount and the decision
 * cannot both be read at 375px beside a name. One `rows` array feeds both.
 */
export function OvertimeList({
  rows,
  policy,
  month,
  ownEmployeeId,
  canDecide,
  busy,
  refused,
  onApprove,
  onDecline,
}: {
  rows: readonly OvertimeRow[];
  policy: OvertimePolicy;
  /** For the table's caption. */
  month: string;
  ownEmployeeId: string | null;
  canDecide: boolean;
  /** The row a decision is on its way for. */
  busy: string | null;
  /** Why the last approval was turned down, on the row it was for. */
  refused: { id: string; why: string } | null;
  onApprove: (row: OvertimeRow) => void;
  onDecline: (row: OvertimeRow) => void;
}) {
  const opens = useOpensRecord();
  const own = (row: OvertimeRow) => row.employeeId === ownEmployeeId;
  /* The API refuses a decision on your own and on anything already on a
     payslip, so neither is offered. */
  const decidable = (row: OvertimeRow) =>
    canDecide && !own(row) && row.status !== "PAID";

  const approve = (row: OvertimeRow) =>
    decidable(row) &&
    row.status === "PENDING" && (
      <Button
        variant="outline"
        size="sm"
        loading={busy === row.id}
        aria-label={`Approve ${row.name}'s overtime, ${when(row)}`}
        onClick={() => onApprove(row)}
      >
        Approve
      </Button>
    );

  const menu = (row: OvertimeRow) => {
    const items: RowActionItem[] = [
      {
        label: "Approve",
        available: decidable(row) && row.status === "DECLINED",
        disabled: busy === row.id,
        onSelect: () => onApprove(row),
      },
      {
        label: "Decline",
        available: decidable(row) && row.status !== "DECLINED",
        disabled: busy === row.id,
        onSelect: () => onDecline(row),
      },
      {
        label: "See their record",
        available: opens(row.employeeId),
        href: `/people/${row.employeeId}`,
      },
    ];
    return (
      <RowMenu
        label={`Actions for ${row.name}'s overtime, ${when(row)}`}
        items={items}
      />
    );
  };

  const decision = (row: OvertimeRow) => (
    <>
      <StatusLine tone={STATUS_TONE[row.status]}>
        {STATUS_LABEL[row.status]}
      </StatusLine>
      {row.declinedReason && (
        <span className="block max-w-xs text-meta text-muted">
          {row.declinedReason}
        </span>
      )}
      {own(row) && row.status === "PENDING" && (
        <span className="block text-meta text-muted">
          Yours: somebody else approves it
        </span>
      )}
      {refused?.id === row.id && (
        <span role="alert" className="block max-w-xs text-meta text-ink">
          {refused.why}
        </span>
      )}
    </>
  );

  const detail = (row: OvertimeRow) => (
    <>
      <span className="tabular block">{when(row)}</span>
      {row.atCap && <CappedDay row={row} policy={policy} />}
    </>
  );

  return (
    <>
      <div className="max-sm:hidden">
        <TableWrap className={LEDGER_TABLE} caption={`Overtime in ${month}`}>
          <THead>
            <TH>Person</TH>
            <TH align="right">Hours</TH>
            <TH align="right">Amount</TH>
            <TH>Decision</TH>
            <TH align="right">
              <span className="sr-only">Actions</span>
            </TH>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.id}>
                <TDPrimary
                  avatar={row.name}
                  personId={row.employeeId}
                  avatarTone="accent"
                  title={row.name}
                  subtitle={detail(row)}
                />
                <TD align="right" className="whitespace-nowrap">
                  <span className="tabular block font-medium text-ink">
                    {hoursLabel(row.minutes)}
                  </span>
                  <span className="tabular block text-meta text-muted">
                    {rate(row)}
                  </span>
                </TD>
                <TD align="right" className="whitespace-nowrap">
                  <Money amount={naira(row.amountKobo)} decimals />
                </TD>
                <TD>{decision(row)}</TD>
                <TD align="right">
                  <div className="flex items-center justify-end gap-2">
                    {approve(row)}
                    {menu(row)}
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </div>

      <ul className="divide-y divide-line border-y border-line sm:hidden">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-1.5 py-3 text-body-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-ink">{row.name}</p>
                <div className="text-meta text-muted">{detail(row)}</div>
              </div>
              <div className="shrink-0 text-right">
                <Money amount={naira(row.amountKobo)} decimals />
                <p className="tabular text-meta text-muted">
                  {`${hoursLabel(row.minutes)}, ${rate(row)}`}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">{decision(row)}</div>
              <div className="flex shrink-0 items-center gap-1">
                {approve(row)}
                {menu(row)}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** "Weekend 2×": what the hour was, and what that multiplies it by. */
export const rate = (row: Pick<OvertimeRow, "kind" | "rate">): string =>
  `${KIND_LABEL[row.kind]} ${String(row.rate)}×`;

/** The day the clock ran over, or who typed the month's hours. */
const when = (row: OvertimeRow): string =>
  row.wholeMonth
    ? row.enteredBy
      ? `Entered by ${row.enteredBy}`
      : "Whole month"
    : dayLabel(row.onDate);

/**
 * A capped day is a question, not a short payment: six hours is what the policy
 * allows in one day, and twenty is somebody who went home without clocking out.
 *
 * What the clock said is only known where the hours were worked out here.
 */
function CappedDay({
  row,
  policy,
}: {
  row: OvertimeRow;
  policy: OvertimePolicy;
}) {
  /* The day itself, for whoever may put it right; otherwise the attendance page,
     which opens for everybody. */
  const mayCorrect = useCan("EDIT_RECORDS");
  const said = row.rawMinutes !== null && row.rawMinutes > row.minutes;
  return (
    <span className="mt-0.5 block text-warning-text">
      {said
        ? `The clock said ${hoursLabel(row.rawMinutes ?? 0)}, held at ${spokenHours(policy.dailyCapMinutes)}. `
        : `Held at ${spokenHours(policy.dailyCapMinutes)}, the most for one day. `}
      <TextLink
        href={
          mayCorrect
            ? `/people/attendance/history?date=${row.onDate}`
            : "/people/attendance"
        }
      >
        Check the clock-out
      </TextLink>
    </span>
  );
}
