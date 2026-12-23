"use client";

import {
  FactStrip,
  LedgerSection,
  LoadState,
  Money,
  Skeleton,
  Tag,
} from "@/components/ui";
import { naira } from "@/lib/api/payments";
import { CopyButton } from "@/app/(app)/settings/webhooks";

/** One account money can be paid into, as the API describes it. */
export type FundingAccount = {
  provider: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
  /** Absent from some providers. An absent code is not an empty one. */
  bankCode: string | null;
  isDefault: boolean;
};

/**
 * What the wallet holds.
 *
 * From the wallet statement: the stored balance, with a row lock behind it.
 * Null while it is loading, failed or offline, and then it is a dash, never
 * `₦0.00`: a confident zero against an unanswered request is a false claim
 * about a company's money (ADR-0003).
 */
export function WalletBalance({ balanceKobo }: { balanceKobo: number | null }) {
  return balanceKobo === null ? (
    <span className="text-h2 text-muted" title="Not loaded yet">
      &mdash;
    </span>
  ) : (
    <Money amount={naira(balanceKobo)} decimals quietKobo size="figure" />
  );
}

/**
 * The account to pay into, which is what a short balance sends somebody to find.
 *
 * It comes from its own read, so a failure here says so once and leaves the
 * balance alone. The company's own bank account is not here: beside this one it
 * only invites money going to the wrong one of the two.
 */
export function PayInto({
  accounts,
  loading,
  error,
  onRetry,
}: {
  /** Null when the wallet read has not answered. An empty list is an answer. */
  accounts: FundingAccount[] | null;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <LoadState
      loading={loading}
      error={error}
      subject="the wallet"
      onRetry={onRetry}
      hasData={accounts !== null}
      skeleton={<Skeleton className="h-20 w-full" />}
    >
      {accounts === null ? (
        <p className="text-body-sm text-muted">
          The account to pay into is not available offline.
        </p>
      ) : accounts.length === 0 ? (
        <p className="text-body-sm text-body">
          <span className="font-medium text-ink">No funding account yet.</span>{" "}
          Ask your ApproveHR contact to open a collection account.
        </p>
      ) : accounts.length === 1 ? (
        <FactStrip
          facts={[
            {
              label: "Pay into this account",
              value: <Copied account={accounts[0]!} />,
            },
            {
              label: "Bank",
              value: <BankName account={accounts[0]!} />,
            },
            { label: "Account name", value: accounts[0]!.accountName },
          ]}
        />
      ) : (
        <LedgerSection title="Pay into any of these">
          <ul className="border-t border-line">
            {accounts.map((account) => (
              <li
                key={`${account.provider}-${account.accountNumber}`}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3.5"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-body-sm font-medium text-ink">
                    <BankName account={account} />
                    {account.isDefault && <Tag>Suggested</Tag>}
                  </p>
                  <p className="text-meta text-muted">{account.accountName}</p>
                </div>
                <Copied account={account} />
              </li>
            ))}
          </ul>
        </LedgerSection>
      )}
    </LoadState>
  );
}

/**
 * A transposed digit sends a payroll's worth of money to a stranger, so the
 * number is copied, not retyped.
 */
function Copied({ account }: { account: FundingAccount }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="tabular text-body-lg font-semibold text-ink">
        {account.accountNumber}
      </span>
      <CopyButton value={account.accountNumber} label="Copy number" />
    </span>
  );
}

function BankName({ account }: { account: FundingAccount }) {
  return (
    <span>
      {account.bankName}
      {account.bankCode && (
        <span className="block text-meta font-normal text-muted">
          Code <span className="tabular">{account.bankCode}</span>
        </span>
      )}
    </span>
  );
}
