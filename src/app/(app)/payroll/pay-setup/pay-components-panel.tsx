"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  useToast,
  LoadState,
} from "@/components/ui";
import {
  LEDGER_TABLE,
  LedgerSection,
  StatusLine,
} from "@/components/ui/ledger";
import Link from "next/link";
import { LoadFailure } from "@/components/portal/load-failure";
import { ApiError } from "@/lib/api/client";
import {
  kobo,
  naira,
  rateFraction,
  ratePercent,
  type ApiHeldAllowance,
  type ApiPayChange,
  type ApiPayComponent,
  type ApiResolvedAssignment,
  type AssignBody,
} from "@/lib/api/pay-components";
import {
  amountLine,
  assignmentLine,
  basisOf,
  flagChips,
  money,
  signedMoney,
} from "@/lib/pay/flags";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import {
  demoNetEffectKobo,
  useEmployeePayComponents,
  usePayComponents,
  usePayPreview,
  type PreviewChange,
} from "@/lib/store/pay-components";
import { shortDate } from "@/lib/today";
import { useToday } from "@/lib/use-today";
import { isScheduled, lineWindow, scheduleText } from "@/lib/pay/schedule";

/**
 * One person's allowances and deductions — a panel, for the employee record.
 *
 * Drop it in with `<PayComponentsPanel employeeId={employee.id} />`; it owns its
 * own card, loading and errors and renders no page header, so it can sit on a
 * record page beside anything else.
 *
 * ## The preview is the whole point
 *
 * Somebody adding a ₦50,000 car allowance is not asking what the gross becomes.
 * They are asking **what lands in the account** — theirs or their employee's —
 * and the honest answer needs PAYE, pension and NHF recomputed with this
 * component's flags honoured. So every add and every removal shows that figure
 * before it saves, from `GET /preview/:employeeId`, which runs the same engine
 * the payroll run runs. Not an estimate, not a second implementation: the same
 * arithmetic, on the same rows.
 *
 * It is also the fastest way to see why the flags matter. Add a non-pensionable
 * allowance and the pension line reads "no change"; tick pensionable on the
 * definition and the same ₦50,000 costs the employee 8% and the company 10%
 * more. That is a lesson no explanatory paragraph delivers.
 *
 * ## What demo mode will and will not say
 *
 * With no API there is no engine, and the frontend's older payslip code does not
 * know about these flags — it treats every addition as pensionable, which is the
 * exact bug the backend engine's header warns about. So offline the panel shows
 * the lines and the totals, and states a take-home effect only for an after-tax
 * deduction, where it is exactly the amount and no engine is needed. Everything
 * else says the figure needs the API rather than inventing one.
 */
export function PayComponentsPanel({
  employeeId,
  className,
}: {
  employeeId: string;
  className?: string;
}) {
  const lines = useEmployeePayComponents(employeeId);
  /* "No monthly pay set" is not a failure of the read: the salary figure above
     already says so and a banner repeating it is noise. Every other failure is
     the failure card. */
  const linesError =
    lines.error && !lines.error.message.includes("no monthly pay set")
      ? lines.error
      : null;
  const baseline = usePayPreview(employeeId);
  const { settings } = usePayrollSettings();
  const toast = useToast();

  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ApiResolvedAssignment | null>(null);

  const assignments = lines.data?.assignments ?? [];
  const stale = baseline.data?.taxSchedule.stale ?? false;
  const issues = baseline.data?.settingsIssues ?? [];

  const report = (error: unknown) =>
    toast.push({
      title: "That did not work",
      tone: "danger",
      detail:
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
    });

  return (
    <LedgerSection
      title="Allowances and deductions"
      action={
        lines.editable ? (
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            Add a line
          </Button>
        ) : undefined
      }
    >
      <div className={cn("flex flex-col gap-4", className)}>
        {issues.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm">
            <StatusLine tone="waiting" className="whitespace-normal">
              {issues.map((issue) => issue.message).join(" ")}
            </StatusLine>
            <Link
              className="font-medium text-accent-text underline-offset-4 hover:underline"
              href="/settings/payroll"
            >
              Fix payroll settings
            </Link>
          </p>
        )}

        {assignments.length > 0 && stale && (
          <p className="text-body-sm text-muted">
            Worked out on the {baseline.data?.taxSchedule.citation} tax bands,
            not yet confirmed for this month.
          </p>
        )}

        <LoadState
          loading={lines.loading}
          error={linesError}
          subject="this person's pay lines"
          onRetry={lines.reload}
          hasData={assignments.length > 0}
          skeleton="list"
        >
          {assignments.length === 0 ? (
            <p className="text-body-sm text-muted">Nothing on top of salary.</p>
          ) : (
            <>
              <div className="hidden sm:block">
                <TableWrap
                  className={LEDGER_TABLE}
                  caption="Allowances and deductions on this person's pay"
                >
                  <THead>
                    <TH>Line</TH>
                    <TH>How much</TH>
                    <TH>What it does</TH>
                    <TH align="right">This month</TH>
                    <TH>
                      <span className="sr-only-focusable">Actions</span>
                    </TH>
                  </THead>
                  <TBody>
                    {assignments.map((row) => (
                      <TR key={row.id}>
                        <TDPrimary
                          title={row.name}
                          subtitle={lineWindow(
                            row.effectiveFrom,
                            row.effectiveTo,
                            row.schedule,
                            shortDate,
                          )}
                        />
                        <TD>
                          {assignmentLine(row)}
                          {row.note && (
                            <span className="mt-0.5 block text-meta text-muted">
                              {row.note}
                            </span>
                          )}
                        </TD>
                        <TD className="text-muted">
                          {whatItDoes(row, settings.pension)}
                        </TD>
                        <TD align="right">
                          <ThisMonth
                            row={row}
                            allowance={row.kind === "ALLOWANCE"}
                          />
                        </TD>
                        <TD align="right">
                          {lines.editable && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setRemoving(row)}
                            >
                              Stop it
                            </Button>
                          )}
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </TableWrap>
              </div>

              <ul className="border-t border-line sm:hidden">
                {assignments.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-col gap-1 border-b border-line py-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 text-body-sm font-medium text-ink">
                        {row.name}
                      </p>
                      <ThisMonth
                        row={row}
                        allowance={row.kind === "ALLOWANCE"}
                      />
                    </div>
                    <p className="text-body-sm text-muted">
                      {lineWindow(
                        row.effectiveFrom,
                        row.effectiveTo,
                        row.schedule,
                        shortDate,
                      )}
                    </p>
                    <p className="text-body-sm text-muted">
                      {assignmentLine(row)}. {whatItDoes(row, settings.pension)}
                    </p>
                    {row.note && (
                      <p className="text-body-sm text-muted">{row.note}</p>
                    )}
                    {lines.editable && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-1 self-start"
                        onClick={() => setRemoving(row)}
                      >
                        Stop it
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </LoadState>
      </div>

      <AddLineDialog
        open={adding}
        employeeId={employeeId}
        onClose={() => setAdding(false)}
        onSave={async (body) => {
          try {
            await lines.assign(body);
            baseline.reload();
            setAdding(false);
          } catch (error) {
            report(error);
          }
        }}
      />

      <RemoveLineDialog
        employeeId={employeeId}
        assignment={removing}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await lines.remove(removing.id);
            setRemoving(null);
          } catch (error) {
            report(error);
          }
        }}
      />
    </LedgerSection>
  );
}

/** "Taxed, counts for pension": the words the pay library uses, as one line. */
function whatItDoes(
  component: Parameters<typeof flagChips>[0],
  rates: Parameters<typeof flagChips>[1],
): string {
  return flagChips(component, rates)
    .map((chip, i) =>
      i === 0 || /^[A-Z]{2}/.test(chip.label)
        ? chip.label
        : chip.label.charAt(0).toLowerCase() + chip.label.slice(1),
    )
    .join(", ");
}

/**
 * What a line comes to this month, or why it comes to nothing.
 *
 * An allowance on a schedule that is not due this month is **not** a line of
 * ₦0.00: it resolves to zero and the API leaves it out of the totals, and a zero
 * beside an allowance reads as an amount somebody chose. So it says the API's
 * own sentence ("Next due Mar 2029") in plain muted text instead. One that is
 * due says so under its figure. The figure itself is the API's `resolvedKobo`,
 * never worked out here.
 */
function ThisMonth({
  row,
  allowance,
}: {
  row: ApiResolvedAssignment;
  allowance: boolean;
}) {
  const status = row.scheduleStatus ?? null;
  if (status && !status.due) {
    return (
      <span className="whitespace-nowrap text-body-sm text-muted">
        {status.text}
      </span>
    );
  }
  return (
    <span className="flex flex-col items-end">
      <span
        className={cn(
          "tabular whitespace-nowrap text-body-sm font-medium",
          allowance ? "text-ink" : "text-body",
        )}
      >
        {allowance
          ? signedMoney(row.resolvedKobo)
          : signedMoney(-row.resolvedKobo)}
      </span>
      {status?.due && (
        <span className="whitespace-nowrap text-meta text-muted">
          {status.text}
        </span>
      )}
    </span>
  );
}

/* --------------------------------------------------------- the effect box */

/**
 * What a change does, net first.
 *
 * Net is the headline because net is the question. The four lines under it are
 * the working, and they are shown even when they do not move — "Pension: no
 * change" on an allowance is the most useful line on the screen for anybody who
 * has been told that every allowance attracts pension.
 */
function ChangeEffect({
  change,
  loading,
  note,
  held = [],
  perPayment = false,
}: {
  change: ApiPayChange | null;
  loading: boolean;
  note?: string;
  /** Allowances on a schedule that do not fall due in the month previewed. */
  held?: readonly ApiHeldAllowance[];
  /**
   * The line is on a schedule, so these figures are for a month it is paid.
   * "A month" would claim it is paid every month, which is the thing a
   * schedule exists to say it is not. The figures themselves are the API's.
   */
  perPayment?: boolean;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2.5 border-t border-line pt-4 text-body-sm text-muted">
        <Spinner size="sm" />
        Working out their take-home…
      </div>
    );
  }

  if (!change) return null;

  const net = change.netKobo;
  const heading =
    net === 0
      ? "Take-home pay does not change"
      : `${money(Math.abs(net))} ${net > 0 ? "more" : "less"} in the account${perPayment ? " in a month it is paid" : ""}`;

  const rows: { label: string; kobo: number }[] = [
    { label: "Gross pay", kobo: change.grossKobo },
    { label: "PAYE", kobo: change.payeKobo },
    { label: "Pension (employee)", kobo: change.pensionEmployeeKobo },
    { label: "NHF", kobo: change.nhfKobo },
  ];

  return (
    <div className="border-t border-line pt-4">
      <p className="text-body-md font-semibold text-ink">{heading}</p>

      <dl className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-baseline justify-between gap-3"
          >
            <dt className="text-body-sm text-body">{row.label}</dt>
            <dd className="tabular text-body-sm font-medium text-ink">
              {row.kobo === 0 ? "no change" : signedMoney(row.kobo)}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 border-t border-line pt-3 text-body-sm text-body">
        Costs the company{" "}
        <span className="tabular font-medium text-ink">
          {change.employerCostKobo === 0
            ? "nothing more"
            : `${signedMoney(change.employerCostKobo)} ${perPayment ? "in a month it is paid" : "a month"}`}
        </span>
        .
      </p>

      {held.map((entry) => (
        <p key={entry.componentId} className="mt-2 text-body-sm text-muted">
          {entry.name}: {entry.status.text}
        </p>
      ))}

      {note && <p className="mt-2 text-body-sm text-body">{note}</p>}
    </div>
  );
}

/* -------------------------------------------------------------- add a line */

type AddDraft = {
  componentId: string;
  amount: string;
  rate: string;
  from: string;
  to: string;
  note: string;
};

const EMPTY_DRAFT: AddDraft = {
  componentId: "",
  amount: "",
  rate: "",
  from: "",
  to: "",
  note: "",
};

/**
 * Pick a component, set the figure, read the effect, save.
 *
 * The library request lives in here rather than in the panel so that a screen
 * showing somebody their own pay never fires it — listing the definitions needs
 * `VIEW_SALARIES`, and a panel that 403s on mount for the person whose pay it is
 * would be a worse answer than not asking.
 */
function AddLineDialog({
  open,
  employeeId,
  onClose,
  onSave,
}: {
  open: boolean;
  employeeId: string;
  onClose: () => void;
  onSave: (body: AssignBody) => Promise<void>;
}) {
  const library = usePayComponents({ active: true, pageSize: 100 });
  const { settings } = usePayrollSettings();
  /* The company's own day, sent whenever the date is left blank. Left out, the
     API defaults to the first of the current month in UTC, which in the first
     hours of a month in Lagos is last month, and for an allowance counted from
     the day it is given that shifts the whole count by a month. */
  const today = useToday();
  const [draft, setDraft] = useState<AddDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);

  const chosen = useMemo(
    () => library.rows.find((row) => row.id === draft.componentId) ?? null,
    [library.rows, draft.componentId],
  );

  const fixed = chosen?.basis === "FIXED";
  const amountKobo =
    fixed && draft.amount.trim() !== "" && Number(draft.amount) > 0
      ? kobo(Number(draft.amount))
      : null;
  const rate =
    chosen && !fixed && draft.rate.trim() !== "" && Number(draft.rate) > 0
      ? rateFraction(Number(draft.rate))
      : null;

  /* Debounced so typing "50000" is one request at the end rather than five on
     the way there. The picker is not debounced — choosing a component should
     answer at once. */
  const settledAmount = useDebounced(amountKobo, 400);
  const settledRate = useDebounced(rate, 400);

  const resolvable = amountKobo !== null || rate !== null;

  /* Nothing is asked until there is a figure to ask about. A component picked
     with the amount still blank would preview as a line of ₦0.00 and answer
     "take-home does not change", which is true and useless — and `assign`
     refuses that row anyway. */
  const change: PreviewChange =
    chosen && (settledAmount !== null || settledRate !== null)
      ? {
          addComponentId: chosen.id,
          ...(settledAmount !== null ? { addAmountKobo: settledAmount } : {}),
          ...(settledRate !== null ? { addRate: settledRate } : {}),
        }
      : {};
  const preview = usePayPreview(employeeId, change);

  /**
   * Whether the figure on screen is still an answer to what is typed.
   *
   * Debouncing alone leaves **last keystroke's answer sitting beside an input
   * that has already moved** — a wrong number wearing a right number's label,
   * on a panel whose entire job is "what does this do to their take-home".
   * `usePayslipQuote` solves the same problem by matching the answer against
   * the live key rather than the debounced one; this panel could not, because
   * the request key *is* the debounced value.
   *
   * So it is reported instead: while the two disagree, the effect renders as
   * loading. That is the honest state — a request either is in flight or is
   * about to be, and neither is a figure worth reading.
   */
  const stale = settledAmount !== amountKobo || settledRate !== rate;

  /** The preview always prices a full month. Say so when the start is later. */
  const startsLater =
    draft.from !== "" &&
    preview.data !== null &&
    draft.from > preview.data.period.end;

  const allowances = library.rows.filter((row) => row.kind === "ALLOWANCE");
  const deductions = library.rows.filter((row) => row.kind === "DEDUCTION");

  const submit = async () => {
    if (!chosen || !resolvable || saving) return;
    setSaving(true);
    try {
      await onSave({
        payComponentId: chosen.id,
        ...(amountKobo !== null ? { amountKobo } : {}),
        ...(rate !== null ? { rate } : {}),
        effectiveFrom: draft.from || today,
        ...(draft.to ? { effectiveTo: draft.to } : {}),
        ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Add to this person's pay"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!chosen || !resolvable}
            onClick={() => void submit()}
          >
            Save it
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Reading the definitions needs VIEW_SALARIES. An account that may
            assign but not read the library gets the reason rather than an empty
            list with no explanation. */}
        {library.error && (
          <LoadFailure
            subject="the list to choose from"
            error={library.error}
            onRetry={library.reload}
          />
        )}

        <Field label="What is it?" required>
          <Select
            placeholder="Choose an allowance or a deduction"
            value={draft.componentId}
            onChange={(e) => {
              const value = e.target.value;
              /* The default is filled in here, in the event, rather than by an
                 effect watching the choice. Prefilling is a consequence of
                 picking something, not state to be kept in sync — and an effect
                 doing it would also wipe a figure the user had already typed
                 whenever the library list refreshed underneath them. */
              const picked = library.rows.find((row) => row.id === value);
              setDraft((current) => ({
                ...current,
                componentId: value,
                amount:
                  picked?.defaultAmountKobo != null
                    ? String(naira(picked.defaultAmountKobo))
                    : "",
                rate:
                  picked?.defaultRate != null
                    ? String(ratePercent(picked.defaultRate))
                    : "",
              }));
            }}
          >
            <optgroup label="Allowances (added to pay)">
              {allowances.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Deductions (taken off pay)">
              {deductions.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </optgroup>
          </Select>
        </Field>

        {chosen && (
          <>
            <p className="text-body-sm text-muted">
              {whatItDoes(chosen, settings.pension)}. {amountLine(chosen)}
              {isScheduled(chosen.schedule) &&
                `. ${scheduleText(chosen.schedule)}`}
            </p>

            {fixed ? (
              <Field
                label={
                  isScheduled(chosen.schedule)
                    ? "Amount per payment (₦)"
                    : "Amount each month (₦)"
                }
                required
              >
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={1000}
                  value={draft.amount}
                  onChange={(e) => {
                    const value = e.target.value;
                    setDraft((current) => ({ ...current, amount: value }));
                  }}
                />
              </Field>
            ) : (
              <Field
                label={`Percentage of ${basisOf(chosen.basis)}`}
                required
                help="100 is one whole month's pay."
              >
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.5}
                  value={draft.rate}
                  onChange={(e) => {
                    const value = e.target.value;
                    setDraft((current) => ({ ...current, rate: value }));
                  }}
                />
              </Field>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Starts" help="Blank is today.">
                <Input
                  type="date"
                  value={draft.from}
                  onChange={(e) => {
                    const value = e.target.value;
                    setDraft((current) => ({ ...current, from: value }));
                  }}
                />
              </Field>
              <Field label="Ends" help="Blank is every month.">
                <Input
                  type="date"
                  value={draft.to}
                  onChange={(e) => {
                    const value = e.target.value;
                    setDraft((current) => ({ ...current, to: value }));
                  }}
                />
              </Field>
            </div>

            <Field label="Note" optional>
              <Input
                value={draft.note}
                maxLength={200}
                onChange={(e) => {
                  const value = e.target.value;
                  setDraft((current) => ({ ...current, note: value }));
                }}
              />
            </Field>

            {resolvable &&
              (preview.available ? (
                <ChangeEffect
                  /* Withheld while it is not an answer to what is typed —
                     see `stale`. Null rather than the previous figure: an
                     absent number reads as "working it out", and a stale one
                     reads as the answer. */
                  change={stale ? null : (preview.data?.change ?? null)}
                  held={stale ? [] : (preview.data?.held ?? [])}
                  perPayment={isScheduled(chosen.schedule)}
                  loading={preview.loading || stale}
                  {...(startsLater
                    ? {
                        note: `It starts ${shortDate(draft.from)}, so this is the effect on a full month from then.`,
                      }
                    : {})}
                />
              ) : (
                <OfflineEffect component={chosen} amountKobo={amountKobo} />
              ))}

            <LoadFailure
              subject="the effect on their pay"
              error={preview.error}
              onRetry={preview.reload}
            />
          </>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ stop a line */

function RemoveLineDialog({
  employeeId,
  assignment,
  onClose,
  onConfirm,
}: {
  employeeId: string;
  /* Nullable: `PayComponentsPanel` renders this unconditionally now and
     passes whichever assignment is being stopped, or `null` when none is. */
  assignment: ApiResolvedAssignment | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const preview = usePayPreview(
    employeeId,
    assignment ? { dropAssignmentId: assignment.id } : {},
  );
  const [saving, setSaving] = useState(false);

  return (
    <Modal
      open={assignment !== null}
      onClose={onClose}
      size="md"
      title={assignment ? `Stop ${assignment.name}?` : "Stop this line?"}
      description="The next payroll leaves it out. Past payslips stay as they are."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button
            variant="danger"
            loading={saving}
            disabled={!assignment}
            onClick={() => {
              setSaving(true);
              void onConfirm().finally(() => setSaving(false));
            }}
          >
            Stop it
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {assignment &&
          (preview.available ? (
            <ChangeEffect
              change={preview.data?.change ?? null}
              loading={preview.loading}
              perPayment={isScheduled(assignment.schedule)}
            />
          ) : (
            <OfflineEffect
              component={assignment}
              amountKobo={
                assignment.resolvedKobo === 0 ? null : -assignment.resolvedKobo
              }
            />
          ))}

        <LoadFailure
          subject="the effect on their pay"
          error={preview.error}
          onRetry={preview.reload}
        />
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------- offline substitute */

/**
 * What demo mode may honestly say about take-home pay.
 *
 * An after-tax deduction comes off after PAYE, pension and NHF are all settled,
 * so take-home moves by exactly its own amount and no engine is needed to say
 * so. Everything else — every allowance, every before-tax deduction — changes
 * the tax base, and the only correct answer to that lives on the server. This
 * says which case it is instead of showing a figure it cannot stand behind.
 */
function OfflineEffect({
  component,
  amountKobo,
}: {
  component: Pick<ApiPayComponent, "kind" | "preTax" | "basis">;
  amountKobo: number | null;
}) {
  const exact = demoNetEffectKobo(component, amountKobo);

  return (
    <div className="border-t border-line pt-4">
      {exact === null ? (
        <p className="text-body-sm leading-relaxed text-body">
          Take-home is not worked out in the demo.
        </p>
      ) : (
        <p className="text-body-sm text-ink">
          Take-home {exact < 0 ? "falls" : "rises"} by exactly{" "}
          <span className="tabular font-semibold">
            {money(Math.abs(exact))}
          </span>
          .
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ helper */

function useDebounced<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
