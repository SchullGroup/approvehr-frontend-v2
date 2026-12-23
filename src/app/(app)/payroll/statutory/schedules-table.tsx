"use client";

import { useState, type ReactNode } from "react";
import { Download, Landmark, Users } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  Input,
  LEDGER_TABLE,
  LedgerHead,
  LoadState,
  Modal,
  Money,
  RowActions,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { useDownload } from "@/components/portal/export-button";
import { ApiError } from "@/lib/api/client";
import { formatKobo, naira, periodLabel } from "@/lib/api/payroll";
import { formatDay } from "@/lib/time";
import {
  KIND_LABEL,
  dueIn,
  statutory,
  type ApiStatutorySchedule,
} from "@/lib/api/statutory";
import { useApprovedRuns, useStatutorySchedules } from "@/lib/store/statutory";
import { useOrgTimezone } from "@/lib/store/session";
import { useCan } from "@/lib/permissions";
import { useOpenSession } from "@/lib/use-open-session";
import { PeoplePanel } from "./people-panel";
import { RunPicker } from "./run-picker";

/**
 * What an approved payroll owes, to whom, and by when.
 *
 * The amount still to file is the page's one figure, and each row has one
 * button: record it as filed. The people behind it and its file are in the menu.
 *
 * "Filed" is only ever set by somebody recording a real filing with a real
 * reference. A deadline the API's rule only reads into the law, NSITF today, has
 * an info mark beside the date with what it is based on.
 *
 * Opens on the newest approved payroll. A draft has no schedules, by design.
 */
export function SchedulesTable() {
  const timeZone = useOrgTimezone();
  const mayFile = useCan("APPROVE_PAYROLL");

  const allRuns = useApprovedRuns();
  const [pick, setPick] = useState<{
    year?: number | undefined;
    month?: number | "all" | undefined;
    runId?: string | undefined;
  }>({});
  const [viewing, setViewing] = useState<ApiStatutorySchedule | null>(null);
  const [filing, setFiling] = useState<ApiStatutorySchedule | null>(null);
  const file = useDownload();

  const years = uniqueSorted(
    allRuns.runs.map((run) => Number(run.period.slice(0, 4))),
  );
  const year =
    pick.year !== undefined && years.includes(pick.year)
      ? pick.year
      : (years[0] ?? null);
  const months = uniqueSorted(
    allRuns.runs
      .filter((run) => Number(run.period.slice(0, 4)) === year)
      .map((run) => Number(run.period.slice(5, 7))),
  );
  const month: number | "all" =
    typeof pick.month === "number" && months.includes(pick.month)
      ? pick.month
      : "all";

  const scoped = useApprovedRuns({
    ...(year !== null ? { year } : {}),
    ...(month !== "all" ? { month } : {}),
  });
  const selectedRun =
    scoped.runs.find((run) => run.id === pick.runId) ?? scoped.runs[0] ?? null;

  const state = useStatutorySchedules(
    selectedRun ? { runId: selectedRun.id, period: selectedRun.period } : null,
  );

  const picker =
    allRuns.runs.length > 0 ? (
      <RunPicker
        years={years}
        year={year}
        onYear={(next) => setPick({ year: next })}
        months={months}
        month={month}
        onMonth={(next) => setPick({ year: year ?? undefined, month: next })}
        runs={scoped.runs}
        runId={selectedRun?.id ?? null}
        onRun={(runId) => setPick({ year: year ?? undefined, month, runId })}
        loading={scoped.loading}
      />
    ) : null;

  if (!state.available) {
    return <EmptyState plain title="Nothing to file in the demo" />;
  }

  const toFile = state.schedules.filter((row) => row.filedAt === null);
  const owed = toFile.reduce((sum, row) => sum + row.amountKobo, 0);
  const nextDue = toFile.map((row) => row.dueDate).sort()[0];

  const page = (body: ReactNode) => (
    <div className="flex flex-col gap-8">
      <LedgerHead
        title={
          state.period ? `${periodLabel(state.period)} payroll` : "To file"
        }
        figure={
          state.schedules.length === 0 ? null : toFile.length === 0 ? (
            <p className="text-h1 text-ink">All filed</p>
          ) : (
            <Money amount={naira(owed)} decimals quietKobo size="figure" />
          )
        }
        subline={
          toFile.length > 0 && (
            <>
              <StatusLine tone="waiting" strong>
                {toFile.length} to file
              </StatusLine>
              {nextDue && <span>First due {formatDay(nextDue)}</span>}
            </>
          )
        }
        action={picker}
      />
      {body}
    </div>
  );

  /* The one loading and failure rule, as a gate. */
  if (state.loading || state.error) {
    return page(
      <LoadState
        loading={state.loading}
        error={state.error}
        subject="what there is to file"
        onRetry={state.reload}
        skeleton="table"
      >
        {null}
      </LoadState>,
    );
  }

  if (state.schedules.length === 0) {
    return page(
      <EmptyState
        plain
        icon={<Landmark aria-hidden="true" />}
        title="Nothing to file"
        {...(state.runId
          ? {}
          : { description: "It shows here once a payroll is approved." })}
      />,
    );
  }

  /* An earlier month's schedule still not filed is listed too, and says which
     month it is for (U33). */
  const earlier = (row: { period: string }) =>
    state.period !== null && row.period !== state.period;

  const due = (row: ApiStatutorySchedule) => (
    <>
      <span className="inline-flex items-center gap-1.5 text-ink">
        {formatDay(row.dueDate)}
        {!row.dueDateConfirmed && (
          <InfoTooltip label="Why this date" text={row.dueDateBasis} />
        )}
      </span>
      <span className="block text-meta text-muted">
        {dueIn(row.dueDate, timeZone)}
      </span>
    </>
  );
  const filed = (row: ApiStatutorySchedule) => (
    <span title={row.reference ?? undefined}>
      <StatusLine tone="good">Filed</StatusLine>
    </span>
  );
  const actions = (row: ApiStatutorySchedule) => (
    <div className="flex items-center justify-end gap-2">
      {row.filedAt === null && mayFile && (
        <Button variant="outline" size="sm" onClick={() => setFiling(row)}>
          Mark as filed
        </Button>
      )}
      <RowActions
        label={`More for ${KIND_LABEL[row.kind]}, ${row.recipient}`}
        items={[
          {
            label: `See ${String(row.employeeCount)} ${row.employeeCount === 1 ? "person" : "people"}`,
            icon: <Users />,
            onSelect: () => setViewing(row),
          },
          {
            label: "Download schedule",
            icon: <Download />,
            disabled: file.busy,
            onSelect: () => void file.run(() => statutory.file(row.id)),
          },
        ]}
      />
    </div>
  );

  return page(
    <>
      <div className="hidden sm:block">
        <TableWrap className={LEDGER_TABLE}>
          <THead>
            <TH>Goes to</TH>
            <TH align="right">People</TH>
            <TH align="right">Amount</TH>
            <TH>Due</TH>
            <TH>
              <span className="sr-only-focusable">Actions</span>
            </TH>
          </THead>
          <TBody>
            {state.schedules.map((row) => (
              <TR key={row.id}>
                <TDPrimary
                  title={row.recipient}
                  subtitle={
                    earlier(row)
                      ? `${KIND_LABEL[row.kind]}, ${periodLabel(row.period)}`
                      : KIND_LABEL[row.kind]
                  }
                />
                <TD align="right" className="tabular">
                  {row.employeeCount}
                </TD>
                <TD align="right" className="tabular font-medium text-ink">
                  {formatKobo(row.amountKobo)}
                </TD>
                <TD>{row.filedAt ? filed(row) : due(row)}</TD>
                <TD>{actions(row)}</TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </div>

      <ul className="divide-y divide-line border-y border-line sm:hidden">
        {state.schedules.map((row) => (
          <li key={row.id} className="flex flex-col gap-3 py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-ink">
                  {row.recipient}
                </p>
                <p className="text-meta text-muted">
                  {KIND_LABEL[row.kind]}
                  {earlier(row) ? `, ${periodLabel(row.period)}` : ""}
                </p>
              </div>
              <span className="tabular shrink-0 text-body-sm font-medium text-ink">
                {formatKobo(row.amountKobo)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-body-sm">
              <div>{row.filedAt ? filed(row) : due(row)}</div>
              {actions(row)}
            </div>
          </li>
        ))}
      </ul>

      <FileDialog
        schedule={filing}
        onClose={() => setFiling(null)}
        onFiled={state.reload}
      />
      {viewing && (
        <PeoplePanel schedule={viewing} open onClose={() => setViewing(null)} />
      )}
    </>,
  );
}

/** Newest first, without repeats. Years and months are both sorted this way. */
function uniqueSorted(values: number[]): number[] {
  return [...new Set(values)].sort((a, b) => b - a);
}

/**
 * Record that a remittance was filed, with its receipt number.
 *
 * The number is required, here and by the API: it is what somebody asks for.
 */
function FileDialog({
  schedule,
  onClose,
  onFiled,
}: {
  schedule: ApiStatutorySchedule | null;
  onClose: () => void;
  onFiled: () => void;
}) {
  /* The last one stays drawn while the dialog fades out. */
  const [kept, setKept] = useState(schedule);
  if (schedule && schedule !== kept) setKept(schedule);
  const session = useOpenSession(schedule !== null);
  return kept ? (
    <FileForm
      key={session}
      open={schedule !== null}
      schedule={kept}
      onClose={onClose}
      onFiled={onFiled}
    />
  ) : null;
}

function FileForm({
  open,
  schedule,
  onClose,
  onFiled,
}: {
  open: boolean;
  schedule: ApiStatutorySchedule;
  onClose: () => void;
  onFiled: () => void;
}) {
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (reference.trim() === "" || saving) return;
    setSaving(true);
    setError(null);
    try {
      await statutory.markFiled(schedule.id, reference.trim());
      onFiled();
      onClose();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${KIND_LABEL[schedule.kind]} to ${schedule.recipient}`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={reference.trim() === ""}
            onClick={() => void save()}
          >
            Mark as filed
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Money
          amount={naira(schedule.amountKobo)}
          decimals
          quietKobo
          className="text-h3 text-ink"
        />
        <Field label="Receipt or reference number">
          <Input
            autoFocus
            autoComplete="off"
            value={reference}
            onChange={(event) => {
              setReference(event.target.value);
              setError(null);
            }}
          />
        </Field>
        {error && (
          <p role="alert" className="text-body-sm text-warning-text">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
