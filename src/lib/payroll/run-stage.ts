import type { PayrollRun, Payslip, RunApproval } from "@/lib/api/payroll";

/**
 * Where a payroll is, and the one thing to do next.
 *
 * The home page and the run page both draw from this, so they cannot disagree
 * about whose turn it is.
 */
export type RunStage =
  /** Something has to be fixed before anybody can approve it. */
  | "fix"
  /** Ready, and this reader has to send it to somebody else. */
  | "send"
  /** Somebody else's turn. */
  | "waiting"
  /** This reader can approve it. */
  | "approve"
  /** Approved. Nobody has been paid. */
  | "pay"
  | "paid";

export type StageInput = {
  run: Pick<PayrollRun, "status" | "preparedAt"> & {
    approval?: RunApproval | null;
  };
  /** How many things stop it being approved. */
  blockers: number;
  canPrepare: boolean;
  canApprove: boolean;
  /** The reader's employee id, or their user id when they have no record. */
  me: string | null;
};

/** The figures were worked out again after it was sent. */
export function changedSinceSent(run: StageInput["run"]): boolean {
  const sentAt = run.approval?.sentAt;
  return Boolean(sentAt && run.preparedAt && run.preparedAt > sentAt);
}

export function runStage({
  run,
  blockers,
  canPrepare,
  canApprove,
  me,
}: StageInput): RunStage {
  if (run.status === "PAID") return "paid";
  if (run.status === "APPROVED") return "pay";
  if (blockers > 0) return "fix";
  /* An API that does not say who may approve is taken at the permission. */
  const mine =
    canApprove &&
    (!run.approval ||
      run.approval.approvers.some((person) => person.id === me));
  if (mine) return "approve";
  if (!canPrepare) return "waiting";
  return run.approval?.sentAt && !changedSinceSent(run) ? "waiting" : "send";
}

/** "Tunde Bakare", "Tunde Bakare or Ada Obi", "one of 4 approvers". */
export function approverNames(approval?: RunApproval | null): string | null {
  const names = approval?.approvers.map((person) => person.name) ?? [];
  if (names.length === 0) return null;
  if (names.length <= 2) return names.join(" or ");
  return `one of ${String(names.length)} approvers`;
}

/* ---------------------------------------------------------- which month */

function shift(period: string, months: number): string {
  const [year = 0, month = 1] = period.split("-").map(Number);
  const index = year * 12 + (month - 1) + months;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export const nextPeriod = (period: string): string => shift(period, 1);

export const isOpenRun = (run: { status: string }) =>
  run.status === "DRAFT" || run.status === "IN_REVIEW";

/** Another month still open, which stops this one being started. */
export function openElsewhere(
  runs: readonly PayrollRun[],
  period: string,
): PayrollRun | null {
  return (
    runs
      .filter((run) => isOpenRun(run) && run.period !== period)
      .sort((a, b) => a.period.localeCompare(b.period))[0] ?? null
  );
}

/**
 * The month nobody has run yet that comes next.
 *
 * The month after the last one, unless that leaves a gap: a company that last
 * ran payroll in August is not asked for September in December.
 */
export function periodToRun(
  runs: readonly PayrollRun[],
  currentPeriod: string,
): string {
  const latest = runs
    .filter((run) => run.status !== "CANCELLED")
    .map((run) => run.period)
    .sort()
    .at(-1);
  if (!latest) return currentPeriod;
  const next = nextPeriod(latest);
  return next < shift(currentPeriod, -1) ? currentPeriod : next;
}

/** The payroll everybody was paid on, not a bonus or a settlement beside it. */
export const isMainRun = (run: { sequence?: number | null }): boolean =>
  (run.sequence ?? 1) === 1;

/** Newest month first, and in each month its main payroll before the extra ones. */
export function mainFirst<
  T extends { period: string; sequence?: number | null },
>(runs: readonly T[]): T[] {
  return [...runs].sort(
    (a, b) =>
      b.period.localeCompare(a.period) || (a.sequence ?? 1) - (b.sequence ?? 1),
  );
}

/** The other payrolls of this one's month, for listing under it. */
export function extrasBeside(
  run: PayrollRun,
  runs: readonly PayrollRun[],
): PayrollRun[] {
  if (!isMainRun(run)) return [];
  return mainFirst(
    runs.filter(
      (other) =>
        other.id !== run.id &&
        other.period === run.period &&
        other.status !== "CANCELLED",
    ),
  );
}

/**
 * The one payroll the home page is about.
 *
 * An open one first, oldest first, because the API will not start another month
 * while it is open. Then this month's, then the month that has not been run.
 *
 * It is always the month's main payroll where there is one. A bonus for one
 * person, still open or not yet paid, used to take the page from the payroll that
 * paid everybody; it is listed under it instead (`extrasBeside`).
 */
export function focusOf(
  runs: readonly PayrollRun[],
  currentPeriod: string,
): { run: PayrollRun } | { run: null; period: string } {
  const mainOf = (run: PayrollRun): PayrollRun =>
    runs.find(
      (other) =>
        other.period === run.period &&
        isMainRun(other) &&
        other.status !== "CANCELLED",
    ) ?? run;

  const open = runs.filter(isOpenRun).sort(
    (a, b) =>
      /* A main payroll waiting is the bigger thing, whatever its month. */
      Number(isMainRun(b)) - Number(isMainRun(a)) ||
      a.period.localeCompare(b.period) ||
      (a.sequence ?? 1) - (b.sequence ?? 1),
  )[0];
  if (open) return { run: mainOf(open) };

  const period = periodToRun(runs, currentPeriod);
  if (period <= currentPeriod) return { run: null, period };

  const latest = mainFirst(
    runs.filter((run) => run.status === "APPROVED" || run.status === "PAID"),
  )[0];
  return latest ? { run: latest } : { run: null, period };
}

/** The month before, to compare against: approved or paid, never an extra run. */
export function previousRun(
  runs: readonly PayrollRun[],
  period: string,
): PayrollRun | null {
  return (
    runs
      .filter(
        (run) =>
          run.period < period &&
          (run.sequence ?? 1) === 1 &&
          (run.status === "APPROVED" || run.status === "PAID"),
      )
      .sort((a, b) => b.period.localeCompare(a.period))[0] ?? null
  );
}

/* ----------------------------------------------------- since last month */

export type PayChange = {
  employeeId: string;
  name: string;
  /** Null for somebody who was not on the other month. */
  beforeKobo: number | null;
  afterKobo: number | null;
};

export type RunChanges = {
  joined: PayChange[];
  left: PayChange[];
  changed: PayChange[];
  netDeltaKobo: number;
};

/** What is different from the month before, person by person, on net pay. */
export function changesSince(
  now: readonly Payslip[],
  before: readonly Payslip[],
): RunChanges {
  const was = new Map(before.map((slip) => [slip.employeeId, slip]));
  const is = new Set(now.map((slip) => slip.employeeId));
  const row = (slip: Payslip, from: number | null, to: number | null) => ({
    employeeId: slip.employeeId,
    name: slip.name,
    beforeKobo: from,
    afterKobo: to,
  });
  const total = (slips: readonly Payslip[]) =>
    slips.reduce((sum, slip) => sum + slip.netKobo, 0);

  return {
    joined: now
      .filter((slip) => !was.has(slip.employeeId))
      .map((slip) => row(slip, null, slip.netKobo)),
    left: before
      .filter((slip) => !is.has(slip.employeeId))
      .map((slip) => row(slip, slip.netKobo, null)),
    changed: now
      .flatMap((slip) => {
        const old = was.get(slip.employeeId);
        return old && old.netKobo !== slip.netKobo
          ? [row(slip, old.netKobo, slip.netKobo)]
          : [];
      })
      .sort(
        (a, b) =>
          Math.abs((b.afterKobo ?? 0) - (b.beforeKobo ?? 0)) -
          Math.abs((a.afterKobo ?? 0) - (a.beforeKobo ?? 0)),
      ),
    netDeltaKobo: total(now) - total(before),
  };
}
