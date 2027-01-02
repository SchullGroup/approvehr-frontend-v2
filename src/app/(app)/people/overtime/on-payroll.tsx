"use client";

import {
  LEDGER_TABLE,
  LedgerSection,
  Money,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
} from "@/components/ui";
import {
  KIND_LABEL,
  hoursLabel,
  monthLabel,
  naira,
  type OvertimeOnPayroll,
} from "@/lib/api/overtime";
import { extraRunLabel, runHref } from "@/lib/api/payroll";

/**
 * Overtime somebody typed straight into a payroll, for reading.
 *
 * Its own part of the page, and in no total above it: these hours are paid by the
 * payroll they were typed on, so adding them to the month's records would count
 * them twice. There is nothing to approve here; the payroll is what gets approved,
 * and what each row links to.
 */
export function OnPayroll({
  rows,
  month,
}: {
  rows: readonly OvertimeOnPayroll[];
  month: string;
}) {
  if (rows.length === 0) return null;
  const link = ({ run }: OvertimeOnPayroll) => (
    <TextLink href={runHref(run)}>
      {extraRunLabel(run) ??
        `${monthLabel(run.period)} ${(run.sequence ?? 1) > 1 ? "extra payroll" : "payroll"}`}
    </TextLink>
  );
  const key = (row: OvertimeOnPayroll) => `${row.run.id}:${row.employeeId}`;

  return (
    <LedgerSection title="Entered on the payroll">
      <div className="max-sm:hidden">
        <TableWrap
          className={LEDGER_TABLE}
          caption={`Overtime entered on the payroll in ${month}`}
        >
          <THead>
            <TH>Person</TH>
            <TH align="right">Hours</TH>
            <TH align="right">Amount</TH>
            <TH>Payroll</TH>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={key(row)}>
                <TDPrimary
                  avatar={row.name}
                  personId={row.employeeId}
                  avatarTone="accent"
                  title={row.name}
                  subtitle={KIND_LABEL[row.kind]}
                />
                <TD align="right" className="whitespace-nowrap">
                  <span className="tabular font-medium text-ink">
                    {hoursLabel(row.minutes)}
                  </span>
                </TD>
                <TD align="right" className="whitespace-nowrap">
                  <Money amount={naira(row.amountKobo)} decimals />
                </TD>
                <TD>{link(row)}</TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </div>

      <ul className="divide-y divide-line border-y border-line sm:hidden">
        {rows.map((row) => (
          <li
            key={key(row)}
            className="flex items-start justify-between gap-3 py-3 text-body-sm"
          >
            <div className="min-w-0">
              <p className="font-medium text-ink">{row.name}</p>
              {link(row)}
            </div>
            <div className="shrink-0 text-right">
              <Money amount={naira(row.amountKobo)} decimals />
              <p className="tabular text-meta text-muted">
                {`${hoursLabel(row.minutes)}, ${KIND_LABEL[row.kind]}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </LedgerSection>
  );
}
