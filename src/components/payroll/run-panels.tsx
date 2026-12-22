"use client";

import { formatDay } from "@/lib/time";
import { sourceNote } from "@/lib/demo";
import { AlertTriangle, Scale, ShieldAlert, UserMinus } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Disclosure,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  type BadgeTone,
} from "@/components/ui";
import {
  STATUS_LABEL,
  fixFor,
  formatKobo,
  type Discrepancy,
  type PayrollRunStatus,
  type RunException,
  type RunExclusion,
} from "@/lib/api/payroll";

/**
 * The panels three payroll screens share.
 *
 * They are here rather than copied because the two most important of them —
 * the exception list and the reconciliation gate — carry the product's whole
 * argument, and an argument made three slightly different ways is made badly.
 */

/* ------------------------------------------------------------ where from */

/** Which source the figures came from, stated rather than implied. */
export function SourceBadge({
  connected,
  loading = false,
  error,
}: {
  connected: boolean;
  loading?: boolean;
  error?: { message: string } | null;
}) {
  const label = sourceNote(connected);
  /* Nothing to say takes no room: an empty row left a gap above the page. */
  if (!label && !loading && !error) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {label && (
        <Badge tone="warning" size="sm" dot>
          {label}
        </Badge>
      )}
      {loading && <span className="text-meta text-muted">Loading…</span>}
      {error && (
        <span className="text-meta text-danger-text">{error.message}</span>
      )}
    </div>
  );
}

const STATUS_TONE: Record<PayrollRunStatus, BadgeTone> = {
  DRAFT: "neutral",
  IN_REVIEW: "warning",
  APPROVED: "success",
  PAID: "info",
  CANCELLED: "neutral",
};

export function RunStatusBadge({ status }: { status: PayrollRunStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]} size="sm" dot>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

/** Warnings of one kind, in the order they arrived. */
export type ExceptionGroup = { code: string; rows: RunException[] };

export function groupByCode(exceptions: RunException[]): ExceptionGroup[] {
  const order: string[] = [];
  const byCode = new Map<string, RunException[]>();
  for (const exception of exceptions) {
    if (!byCode.has(exception.code)) {
      byCode.set(exception.code, []);
      order.push(exception.code);
    }
    byCode.get(exception.code)!.push(exception);
  }
  return order.map((code) => ({ code, rows: byCode.get(code)! }));
}

/**
 * What a group of one kind is called, said once instead of per person.
 *
 * The API's `message` is written for exactly one employee and names them, which
 * is right on a row and wrong on a heading. These are the same facts in the
 * plural — and deliberately plain: "22 people are not on this payroll" is a
 * statement, where twenty-two amber boxes is an alarm about something nobody
 * needs alarming about.
 */
const GROUP_TITLE: Record<string, (n: number) => string> = {
  missing_bank_account: (n) =>
    n === 1
      ? "1 person has no usable bank account"
      : `${String(n)} people have no usable bank account`,
  missing_pay: (n) =>
    n === 1 ? "1 person has no pay set" : `${String(n)} people have no pay set`,
  excluded_from_payroll: (n) =>
    n === 1
      ? "1 person is not on this payroll"
      : `${String(n)} people are not on this payroll`,
  missing_pension_pin: (n) =>
    n === 1
      ? "1 person has no pension PIN"
      : `${String(n)} people have no pension PIN`,
  missing_tax_state: (n) =>
    n === 1
      ? "1 person has no PAYE state"
      : `${String(n)} people have no PAYE state`,
  rent_relief_unclaimed: (n) =>
    n === 1
      ? "1 person has not declared rent"
      : `${String(n)} people have not declared rent`,
  overtime_awaiting_approval: (n) =>
    n === 1
      ? "1 overtime entry is unapproved"
      : `${String(n)} overtime entries are unapproved`,
  overtime_entered_by_hand: (n) =>
    n === 1
      ? "1 person's overtime was entered by hand"
      : `${String(n)} people's overtime was entered by hand`,
  no_attendance_all_period: (n) =>
    n === 1
      ? "1 person has no attendance at all"
      : `${String(n)} people have no attendance at all`,
};

export function groupTitle(group: ExceptionGroup): string {
  const named = GROUP_TITLE[group.code];
  if (named) return named(group.rows.length);
  /* An unknown code still groups and still counts — it just borrows the first
     row's own sentence for its heading rather than inventing one. A `default`
     that said "7 things" would hide which seven. */
  return group.rows.length === 1
    ? group.rows[0]!.message
    : `${String(group.rows.length)} × ${group.code}`;
}

export function ExceptionRow({
  exception,
  action,
  hideFix = false,
  plain = false,
}: {
  exception: RunException;
  action?: React.ReactNode;
  hideFix?: boolean;
  /**
   * Inside a group, where the heading has already said what these are.
   *
   * No tint and no icon: twenty-two amber boxes behind one reveal is the same
   * alarm the reveal was added to stop. A blocker is never plain — those keep
   * their colour wherever they render, because they are the one thing on this
   * screen that stops a payroll.
   */
  plain?: boolean;
}) {
  const blocking = exception.severity === "BLOCKER";
  const fix = hideFix ? null : fixFor(exception.code, exception.employeeId);
  const quiet = plain && !blocking;

  return (
    <div className="flex flex-wrap items-start gap-3 rounded-md border border-line bg-surface p-3">
      {!quiet && (
        <span
          aria-hidden="true"
          className={cn("mt-0.5 shrink-0 [&>svg]:size-4", "text-warning-text")}
        >
          {blocking ? <ShieldAlert /> : <AlertTriangle />}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-body-sm leading-relaxed text-ink">
          {exception.message}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {fix && (
          <ButtonLink href={fix.href} size="sm" variant="secondary">
            {fix.label}
          </ButtonLink>
        )}
        {action}
      </div>
    </div>
  );
}

/* --------------------------------------------------------- who was left off */

/**
 * Everybody deliberately left off this payroll.
 *
 * This sits under the payslip table rather than inside it, and that is the
 * point: the table is nine rows and its badge says nine payslips, which is true
 * and, on its own, a wrong answer to the question somebody is actually asking —
 * *is everybody here?* A person left off has no payslip to put in a table, so
 * the honest form is a second list that names them.
 *
 * Four facts per row, because they are the four the record exists to keep: who,
 * why, who decided, when. A year from now this is the whole answer to "why was
 * Grace not paid in August?", which is why an exclusion is a stored decision and
 * not a filter somebody applied once.
 */
export function ExcludedList({
  exclusions,
  onPutBack,
  busyFor,
}: {
  exclusions: RunExclusion[];
  /** Omitted on a read-only surface, or once the run is approved. */
  onPutBack?: (exclusion: RunExclusion) => void;
  busyFor?: string | null;
}) {
  if (exclusions.length === 0) return null;

  /**
   * Always closed, however many there are.
   *
   * This was a card with every excluded person expanded, which on a company of
   * thirty was a page of near-identical rows below the payslip table. They are
   * decisions somebody already made and recorded — the opposite of something
   * needing attention — so the closed line states the fact and the names are
   * one click away.
   *
   * The count stays on the closed line, because *how many* is the part that
   * belongs beside the payslip table's own "8 of 30". `PARITY.md` Rule 5: a
   * reveal is for what is settled, and the warning that must never go behind
   * one is something costing money right now. Nothing here is.
   *
   * The badge is neutral rather than amber for the same reason. Twenty-two
   * people left off on purpose is not a fault.
   */
  return (
    <Card>
      <Disclosure
        title="Not on this payroll"
        /**
         * Level 3, to match the exception groups it sits among.
         *
         * It was level 2, which `Disclosure` renders at `text-body-lg` — 17px
         * against the 15px of every grouped exception directly above it, and
         * the 14px of its own description directly below. Three sizes in one
         * stack, and the largest belonging to the least urgent thing on it.
         *
         * The component's rule is right and this call site was breaking it: a
         * level-2 disclosure **heads a page section**. This one does not. It is
         * a peer of "22 people are not on this payroll" and "8 people have no
         * pension PIN", which are level 3, and it reads as one of them because
         * that is what it is.
         */
        level={3}
        meta={
          <span className="text-meta font-semibold text-muted">
            {exclusions.length} {exclusions.length === 1 ? "person" : "people"}
          </span>
        }
      >
        <div className="flex flex-col gap-2.5">
          {exclusions.map((exclusion) => (
            <div
              key={exclusion.id}
              className="flex flex-wrap items-start gap-3 rounded-md border border-line p-3"
            >
              <span
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-muted [&>svg]:size-4"
              >
                <UserMinus />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-medium text-ink">
                  {exclusion.name}
                </p>
                <p className="mt-0.5 text-body-sm leading-relaxed text-body">
                  {exclusion.reason}
                </p>
                <p className="mt-1 text-meta leading-relaxed text-muted">
                  {exclusion.decidedBy
                    ? `Decided by ${exclusion.decidedBy}`
                    : "Decided by somebody with no employee record"}{" "}
                  on {formatDay(exclusion.excludedAt)}
                </p>
              </div>
              {onPutBack && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onPutBack(exclusion)}
                  loading={busyFor === exclusion.employeeId}
                  disabled={busyFor !== null && busyFor !== undefined}
                >
                  Put back on this payroll
                </Button>
              )}
            </div>
          ))}
        </div>
      </Disclosure>
    </Card>
  );
}

/* ------------------------------------------------------- the gate itself */

/**
 * The reconciliation gate.
 *
 * A run whose figures do not add up must never be presentable as fine. An audit
 * of the live incumbent on 20 August 2026 found one of its own runs paying out
 * ₦1.47m more than it cost — rendered on screen without complaint — and the
 * failure was not the arithmetic but that nothing between the arithmetic and
 * the screen ever asked whether the answer added up.
 *
 * So this shows the figures that were compared, both of them, rather than
 * saying something went wrong. The two numbers side by side are what makes the
 * problem findable.
 */
export function DiscrepancyPanel({
  discrepancies,
}: {
  discrepancies: Discrepancy[];
}) {
  if (discrepancies.length === 0) return null;

  return (
    <Card>
      <CardHeader
        title="This run does not add up"
        description="Nothing here can be approved or paid until these agree."
        action={
          <Badge tone="danger" dot>
            Refused
          </Badge>
        }
      />
      <CardBody className="flex flex-col gap-3">
        {discrepancies.map((d, i) => (
          <div
            key={`${d.code}-${d.employeeId ?? "run"}-${i}`}
            className="rounded-md border border-line p-3"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-warning-text [&>svg]:size-4"
              >
                <Scale />
              </span>
              <p className="min-w-0 flex-1 text-body-sm leading-relaxed text-ink">
                {d.message}
              </p>
            </div>
            <dl className="mt-2.5 grid gap-x-6 gap-y-1 pl-7 sm:grid-cols-2">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-meta text-body">Should be</dt>
                <dd className="tabular text-body-sm font-medium text-ink">
                  {formatKobo(d.expectedKobo)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-meta text-body">Came out as</dt>
                <dd className="tabular text-body-sm font-medium text-warning-text">
                  {formatKobo(d.actualKobo)}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}
