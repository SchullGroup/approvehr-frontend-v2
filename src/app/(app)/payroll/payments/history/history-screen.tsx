"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { History } from "lucide-react";
import {
  ApprovalMark,
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  LEDGER_TABLE,
  LoadState,
  Money,
  Pagination,
  Picker,
  Skeleton,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
  type PickerOption,
  type StatusTone,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import {
  naira,
  paymentOutcome,
  type ApiPaymentBatch,
  type ApiPaymentHistoryRow,
} from "@/lib/api/payments";
import { cn } from "@/lib/cn";
import { sourceNote } from "@/lib/demo";
import { usePermissions } from "@/lib/permissions";
import {
  usePaidPeople,
  usePaymentBatches,
  usePaymentHistory,
} from "@/lib/store/payments";
import { useOrgTimezone } from "@/lib/store/session";
import { dayIn, formatDay } from "@/lib/time";
import { monthLabel, people } from "../format";
import { PAYMENT_STATUS, notReceived } from "../[id]/payment-copy";

const PAGE_SIZE = 25;
/** Two years of one person's pay. */
const PERSON_PAGE = 50;

const opener =
  "underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text";

/** On a phone the amount is the last column, so it meets the edge. */
const TABLE = cn(LEDGER_TABLE, "max-sm:[&_:is(th,td):nth-child(3)]:pr-0");

/**
 * Every payment that went out, and one person's.
 *
 * Two questions bring somebody here. "What have we paid?" is one line a payroll,
 * and each opens the payment, where everybody in it is and whether they got it.
 * "Was Adaeze paid for June?" is the same list for one person.
 *
 * It is money, not paperwork: earnings and deductions are on the payslip.
 *
 * **Nothing here says "Paid" over money that has not moved.** A salary's own
 * state comes from `paymentOutcome()`, which reads the payment it sits in too.
 */
export function PaymentHistoryScreen() {
  const { can, loading: permissionsLoading } = usePermissions();
  const router = useRouter();
  const pathname = usePathname();
  /* In the address, so coming back from a payment is coming back to them. */
  const person = useSearchParams().get("person") ?? "";

  if (permissionsLoading) {
    return (
      <LedgerPage>
        <PageHeader title="Payment history" />
        <PageBody>
          <Skeleton className="h-72 w-full" />
          <span className="sr-only">Loading</span>
        </PageBody>
      </LedgerPage>
    );
  }

  /* RUN_PAYROLL **or** APPROVE_PAYROLL, matching the reads in
     `modules/payments/router.ts`. An empty table to somebody the API would
     refuse reads as "nobody has ever been paid". */
  if (!can("RUN_PAYROLL") && !can("APPROVE_PAYROLL")) {
    return (
      <LedgerPage>
        <PageHeader title="Payment history" />
        <PageBody>
          <EmptyState
            plain
            icon={<History aria-hidden="true" />}
            title="Payment history is not part of your access"
            description="It is for people who run or approve payroll."
            action={
              <ButtonLink href="/payroll/payslips">Go to payslips</ButtonLink>
            }
          />
        </PageBody>
      </LedgerPage>
    );
  }

  return (
    <Payments
      person={person}
      onPerson={(id) =>
        router.replace(id ? `${pathname}?person=${id}` : pathname, {
          scroll: false,
        })
      }
    />
  );
}

function Payments({
  person,
  onPerson,
}: {
  person: string;
  onPerson: (id: string) => void;
}) {
  const [page, setPage] = useState(1);
  const list = usePaymentBatches({ page, pageSize: PAGE_SIZE });
  const payees = usePaidPeople();

  /* Somebody chosen from a link stays in the list, even when the scan the list
     comes from did not reach back to them. */
  const options = useMemo<PickerOption[]>(() => {
    const rows = payees.people.map((entry) => ({
      value: entry.id,
      label: entry.name,
    }));
    if (person && !payees.loading && !rows.some((row) => row.value === person))
      rows.push({ value: person, label: "Somebody paid earlier" });
    return [{ value: "", label: "Everybody" }, ...rows];
  }, [payees.people, payees.loading, person]);

  /* A stopped payment paid nobody, and the one that replaced it is in the list. */
  const [all, setAll] = useState(false);
  const stopped = list.batches.filter((batch) => batch.status === "CANCELLED");
  const nothing =
    !person && !list.loading && !list.error && list.batches.length === 0;

  return (
    <LedgerPage>
      <PageHeader
        title="Payment history"
        meta={
          sourceNote(list.live) && (
            <Badge tone="warning" size="sm" dot>
              {sourceNote(list.live)}
            </Badge>
          )
        }
        {...(nothing
          ? {}
          : {
              action: (
                <div className="w-full sm:w-64">
                  <Picker
                    aria-label="Person"
                    value={person}
                    onChange={onPerson}
                    options={options}
                    loading={payees.loading}
                    placeholder="Everybody"
                  />
                </div>
              ),
            })}
      />
      <PageBody>
        {person ? (
          <OnePerson key={person} employeeId={person} />
        ) : (
          <LoadState
            loading={list.loading}
            error={list.error}
            subject="the payment history"
            onRetry={list.reload}
            skeleton="table"
            hasData={list.batches.length > 0}
          >
            {list.batches.length === 0 ? (
              <EmptyState
                art={<ApprovalMark state="resting" size={104} />}
                title="No payments yet"
                description="Approve a payroll and its payment shows here."
                action={<ButtonLink href="/payroll">Go to payroll</ButtonLink>}
              />
            ) : (
              <>
                <TableWrap caption="Payments, newest first" className={TABLE}>
                  <THead>
                    <TH>Payment</TH>
                    <TH className="max-sm:hidden">Date</TH>
                    <TH align="right">Amount</TH>
                    <TH className="max-sm:hidden">Status</TH>
                  </THead>
                  <TBody>
                    {list.batches
                      .filter((batch) => all || batch.status !== "CANCELLED")
                      .map((batch) => (
                        <PaymentRow key={batch.id} batch={batch} />
                      ))}
                  </TBody>
                </TableWrap>
                {!all && (
                  <ShowStopped
                    count={stopped.length}
                    onShow={() => setAll(true)}
                  />
                )}
                {list.total > PAGE_SIZE && (
                  <Pagination
                    className="border-t-0 px-0"
                    page={page}
                    pageSize={PAGE_SIZE}
                    total={list.total}
                    onPageChange={setPage}
                    noun={["payment", "payments"]}
                    loading={list.loading}
                  />
                )}
              </>
            )}
          </LoadState>
        )}
      </PageBody>
    </LedgerPage>
  );
}

function ShowStopped({ count, onShow }: { count: number; onShow: () => void }) {
  if (count === 0) return null;
  return (
    <Button variant="ghost" size="sm" className="mt-2" onClick={onShow}>
      Show {count} stopped {count === 1 ? "payment" : "payments"}
    </Button>
  );
}

function PaymentRow({ batch }: { batch: ApiPaymentBatch }) {
  const router = useRouter();
  const timeZone = useOrgTimezone();
  const { tone, label } = PAYMENT_STATUS[batch.status];
  const href = `/payroll/payments/${batch.id}`;
  /* The day it was paid or sent, or the day it is due. */
  const went = batch.completedAt ?? batch.submittedAt;
  const on = went
    ? formatDay(dayIn(went, timeZone))
    : batch.payDate && batch.status !== "CANCELLED"
      ? `Due ${formatDay(batch.payDate.slice(0, 10))}`
      : formatDay(dayIn(batch.createdAt, timeZone));
  return (
    <TR interactive onClick={rowClick(() => router.push(href))}>
      <TDPrimary
        className="w-full max-w-0 sm:w-1/2"
        title={
          <Link href={href} className={opener}>
            {batch.period
              ? monthLabel(batch.period)
              : (batch.narration ?? "No pay month")}
          </Link>
        }
        subtitle={
          <span className="tabular block truncate">
            {people(batch.itemCount)}
            <span className="max-sm:hidden">, {batch.reference}</span>
          </span>
        }
      />
      <TD className="tabular whitespace-nowrap max-sm:hidden">{on}</TD>
      <TD align="right">
        <Money amount={naira(batch.computedTotalKobo)} decimals />
        <span className="block sm:hidden">
          <StatusLine tone={tone}>{label}</StatusLine>
        </span>
      </TD>
      <TD className="max-sm:hidden">
        <StatusLine tone={tone}>{label}</StatusLine>
      </TD>
    </TR>
  );
}

const OUTCOME_TONE: Record<
  ReturnType<typeof paymentOutcome>["tone"],
  StatusTone
> = {
  success: "good",
  warning: "waiting",
  danger: "waiting",
  accent: "moving",
  info: "moving",
  neutral: "quiet",
};

/** What one person was paid, month by month, and whether it reached them. */
function OnePerson({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const timeZone = useOrgTimezone();
  const [page, setPage] = useState(1);
  const [all, setAll] = useState(false);
  const history = usePaymentHistory({
    page,
    pageSize: PERSON_PAGE,
    employeeId,
  });
  const isStopped = (row: ApiPaymentHistoryRow) =>
    row.status === "PENDING" && row.batchStatus === "CANCELLED";
  const stopped = history.rows.filter(isStopped).length;
  return (
    <LoadState
      loading={history.loading}
      error={history.error}
      subject="the payment history"
      onRetry={history.reload}
      skeleton="table"
      hasData={history.rows.length > 0}
    >
      {history.rows.length === 0 ? (
        <EmptyState
          art={<ApprovalMark state="resting" size={104} />}
          title="Nothing has been paid to them yet"
        />
      ) : (
        <TableWrap caption="Their payments, newest first" className={TABLE}>
          <THead>
            <TH>Payment</TH>
            <TH className="max-sm:hidden">Date</TH>
            <TH align="right">Amount</TH>
            <TH className="max-sm:hidden">Status</TH>
          </THead>
          <TBody>
            {history.rows
              .filter((row) => all || !isStopped(row))
              .map((row) => {
                const outcome = paymentOutcome(row);
                const href = `/payroll/payments/${row.batchId}`;
                const label =
                  row.status === "FAILED"
                    ? "Not paid"
                    : isStopped(row)
                      ? PAYMENT_STATUS.CANCELLED.label
                      : outcome.label;
                const state = (
                  <StatusLine tone={OUTCOME_TONE[outcome.tone]}>
                    {label}
                  </StatusLine>
                );
                return (
                  <TR
                    key={row.id}
                    interactive
                    onClick={rowClick(() => router.push(href))}
                  >
                    <TDPrimary
                      className="w-full max-w-0 sm:w-1/2"
                      title={
                        <Link href={href} className={opener}>
                          {row.period
                            ? monthLabel(`${row.period}-01`)
                            : "No pay month"}
                        </Link>
                      }
                      subtitle={
                        <span className="block truncate">
                          {row.failureReason && notReceived(row)
                            ? row.failureReason
                            : row.batchReference}
                        </span>
                      }
                    />
                    <TD className="tabular whitespace-nowrap max-sm:hidden">
                      {row.payDate
                        ? formatDay(row.payDate.slice(0, 10))
                        : formatDay(dayIn(row.raisedAt, timeZone))}
                    </TD>
                    <TD align="right">
                      <Money amount={naira(row.amountKobo)} decimals />
                      <span className="block sm:hidden">{state}</span>
                    </TD>
                    <TD className="max-sm:hidden">{state}</TD>
                  </TR>
                );
              })}
          </TBody>
        </TableWrap>
      )}
      {!all && <ShowStopped count={stopped} onShow={() => setAll(true)} />}
      {history.total > history.pageSize && (
        <Pagination
          className="border-t-0 px-0"
          page={history.page}
          pageSize={history.pageSize}
          total={history.total}
          onPageChange={setPage}
          noun={["payment", "payments"]}
          loading={history.loading}
        />
      )}
    </LoadState>
  );
}
