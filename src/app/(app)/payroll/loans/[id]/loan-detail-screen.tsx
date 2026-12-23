"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CreditCard } from "lucide-react";
import {
  Badge,
  Button,
  ButtonLink,
  AttentionMark,
  EmptyState,
  Money,
  Spinner,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  formatMoney,
  RowActions,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import {
  naira,
  type ApiLoanDetail,
  type ApiRepayment,
  type LoanRepaymentStatus,
  type LoanStatus,
} from "@/lib/api/loans";
import {
  effectiveSchedule,
  type EffectiveRepayment,
} from "@/lib/loans/effective-schedule";
import { proposedLoan } from "@/lib/loans/proposed";
import { monthLabel, shortMonthLabel } from "@/lib/loans/schedule";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/time";
import {
  LOAN_STATUS_LABEL,
  REPAYMENT_STATUS_LABEL,
  useLoan,
  useLoanActions,
  useLoanStartMonth,
  useLoanToday,
} from "@/lib/store/loans";
import { usePermissions } from "@/lib/permissions";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { usePayPreview } from "@/lib/store/pay-components";
import { ApprovedLoanCard } from "../approved-loan-card";
import { LoanHero } from "../loan-hero";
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
 * One loan, and its schedule.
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
 * ## One card, then the months
 *
 * The card (`LoanHero`) is the loan in its own state: what is left, what comes
 * off a month and when it ends, or what is being asked for and what that would
 * leave the person. The months are under it, and are only drawn once they
 * exist: a request's would be the same figure over and over.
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

const STATUS_TONE: Record<
  LoanStatus,
  "warning" | "accent" | "info" | "success" | "neutral"
> = {
  PENDING: "warning",
  APPROVED: "info",
  ACTIVE: "accent",
  SETTLED: "success",
  DECLINED: "neutral",
  CONSOLIDATED: "neutral",
  CANCELLED: "neutral",
};

const ROW_TONE: Record<
  LoanRepaymentStatus,
  "neutral" | "warning" | "success" | "info"
> = {
  SCHEDULED: "neutral",
  PARTIAL: "warning",
  PAID: "success",
  WAIVED: "info",
};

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
  if (row.payslipId) return null; // payroll took it, which is the usual way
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
 * "For: <reason>", on one line, with the rest a press away.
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
        <span className="font-medium text-muted">For:</span> {text}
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

export function LoanDetailScreen({ id }: { id: string }) {
  const { loan: fetched, loading, error, live } = useLoan(id);
  const { can } = usePermissions();
  const { employeeId } = useSession();
  const { approve } = useLoanActions();
  const first = useLoanStartMonth();
  const timeZone = useOrgTimezone();
  const today = useLoanToday();

  const [approving, setApproving] = useState(false);
  /* Why the approval was refused, said under the button that was pressed. */
  const [refused, setRefused] = useState<string | null>(null);
  /* The approval just made on this page, kept at the top of it until the next
     decision or until it is closed. `askedFor` is set when the approver changed
     the terms, so the card can say what was applied for. */
  const [approvedHere, setApprovedHere] = useState<{
    loan: ApiLoanDetail;
    askedFor?: { principalKobo: number; termMonths: number };
    n: number;
  } | null>(null);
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
    fetched?.status === "PENDING" && approvedHere ? approvedHere.loan : fetched;

  const canDecide = can("APPROVE_LOANS");
  const canRecord = can("EDIT_RECORDS");
  /* What a request would leave them to live on, for the person deciding. */
  const deciding =
    loan?.status === "PENDING" && canDecide && loan.employeeId !== employeeId;
  const pay = usePayPreview(deciding ? loan.employeeId : null);

  if (loading) {
    return (
      <PageBody className="flex items-center justify-center py-24">
        <Spinner />
        <span className="sr-only">Loading the loan</span>
      </PageBody>
    );
  }

  if (!loan) {
    return (
      <>
        <PageHeader
          title="Loan"
          breadcrumb={[
            { href: "/payroll", label: "Monthly payroll" },
            { href: "/payroll/loans", label: "Loans" },
          ]}
        />
        <PageBody>
          <EmptyState
            plain
            icon={<CreditCard aria-hidden="true" />}
            title="That loan is not here"
            description={
              error
                ? error.message
                : "It may have been created in another browser, or the link is wrong."
            }
            action={
              <ButtonLink href="/payroll/loans">Back to loans</ButtonLink>
            }
          />
        </PageBody>
      </>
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
  const carriedKobo = pending ? (loan.combinesWith?.owedKobo ?? 0) : 0;
  const proposed = pending ? proposedLoan(loan, first) : null;

  async function decide() {
    if (!loan) return;
    setApproving(true);
    setRefused(null);
    try {
      const approved = await approve(loan.id);
      /* No toast: the card at the top of the page says what was approved. */
      setApprovedHere((current) => ({
        loan: approved,
        n: (current?.n ?? 0) + 1,
      }));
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
  const nextUp = instalments.find(
    (entry) => isOpen(entry.row) && entry.amountKobo > 0,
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
  const leaves =
    proposed && netKobo !== null && netKobo > proposed.instalmentKobo
      ? `Take-home ${money(netKobo)} becomes ${money(netKobo - proposed.instalmentKobo)}`
      : null;

  const decidedOn = loan.decidedAt
    ? ` on ${formatDate(loan.decidedAt, timeZone)}`
    : "";

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/payroll", label: "Monthly payroll" },
          { href: "/payroll/loans", label: "Loans" },
        ]}
        title={own ? "Your loan" : loan.employeeName}
        {...(own ? {} : { subline: `${loan.employeeNo} · ${loan.jobTitle}` })}
        meta={
          <Badge tone={STATUS_TONE[loan.status]} size="sm" dot>
            {LOAN_STATUS_LABEL[loan.status]}
          </Badge>
        }
        action={
          deciding ? (
            <>
              <Button
                variant="accent"
                size="sm"
                loading={approving}
                onClick={() => void decide()}
              >
                Approve
              </Button>
              <Button size="sm" onClick={() => setDeclining(loan)}>
                Decline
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
            <Button size="sm" onClick={() => setDeclining(loan)}>
              Withdraw
            </Button>
          ) : (active && canRecord && oldest) || managing ? (
            <>
              {active && canRecord && oldest && (
                <Button size="sm" onClick={() => setPaying(oldest)}>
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
                      tone: "danger",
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

      <PageBody className="flex flex-col gap-6">
        {approvedHere && (
          <ApprovedLoanCard
            key={approvedHere.n}
            loan={approvedHere.loan}
            {...(approvedHere.askedFor
              ? { askedFor: approvedHere.askedFor }
              : {})}
            linkToLoan={false}
            onDismiss={() => setApprovedHere(null)}
          />
        )}

        {refused && (
          <p role="alert" className="text-body-sm font-medium text-danger">
            {refused}
          </p>
        )}

        <LoanHero
          loan={loan}
          {...(loan.schedule.length > 0 ? { progress: loan.progress } : {})}
          proposed={
            proposed
              ? {
                  monthlyKobo: proposed.instalmentKobo,
                  from: proposed.lines[0]?.dueDate ?? first,
                  to:
                    proposed.lines[proposed.lines.length - 1]?.dueDate ?? first,
                }
              : undefined
          }
          extra={[
            carriedKobo > 0
              ? `Includes ${money(carriedKobo)} ${own ? "you" : "they"} still owe`
              : null,
            leaves,
            loan.status === "SETTLED" && loan.completedAt
              ? `Cleared ${formatDate(loan.completedAt, timeZone)}`
              : null,
          ]}
        >
          {loan.status === "DECLINED" && (
            <p className="text-body-sm text-body">
              {loan.declinedReason ?? "No reason was given."}
              {loan.decidedByName && (
                <span className="text-muted">
                  {" "}
                  {loan.decidedByName}
                  {decidedOn}
                </span>
              )}
            </p>
          )}
          {loan.status === "CANCELLED" && (
            <p className="text-body-sm text-body">
              {loan.cancelledReason ?? "No reason was given."}
              {loan.cancelledAt && (
                <span className="text-muted">
                  {" "}
                  Cancelled {formatDate(loan.cancelledAt, timeZone)}
                </span>
              )}
            </p>
          )}
          {loan.status === "CONSOLIDATED" && (
            <p className="text-body-sm text-body">
              What was left moved to{" "}
              {loan.consolidatedIntoId ? (
                <TextLink href={`/payroll/loans/${loan.consolidatedIntoId}`}>
                  {own ? "your current loan" : "their current loan"}
                </TextLink>
              ) : (
                "another loan"
              )}
              {loan.consolidatedAt
                ? ` on ${formatDate(loan.consolidatedAt, timeZone)}`
                : ""}
              .
            </p>
          )}
          {loan.reason && <ClampedReason text={loan.reason} />}
        </LoanHero>

        {/* ------------------------------------------------------- schedule */}

        {loan.schedule.length > 0 && (
          <div className="flex flex-col gap-3">
            <TableWrap caption="Every month of the loan, and what has been paid">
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
                          <Badge tone={ROW_TONE[row.status]} size="sm" dot>
                            {label}
                          </Badge>
                        )}
                        {facts.moved && (
                          <AttentionMark
                            text={facts.moved}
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
                                  tone: "danger",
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
            {loan.decidedByName && loan.status !== "DECLINED" && (
              <p className="text-meta text-muted">
                Approved by {loan.decidedByName}
                {decidedOn}
              </p>
            )}
          </div>
        )}
      </PageBody>

      {countering && (
        <CounterOfferModal
          loan={countering}
          onClose={() => setCountering(null)}
          onDone={(approved) =>
            setApprovedHere((current) => ({
              loan: approved,
              askedFor: {
                principalKobo: countering.principalKobo,
                termMonths: countering.termMonths,
              },
              n: (current?.n ?? 0) + 1,
            }))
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
    </>
  );
}
