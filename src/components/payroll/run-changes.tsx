"use client";

import {
  Avatar,
  DonutChart,
  LEDGER_TABLE,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { formatMoney } from "@/components/ui/money-format";
import { formatKobo, naira, type PayrollRun } from "@/lib/api/payroll";
import type { PayChange, RunChanges } from "@/lib/payroll/run-stage";

const signed = (kobo: number) =>
  kobo > 0 ? `+${formatKobo(kobo)}` : formatKobo(kobo);

type Row = PayChange & { delta: number };

/** Everybody whose pay is not what it was, biggest difference first. */
export function changeRows(changes: RunChanges): Row[] {
  return [...changes.joined, ...changes.left, ...changes.changed]
    .map((row) => ({
      ...row,
      delta: (row.afterKobo ?? 0) - (row.beforeKobo ?? 0),
    }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

/** Who is paid differently from the month before, and by how much. */
export function PayChangesTable({
  rows,
  before,
  now,
}: {
  rows: readonly Row[];
  /** "November 2026". */
  before: string;
  now: string;
}) {
  return (
    <>
      <div className="hidden sm:block">
        <TableWrap
          caption={`Pay changes from ${before} to ${now}`}
          className={LEDGER_TABLE}
        >
          <THead>
            <TH>Employee</TH>
            <TH align="right">{monthName(before)}</TH>
            <TH align="right">{monthName(now)}</TH>
            <TH align="right">Difference</TH>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.employeeId}>
                <TDPrimary
                  avatar={row.name}
                  personId={row.employeeId}
                  avatarTone="accent"
                  title={row.name}
                  className="whitespace-nowrap"
                />
                <TD align="right" className="tabular text-body-sm">
                  {row.beforeKobo === null
                    ? "Not on it"
                    : formatKobo(row.beforeKobo)}
                </TD>
                <TD align="right" className="tabular text-body-sm">
                  {row.afterKobo === null
                    ? "Not on it"
                    : formatKobo(row.afterKobo)}
                </TD>
                <TD
                  align="right"
                  className="tabular text-body-sm font-semibold text-ink"
                >
                  {signed(row.delta)}
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </div>
      <ul className="divide-y divide-line border-y border-line sm:hidden">
        {rows.map((row) => (
          <li key={row.employeeId} className="flex items-center gap-3 py-3.5">
            <Avatar
              name={row.name}
              employeeId={row.employeeId}
              size="sm"
              tone="accent"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-body-sm font-medium text-ink">
                {row.name}
              </p>
              <p className="tabular text-meta text-muted">
                {row.beforeKobo === null
                  ? `Not on ${monthName(before)}`
                  : row.afterKobo === null
                    ? `Not on ${monthName(now)}`
                    : `Was ${formatKobo(row.beforeKobo)}`}
              </p>
            </div>
            <p className="tabular shrink-0 text-body-sm font-semibold text-ink">
              {signed(row.delta)}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

/** "November" from "November 2026". */
export const monthName = (label: string) => label.split(" ")[0] ?? label;

/** Where a payroll's whole cost goes. Only the parts it has. */
export function costParts(
  run: Pick<
    PayrollRun,
    | "grossKobo"
    | "netKobo"
    | "payeKobo"
    | "pensionEmployeeKobo"
    | "pensionEmployerKobo"
    | "nhfKobo"
  >,
): { label: string; value: number }[] {
  const other =
    run.grossKobo -
    run.netKobo -
    run.payeKobo -
    run.pensionEmployeeKobo -
    run.nhfKobo;
  return [
    { label: "Staff", value: run.netKobo },
    { label: "PAYE", value: run.payeKobo },
    {
      label: "Pension",
      value: run.pensionEmployeeKobo + run.pensionEmployerKobo,
    },
    { label: "NHF", value: run.nhfKobo },
    { label: "Other deductions", value: other },
  ].filter((part) => part.value > 0);
}

/** The same split as a ring, for the payroll home. */
export function RunCostRing({ run }: { run: PayrollRun }) {
  return (
    <DonutChart
      points={costParts(run)}
      format={formatKobo}
      caption="Where the cost of this payroll goes"
      centre={{
        value: formatMoney(naira(run.totalCostKobo), "NGN", { compact: true }),
        label: "total",
      }}
    />
  );
}
