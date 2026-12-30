"use client";

import {
  EmptyState,
  LedgerHead,
  Money,
  Skeleton,
  StatusLine,
  TextLink,
} from "@/components/ui";
import {
  STATUS_LABEL,
  hoursLabel,
  naira,
  spokenHours,
  whenLabel,
} from "@/lib/api/overtime";
import { useMyOvertime } from "@/lib/store/overtime";
import { rate } from "./overtime-list";
import { STATUS_TONE } from "./tone";

/**
 * Your own overtime, for anybody who opens `/people/overtime` without permission
 * to see everybody's.
 *
 * Two things it says that nothing else will:
 *
 * - **Waiting is not paid.** Somebody looking at their own hours should not have
 *   to work out that a pending row is money they have not been promised.
 * - **A capped day is a question about the clock**, not a short payment. The
 *   person who forgot to clock out is the only one who knows what happened.
 */
export function MyOvertime() {
  const { rows, waiting, approved, policy, policyKnown, loading, noRecord } =
    useMyOvertime();

  if (noRecord) {
    return (
      <EmptyState
        plain
        title="This account has no employee record"
        description="Overtime belongs to a person on the payroll. Ask HR to connect this sign-in to one."
      />
    );
  }
  if (loading) {
    return (
      <div role="status" className="flex flex-col gap-10">
        <span className="sr-only">Loading your overtime</span>
        <Skeleton className="h-24 w-56" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (policyKnown && !policy.enabled) {
    return (
      <EmptyState
        plain
        title="Your company does not pay overtime by the hour"
      />
    );
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        plain
        title="No overtime yet"
        description={
          policy.manualEntry
            ? "Your head of department enters it each month."
            : policy.graceMinutes === 0
              ? "Time past the end of your shift shows up here."
              : `Anything more than ${spokenHours(policy.graceMinutes)} past the end of your shift shows up here.`
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-10">
      {waiting.count > 0 ? (
        <LedgerHead
          title="Waiting for approval"
          figure={
            <Money
              amount={naira(waiting.amountKobo)}
              decimals
              quietKobo
              size="figure"
            />
          }
          subline={
            <>
              <span>{hoursLabel(waiting.minutes)}</span>
              <span>Not paid until somebody approves it</span>
              {approved.count > 0 && (
                <span>
                  <Money
                    amount={naira(approved.amountKobo)}
                    decimals
                    size="sm"
                  />{" "}
                  approved, on the next payroll
                </span>
              )}
            </>
          }
        />
      ) : (
        approved.count > 0 && (
          <LedgerHead
            title="Approved, on the next payroll"
            figure={
              <Money
                amount={naira(approved.amountKobo)}
                decimals
                quietKobo
                size="figure"
              />
            }
            subline={<span>{hoursLabel(approved.minutes)}</span>}
          />
        )
      )}

      <ul
        aria-label="Your overtime"
        className="divide-y divide-line border-y border-line"
      >
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex items-start justify-between gap-4 py-3.5 text-body-sm"
          >
            <div className="min-w-0">
              <p className="tabular font-medium text-ink">{whenLabel(row)}</p>
              <p className="tabular text-meta text-muted">
                {`${hoursLabel(row.minutes)}, ${rate(row)}`}
              </p>
              {row.atCap && <Capped minutes={policy.dailyCapMinutes} />}
              {row.declinedReason && (
                <p className="text-meta text-body">{row.declinedReason}</p>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              <Money amount={naira(row.amountKobo)} decimals />
              <StatusLine tone={STATUS_TONE[row.status]}>
                {STATUS_LABEL[row.status]}
              </StatusLine>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Capped({ minutes }: { minutes: number }) {
  return (
    <p className="text-meta text-warning-text">
      {`Held at ${spokenHours(minutes)}, the most for one day. Did you forget to clock out? `}
      <TextLink href="/people/attendance">See your days</TextLink>
    </p>
  );
}
