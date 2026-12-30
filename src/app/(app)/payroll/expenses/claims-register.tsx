"use client";

import type { ReactNode } from "react";
import {
  LEDGER_TABLE,
  LoadState,
  Money,
  Pagination,
  SortableTH,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Claim } from "@/lib/store/reimbursements";
import { formatDay } from "@/lib/time";
import type { SortOrder } from "@/lib/use-list-query";
import { claimStatus } from "./expense-moments-copy";

/** The person's name, or what the claim was for on somebody's own list. */
const opener =
  "text-left font-medium text-ink underline-offset-4 hover:underline " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text";

/**
 * Every claim, one row each. A row opens the claim, where the rest of it is and
 * what can be done with it now.
 */
export function ClaimsRegister({
  claims,
  loading,
  error,
  onRetry,
  showWho,
  paging,
  onOpen,
  empty,
}: {
  claims: readonly Claim[];
  loading: boolean;
  /** The read failed. The list then says so and nothing about what is in it. */
  error?: unknown;
  onRetry?: () => void;
  /** Off when the list is only ever the reader's own claims. */
  showWho: boolean;
  /** Sorting and paging, from the caller's `useListQuery`. */
  paging: {
    sort: string | undefined;
    order: SortOrder;
    onSort: (column: string, startDescending?: boolean) => void;
    page: number;
    pageSize: number;
    /** The server's count under the filter. `undefined` while unknown. */
    total: number | undefined;
    onPageChange: (page: number) => void;
  };
  onOpen: (claim: Claim) => void;
  /** What is said when there are none. */
  empty: ReactNode;
}) {
  const sorting = {
    active: paging.sort,
    order: paging.order,
    onSort: paging.onSort,
  };
  return (
    <LoadState
      loading={loading}
      error={error ?? null}
      subject="the claims"
      skeleton="table"
      hasData={claims.length > 0}
      {...(onRetry ? { onRetry } : {})}
    >
      {claims.length === 0 ? (
        empty
      ) : (
        <TableWrap
          caption={showWho ? "Expense claims" : "Your expense claims"}
          className={cn(
            LEDGER_TABLE,
            /* On a phone the amount is the last column, so it meets the edge. */
            "max-sm:[&_:is(th,td):nth-child(3)]:pr-0",
          )}
        >
          <THead>
            <TH>{showWho ? "Person" : "What it was for"}</TH>
            <SortableTH
              column="incurredOn"
              startDescending
              className="max-sm:hidden"
              {...sorting}
            >
              Spent
            </SortableTH>
            <SortableTH
              column="amount"
              startDescending
              align="right"
              {...sorting}
            >
              Amount
            </SortableTH>
            <SortableTH column="status" className="max-sm:hidden" {...sorting}>
              Status
            </SortableTH>
          </THead>
          <TBody>
            {claims.map((claim) => {
              const [tone, label] = claimStatus(claim);
              return (
                <TR
                  key={claim.id}
                  interactive
                  onClick={rowClick(() => onOpen(claim))}
                >
                  <TDPrimary
                    className="w-full max-w-0 sm:w-1/2"
                    {...(showWho
                      ? { avatar: claim.employeeName, avatarTone: "accent" }
                      : {})}
                    title={
                      <button
                        type="button"
                        onClick={() => onOpen(claim)}
                        className={cn(
                          opener,
                          !showWho && "block max-w-full truncate",
                        )}
                      >
                        {showWho ? claim.employeeName : claim.description}
                      </button>
                    }
                    subtitle={
                      <span className="block truncate">
                        {showWho ? claim.description : claim.type}
                      </span>
                    }
                  />
                  <TD className="tabular whitespace-nowrap max-sm:hidden">
                    {formatDay(claim.incurredOn)}
                  </TD>
                  <TD align="right">
                    <Money amount={claim.amount} decimals />
                    <span className="block sm:hidden">
                      <StatusLine tone={tone}>{label}</StatusLine>
                    </span>
                  </TD>
                  <TD className="max-sm:hidden">
                    <StatusLine tone={tone}>{label}</StatusLine>
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </TableWrap>
      )}
      {paging.total !== undefined && paging.total > paging.pageSize && (
        <Pagination
          className="border-t-0 px-0"
          page={paging.page}
          pageSize={paging.pageSize}
          total={paging.total}
          onPageChange={paging.onPageChange}
          noun={["claim", "claims"]}
          loading={loading}
        />
      )}
    </LoadState>
  );
}
