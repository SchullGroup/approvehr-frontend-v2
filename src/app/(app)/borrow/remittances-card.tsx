"use client";

import { useEffect, useState } from "react";
import { Money, TBody, TD, TH, THead, TR, TableWrap } from "@/components/ui";
import {
  LEDGER_TABLE,
  LedgerSection,
  StatusLine,
  type StatusTone,
} from "@/components/ui/ledger";
import { ApiError } from "@/lib/api/client";
import { lendingApi, nairaOf, type ApiRemittance } from "@/lib/api/lending";
import { useCan } from "@/lib/permissions";
import { formatMonth, readableDates } from "@/lib/time";

/**
 * What the company owes each lender for a payroll run, and whether it has arrived.
 *
 * Shown to people who run or approve payroll. It names the lender and the amounts only:
 * a lender's reasons for a decision are never on it.
 */
export function RemittancesCard() {
  const canRun = useCan("RUN_PAYROLL");
  const canApprove = useCan("APPROVE_PAYROLL");
  if (!canRun && !canApprove) return null;
  return <RemittancesList />;
}

const STATUS_TEXT: Record<ApiRemittance["status"], string> = {
  EXPECTED: "Not paid yet",
  PART_RECEIVED: "Part paid",
  RECEIVED: "Paid",
  SETTLED: "Settled",
  DISPUTED: "In dispute",
};

function RemittancesList() {
  const [rows, setRows] = useState<ApiRemittance[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    lendingApi
      .remittances()
      .then((next) => {
        if (current) setRows(next);
      })
      .catch((caught: unknown) => {
        if (current) {
          setProblem(
            caught instanceof ApiError
              ? caught.message
              : "Could not load what is owed.",
          );
        }
      });
    return () => {
      current = false;
    };
  }, []);

  if (problem) {
    return (
      <LedgerSection title="Money owed to lenders">
        <p role="alert" className="text-body-sm text-ink">
          {problem}
        </p>
      </LedgerSection>
    );
  }
  if (!rows) return null;

  return (
    <LedgerSection title="Money owed to lenders">
      {rows.length === 0 ? (
        <p className="text-body-sm text-muted">Nothing is owed.</p>
      ) : (
        <TableWrap
          className={LEDGER_TABLE}
          caption="Money owed to lenders, by payroll month"
        >
          <THead>
            <TH>Lender</TH>
            <TH className="hidden sm:table-cell">Payroll</TH>
            <TH>Due</TH>
            <TH className="hidden md:table-cell">Reference</TH>
            <TH>Status</TH>
            <TH align="right">Amount</TH>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.id}>
                <TD className="font-medium text-ink">
                  {row.lender}
                  <span className="block font-normal text-muted sm:hidden">
                    {formatMonth(row.period.slice(0, 7))}
                  </span>
                </TD>
                <TD className="hidden sm:table-cell">
                  {formatMonth(row.period.slice(0, 7))}
                </TD>
                <TD>{readableDates(row.dueDate)}</TD>
                <TD className="hidden md:table-cell">{row.reference}</TD>
                <TD>
                  <StatusLine tone={toneOf(row)}>
                    {row.late && row.status === "EXPECTED"
                      ? "Late"
                      : STATUS_TEXT[row.status]}
                  </StatusLine>
                </TD>
                <TD align="right">
                  <Money amount={nairaOf(row.expectedKobo)} />
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      )}
    </LedgerSection>
  );
}

function toneOf(row: ApiRemittance): StatusTone {
  if (row.status === "RECEIVED" || row.status === "SETTLED") return "good";
  return row.late || row.status === "DISPUTED" ? "waiting" : "quiet";
}
