"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ApprovalMark,
  EmptyState,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  Money,
  Pagination,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { naira, type ApiWalletMovement } from "@/lib/api/payments";
import { useOrgTimezone } from "@/lib/store/session";
import type { WalletStatementState } from "@/lib/store/payments";
import { dayIn, formatDay } from "@/lib/time";

/**
 * What each `source` means in the reader's words.
 *
 * A provider confirmed one of these and a person typed another, and a wallet
 * that cannot tell them apart cannot be audited. So the source is on every row
 * rather than read off the direction: money out because payroll ran and money
 * out because of a fee are not the same event.
 */
const SOURCE_LABEL: Record<ApiWalletMovement["source"], string> = {
  PROVIDER_INFLOW: "Transfer received",
  MANUAL_FUNDING: "Funding recorded by hand",
  PAYROLL_RUN: "Payroll paid",
  PAYROLL_REVERSAL: "Payroll reversed",
  FEE: "Fee",
  ADJUSTMENT: "Adjustment",
};

/**
 * Everything that moved the balance, newest first.
 *
 * The balance after each row is written by the wallet service in the same
 * transaction as the movement. It is never worked out here: a running total
 * made from the rows we hold looks reconciled without being it.
 *
 * A payroll row opens that payment, where each person is and whether it reached
 * them. "The payroll went out" and "everybody was paid" are different claims.
 *
 * The page and the fetch belong to the screen, which reads the balance from this
 * same answer, so the headline and the rows cannot disagree.
 */
export function WalletStatement({
  statement,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  statement: WalletStatementState;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const held = statement.statement;
  return (
    <LedgerSection title="Money in and out">
      <LoadState
        loading={statement.loading}
        error={statement.error}
        subject="the wallet statement"
        onRetry={statement.reload}
        skeleton="table"
        hasData={held !== null && held !== undefined}
      >
        {!held ? (
          /* Absent and empty are different claims about a company's money. */
          <p className="text-body-sm text-muted">Not available here</p>
        ) : held.transactions.length === 0 ? (
          <EmptyState
            art={<ApprovalMark state="resting" size={104} />}
            title="Nothing has moved yet"
            description="Money you transfer in shows here."
          />
        ) : (
          <>
            <TableWrap
              caption="Wallet movements, newest first"
              className={LEDGER_TABLE}
            >
              <THead>
                <TH>What it was</TH>
                <TH className="max-sm:hidden">Date</TH>
                <TH align="right" className="max-sm:pr-0">
                  Amount
                </TH>
                <TH align="right" className="max-sm:hidden">
                  Balance after
                </TH>
              </THead>
              <TBody>
                {held.transactions.map((movement) => (
                  <MovementRow key={movement.id} movement={movement} />
                ))}
              </TBody>
            </TableWrap>
            {held.total > pageSize && (
              <Pagination
                className="border-t-0 px-0"
                page={page}
                pageSize={pageSize}
                /* The server's count, so the pager knows about movements this
                   page does not hold. */
                total={held.total}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
                noun={["movement", "movements"]}
                loading={statement.loading}
              />
            )}
          </>
        )}
      </LoadState>
    </LedgerSection>
  );
}

function MovementRow({ movement }: { movement: ApiWalletMovement }) {
  const router = useRouter();
  const timeZone = useOrgTimezone();
  const incoming = movement.direction === "CREDIT";
  const href = movement.paymentBatchId
    ? `/payroll/payments/${movement.paymentBatchId}`
    : null;
  const what = SOURCE_LABEL[movement.source];
  const on = formatDay(dayIn(movement.createdAt, timeZone));
  return (
    <TR
      {...(href
        ? { interactive: true, onClick: rowClick(() => router.push(href)) }
        : {})}
    >
      <TDPrimary
        className="w-full max-w-0 sm:w-1/2"
        title={
          href ? (
            <Link
              href={href}
              className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
            >
              {what}
            </Link>
          ) : (
            what
          )
        }
        subtitle={
          <span className="block truncate">
            {movement.note ?? movement.reference}
          </span>
        }
      />
      <TD className="tabular whitespace-nowrap max-sm:hidden">{on}</TD>
      <TD align="right" className="max-sm:pr-0">
        {/* A plus or a minus rather than two columns, one of them always empty. */}
        <Money
          amount={naira(incoming ? movement.amountKobo : -movement.amountKobo)}
          decimals
          signed
          className="whitespace-nowrap"
        />
        <span className="tabular block text-meta text-muted sm:hidden">
          {on}
        </span>
      </TD>
      {/* From the row, never computed here. */}
      <TD align="right" className="max-sm:hidden">
        <Money amount={naira(movement.balanceAfterKobo)} decimals />
      </TD>
    </TR>
  );
}
