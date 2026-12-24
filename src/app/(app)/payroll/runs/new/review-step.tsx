"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Pencil, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  AttentionMark,
  Button,
  EmptyState,
  IconButton,
  Input,
  LEDGER_TABLE,
  Select,
  SortableTH,
  TBody,
  TD,
  TDPrimary,
  TH,
  TR,
  TableWrap,
  Tabs,
  TextLink,
  rowClick,
} from "@/components/ui";
import { changeRows, PayChangesTable } from "@/components/payroll/run-changes";
import type { RunChanges } from "@/lib/payroll/run-stage";
import {
  formatKobo,
  overtimeOn,
  wasDeducted,
  type LineSummaryByEmployee,
  type Payslip,
  type PayrollRunDetail,
  type RunException,
} from "@/lib/api/payroll";
import { useOvertimePolicy } from "@/lib/store/overtime";
import { usePayrollActions } from "@/lib/store/payroll";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { AdjustDrawer } from "./adjust-drawer";
import { ScheduledNote } from "./scheduled-note";
import type { ScheduledAllowancesState } from "@/lib/store/scheduled-allowances";
import { TOUCH } from "./drawer-parts";
import {
  adjustmentsOf,
  bonusOn,
  deductionLabels,
  deductionTotal,
  loanTotal,
  visiblePayslips,
  warningsByPerson,
  type ReviewView,
  type SortColumn,
} from "./review-model";

/**
 * Every payslip in the run, and the way to change one.
 *
 * ## What this replaced
 *
 * Seven columns, and four small underlined controls on every row. The one figure
 * a reader came to check, net pay, was the lightest thing in the row; the figures
 * you could change looked exactly like the ones you could not; and on a phone ten
 * payslips were a 4,666px stack with no way to find the two that mattered.
 *
 * ## What it is now
 *
 * - **Two tabs**: everybody, and who is paid differently from last month, which
 *   is the question an approver opens this page to answer.
 * - **A sortable table**, five figures wide, with net pay the heaviest. Overtime
 *   and a bonus are inside gross, so they are a second line under it, and only
 *   for the people who have one.
 * - **One place to change a person**, the adjust drawer, from the row or its
 *   button. Everything that can be changed is changed there, in one way.
 * - **On a phone, a card per person** with the same toolbar above it, and a
 *   button that is 44px tall.
 *
 * ## State that survives a save
 *
 * Saving rebuilds the whole run server-side. The filter, search and sort live in
 * the wizard (`view`), not here, and the wizard keeps the previous run on screen,
 * dimmed, while the new one loads. Somebody working down a payroll does not lose
 * their place every time they save a figure.
 */

/** How many people are drawn at once. A payroll of three hundred is not three hundred rows. */
const PAGE = 50;

export function ReviewStep({
  run,
  periodLabel,
  employees,
  editable,
  readOnlyReason,
  refreshing,
  view,
  onViewChange,
  onSaved,
  onAdjusted,
  scheduled,
  onChoosePaid,
  onAddMany,
  since,
  adjustingId,
  onAdjust,
}: {
  run: PayrollRunDetail;
  /** Whose panel is open. Held by the page, which can open one from elsewhere. */
  adjustingId: string | null;
  onAdjust: (employeeId: string | null) => void;
  /** What is different from the month before, when there was one. */
  since?: { period: string; changes: RunChanges } | null;
  /** Opens the list of who is paid. Given only on an extra payroll that can still change. */
  onChoosePaid?: () => void;
  /** Opens the bonus or deduction form for many people at once. */
  onAddMany?: () => void;
  /** Which allowances fall due this month, and which are held back. */
  scheduled?: ScheduledAllowancesState;
  /** "September 2026". */
  periodLabel: string;
  /** Just enough of the directory to price overtime. */
  employees: readonly { id: string; grossMonthly?: number | null }[];
  /** `canPrepare && !settled` from the wizard. An approved run is the record. */
  editable: boolean;
  /** Why nothing can be changed, when `editable` is false. */
  readOnlyReason: string | null;
  /** The run is being recalculated; what is on screen is the previous one. */
  refreshing: boolean;
  view: ReviewView;
  onViewChange: (next: ReviewView) => void;
  onSaved: () => void;
  onAdjusted: (summary: string) => void;
}) {
  const overtimePolicy = useOvertimePolicy();
  const { settings: paySettings } = usePayrollSettings();
  const { lineSummary } = usePayrollActions();
  const { payslips } = run;

  /* Who is open, by **employee**, not by payslip. Every recalculation deletes and
     rebuilds every payslip, so a payslip id does not survive a save: tracking by
     it closed the drawer on the very save that was meant to leave it open. */
  const [limit, setLimit] = useState(PAGE);

  /* ------------------------------------------------ typed deduction lines */

  /**
   * Who has a deduction somebody typed.
   *
   * Not on the payslip: a typed deduction is labelled with its reason, which
   * makes it indistinguishable from a loan instalment, so the only honest source
   * is the run's own line summary. Read again whenever the run is rebuilt
   * (`preparedAt` moves), and held with the run it answered for, so a figure
   * from the previous calculation is never read against the next one.
   *
   * `null` while it is being read, and **null is not "nobody"**: the filter's
   * count is withheld until it is known, rather than shown short.
   */
  const lineKey = `${run.id}:${run.preparedAt ?? ""}`;
  const [typed, setTyped] = useState<{
    key: string;
    deductions: LineSummaryByEmployee | null;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    lineSummary(run.id)
      .then((result) => {
        if (!cancelled)
          setTyped({ key: lineKey, deductions: result.deductions });
      })
      .catch(() => {
        if (!cancelled) setTyped({ key: lineKey, deductions: null });
      });
    return () => {
      cancelled = true;
    };
  }, [lineSummary, run.id, lineKey]);
  const typedDeductions = typed?.key === lineKey ? typed.deductions : null;
  const typedUnknown = typed?.key === lineKey && typed.deductions === null;

  /* -------------------------------------------------------- which columns */

  /**
   * Which of the two optional columns this company actually works in.
   *
   * Every company used to get an Overtime column and a Bonus column on every row,
   * whether or not it had ever paid either. Both are company settings now, in Pay
   * setup, and the API refuses an addition when either is off.
   *
   * ## A switched-off column still appears when it carries money
   *
   * The switch governs what this screen **offers**, never what the payroll
   * **pays**: overtime approved in the overtime module is still detected, valued
   * and paid. Hiding a figure that is in the net pay is "absent is not zero"
   * inverted into something worse, money on the payslip and nothing on the table
   * to account for it.
   */
  const showOvertime =
    overtimePolicy.policy.enabled ||
    payslips.some((slip) => overtimeOn(slip) > 0);
  const showBonus =
    paySettings.bonus.enabled ||
    payslips.some((slip) => (bonusOn(slip)?.amountKobo ?? 0) > 0);
  /* Offered to sort by only once somebody has money in it. Adding a bonus or
     overtime is done in the drawer, which goes by the settings above. */
  const anyOvertime = payslips.some((slip) => overtimeOn(slip) > 0);
  const anyBonus = payslips.some(
    (slip) => (bonusOn(slip)?.amountKobo ?? 0) > 0,
  );
  /* On an extra payroll the month is already paid, so nought days is the rule
     and not something to point at. */
  const anyUnpaid =
    (run.sequence ?? 1) === 1 && payslips.some((slip) => slip.unpaidDays > 0);
  const showLoans = payslips.some((slip) => loanTotal(slip) > 0);

  /* ---------------------------------------------------------- the toolbar */

  const warnings = useMemo(
    () => warningsByPerson(run.exceptions),
    [run.exceptions],
  );
  const visible = useMemo(
    () => visiblePayslips(payslips, view, typedDeductions, warnings),
    [payslips, view, typedDeductions, warnings],
  );

  /* Any change to what is shown starts the list from its top again. */
  const change = (next: ReviewView) => {
    setLimit(PAGE);
    onViewChange(next);
  };

  /* `SortableTH` names its column with a plain string. Every header below passes
     one of `SortColumn`'s members, which is the only thing the sort understands. */
  const onSort = (name: string, startDescending = false) => {
    const column = name as SortColumn;
    const current = view.sort;
    const order =
      current?.column === column
        ? current.order === "asc"
          ? "desc"
          : "asc"
        : startDescending
          ? "desc"
          : "asc";
    change({ ...view, sort: { column, order } });
  };

  /* Who is on the run, by id: the read says employee ids, the screen says names. */
  const names = useMemo(
    () => new Map(payslips.map((slip) => [slip.employeeId, slip.name])),
    [payslips],
  );

  const shown = visible.slice(0, limit);
  const rest = visible.length - shown.length;
  const narrowed = visible.length !== payslips.length;

  const adjusting =
    payslips.find((slip) => slip.employeeId === adjustingId) ?? null;
  const open = (slip: Payslip) => onAdjust(slip.employeeId);

  /* A staff number is how two people with one name are told apart. */
  const shared = useMemo(() => {
    const seen = new Set<string>();
    const twice = new Set<string>();
    for (const slip of payslips) {
      if (seen.has(slip.name)) twice.add(slip.name);
      seen.add(slip.name);
    }
    return twice;
  }, [payslips]);

  const changed = useMemo(
    () => (since ? changeRows(since.changes) : []),
    [since],
  );
  const [tab, setTab] = useState<"all" | "changed">("all");
  const onChanged = tab === "changed" && changed.length > 0;

  const rowProps = {
    sharedNames: shared,
    editable,
    refreshing,
    warnings,
    typedDeductions,
    onOpen: open,
  };

  return (
    <>
      <Tabs
        look="plain"
        items={[
          { id: "all", label: "Payslips", count: payslips.length },
          ...(changed.length > 0
            ? [{ id: "changed", label: "Pay changed", count: changed.length }]
            : []),
        ]}
        value={onChanged ? "changed" : "all"}
        onChange={(next) => setTab(next === "changed" ? "changed" : "all")}
        aside={
          onChanged ? undefined : (
            <>
              <SearchBox
                value={view.query}
                onChange={(query) => change({ ...view, query })}
              />
              {onChoosePaid && editable && (
                <Button variant="secondary" size="sm" onClick={onChoosePaid}>
                  Choose who is paid
                </Button>
              )}
              {onAddMany && editable && (
                <Button variant="secondary" size="sm" onClick={onAddMany}>
                  <Plus aria-hidden="true" className="size-4" />
                  Bonus or deduction
                </Button>
              )}
            </>
          )
        }
      >
        {onChanged && since ? (
          <PayChangesTable
            rows={changed}
            before={since.period}
            now={periodLabel}
          />
        ) : (
          <>
            {scheduled && (
              <ScheduledNote
                scheduled={scheduled}
                names={names}
                mode="held"
                ruled
              />
            )}

            {/* Only where there is something to say: the sort is for a phone, which has no column headings to
            click, and the note is for a search that narrowed the list or a recalculation under way. */}
            <div className="flex flex-col gap-3 border-b border-line py-3 md:hidden">
              <label className="flex w-full items-center gap-3 text-meta text-muted">
                <span className="shrink-0">Sort by</span>
                <Select
                  aria-label="Sort payslips"
                  className="max-sm:h-11"
                  value={
                    view.sort ? `${view.sort.column}:${view.sort.order}` : ""
                  }
                  onChange={(event) => {
                    const [column, order] = event.target.value.split(":") as [
                      SortColumn,
                      "asc" | "desc",
                    ];
                    change({
                      ...view,
                      sort: event.target.value ? { column, order } : null,
                    });
                  }}
                >
                  <option value="">Run order</option>
                  <option value="name:asc">Employee, A to Z</option>
                  <option value="net:desc">Net pay, highest first</option>
                  <option value="net:asc">Net pay, lowest first</option>
                  <option value="gross:desc">Gross, highest first</option>
                  <option value="paye:desc">PAYE, highest first</option>
                  <option value="deductions:desc">
                    Deductions, highest first
                  </option>
                  {anyOvertime && (
                    <option value="overtime:desc">
                      Overtime, highest first
                    </option>
                  )}
                  {anyBonus && (
                    <option value="bonus:desc">Bonus, highest first</option>
                  )}
                  {anyUnpaid && (
                    <option value="unpaid:desc">Unpaid days, most first</option>
                  )}
                </Select>
              </label>
            </div>

            {(narrowed || refreshing || typedUnknown) && (
              <p
                role="status"
                className="border-b border-line py-3 text-meta text-muted"
              >
                {refreshing
                  ? "Updating the figures."
                  : narrowed
                    ? `Showing ${String(visible.length)} of ${String(payslips.length)} payslips.`
                    : null}
                {typedUnknown && !refreshing && (
                  <>
                    {narrowed ? " " : ""}
                    Some adjustments could not be checked.
                  </>
                )}
              </p>
            )}

            {payslips.length === 0 ? (
              <EmptyState
                compact
                title="No payslips on this payroll"
                description="Everybody in the period has been left off it."
              />
            ) : visible.length === 0 ? (
              <EmptyState
                compact
                title={
                  view.query.trim()
                    ? "Nobody matches that search"
                    : view.filter === "adjusted"
                      ? "Nobody has an adjustment yet"
                      : "Nobody has a warning"
                }
                {...(view.query.trim()
                  ? {
                      description:
                        "Try a different name or staff number, or clear the filter.",
                    }
                  : {})}
                action={
                  <Button
                    variant="secondary"
                    className={TOUCH}
                    onClick={() =>
                      change({ ...view, filter: "all", query: "" })
                    }
                  >
                    Show everybody
                  </Button>
                }
              />
            ) : (
              <div
                aria-busy={refreshing}
                className={cn(refreshing && "opacity-60 transition-opacity")}
              >
                <div className="hidden md:block">
                  <TableWrap
                    caption={`Payslips for ${periodLabel}`}
                    className={cn(LEDGER_TABLE, "[&_td]:px-2.5 [&_th]:px-2.5")}
                  >
                    <ReviewHead
                      view={view}
                      onSort={onSort}
                      showLoans={showLoans}
                    />
                    <TBody>
                      {shown.map((slip) => (
                        <PayslipRow
                          key={slip.id}
                          slip={slip}
                          showLoans={showLoans}
                          anyUnpaid={anyUnpaid}
                          {...rowProps}
                        />
                      ))}
                    </TBody>
                  </TableWrap>
                </div>

                <ul className="divide-y divide-line md:hidden">
                  {shown.map((slip) => (
                    <PayslipCard
                      key={slip.id}
                      slip={slip}
                      showLoans={showLoans}
                      anyUnpaid={anyUnpaid}
                      {...rowProps}
                    />
                  ))}
                </ul>

                {rest > 0 && (
                  <div className="flex flex-wrap items-center gap-3 py-4">
                    <Button
                      variant="secondary"
                      className={TOUCH}
                      onClick={() => setLimit((was) => was + PAGE)}
                    >
                      Show {Math.min(PAGE, rest)} more
                    </Button>
                    <span className="text-meta text-muted">
                      {rest} {rest === 1 ? "payslip is" : "payslips are"} not
                      shown yet.
                    </span>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </Tabs>

      {/* Outside the table, deliberately. A drawer rendered inside a `<tbody>`
          is invalid HTML that browsers silently reparent, which moves it away
          from the place it was written. */}
      <AdjustDrawer
        slip={adjusting}
        runId={run.id}
        periodLabel={periodLabel}
        editable={editable}
        readOnlyReason={readOnlyReason}
        refreshing={refreshing}
        employees={employees}
        warnings={adjusting ? (warnings.get(adjusting.employeeId) ?? []) : []}
        typedDeduction={
          adjusting ? typedDeductions?.[adjusting.employeeId] : undefined
        }
        scheduled={
          adjusting
            ? scheduled?.byEmployee.get(adjusting.employeeId)
            : undefined
        }
        showOvertime={showOvertime}
        showBonus={showBonus}
        onClose={() => onAdjust(null)}
        onSaved={onSaved}
        onAdjusted={onAdjusted}
      />
    </>
  );
}

/* ------------------------------------------------------------------ table */

/**
 * The sortable headings. Unpaid days are a second line under Gross, not a
 * column of their own: the extra column pushed Adjust off the edge at 1440px.
 */
function ReviewHead({
  view,
  onSort,
  showLoans,
}: {
  view: ReviewView;
  onSort: (column: string, startDescending?: boolean) => void;
  showLoans: boolean;
}) {
  const active = view.sort?.column;
  const order = view.sort?.order ?? "asc";

  return (
    <thead className="border-b border-line">
      <tr>
        <SortableTH column="name" active={active} order={order} onSort={onSort}>
          Employee
        </SortableTH>
        <SortableTH
          column="gross"
          active={active}
          order={order}
          onSort={onSort}
          align="right"
          startDescending
        >
          Gross
        </SortableTH>
        <SortableTH
          column="paye"
          active={active}
          order={order}
          onSort={onSort}
          align="right"
          startDescending
        >
          PAYE
        </SortableTH>
        <SortableTH
          column="deductions"
          active={active}
          order={order}
          onSort={onSort}
          align="right"
          startDescending
        >
          Deductions
        </SortableTH>
        {showLoans && (
          <SortableTH
            column="loans"
            active={active}
            order={order}
            onSort={onSort}
            align="right"
            startDescending
          >
            Loans
          </SortableTH>
        )}
        <SortableTH
          column="net"
          active={active}
          order={order}
          onSort={onSort}
          align="right"
          startDescending
          className="text-ink"
        >
          Net pay
        </SortableTH>
        <TH align="right" className="sticky right-0 bg-surface">
          <span className="sr-only">Actions</span>
        </TH>
      </tr>
    </thead>
  );
}

type RowShared = {
  /** Names more than one person on this payroll has. */
  sharedNames: ReadonlySet<string>;
  editable: boolean;
  refreshing: boolean;
  warnings: ReadonlyMap<string, readonly RunException[]>;
  typedDeductions: LineSummaryByEmployee | null;
  onOpen: (slip: Payslip) => void;
};

function PayslipRow({
  slip,
  sharedNames,
  editable,
  refreshing,
  warnings,
  typedDeductions,
  onOpen,
  showLoans,
  anyUnpaid,
}: RowShared & {
  slip: Payslip;
  showLoans: boolean;
  anyUnpaid: boolean;
}) {
  const facts = factsOf(slip, typedDeductions);
  const mine = warnings.get(slip.employeeId) ?? [];

  return (
    <TR
      interactive={!refreshing}
      {...(refreshing ? {} : { onClick: rowClick(() => onOpen(slip)) })}
    >
      <TDPrimary
        className="whitespace-nowrap"
        avatar={slip.name}
        personId={slip.employeeId}
        avatarTone="accent"
        title={
          <span className="inline-flex items-center gap-2">
            <TextLink
              href={`/payroll/payslips/${slip.id}`}
              className="text-ink"
            >
              {slip.name}
            </TextLink>
            <Flags warnings={mine} bare />
          </span>
        }
        {...(sharedNames.has(slip.name) ? { subtitle: slip.employeeNo } : {})}
      />
      <TD align="right" className="tabular text-body-sm">
        {formatKobo(slip.grossKobo)}
        {facts.overtime > 0 && (
          <InGross label="overtime" kobo={facts.overtime} />
        )}
        {facts.bonus > 0 && <InGross label="bonus" kobo={facts.bonus} />}
        {anyUnpaid && slip.unpaidDays > 0 && (
          <span className="mt-0.5 block text-meta whitespace-nowrap text-warning-text">
            {slip.unpaidDays} unpaid {slip.unpaidDays === 1 ? "day" : "days"}
          </span>
        )}
      </TD>
      <TD align="right" className="tabular text-body-sm">
        {facts.payeOperated ? (
          <Figure kobo={slip.payeKobo} marked={slip.payeOverridden} always />
        ) : (
          <span className="text-faint">Not operated</span>
        )}
      </TD>
      <TD
        align="right"
        className="tabular text-body-sm"
        title={facts.deductionLabels.join(", ")}
      >
        <Figure
          kobo={facts.deductions}
          marked={
            facts.adjusted.includes("statutory") ||
            facts.adjusted.includes("deductions")
          }
        />
      </TD>
      {showLoans && (
        <TD align="right" className="tabular text-body-sm">
          <Figure kobo={facts.loans} />
        </TD>
      )}
      {/* The figure a reader came here to check, so the only heavy one. */}
      <TD align="right" className="tabular text-body-sm font-semibold text-ink">
        {formatKobo(slip.netKobo)}
      </TD>
      {/* Stays in reach when the columns are wider than the screen. */}
      <TD align="right" className="sticky right-0 bg-surface">
        <OpenButton
          slip={slip}
          editable={editable}
          refreshing={refreshing}
          onOpen={onOpen}
        />
      </TD>
    </TR>
  );
}

/* ------------------------------------------------------------------ cards */

/**
 * One payslip as a card, below `md`.
 *
 * Same facts as the row, in a label and value list, with net pay at the top
 * where a thumb finds it and a button that is 44px tall at the bottom. The toolbar
 * above filters these exactly as it filters the table.
 */
function PayslipCard({
  slip,
  sharedNames,
  editable,
  refreshing,
  warnings,
  typedDeductions,
  onOpen,
  showLoans,
  anyUnpaid,
}: RowShared & {
  slip: Payslip;
  showLoans: boolean;
  anyUnpaid: boolean;
}) {
  const facts = factsOf(slip, typedDeductions);
  const mine = warnings.get(slip.employeeId) ?? [];

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <TextLink
            href={`/payroll/payslips/${slip.id}`}
            className="-my-2.5 inline-block py-2.5 text-ink"
          >
            {slip.name}
          </TextLink>
          {sharedNames.has(slip.name) && (
            <p className="text-meta text-muted">{slip.employeeNo}</p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-meta text-muted">Net pay</p>
          <p className="tabular text-h4 text-ink">{formatKobo(slip.netKobo)}</p>
        </div>
      </div>

      {/* Only the figures this person has. A card that printed "Overtime —" and
          "Bonus —" for everybody was two rows of nothing per payslip, which is
          most of why ten of them made a page nobody could scroll to the end of.
          The table keeps its dashes, because a column needs a cell; a card does
          not need a line. */}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-body-sm">
        <CardFact label="Gross">{formatKobo(slip.grossKobo)}</CardFact>
        <CardFact label="PAYE">
          {facts.payeOperated ? (
            <Figure kobo={slip.payeKobo} marked={slip.payeOverridden} always />
          ) : (
            <span className="text-faint">Not operated</span>
          )}
        </CardFact>
        {facts.deductions > 0 && (
          <CardFact label="Deductions">
            <Figure
              kobo={facts.deductions}
              marked={
                facts.adjusted.includes("statutory") ||
                facts.adjusted.includes("deductions")
              }
            />
          </CardFact>
        )}
        {showLoans && facts.loans > 0 && (
          <CardFact label="Loans">
            <Figure kobo={facts.loans} />
          </CardFact>
        )}
        {facts.overtime > 0 && (
          <CardFact label="Overtime">
            <Figure kobo={facts.overtime} />
          </CardFact>
        )}
        {facts.bonus > 0 && (
          <CardFact label="Bonus">
            <Figure kobo={facts.bonus} />
          </CardFact>
        )}
        {anyUnpaid && slip.unpaidDays > 0 && (
          <CardFact label="Unpaid days">
            <span className="text-warning-text">{slip.unpaidDays}</span>
          </CardFact>
        )}
      </dl>

      <div className="flex items-center justify-between gap-3">
        <Flags warnings={mine} bare />
        <div className="ml-auto">
          <OpenButton
            slip={slip}
            editable={editable}
            refreshing={refreshing}
            onOpen={onOpen}
            block
          />
        </div>
      </div>
    </li>
  );
}

function CardFact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-meta text-muted">{label}</dt>
      <dd className="tabular text-ink">{children}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ pieces */

/** Money that is already inside the gross above it. */
function InGross({ label, kobo }: { label: string; kobo: number }) {
  return (
    <span className="mt-0.5 block text-meta whitespace-nowrap text-muted">
      {formatKobo(kobo)} {label}
    </span>
  );
}

/** An icon until it is wanted, and open for as long as it is narrowing the list. */
function SearchBox({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const label = "Search payslips by name or staff number";

  if (!open && !value) {
    return (
      <IconButton
        label={label}
        size="sm"
        variant="ghost"
        className="bg-transparent"
        onClick={() => setOpen(true)}
      >
        <Search aria-hidden="true" className="size-4" />
      </IconButton>
    );
  }
  return (
    <div className="relative w-56">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-faint"
      />
      <Input
        ref={input}
        autoFocus={open}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          onChange("");
          setOpen(false);
        }}
        placeholder="Name or staff number"
        aria-label={label}
        className="h-9 pr-9 pl-9 max-sm:h-11"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear the search"
          className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-sm text-faint hover:text-ink"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/** What a row needs, worked out once so the table and the card cannot differ. */
function factsOf(slip: Payslip, typedDeductions: LineSummaryByEmployee | null) {
  return {
    /* Overtime and bonus are what the Adjust drawer is for; marking every one
       of them "adjusted" or "entered by hand" says nothing. */
    adjusted: adjustmentsOf(slip, typedDeductions).filter(
      (kind) => kind !== "overtime" && kind !== "bonus",
    ),
    overtime: overtimeOn(slip),
    bonus: bonusOn(slip)?.amountKobo ?? 0,
    payeOperated: wasDeducted(slip.operates, "paye"),
    deductions: deductionTotal(slip),
    loans: loanTotal(slip),
    deductionLabels: deductionLabels(slip),
  };
}

/**
 * A money figure, with a pencil where somebody typed it.
 *
 * A dash when there is nothing, so an empty cell reads as empty rather than as
 * broken. `always` is for a figure that is a real answer at zero (PAYE under the
 * ₦800,000 exemption is a computed nil, and a different fact from no figure).
 */
function Figure({
  kobo,
  marked = false,
  always = false,
}: {
  kobo: number;
  marked?: boolean;
  always?: boolean;
}) {
  if (kobo <= 0 && !marked && !always) {
    return null;
  }
  return (
    <span className="inline-flex items-center justify-end gap-1.5">
      {marked && (
        <>
          <Pencil
            aria-hidden="true"
            className="size-3 shrink-0 text-accent-text"
          />
          <span className="sr-only">Entered by hand: </span>
        </>
      )}
      {formatKobo(kobo)}
    </span>
  );
}

/**
 * What is notable about a person, next to their name.
 *
 * Deliberately quiet: "adjusted" is a tiny grey note, and anything worth a look
 * is a small icon with the sentences behind it. Neither is a coloured pill, so
 * a table where everybody is adjusted does not shout at the reader forty times.
 * A figure that stops the run still gets the ochre mark; the rest are grey.
 */
function Flags({
  warnings,
  bare = false,
}: {
  warnings: readonly RunException[];
  /** No margin above it: it is not sitting under a name. */
  bare?: boolean;
}) {
  /* Notes about what somebody entered by hand are not drawn here (they were a grey "i" with a paragraph
     behind it on every row). Only what stops the run gets a mark. */
  const blockers = warnings.filter((w) => w.severity === "BLOCKER");
  if (blockers.length === 0) return null;
  return (
    <span
      className={cn(
        "inline-flex flex-wrap items-center gap-2",
        !bare && "mt-1",
      )}
    >
      <AttentionMark text={blockers.map((warning) => warning.message)} />
    </span>
  );
}

/**
 * The one control on a row.
 *
 * "Adjust" where the figures can be changed, "Details" where they cannot, so the
 * same place opens the same drawer and says honestly what it is for. The visible
 * word is short because there is one per row; the accessible name carries the
 * person, so a screen reader hears forty different buttons rather than forty
 * identical ones.
 */
function OpenButton({
  slip,
  editable,
  refreshing,
  onOpen,
  block = false,
}: {
  slip: Payslip;
  editable: boolean;
  refreshing: boolean;
  onOpen: (slip: Payslip) => void;
  block?: boolean;
}) {
  const label = editable
    ? `Adjust ${slip.name}'s payslip`
    : `Details for ${slip.name}`;
  if (!block) {
    return (
      <IconButton
        label={label}
        size="sm"
        variant="ghost"
        className="bg-transparent text-faint"
        disabled={refreshing}
        onClick={() => onOpen(slip)}
      >
        {editable ? (
          <Pencil aria-hidden="true" className="size-4" />
        ) : (
          <Eye aria-hidden="true" className="size-4" />
        )}
      </IconButton>
    );
  }
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      block
      disabled={refreshing}
      aria-label={label}
      className={TOUCH}
      onClick={() => onOpen(slip)}
    >
      {editable && <Pencil aria-hidden="true" className="size-3.5" />}
      {editable ? "Adjust" : "Details"}
    </Button>
  );
}
