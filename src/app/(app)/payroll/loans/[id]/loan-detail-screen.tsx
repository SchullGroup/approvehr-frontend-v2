"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CreditCard } from "lucide-react";
import {
  AttentionMark,
  Button,
  ButtonLink,
  EmptyState,
  FactStrip,
  LEDGER_TABLE,
  LedgerColumns,
  LedgerSection,
  Money,
  RowActions,
  Skeleton,
  StatusLine,
  StepRail,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  formatMoney,
  useToast,
  type StatusTone,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import {
  naira,
  type ApiLoanDetail,
  type ApiRepayment,
  type LoanRepaymentStatus,
} from "@/lib/api/loans";
import {
  effectiveSchedule,
  type EffectiveRepayment,
} from "@/lib/loans/effective-schedule";
import { borrowedOf } from "@/lib/loans/group";
import { loanRail, loanStatus } from "@/lib/loans/loan-rail";
import { proposedLoan } from "@/lib/loans/proposed";
import {
  monthLabel,
  shortMonthLabel,
  type Schedule,
} from "@/lib/loans/schedule";
import { cn } from "@/lib/cn";
import {
  REPAYMENT_STATUS_LABEL,
  useLoan,
  useLoanActions,
  useLoanStartMonth,
  useLoanToday,
} from "@/lib/store/loans";
import { usePermissions } from "@/lib/permissions";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { usePayPreview } from "@/lib/store/pay-components";
import { PaidSoFar, leadingKobo, loanFacts } from "../loan-facts";
import { loanApprovedTitle } from "../loan-moments-copy";
import {
  CounterOfferModal,
  RescheduleLoanModal,
  CancelLoanModal,
  DeclineLoanModal,
  PayInstalmentModal,
  SpreadLoanModal,
  UndoPaymentModal,
  WaiveInstalmentModal,
} from "../decisions";

/**
 * One loan, on one page: read it, answer it, follow it.
 *
 * ## The schedule is the document
 *
 * Everything else on this page is derived from the instalment rows — how much is
 * left, when it finishes, what comes out next. That is also true on the server:
 * `Loan.outstanding` is a cache recomputed from the schedule on every write, and
 * the schema says the schedule is the authority. So this page shows the schedule
 * in full rather than a summary of it, and a figure that disagrees with the rows
 * beneath it is a bug worth seeing.
 *
 * ## One page for every state
 *
 * The figure at the top is what is being asked for, or what is left. The strip
 * explains it, the months are under that, and what happens next is down the
 * side (`loanRail`). A request shows the months approving it would create, and
 * what they would leave the person. Approving changes the page where it is: the
 * figure, the months and the steps become the loan's, and nothing is laid over
 * them to say so.
 *
 * ## One step, and the rest behind the dots
 *
 * A request is approved or declined. A running loan has a payment recorded
 * against it. Everything rarer is in the menu beside them.
 *
 * ## A short month is moved forward, not explained
 *
 * A month whose salary could not carry the full deduction leaves the instalment
 * `PARTIAL`, and payroll takes the shortfall in the next run alongside that
 * month's own instalment. The table shows it the way it will happen
 * (`effectiveSchedule`): the short month is settled at what was taken, and the
 * shortfall is added to the instalment it will come out with, with a few words
 * under the figure saying where it came from. A paragraph under the row used to
 * say the same at length; with the figure where the money will move there is
 * nothing left for it to say. This is display only. The stored schedule keeps
 * the row `PARTIAL`, because that is what payroll reads and what tells HR a
 * month was short.
 */

const money = (amountKobo: number) =>
  formatMoney(naira(amountKobo), "NGN", { decimals: true });

const ROW_TONE: Record<LoanRepaymentStatus, StatusTone> = {
  SCHEDULED: "quiet",
  PARTIAL: "waiting",
  PAID: "good",
  WAIVED: "quiet",
};

/** Four columns have to fit a phone. */
const MONTHS_TABLE = cn(LEDGER_TABLE, "max-sm:[&_td]:px-2 max-sm:[&_th]:px-2");

const BREADCRUMB = [
  { href: "/payroll", label: "Monthly payroll" },
  { href: "/payroll/loans", label: "Loans" },
];

/**
 * The months a shortfall came from, for the few words under a folded amount:
 * `Oct`, `Oct, Nov`, and the year only when the months do not share the year of
 * the instalment they were moved to. Past three it counts them instead.
 */
function monthsFrom(months: readonly string[], movedTo: string): string {
  if (months.length > 3) return `${String(months.length)} earlier months`;
  const sameYear = months.every((m) => m.slice(0, 4) === movedTo.slice(0, 4));
  return months
    .map((m) =>
      sameYear ? shortMonthLabel(m).slice(0, 3) : shortMonthLabel(m),
    )
    .join(", ");
}

/**
 * What a row says beyond its figures, which is as little as it can.
 *
 * `note` sits under the Amount: what a row took on from earlier months
 * (`incl. ₦21,428.57 from Oct`), or what is left on a part-paid row that
 * nothing moved off. `moved` is what the row left behind says about where its
 * remainder went, kept behind an icon because the row that took it already says
 * where it came from. `statusLabel` replaces "Not yet due" on an instalment that
 * was missed and moved on, which is the one case where that label is wrong.
 */
/**
 * Where the money on an instalment came from, when it was not simply taken by payroll: the month's payroll
 * will take what was recorded by hand, or it really was paid outside payroll. Nothing for an instalment
 * with no money on it.
 */
function paidFrom(row: ApiRepayment): string | null {
  const direct = row.paidOutsideKobo ?? 0;
  if (row.payslipId) {
    /* Payroll took it, which is the usual way, except for what they paid in themselves. */
    return direct > 0 ? `${money(direct)} paid outside payroll` : null;
  }
  if (!row.paidAt || row.status === "SCHEDULED") return null;
  const hand = row.handRecordedFor;
  if (hand && !hand.payrollClosed) {
    return `comes off the ${shortMonthLabel(hand.period)} payslip`;
  }
  return "paid outside payroll";
}

/** Money recorded by hand that no payslip has taken: the only kind that can be taken back. */
const undoable = (row: ApiRepayment): boolean =>
  row.paidAmountKobo > 0 && !row.payslipId;

function rowFacts(entry: EffectiveRepayment) {
  const { row } = entry;
  const note =
    entry.carriedInKobo > 0
      ? `incl. ${money(entry.carriedInKobo)} from ${monthsFrom(entry.carriedFrom, row.dueDate)}`
      : row.status === "PARTIAL" && entry.owingKobo > 0
        ? `${money(entry.owingKobo)} left to pay`
        : null;
  const moved = entry.movedTo
    ? [
        row.status === "PARTIAL"
          ? `${money(entry.movedOnKobo)} short.`
          : "Nothing was taken.",
        `Added to the ${monthLabel(entry.movedTo)} instalment, which is when payroll takes it.`,
      ]
    : null;
  const statusLabel =
    entry.movedTo && row.status === "SCHEDULED"
      ? `Moved to ${shortMonthLabel(entry.movedTo).slice(0, 3)}`
      : REPAYMENT_STATUS_LABEL[row.status];
  return { note, moved, statusLabel };
}

/**
 * The Amount cell: the figure, and under it the few words that explain it.
 *
 * A row whose whole amount was moved onto a later instalment prints a dash, not
 * ₦0.00. Nothing is owed against it, and a zero in an Amount column reads as a
 * free month.
 */
function AmountCell({
  entry,
  note,
}: {
  entry: EffectiveRepayment;
  note: string | null;
}) {
  return (
    <span className="inline-flex flex-col items-end">
      {entry.amountKobo === 0 && entry.movedOnKobo > 0 ? (
        <span className="sr-only">Moved to the next instalment</span>
      ) : (
        <Money amount={naira(entry.amountKobo)} decimals />
      )}
      {note && <span className="text-meta text-muted">{note}</span>}
    </span>
  );
}

/** No layout to measure (a test, a hidden tab) falls back to the length. */
const LONG_REASON = 110;

/**
 * What it is for, on one line, with the rest a press away.
 *
 * The reason is up to 500 characters and usually a few words, so it is clamped
 * to a line and the toggle appears only when that hides something. That is
 * measured where there is layout, because the same sentence fits on a desktop
 * and does not on a phone, and a length alone would either strand the text on a
 * phone or offer a button for nothing on a desktop. The toggle is kept once it
 * has been found, so opening the text does not take the way to close it away.
 */
function ClampedReason({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () =>
      setOverflows(
        el.clientWidth > 0
          ? el.scrollHeight > el.clientHeight + 1 ||
              el.scrollWidth > el.clientWidth + 1
          : text.length > LONG_REASON,
      );
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [text, open]);

  return (
    <div className="flex items-baseline gap-3 text-body-sm">
      <p
        ref={ref}
        className={cn(
          "min-w-0 flex-1 whitespace-pre-line break-words text-body",
          !open && "line-clamp-1",
        )}
      >
        <span className="mr-1 text-muted">Reason</span> {text}
      </p>
      {overflows && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
          className="inline-flex min-h-11 shrink-0 items-center text-meta font-medium text-accent-text underline underline-offset-2 sm:min-h-0"
        >
          {open ? "Less" : "More"}
        </button>
      )}
    </div>
  );
}

/** A bar drawn to the same scale as the one above it. */
function TakeHomeBar({
  label,
  netKobo,
  share,
}: {
  label: string;
  netKobo: number;
  /** Of the whole take-home, 0 to 100. */
  share: number;
}) {
  return (
    <div>
      <p className="mb-1.5 flex items-baseline justify-between gap-4 text-body-sm">
        <span className="text-body">{label}</span>
        <Money amount={naira(netKobo)} decimals quietKobo />
      </p>
      <div
        aria-hidden="true"
        className="h-3 overflow-hidden rounded-full bg-[repeating-linear-gradient(-45deg,var(--color-line-strong)_0_1.5px,transparent_1.5px_6px)]"
      >
        <div
          style={{ "--kept": `${String(share)}%` } as React.CSSProperties}
          className="h-full w-(--kept) bg-accent transition-[width] duration-700 ease-out-soft motion-reduce:transition-none starting:w-full"
        />
      </div>
    </div>
  );
}

/** What they take home now, and what the loan would leave. */
function TakeHome({
  netKobo,
  instalmentKobo,
}: {
  netKobo: number;
  instalmentKobo: number;
}) {
  if (netKobo <= 0) return null;
  const leftKobo = netKobo - instalmentKobo;
  return (
    <LedgerSection title="Monthly take-home">
      {leftKobo >= 0 ? (
        <div className="flex flex-col gap-4">
          <TakeHomeBar label="Now" netKobo={netKobo} share={100} />
          <TakeHomeBar
            label="With this loan"
            netKobo={leftKobo}
            share={(leftKobo / netKobo) * 100}
          />
        </div>
      ) : (
        <p className="text-body-sm text-body">
          This takes more than the whole {money(netKobo)}.
        </p>
      )}
    </LedgerSection>
  );
}

/** The API's own words on an instalment that took less than it was for. */
const MOVED_TO_END = /moved to the end of the loan/;

/**
 * The loans this one took in, and the new money on top.
 *
 * "Combined from 2 loans" was all the page said, and the loans it meant were in no list, so a
 * ₦590,000 loan with ₦30,000 of new money in it could not be explained to the person repaying it.
 */
function InsideThisLoan({ loan }: { loan: ApiLoanDetail }) {
  const inside = loan.foldedLoans ?? [];
  if (inside.length === 0) return null;
  const carriedKobo = loan.carriedForwardKobo ?? 0;
  const newKobo = loan.principalKobo - carriedKobo;
  const known = inside.every((folded) => folded.repaidKobo !== undefined);
  return (
    <LedgerSection title="Loans in this one">
      <TableWrap
        caption="Each loan that was joined, and what was still owed on it"
        className={MONTHS_TABLE}
      >
        <THead>
          <TH>Loan</TH>
          <TH align="right">Borrowed</TH>
          {known && <TH align="right">Repaid</TH>}
        </THead>
        <TBody>
          {inside.map((folded) => (
            <TR key={folded.id}>
              <TDPrimary
                title={
                  <TextLink href={`/payroll/loans/${folded.id}`}>
                    {folded.reason || "Earlier loan"}
                  </TextLink>
                }
                {...(folded.startPeriod
                  ? { subtitle: `From ${shortMonthLabel(folded.startPeriod)}` }
                  : {})}
              />
              <TD align="right">
                <Money amount={naira(borrowedOf(folded))} decimals />
              </TD>
              {known && (
                <TD align="right">
                  <Money
                    amount={naira(
                      (folded.repaidKobo ?? 0) +
                        (folded.earlierRepaidKobo ?? 0),
                    )}
                    decimals
                  />
                </TD>
              )}
            </TR>
          ))}
          {newKobo > 0 && (
            <TR>
              <TDPrimary
                title={loan.reason || "New loan"}
                {...(loan.startPeriod
                  ? { subtitle: `New in ${shortMonthLabel(loan.startPeriod)}` }
                  : {})}
              />
              <TD align="right">
                <Money amount={naira(newKobo)} decimals />
              </TD>
              {known && <TD />}
            </TR>
          )}
        </TBody>
      </TableWrap>
    </LedgerSection>
  );
}

/** A request for more months than this is folded: they are one figure over and over. */
const FOLD_AFTER = 12;

/** The months approving a request would create. */
function ProposedMonths({ priced }: { priced: Schedule }) {
  const [all, setAll] = useState(false);
  const rows = priced.lines.map((line, i) => ({
    ...line,
    leftKobo:
      priced.totalKobo -
      priced.lines.slice(0, i + 1).reduce((sum, l) => sum + l.amountKobo, 0),
  }));
  const folded = !all && rows.length > FOLD_AFTER;
  return (
    <LedgerSection title="Repayment">
      <TableWrap
        caption="What comes off each month, and what is left after it"
        className={MONTHS_TABLE}
      >
        <THead>
          <TH>Month</TH>
          <TH align="right">Comes off pay</TH>
          <TH align="right">Left to pay</TH>
        </THead>
        <TBody>
          {(folded ? rows.slice(0, FOLD_AFTER) : rows).map((row) => (
            <TR key={row.sequence}>
              <TDPrimary
                title={
                  <span className="whitespace-nowrap">
                    {shortMonthLabel(row.dueDate)}
                  </span>
                }
              />
              <TD align="right">
                <Money amount={naira(row.amountKobo)} decimals />
              </TD>
              <TD align="right" className="tabular text-body">
                {money(row.leftKobo)}
              </TD>
            </TR>
          ))}
        </TBody>
      </TableWrap>
      {folded && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => setAll(true)}
        >
          Show all {rows.length} months
        </Button>
      )}
    </LedgerSection>
  );
}

export function LoanDetailScreen({ id }: { id: string }) {
  const { loan: fetched, loading, error, live } = useLoan(id);
  const { can } = usePermissions();
  const { employeeId } = useSession();
  const { approve } = useLoanActions();
  const toast = useToast();
  const first = useLoanStartMonth();
  const timeZone = useOrgTimezone();
  const today = useLoanToday();

  const [approving, setApproving] = useState(false);
  /* Why the approval was refused, said under the button that was pressed. */
  const [refused, setRefused] = useState<string | null>(null);
  const [approvedHere, setApprovedHere] = useState<ApiLoanDetail | null>(null);
  const [countering, setCountering] = useState<ApiLoanDetail | null>(null);
  const [declining, setDeclining] = useState<ApiLoanDetail | null>(null);
  const [cancelling, setCancelling] = useState<ApiLoanDetail | null>(null);
  const [rescheduling, setRescheduling] = useState<ApiLoanDetail | null>(null);
  const [spreading, setSpreading] = useState<ApiLoanDetail | null>(null);
  const [paying, setPaying] = useState<ApiRepayment | null>(null);
  const [waiving, setWaiving] = useState<ApiRepayment | null>(null);
  const [undoing, setUndoing] = useState<ApiRepayment | null>(null);

  /* The answer to the approval stands in until the page has asked again, so
     there is no moment with an Approve button on an approved loan. */
  const loan =
    fetched?.status === "PENDING" && approvedHere ? approvedHere : fetched;

  const canDecide = can("APPROVE_LOANS");
  const canRecord = can("EDIT_RECORDS");
  /* What a request would leave them to live on, for the person deciding. */
  const deciding =
    loan?.status === "PENDING" && canDecide && loan.employeeId !== employeeId;
  const pay = usePayPreview(deciding ? loan.employeeId : null);

  if (loading) {
    return (
      <LedgerPage>
        <PageHeader title="Loan" breadcrumb={BREADCRUMB} />
        <PageBody>
          <div className="flex flex-col gap-5">
            <Skeleton className="h-24 w-full max-w-md" />
            <Skeleton className="h-72 w-full" />
            <span className="sr-only">Loading the loan</span>
          </div>
        </PageBody>
      </LedgerPage>
    );
  }

  if (!loan) {
    return (
      <LedgerPage>
        <PageHeader title="Loan" breadcrumb={BREADCRUMB} />
        <PageBody>
          <EmptyState
            plain
            icon={<CreditCard aria-hidden="true" />}
            title="That loan is not here"
            {...(error ? { description: error.message } : {})}
            action={
              <ButtonLink href="/payroll/loans">Back to loans</ButtonLink>
            }
          />
        </PageBody>
      </LedgerPage>
    );
  }

  const own = loan.employeeId === employeeId;
  const pending = loan.status === "PENDING";

  /* A pending loan has no schedule — it is generated at approval. Pricing it
     here shows the approver the schedule they are about to create, which is the
     thing they are actually agreeing to. */
  /* What approving will fold in from their other live loans. The API prices the new loan the same
     way (`approve()`: borrowed less already repaid, plus what is still owed), so the schedule shown
     here is the one that will be created. */
  const proposed = pending ? proposedLoan(loan, first) : null;

  /* The page turns into the approved loan where it is, so all that is left to
     say is that it happened. */
  function approvedNow(
    approved: ApiLoanDetail,
    askedFor?: { principalKobo: number; termMonths: number },
  ) {
    setApprovedHere(approved);
    toast.push({
      tone: "success",
      title: loanApprovedTitle({
        loan: approved,
        ...(askedFor ? { askedFor } : {}),
      }),
    });
  }

  async function decide() {
    if (!loan) return;
    setApproving(true);
    setRefused(null);
    try {
      approvedNow(await approve(loan.id));
    } catch (failure) {
      setRefused(
        failure instanceof ApiError
          ? failure.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setApproving(false);
    }
  }

  const instalments = effectiveSchedule(loan.schedule, today);
  const isOpen = (row: ApiRepayment) =>
    row.status === "SCHEDULED" || row.status === "PARTIAL";
  const toTake = instalments.filter(
    (entry) => isOpen(entry.row) && entry.amountKobo > 0,
  );
  /* Not a month whose payroll is approved: it is over, whatever is still on it. */
  const nextUp = (
    toTake.find((entry) => entry.row.dueDate >= (loan.nextDueMonth ?? "")) ??
    toTake[0]
  )?.row;
  /* The oldest month still owing is what a payment clears first. */
  const oldest = loan.schedule.find(isOpen);
  const untouched = loan.schedule.every(
    (row) =>
      row.status === "SCHEDULED" &&
      row.paidAmountKobo === 0 &&
      row.payslipId === null,
  );
  const active = loan.status === "ACTIVE";
  const managing = (active || loan.status === "APPROVED") && canDecide && !own;
  /* Most months are paid in full or not at all, and then "Paid" only repeats
     the amount beside it. */
  const showPaid = loan.schedule.some(
    (row) => row.paidAmountKobo > 0 && row.paidAmountKobo !== row.amountKobo,
  );
  const showMenu = active && (canRecord || canDecide);

  const netKobo = pay.data?.payslip.netKobo ?? null;
  const progress = loan.schedule.length > 0 ? loan.progress : undefined;
  const status = loanStatus(loan, deciding);
  const rail = loanRail({
    loan,
    priced: proposed,
    nextUp,
    own,
    deciding,
    timeZone,
  });
  const why =
    loan.status === "DECLINED"
      ? loan.declinedReason
      : loan.status === "CANCELLED"
        ? loan.cancelledReason
        : null;
  const noun = pending ? "loan request" : "loan";

  return (
    <LedgerPage>
      <PageHeader
        breadcrumb={BREADCRUMB}
        title={own ? `Your ${noun}` : `${loan.employeeName}'s ${noun}`}
        figure={
          <Money
            amount={naira(leadingKobo(loan, progress))}
            decimals
            quietKobo
            size="figure"
          />
        }
        subline={
          <>
            <StatusLine tone={status.tone} strong>
              {status.label}
            </StatusLine>
            {!own && (
              <>
                <span>{loan.jobTitle}</span>
                <span>{loan.employeeNo}</span>
              </>
            )}
          </>
        }
        action={
          deciding ? (
            <>
              <Button variant="outline" onClick={() => setDeclining(loan)}>
                Decline
              </Button>
              <Button
                variant="accent"
                loading={approving}
                onClick={() => void decide()}
              >
                Approve loan
              </Button>
              <RowActions
                label="More actions for this loan"
                items={[
                  {
                    label: "Change the terms",
                    onSelect: () => setCountering(loan),
                  },
                ]}
              />
            </>
          ) : pending && own ? (
            <Button variant="outline" onClick={() => setDeclining(loan)}>
              Withdraw
            </Button>
          ) : (active && canRecord && oldest) || managing ? (
            <>
              {active && canRecord && oldest && (
                <Button variant="outline" onClick={() => setPaying(oldest)}>
                  Record a payment
                </Button>
              )}
              {active && canDecide && (
                <RowActions
                  label="More actions for this loan"
                  items={[
                    {
                      label: "Spread over months",
                      onSelect: () => setSpreading(loan),
                      available: managing && live && loan.outstandingKobo > 0,
                    },
                    {
                      label: "Change first deduction",
                      onSelect: () => setRescheduling(loan),
                      available: untouched,
                    },
                    "separator",
                    {
                      label: "Cancel loan",
                      onSelect: () => setCancelling(loan),
                      available: managing,
                    },
                  ]}
                />
              )}
            </>
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-8">
        {refused && (
          <p
            role="alert"
            className="-my-4 text-body-sm font-medium text-ink sm:text-right"
          >
            {refused}
          </p>
        )}

        <FactStrip
          facts={loanFacts({
            loan,
            priced: proposed,
            own,
            ...(progress ? { progress } : {}),
          })}
        />

        <LedgerColumns
          rail={<StepRail title={rail.title} steps={rail.steps} />}
        >
          {/* A section's heading sits in a taller row than the steps' does. */}
          <div className="flex flex-col gap-8 [&>section:first-child]:-mt-1.5">
            {(why || loan.status === "CONSOLIDATED" || loan.reason) && (
              <div className="flex flex-col gap-2">
                {why && <p className="text-body-sm text-ink">{why}</p>}
                {loan.status === "CONSOLIDATED" && (
                  <p className="text-body-sm text-body">
                    What was left moved to{" "}
                    {loan.consolidatedIntoId ? (
                      <TextLink
                        href={`/payroll/loans/${loan.consolidatedIntoId}`}
                      >
                        {own ? "your current loan" : "their current loan"}
                      </TextLink>
                    ) : (
                      "another loan"
                    )}
                    .
                  </p>
                )}
                {loan.reason && <ClampedReason text={loan.reason} />}
              </div>
            )}

            {deciding && proposed && netKobo !== null && (
              <TakeHome
                netKobo={netKobo}
                instalmentKobo={proposed.instalmentKobo}
              />
            )}

            <PaidSoFar loan={loan} {...(progress ? { progress } : {})} />

            {proposed && <ProposedMonths priced={proposed} />}

            {loan.schedule.length > 0 && (
              <LedgerSection title="Repayment">
                <TableWrap
                  caption="Every month of the loan, and what has been paid"
                  className={MONTHS_TABLE}
                >
                  <THead>
                    <TH>Month</TH>
                    <TH align="right">Amount</TH>
                    {showPaid && <TH align="right">Paid</TH>}
                    <TH>Status</TH>
                    {showMenu && (
                      <TH>
                        <span className="sr-only">Actions</span>
                      </TH>
                    )}
                  </THead>
                  <TBody>
                    {instalments.map((entry) => {
                      const { row } = entry;
                      const facts = rowFacts(entry);
                      const from = paidFrom(row);
                      const label =
                        row.status !== "SCHEDULED" || entry.movedTo
                          ? facts.statusLabel
                          : row.id === nextUp?.id
                            ? "Next"
                            : null;
                      return (
                        <TR key={row.id}>
                          <TDPrimary
                            title={
                              <span className="whitespace-nowrap">
                                {shortMonthLabel(row.dueDate)}
                              </span>
                            }
                            {...(from ? { subtitle: from } : {})}
                          />
                          <TD align="right">
                            <AmountCell entry={entry} note={facts.note} />
                          </TD>
                          {showPaid && (
                            <TD align="right">
                              {row.paidAmountKobo > 0 && (
                                <Money
                                  amount={naira(row.paidAmountKobo)}
                                  decimals
                                />
                              )}
                            </TD>
                          )}
                          <TD>
                            {label && (
                              <StatusLine
                                tone={
                                  label === "Next"
                                    ? "moving"
                                    : ROW_TONE[row.status]
                                }
                              >
                                {label}
                              </StatusLine>
                            )}
                            {facts.moved && (
                              <AttentionMark
                                text={facts.moved}
                                className="ml-1.5"
                              />
                            )}
                            {row.note && MOVED_TO_END.test(row.note) && (
                              <AttentionMark
                                text={
                                  row.note
                                    .split("\n")
                                    .find((line) => MOVED_TO_END.test(line)) ??
                                  row.note
                                }
                                className="ml-1.5"
                              />
                            )}
                            {row.status === "WAIVED" && row.note && (
                              <span className="mt-0.5 block text-meta text-muted">
                                {row.note}
                              </span>
                            )}
                          </TD>
                          {showMenu && (
                            <TD align="right">
                              {(isOpen(row) || undoable(row)) && (
                                <RowActions
                                  label={`More actions for ${monthLabel(row.dueDate)}`}
                                  items={[
                                    {
                                      label: "Record a payment",
                                      onSelect: () => setPaying(row),
                                      available: isOpen(row) && canRecord,
                                    },
                                    {
                                      label: "Undo the payment",
                                      onSelect: () => setUndoing(row),
                                      available: undoable(row) && canDecide,
                                    },
                                    {
                                      label: "Write off",
                                      onSelect: () => setWaiving(row),
                                      available: isOpen(row) && canDecide,
                                    },
                                  ]}
                                />
                              )}
                            </TD>
                          )}
                        </TR>
                      );
                    })}
                  </TBody>
                </TableWrap>
              </LedgerSection>
            )}

            <InsideThisLoan loan={loan} />
          </div>
        </LedgerColumns>
      </PageBody>

      {countering && (
        <CounterOfferModal
          loan={countering}
          onClose={() => setCountering(null)}
          onDone={(approved) =>
            approvedNow(approved, {
              principalKobo: countering.principalKobo,
              termMonths: countering.termMonths,
            })
          }
        />
      )}
      {rescheduling && (
        <RescheduleLoanModal
          loan={rescheduling}
          onClose={() => setRescheduling(null)}
        />
      )}
      {spreading && (
        <SpreadLoanModal loan={spreading} onClose={() => setSpreading(null)} />
      )}
      {declining && (
        <DeclineLoanModal
          loan={declining}
          own={own}
          onClose={() => setDeclining(null)}
        />
      )}
      {cancelling && (
        <CancelLoanModal
          loan={cancelling}
          onClose={() => setCancelling(null)}
        />
      )}
      {paying && (
        <PayInstalmentModal
          key={paying.id}
          loan={loan}
          repayment={paying}
          onClose={() => setPaying(null)}
        />
      )}
      {undoing && (
        <UndoPaymentModal
          key={undoing.id}
          loan={loan}
          repayment={undoing}
          onClose={() => setUndoing(null)}
        />
      )}
      {waiving && (
        <WaiveInstalmentModal
          key={waiving.id}
          loan={loan}
          repayment={waiving}
          onClose={() => setWaiving(null)}
        />
      )}
    </LedgerPage>
  );
}
