"use client";

import { useState } from "react";
import { Banknote } from "lucide-react";
import {
  ApprovalMark,
  Badge,
  ButtonLink,
  EmptyState,
  Money,
  Skeleton,
  StatusLine,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { naira } from "@/lib/api/payments";
import { sourceNote } from "@/lib/demo";
import { usePermissions } from "@/lib/permissions";
import {
  usePaymentsSummary,
  useWallet,
  useWalletStatement,
} from "@/lib/store/payments";
import { PayInto, WalletBalance } from "./wallet-card";
import { WalletStatement } from "./wallet-statement";

/**
 * The wallet: what is in it, how to put money in, and what has moved.
 *
 * Approving a payroll builds its payment and the payroll offers both ways out,
 * from the wallet or as a bank file. Nothing is built here: two ways to build a
 * payment for one payroll is how a company pays somebody twice.
 *
 * The balance is the wallet's own stored figure, read from the same answer as
 * the movements under it, so the headline and the rows cannot disagree.
 */
export function PaymentsScreen() {
  const { can, loading: permissionsLoading } = usePermissions();
  const wallet = useWallet();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const statement = useWalletStatement({ page, pageSize });
  const summary = usePaymentsSummary();
  /* Turning a page asks again, and the balance should not blink while it does. */
  const [balance, setBalance] = useState<number | null>(null);
  const answer = statement.statement?.balanceKobo ?? null;
  if (answer !== null && answer !== balance) setBalance(answer);

  if (permissionsLoading) {
    return (
      <LedgerPage>
        <PageHeader title="Wallet" />
        <PageBody>
          <Skeleton className="h-72 w-full" />
          <span className="sr-only">Loading</span>
        </PageBody>
      </LedgerPage>
    );
  }

  /* RUN_PAYROLL **or** APPROVE_PAYROLL, matching the reads in
     `modules/payments/router.ts`. A finance approver holds only the second and
     must never hold the first, and this is where the money they release is. */
  if (!can("RUN_PAYROLL") && !can("APPROVE_PAYROLL")) {
    return (
      <LedgerPage>
        <PageHeader title="Wallet" />
        <PageBody>
          <EmptyState
            plain
            icon={<Banknote aria-hidden="true" />}
            title="The wallet is not part of your access"
            description="It is for people who run or approve payroll."
            action={<ButtonLink href="/dashboard">Back to home</ButtonLink>}
          />
        </PageBody>
      </LedgerPage>
    );
  }

  const held = wallet.wallet;
  const moved = statement.statement;
  const noFundingAccount = held !== null && held.fundingAccounts.length === 0;
  const shown = statement.loading ? balance : answer;
  /* Whether there is a wallet at all takes both answers. */
  const asking = statement.loading && balance === null;
  /* A company on bank files has no wallet to show, so there is no balance, no
     account and no empty table: only where its payments are (U30). */
  const noWallet =
    noFundingAccount && moved !== null && moved.transactions.length === 0;
  const promised = held !== null && held.committedKobo > 0;

  return (
    <LedgerPage>
      <PageHeader
        title="Wallet"
        meta={
          sourceNote(wallet.live) && (
            <Badge tone="warning" size="sm" dot>
              {sourceNote(wallet.live)}
            </Badge>
          )
        }
        {...(noWallet
          ? {}
          : {
              figure: asking ? (
                <Skeleton className="h-12 w-72 max-w-full" />
              ) : (
                <WalletBalance balanceKobo={shown} />
              ),
              ...(promised
                ? {
                    subline: (
                      <StatusLine tone="waiting" className="whitespace-normal">
                        <span>
                          <Money amount={naira(held.committedKobo)} decimals />{" "}
                          promised to an approved payroll
                        </span>
                      </StatusLine>
                    ),
                  }
                : {}),
            })}
      />

      <PageBody className="flex flex-col gap-10">
        {summary.summary && !summary.summary.primaryAccount && (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <StatusLine tone="waiting" className="whitespace-normal">
              There is no bank account for salaries to be paid from
            </StatusLine>
            <ButtonLink
              href="/settings/bank-accounts"
              variant="outline"
              size="sm"
            >
              Add a bank account
            </ButtonLink>
          </div>
        )}

        {noWallet ? (
          <EmptyState
            art={<ApprovalMark state="resting" size={104} />}
            title="Payroll is paid by bank file"
            description="Paying from a wallet needs a collection account, which your ApproveHR contact can open."
            action={
              <ButtonLink href="/payroll/payments/history">
                See what was paid
              </ButtonLink>
            }
          />
        ) : (
          <>
            <PayInto
              accounts={
                held && !(asking && noFundingAccount)
                  ? held.fundingAccounts
                  : null
              }
              loading={wallet.loading || (asking && noFundingAccount)}
              error={wallet.error}
              onRetry={wallet.reload}
            />
            <WalletStatement
              statement={statement}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                /* Page three of 25 is past the end of a 100-row page. */
                setPage(1);
              }}
            />
          </>
        )}
      </PageBody>
    </LedgerPage>
  );
}
