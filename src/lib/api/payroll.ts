"use client";

import { formatMoney } from "@/components/ui/money-format";
import { request, requestPaged } from "./client";

/**
 * The payroll endpoints, and the money boundary for them.
 *
 * ## What the API actually sends, which is not what you would guess
 *
 * `HANDOVER.md` says "money crosses the API as integer kobo". That is true of
 * the *computed* shapes — `GET /preview` and the `discrepancies` on a prepare
 * both speak kobo, and their fields carry a `Kobo` suffix to say so. It is
 * **not** true of a stored run or a stored payslip: those are Prisma
 * `Decimal(_, 2)` columns holding **naira**, and Prisma's `Decimal.toJSON` is
 * its `toString`, so they arrive as decimal *strings* — `"1850000.00"`.
 *
 * Two representations of money in one response is exactly the situation that
 * produces a figure out by a factor of a hundred, so this file is the only
 * place either of them is read. Everything it returns is integer kobo, named
 * with a `Kobo` suffix, and `naira()` below is the single conversion back out
 * for rendering. Nothing downstream multiplies or divides money.
 *
 * ## Why the decimal string is parsed rather than multiplied
 *
 * `Number("1850000.00") * 100` is a float multiply, and float multiplies are
 * how `0.1 + 0.2 !== 0.3` gets into a payroll total. `koboFromDecimal` splits
 * the string on the point and works in integers, so the value never passes
 * through a float at all. The backend's own `toKobo(String(value))` seam takes
 * the same precaution for the same reason.
 *
 * ## The endpoints
 *
 * | Call | Meaning |
 * |---|---|
 * | `GET /payroll/runs` | list, newest period first |
 * | `GET /payroll/runs/:id` | one run with its payslips and open exceptions |
 * | `POST /payroll/runs` | **prepare** — re-runnable, settles nothing |
 * | `POST /payroll/runs/:id/approve` | the one-way door |
 * | `POST /payroll/runs/:id/cancel` | back out of a draft |
 * | `GET /payroll/preview` | one payslip computed live, saving nothing |
 *
 * `GET /runs` is **not** the paged envelope every other list endpoint uses — it
 * answers `{ runs, total }` inside the usual `{ data }` wrapper, so it goes
 * through `request` rather than `requestPaged`. Worth knowing before you reach
 * for `.meta`.
 */

/* ------------------------------------------------------------------- money */

/**
 * A Prisma `Decimal` in naira → integer kobo.
 *
 * Accepts the number form too, because a JSON body is not required to keep
 * Decimal a string and a future serialiser might not.
 */
export function koboFromDecimal(value: string | number): number {
  const text = typeof value === "number" ? value.toFixed(2) : value.trim();
  const negative = text.startsWith("-");
  const digits = negative ? text.slice(1) : text;
  const [whole = "0", fraction = ""] = digits.split(".");
  /* Pad rather than parse: `"5"` is fifty kobo, not five. */
  const kobo = Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2));
  return negative ? -kobo : kobo;
}

/**
 * Kobo → naira, for a component that renders money.
 *
 * The only division by a hundred in the payroll surface. Screens call this;
 * they never write `/ 100`, because a stray `/ 100` is invisible in review and
 * a missing one is a hundredfold error on a payment file.
 */
export const naira = (kobo: number): number => Math.round(kobo) / 100;

/**
 * Kobo as a figure somebody can reconcile against a bank statement.
 *
 * Thousands separators and exactly two decimals, never abbreviated. `₦93.0m`
 * is fine on a marketing page and useless when the question is whether the
 * total matches the bank.
 */
export const formatKobo = (kobo: number): string =>
  formatMoney(naira(kobo), "NGN", { decimals: true });

/* ------------------------------------------------------------------ periods */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** `2026-08-01T00:00:00.000Z` → `2026-08`. A pay period is a month. */
export const periodKey = (isoDate: string): string => isoDate.slice(0, 7);

/** `2026-08` → `August 2026`. */
export function periodLabel(key: string): string {
  const [year, month] = key.split("-");
  const name = MONTHS[Number(month) - 1];
  return name && year ? `${name} ${year}` : key;
}

/**
 * A payroll's own label, only when it says more than its month: "August 2026
 * (August 2026)" said the month twice (UAT 23 Nov, L16: PAY-31).
 */
export function extraRunLabel(run: {
  period: string;
  label?: string | null;
}): string | null {
  const label = run.label?.trim();
  if (!label) return null;
  return label.toLowerCase() ===
    periodLabel(periodKey(run.period)).toLowerCase()
    ? null
    : label;
}

/** `2026-08-28` → `28 August 2026`, for a payslip somebody keeps. */
export function longDate(isoDate: string): string {
  const day = isoDate.slice(8, 10);
  const name = MONTHS[Number(isoDate.slice(5, 7)) - 1];
  return name ? `${Number(day)} ${name} ${isoDate.slice(0, 4)}` : isoDate;
}

/* -------------------------------------------------------------------- types */

export type PayrollRunStatus =
  "DRAFT" | "IN_REVIEW" | "APPROVED" | "PAID" | "CANCELLED";

export type ExceptionSeverity = "BLOCKER" | "WARNING";

export type PayslipLineKind = "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION";

/** A line that comes off a payslip every month without anybody typing it. */
export type RecurringDeduction = {
  code: string;
  label: string;
  /** A plan the person is enrolled in, or a standing deduction on their pay. */
  source: "benefit" | "component";
  /** Null when it is worked out as a share of pay, which only the payslip knows. */
  amountKobo: number | null;
  /** Whether this payroll leaves it off this person's payslip. */
  waived: boolean;
};

/**
 * How a period's tax schedule granted personal relief.
 *
 * Statute, keyed by date, and therefore **not** something this repo decides.
 * `ReliefRegime` in `approvehr-api/src/modules/payroll/engine.ts` is the
 * definition; the API resolves it from the run's period and sends it with each
 * payslip so a renderer never has to guess from a date. A guess here would be a
 * second copy of the 2026 cutover living in the browser, which is the shape of
 * mistake that once had four screens quoting last year's tax.
 *
 * The Consolidated Relief Allowance was a function of income and was abolished
 * on 1 January 2026. Rent relief is a function of *rent*, which somebody has to
 * declare — so it can lawfully be nil, and nil is worth saying out loud rather
 * than printing as a zero under the old regime's name.
 */
export type ReliefRegime =
  | { kind: "CONSOLIDATED_RELIEF" }
  | { kind: "RENT_RELIEF"; rateOfRent: number; capKobo: number };

/**
 * Whether a statutory deduction was worked out at all.
 *
 * `Operated` in `approvehr-api/src/modules/payroll/engine.ts` is the definition,
 * and the distinction it carries is the project's rule 3 in a type:
 *
 * - **`DEDUCTED`, and an amount of ₦0.00** — it was computed and came to
 *   nothing. Lawful and common: the first ₦800,000 a year is exempt from PAYE,
 *   so somebody on ₦60,000 a month pays none. The figure is the answer.
 * - **`NOT_OPERATED`** — there is no figure. This employer does not deduct it,
 *   so there is nothing to print, nothing to remit and no schedule to file. The
 *   amount is `0` only because net pay has to subtract something.
 *
 * Read this before rendering `payeKobo`, `pensionEmployeeKobo` or `nhfKobo`. A
 * "PAYE ₦0.00" line under a payroll that deducts no PAYE is a wrong claim, and
 * it is the same shape as the abolished-relief line that printed ₦0.00 under a
 * statute that no longer existed.
 */
export type Operated = "DEDUCTED" | "NOT_OPERATED";

/** Which of the three statutory deductions an employer operates. */
export type StatutoryOperation = {
  paye: Operated;
  pension: Operated;
  nhf: Operated;
};

/** True where the deduction was computed. Absent operation reads as computed. */
export const wasDeducted = (
  operates: StatutoryOperation | undefined,
  which: keyof StatutoryOperation,
): boolean => operates === undefined || operates[which] === "DEDUCTED";

/** One run's headline figures. Every amount is kobo. */
export type PayrollRun = {
  id: string;
  /** `YYYY-MM`. */
  period: string;
  /** `YYYY-MM-DD`. */
  payDate: string;
  status: PayrollRunStatus;
  label: string | null;
  /**
   * Which run this is within its month. 1 is the regular payroll; a second is
   * an extra one beside it. Optional so a run from before the column, or from
   * the demo, reads as the regular one.
   */
  sequence?: number;
  /** People with a payslip. Not the headcount — see `excludedCount`. */
  employeeCount: number;
  /** How many of them are paid something. Absent from an older API. */
  paidCount?: number;
  /**
   * People in the period deliberately left off it, with a reason recorded.
   *
   * Never folded into `employeeCount`, so a screen can say "9 of 10 — 1
   * excluded" rather than a bare 9. Use `headcountLabel` below rather than
   * writing that sentence again; a figure that quietly omits somebody is the
   * class of wrong claim this product exists to refuse.
   */
  excludedCount: number;
  grossKobo: number;
  netKobo: number;
  payeKobo: number;
  pensionEmployeeKobo: number;
  pensionEmployerKobo: number;
  nhfKobo: number;
  /** Gross plus employer pension. Employer pension is never inside gross. */
  totalCostKobo: number;
  preparedAt: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  /** True once the settings that computed it were frozen onto the record. */
  settingsFrozen: boolean;
  /**
   * Which statutory deductions this run operated, recorded when it was prepared.
   *
   * Not read from today's settings: the switches can move, and an approved
   * payslip has to keep saying what was true when it was computed. `totalPaye`
   * of zero under `paye: "NOT_OPERATED"` is not a tax computation.
   */
  operates: StatutoryOperation;
};

/**
 * One itemised line on a payslip.
 *
 * `kind` and `taxable` together say which of the four columns it belongs in:
 * an `EARNING` is an allowance, a `DEDUCTION` with `taxable` true came off
 * before PAYE, a `DEDUCTION` with `taxable` false came off after, and an
 * `EMPLOYER_CONTRIBUTION` is a company cost that never touches net pay.
 */
export type PayslipLine = {
  id: string;
  kind: PayslipLineKind;
  label: string;
  amountKobo: number;
  /** What was due, when pay ran out before all of it. `amountKobo` is what was taken. */
  dueAmountKobo?: number;
  taxable: boolean;
};

/**
 * A rate, and what it was charged on.
 *
 * The answer to "8% of what?", which is the whole of what somebody querying a
 * pension or housing-fund line wants. Sent by the API only where the rate
 * multiplied by the base reproduces the stored figure exactly — so a screen
 * showing this is never showing a base that did not produce the deduction.
 */
export type RateWorking = {
  /** A fraction. `0.08` for 8%. */
  rate: number;
  baseKobo: number;
  /** Equals the figure on the payslip, by construction on the API. */
  amountKobo: number;
  /** Which parts of the pay were counted, in the API's own words. */
  baseLabel: string;
};

/**
 * One staff loan as a payslip reports it. The same four figures every month, so
 * the reader can follow a loan down: what was lent, what was owed coming in,
 * what came off this month, what is left.
 */
export type PayslipLoan = {
  loanId: string;
  /** The accumulated loan: what was originally lent. Never reduced. */
  accumulatedKobo: number;
  /** New money lent this month on top of a loan still being repaid. Set only in that month. */
  addedKobo?: number;
  /** Owed at the start of this pay period, before this month's deduction. */
  balanceBeforeKobo: number;
  /** This month's instalment. */
  deductionKobo: number;
  /** What is left once this month's deduction is taken. */
  balanceAfterKobo: number;
  /** What the schedule would take this month, whatever HR decided. */
  scheduledKobo?: number;
  /** HR set this month's deduction by hand instead of the scheduled instalment. */
  overridden?: boolean;
};

export type Payslip = {
  id: string;
  employeeId: string;
  employeeNo: string;
  name: string;
  /** Sent with one payslip and with a run's list. Absent means not sent. */
  jobTitle?: string | null;
  department?: string | null;
  /**
   * The account this payslip was paid to, from the payment itself. Null until it
   * has been paid; the staff record then says where it is going.
   */
  paidTo?: { bankName: string | null; accountNumber: string | null } | null;
  /**
   * The person and the company as they were when the payslip was approved. What a payslip prints:
   * a new job title or a new address afterwards does not rewrite one already given out. Null
   * before approval and on a payslip older than this.
   */
  issuedAs?: {
    taxState: string | null;
    company: { name: string; rcNumber: string | null; address: string };
  } | null;
  grossKobo: number;
  basicKobo: number;
  housingKobo: number;
  transportKobo: number;
  pensionEmployeeKobo: number;
  /** On top of gross. Never part of a deduction total. */
  pensionEmployerKobo: number;
  nhfKobo: number;
  taxableIncomeKobo: number;
  /**
   * The personal relief applied, monthly.
   *
   * Named for what it is rather than for the CRA, because from January 2026 it
   * is rent relief. The database column is still `consolidatedRelief` — renaming
   * a column on a legal record is a migration for cosmetics — but nothing above
   * this line has to inherit that name, and a field called
   * `consolidatedReliefKobo` holding rent relief is how a payslip ends up
   * labelled with an allowance that no longer exists.
   */
  reliefKobo: number;
  /**
   * Which regime produced `reliefKobo`.
   *
   * **Absent means unknown, not "the old one".** A caller that cannot say which
   * regime ran must not have its silence read as the CRA — the label is the
   * whole point of the field.
   */
  relief?: ReliefRegime;
  payeKobo: number;
  /**
   * Whether `payeKobo` above is a figure a human entered by hand for this one
   * period, in place of the engine's own bands. Every other figure on this
   * payslip — pension, NHF, the relief and taxable-income lines — is still the
   * engine's own, unaffected; only this one line and `netKobo`, which is
   * derived from it, take the override instead.
   */
  payeOverridden: boolean;
  /**
   * Which statutory deductions on this payslip were set by hand.
   *
   * A list rather than a flag per deduction, matching `Payslip
   * .overriddenDeductions` on the API — a third deduction costs nothing here.
   * `payeOverridden` above is the older shape and stays until PAYE folds into
   * the same enum.
   */
  overriddenDeductions?: DeductionKind[];
  /** Why it does not come from the bands. Null when `payeOverridden` is false. */
  payeOverrideReason: string | null;
  /**
   * How the tax figure above was arrived at.
   *
   * Asked for in the standup: *"more transparency regarding how the system
   * calculates tax and pension figures."* The inputs were already on this
   * object — the taxable base, the relief — and what nobody could see was the
   * **arithmetic between them**: a payslip said ₦63,950 and gave the reader no
   * way to check it.
   *
   * `paye` is **null** far more often than not, and every reason it is null is
   * a reason a band table would be a wrong claim: this employer operates no
   * PAYE, a human typed the figure by hand, the tax came to nothing, or the
   * derivation did not reproduce the charge. See `working.ts` on the API — it
   * refuses rather than offering a working it cannot stand behind, so a
   * renderer shows the table or shows nothing.
   *
   * Absent on a payslip from any list endpoint, and from an API that predates
   * this. Only `GET /payroll/payslips/:id` carries it, because only the payslip
   * document renders it.
   *
   * `pension` and `nhf` answer the other half of the same question — "8% of
   * what?" — from the run's own frozen settings where it has them, and are
   * null on the same terms. A rate that does not reproduce the deduction is
   * refused rather than shown against a base that did not produce it, which is
   * the case somebody with a pensionable allowance falls into.
   */
  workings?: {
    paye: {
      taxableAnnualKobo: number;
      reliefAnnualKobo: number;
      /** The year's tax. The band column sums to this exactly. */
      annualKobo: number;
      bands: {
        /** `null` on the open-ended top band: "and everything above". */
        widthKobo: number | null;
        /** A fraction. `0.15` for 15%. */
        rate: number;
        taxedKobo: number;
        taxKobo: number;
      }[];
    } | null;
    pension: RateWorking | null;
    nhf: RateWorking | null;
  };
  /**
   * Which statutory deductions the run that produced this payslip operated.
   *
   * Attached by the API to every payslip, for the same reason `relief` is: a
   * stored row cannot say on its own whether a zero is a computation or an
   * absence, and a renderer must not have to guess. **Absent means unknown**,
   * and `wasDeducted` reads an unknown as deducted — which is what every payslip
   * written before the switches existed actually was.
   */
  operates?: StatutoryOperation;
  /** Absent means the API did not say; empty means the person has no loan. */
  loans?: PayslipLoan[];
  /** Pre-tax plus post-tax, as one figure. `lines` is the itemised form. */
  otherDeductionsKobo: number;
  netKobo: number;
  unpaidDays: number;
  /** "Not employed 14–30 Nov" for a joiner or a leaver, else null. */
  notEmployed?: string | null;
  proratedDeductionKobo: number;
  /**
   * Days worked, when somebody entered them by hand so this person is paid by
   * the day rather than the whole month. Null means the whole month.
   */
  daysWorked: number | null;
  /** On a day rate: their days are entered, and there is no whole month to pay. */
  paidByDay?: boolean;
  /**
   * The working month the contract was divided by. Null on payslips written
   * before the API recorded it — the caller falls back to the company setting.
   */
  workingDays: number | null;
  publishedAt: string | null;
  emailedAt: string | null;
  viewedAt: string | null;
  lines: PayslipLine[];
};

/**
 * A reason a run should not go out.
 *
 * BLOCKER refuses approval; WARNING is allowed and recorded. The distinction is
 * whether the run would be *wrong* or merely *surprising* — a missing account
 * number blocks, an unconfirmed tax schedule warns.
 */
export type RunException = {
  id: string;
  employeeId: string | null;
  severity: ExceptionSeverity;
  code: string;
  message: string;
};

/**
 * Somebody deliberately left off this payroll.
 *
 * The run carries these as records as well as raising a WARNING for each, so a
 * screen can render who, why, who decided and when without parsing a sentence —
 * and can offer to put them back. A year from now this row is the whole answer
 * to "why was Grace not paid in August?", which is why the reason is required
 * and why an exclusion is never a client-side filter.
 */
export type RunExclusion = {
  id: string;
  employeeId: string;
  employeeNo: string;
  name: string;
  reason: string;
  /** Who decided. Null only where the deciding user has no employee record. */
  decidedBy: string | null;
  /** ISO instant. */
  excludedAt: string;
};

/**
 * A hand-entered PAYE figure standing in for the engine's own bands, for one
 * person on one payroll.
 *
 * Same shape as `RunExclusion`, structured rather than left for a screen to
 * parse out of the `payroll_tax_overridden` warning's message — "who set
 * this and when" belongs to an editable review row.
 */
export type OvertimeOverrideKind = "WEEKDAY" | "WEEKEND" | "PUBLIC_HOLIDAY";

/** What each kind is called on screen, and nowhere else. */
export const OVERTIME_KIND_LABEL: Record<OvertimeOverrideKind, string> = {
  WEEKDAY: "Weekday",
  WEEKEND: "Weekend",
  PUBLIC_HOLIDAY: "Public holiday",
};

export type OvertimeOverrideChange = {
  employeeId: string;
  name: string;
  minutes: number;
  kind: OvertimeOverrideKind;
  /** The multiplier the policy priced these at. Reported, never sent. */
  rate: number;
  amountKobo: number;
  /** Approved records this displaced, so a screen can say so. */
  setAsideCount: number;
  setAsideMinutes: number;
  reason: string;
  setAt: string;
  run: PreparedRun;
};

/** What somebody's month is made of, so a number of days can be priced as it is typed. */
export type DayRate = {
  workingDays: number;
  /** The amounts that shrink with the days: the contract, then each monthly allowance. */
  partsKobo: number[];
  /** Paid whatever the days: a bonus, overtime. */
  besidesKobo: number;
  /** What a day pays. */
  dailyRateKobo?: number;
  /** On a day rate, so there is no whole month to pay. Absent from an older API. */
  paidByDay?: boolean;
  /** Days they clocked in or were working away this month. Absent from an older API. */
  daysAtWork?: number;
};

/** Gross pay for that many days, rounded part by part as the payslip rounds it. */
export const grossForDays = (rate: DayRate, days: number): number =>
  rate.partsKobo.reduce(
    (total, part) =>
      total + Math.round((part * days) / Math.max(1, rate.workingDays)),
    rate.besidesKobo,
  );

export type DaysWorkedChange = {
  employeeId: string;
  name: string;
  days: number;
  /** The working month the contract is divided by for this person. */
  workingDays: number;
  /** Monthly pay ÷ `workingDays`. */
  dailyRateKobo: number;
  /** Gross after proration, as the payslip was written. */
  grossKobo: number;
  reason: string | null;
  setAt: string;
  run: PreparedRun;
};

/**
 * One named line of a bonus or a deduction.
 *
 * The reason is optional and stays optional. A company recording "Bonus" and
 * nothing else is doing something ordinary — the reason is what makes several
 * lines legible, not what makes one line valid — and the API's own schema says
 * the same, so refusing here would be the screen inventing a rule.
 */
export type AdjustmentLine = {
  id: string;
  amountKobo: number;
  reason: string | null;
  /** ISO instant. */
  at: string;
};

/** Everything one person carries on this run, for the modal that edits it. */
export type AdjustmentLines = {
  bonuses: AdjustmentLine[];
  deductions: AdjustmentLine[];
};

/**
 * One person's bonus or deduction lines, reduced to what a spreadsheet cell
 * can honestly say.
 *
 * `"many"` is not a number the sheet lost — it is the API refusing to guess.
 * More than one line means more than one reason, and collapsing them into a
 * single figure would either drop a reason or invent one. The adjustment
 * sheet leaves that person's cell alone rather than show a total nobody
 * actually recorded.
 */
export type LineSummary =
  | { state: "none" }
  | { state: "one"; amountKobo: number; reason: string | null }
  | { state: "many"; count: number };

export type LineSummaryByEmployee = Record<string, LineSummary>;

/**
 * What this run is paying somebody in overtime — hand-entered or clocked.
 *
 * Here rather than in the run wizard because two surfaces ask it: the table,
 * to decide whether to show an Overtime column a company has switched off, and
 * the adjustment sheet, to decide whether to write one. A second copy of the
 * test is how the sheet comes to disagree with the table it was downloaded
 * from — see every other note in this file about one figure, one definition.
 */
export function overtimeOn(slip: Payslip): number {
  return slip.lines
    .filter(
      (line) => line.kind === "EARNING" && line.label.startsWith("Overtime"),
    )
    .reduce((total, line) => total + line.amountKobo, 0);
}

/**
 * What a saved list came to.
 *
 * `total` is the figure the table cell shows. It comes back from the API rather
 * than being summed here for the reason every other money figure in this file
 * does: two implementations of one number are how two surfaces start disagreeing
 * about the same person. The cell reads it; nothing on this side adds it up.
 */
export type LinesSaved = {
  employeeId: string;
  name: string;
  totalKobo: number;
  run: PreparedRun;
};

/**
 * What emailing a run's payslips actually did.
 *
 * Four outcomes rather than a count, and they are kept apart because each one
 * needs a different action from a person:
 *
 * - **`noEmail`** — named. Nothing was attempted and nothing went wrong;
 *   somebody has to add an address. "1 not sent" is a number to investigate,
 *   "Chidi Obi has no email address" is one to act on.
 * - **`failed`** — tried and did not go. Named, because somebody chases these.
 * - **`alreadySent`** — the ordinary second press. Reporting it as a failure
 *   would make a working system look broken.
 */
export type PayslipSendOutcome = {
  sent: number;
  noEmail: { name: string; employeeNo: string }[];
  failed: { name: string; employeeNo: string; reason: string }[];
  alreadySent: number;
};

export type BonusChange = {
  employeeId: string;
  name: string;
  amountKobo: number;
  reason: string | null;
  awardedAt: string;
  run: PreparedRun;
};

/**
 * One row of an uploaded payroll sheet.
 *
 * **A key is present only when the file carried that column**, and holds `null`
 * only when it carried the column with the cell empty. Absent means the sheet
 * said nothing about that figure and the run keeps what it has; `null` means
 * somebody emptied a cell that arrived with a number in it, which is the only
 * way to take a figure off. See `SHEET_BLANK_RULE`.
 *
 * The optional properties are therefore load-bearing rather than convenience:
 * do not give this type defaults, and do not build one by spreading an object
 * with `undefined`s in it.
 */
export type AdjustmentUploadRow = {
  /** 1-based, header excluded — the number the spreadsheet shows. */
  row: number;
  employeeNo: string;
  payeKobo?: number | null;
  overtimeHours?: number | null;
  bonusKobo?: number | null;
  /** A named deduction added by hand. Separate from the statutory pension/
   *  NHF overrides — see the API schema's own note. */
  deductionKobo?: number | null;
  /** Per-row reason, present only when this row's cell carried one. Falls
   *  back to `AdjustmentUpload.reason` on the API side when omitted. */
  bonusReason?: string;
  deductionReason?: string;
  monthlyKobo?: number | null;
};

export type AdjustmentUpload = {
  rows: readonly AdjustmentUploadRow[];
  reason?: string;
};

/** What one row actually changed, by the sheet's own column headings. */
export type AppliedSheetRow = {
  row: number;
  employeeId: string;
  name: string;
  changed: readonly string[];
};

export type SheetOutcome = {
  applied: readonly AppliedSheetRow[];
  /** Rows carrying no figure at all. Not a problem; simply nothing to do. */
  untouched: number;
  run: PreparedRun;
};

/**
 * What the API says is wrong with an uploaded sheet.
 *
 * Arrives on a 422's `details`, and the whole sheet is refused when there is
 * one of these — so every problem in the file is named at once rather than
 * one per attempt. `ApiError.details` is `unknown`; `sheetProblems` below is
 * the one place that shape is asserted.
 */
export type SheetProblem = { row: number; column: string; problem: string };

export function sheetProblems(details: unknown): readonly SheetProblem[] {
  if (typeof details !== "object" || details === null) return [];
  const problems = (details as { problems?: unknown }).problems;
  if (!Array.isArray(problems)) return [];
  return problems.filter(
    (problem): problem is SheetProblem =>
      typeof problem === "object" &&
      problem !== null &&
      typeof (problem as SheetProblem).row === "number" &&
      typeof (problem as SheetProblem).column === "string" &&
      typeof (problem as SheetProblem).problem === "string",
  );
}

export type MonthlyPayChange = {
  employeeId: string;
  name: string;
  /** Null where nobody had ever set one — see the `missing_pay` blocker. */
  fromKobo: number | null;
  toKobo: number;
  reason: string;
  changedAt: string;
  run: PreparedRun;
};

/**
 * What changing somebody's pay from a payroll actually does, in one sentence.
 *
 * Written once and rendered wherever the control appears, for the same reason
 * `HOLIDAY_DELETE_EFFECTS` and `membershipEffect` exist: a consequence
 * described in two places drifts, and this one is the difference between an
 * adjustment and a change to somebody's contract.
 */
export const MONTHLY_PAY_EFFECT =
  "This changes their record from now on, not just this payroll. Payslips " +
  "already approved keep the figures they were approved with.";

export type RunTaxOverride = {
  id: string;
  employeeId: string;
  employeeNo: string;
  name: string;
  payeKobo: number;
  reason: string;
  /** Who entered it. Null only where the deciding user has no employee record. */
  setBy: string | null;
  /** ISO instant. */
  setAt: string;
};

/**
 * What the wallet holds against what this payroll costs.
 *
 * Four figures rather than one, because a balance alone would let two payrolls
 * approved in a morning both look affordable. `committedKobo` is everything
 * already approved or submitted and not yet gone; `availableKobo` is what a new
 * payroll may actually draw on.
 *
 * **`afterKobo` is negative when the wallet is short, and is rendered as such.**
 * "You cannot pay this" is not something somebody can act on. "You are
 * ₦1,480,000 short" is — it is the figure they take to whoever funds the
 * account. Clamping it at zero would make a ₦2m shortfall read exactly like an
 * empty wallet.
 */
export type RunFunds = {
  wallet: {
    fundedKobo: number;
    paidOutKobo: number;
    balanceKobo: number;
    committedKobo: number;
    availableKobo: number;
  };
  /** This payroll's net. */
  neededKobo: number;
  /** What would be left. Negative is the shortfall. */
  afterKobo: number;
  enough: boolean;
};

/**
 * The payment batch approval built, if it built one.
 *
 * **Null before approval, and null is not a failure.** Approval is what creates
 * it, so a run in review has none — and a run that was approved before the
 * wallet existed has none either. The screen reads the absence as "no batch
 * yet" and offers to build one, never as an error.
 */
export type RunBatch = {
  id: string;
  reference: string;
  status: string;
};

/**
 * Who can approve an open run, by the API's own rule: nobody approves a payroll
 * they prepared while somebody else could. `id` is an employee id, or a user id
 * for an account with no employee record.
 */
export type RunApproval = {
  approvers: { id: string; name: string }[];
  /** When the maker last pressed Send for approval. */
  sentAt: string | null;
  sentByName: string | null;
};

export type PayrollRunDetail = PayrollRun & {
  /** Absent from an older API, null once the run is approved or cancelled. */
  approval?: RunApproval | null;
  preparedByName?: string | null;
  approvedByName?: string | null;
  /** Whose records moved after the figures were worked out. Null when nobody's did. */
  changedSince?: { count: number; names: string[] } | null;
  payslips: Payslip[];
  exceptions: RunException[];
  exclusions: RunExclusion[];
  taxOverrides: RunTaxOverride[];
  /**
   * Absent where the caller may not see salaries, and absent offline.
   *
   * Never zeroed. A wallet showing ₦0.00 to somebody who is not allowed to know
   * the balance is a claim about the company's money, and the wrong one.
   */
  funds?: RunFunds;
  batch: RunBatch | null;
  /**
   * Whether pressing Pay could do anything.
   *
   * Two facts, held in different places, and both have to hold: the company has
   * been put on a provider by a platform admin, and the deployment has an
   * adapter registered for it. The screen used to state that no provider was
   * wired as a flat fact, so a deployment that had wired one still told
   * everybody it had not.
   *
   * Optional because an older API does not send it, and absent is not the same
   * claim as false — see the call site, which shows the bank-file explanation
   * unless this is explicitly `true`.
   */
  payoutAvailable?: boolean;
};

/**
 * A figure that does not add up.
 *
 * Already kobo on the wire — this comes from `reconcile.ts`, which works in
 * whole kobo so that exact equality is a reasonable thing to demand.
 */
export type Discrepancy = {
  code: string;
  employeeId?: string;
  message: string;
  expectedKobo: number;
  actualKobo: number;
};

export type PreparedRun = {
  runId: string;
  /** People with a payslip on the run. */
  headcount: number;
  /** People in the period left off it. `headcount + excluded` is everybody. */
  excluded: number;
  /** Non-empty means the run does not reconcile and cannot be shown as fine. */
  discrepancies: Discrepancy[];
  blockers: number;
  warnings: number;
};

/**
 * What an exclusion (or a withdrawal) changed.
 *
 * `run` is the period rebuilt, because a run is a function of the directory and
 * this run's exclusions — the totals and both counts move the moment somebody is
 * left off, and a screen that kept the old ones would show a payslip for
 * somebody it says is not being paid.
 */
export type ExclusionChange = {
  employeeId: string;
  name: string;
  reason?: string;
  excludedAt?: string;
  run: PreparedRun;
};

/**
 * What entering (or clearing) a tax override changed.
 *
 * `run` is the period rebuilt with the figure applied, same reasoning as
 * `ExclusionChange`: net pay moves the moment the figure does, and a screen
 * that kept the old totals would show a payslip disagreeing with itself.
 */
/** The statutory deductions a figure may be entered against by hand. */
export type DeductionKind = "PENSION_EMPLOYEE" | "NHF";

export type DeductionOverrideChange = {
  employeeId: string;
  name: string;
  kind: DeductionKind;
  label: string;
};

export type TaxOverrideChange = {
  employeeId: string;
  name: string;
  payeKobo?: number;
  reason?: string;
  setAt?: string;
  run: PreparedRun;
};

/** What approving settled. Loan instalments move on; claims are marked paid. */
export type ApprovedRun = {
  id: string;
  settled: { loans: number; claims: number; overtime: number };
  /**
   * The payment approval built, ready to pay or to download as a bank file.
   *
   * **Null is not a failure of the approval.** Approving is the one-way door —
   * loans settled, claims settled, figures frozen — and it completed by the
   * time the batch was attempted. A company with no bank account on file gets
   * an approved payroll and no batch, which is exactly right: the payroll is
   * correct, and there is nowhere to pay it from yet.
   */
  batch: { id: string; reference: string } | null;
  /** Why there is no batch. Null when there is one. */
  batchProblem: string | null;
};

/** `GET /preview`. Already kobo throughout — this is the engine's own shape. */
export type ComputedPayslip = {
  /**
   * Which statutory deductions the employer these settings belong to operates.
   *
   * Read before `payeKobo`, `pensionEmployeeKobo` or `nhfKobo`. Required here,
   * unlike on a stored `Payslip`, because a quote is computed now by an API that
   * always sends it.
   */
  operates: StatutoryOperation;
  contractualKobo: number;
  grossKobo: number;
  basicKobo: number;
  housingKobo: number;
  transportKobo: number;
  allowances: { code: string; label: string; amountKobo: number }[];
  allowanceTotalKobo: number;
  taxableAllowanceKobo: number;
  pensionableAllowanceKobo: number;
  pensionableKobo: number;
  pensionEmployeeKobo: number;
  pensionEmployerKobo: number;
  nhfBaseKobo: number;
  nhfKobo: number;
  preTaxDeductions: { code: string; label: string; amountKobo: number }[];
  preTaxDeductionKobo: number;
  taxableGrossKobo: number;
  taxableMonthlyKobo: number;
  consolidatedReliefMonthlyKobo: number;
  /** Which regime granted it. `RENT_RELIEF` from 2026; the CRA before. */
  reliefKind: "CONSOLIDATED_RELIEF" | "RENT_RELIEF";
  /** Rent relief applies and nothing was declared, so none was granted. */
  reliefUnclaimed: boolean;
  /**
   * How each statutory figure was arrived at.
   *
   * Not new information — the inputs are all on this object already. It is the
   * **arithmetic between them**, kept rather than discarded, so a reader can
   * check a total instead of trusting it. Asked for in the standup:
   * *"more transparency regarding how the system calculates tax and pension
   * figures."*
   *
   * `paye.bands` is **empty** where no tax was computed. Empty is not "taxed
   * at nothing" — read `operates.paye` first to know which, exactly as you
   * already must for `payeKobo`.
   *
   * `widthKobo` is `null` on the top band, meaning "and everything above".
   * `rate` is a fraction: `0.15` for 15%.
   */
  workings?: {
    paye: {
      taxableAnnualKobo: number;
      reliefAnnualKobo: number;
      bands: {
        widthKobo: number | null;
        rate: number;
        taxedKobo: number;
        taxKobo: number;
      }[];
    };
    pension: { rate: number; employerRate: number; baseKobo: number };
    nhf: { rate: number; baseKobo: number };
  };
  payeKobo: number;
  postTaxDeductions: { code: string; label: string; amountKobo: number }[];
  postTaxDeductionsKobo: number;
  /** A deduction that would not fit in net pay and carries to next month. */
  unrecoveredDeductionKobo: number;
  proratedDeductionKobo: number;
  unpaidDays: number;
  netKobo: number;
  effectiveRate: number;
};

export type PayslipPreview = {
  slip: ComputedPayslip;
  assembled: {
    employeeId: string;
    employeeNo: string;
    name: string;
    contractGrossKobo: number;
    rosteredDays: number | null;
  };
};

/* ------------------------------------------------------- company settings */

/**
 * What switching a statutory deduction off commits a company to.
 *
 * The API's own sentence, from `statutoryNotices` in
 * `approvehr-api/src/modules/payroll/engine.ts`, rendered verbatim. PAYE
 * deduction is an employer obligation under the Personal Income Tax Act and a
 * pension scheme is compulsory at fifteen employees under the Pension Reform Act
 * 2014, so the consequence is a legal statement and a locally reworded version
 * of one is how the two stop agreeing.
 *
 * `field` says which switch it belongs beside, so a settings form can put it
 * there without a lookup table of its own.
 */
export type StatutoryNotice = {
  code: "paye_not_deducted" | "pension_not_operated" | "nhf_not_deducted";
  field: "payeEnabled" | "pensionEnabled" | "nhfEnabled";
  message: string;
};

/** The stored payroll settings row. Rates are decimal strings from Postgres. */
export type PayrollSettingsRow = {
  workingDaysPerMonth: number;
  basicPercent: Decimalish;
  housingPercent: Decimalish;
  transportPercent: Decimalish;
  payeEnabled: boolean;
  pensionEnabled: boolean;
  pensionEmployeeRate: Decimalish;
  pensionEmployerRate: Decimalish;
  pensionOnBasic: boolean;
  pensionOnHousing: boolean;
  pensionOnTransport: boolean;
  nhfEnabled: boolean;
  nhfRate: Decimalish;
  nhfOnGross: boolean;
  /**
   * Whether this company awards bonuses through payroll at all.
   *
   * Not a statutory switch and not part of the arithmetic — off, the payroll
   * run drops its Bonus column and the endpoints behind it refuse. `QuoteSettings`
   * deliberately has no twin: a quote is a payslip for a salary figure, and a
   * bonus is not part of one.
   */
  bonusEnabled: boolean;
  /** False: the company pays from its own bank account with the payment schedule. */
  walletPayoutEnabled?: boolean;
  /** The company's own bonus and deduction kinds, offered as dropdown choices. */
  bonusReasons?: string[];
  deductionReasons?: string[];
  /** Whole kobo by type name, for the types that have a usual amount. */
  usualAmounts?: Partial<Record<"bonus" | "deduction", Record<string, number>>>;
  netSwingThreshold: Decimalish;
  requireBankAccount: boolean;
  requirePensionPin: boolean;
  blockNegativeNet: boolean;
};

/**
 * `GET /payroll/settings`.
 *
 * `settings` is **null** when this company has never saved a row — it has not
 * finished setup, so it has not chosen anything, and `defaults: true` says the
 * figures a screen shows come from the engine rather than from a decision
 * somebody made. Absent is not the same as "the defaults were chosen".
 */
export type ApiPayrollSettings = {
  settings: PayrollSettingsRow | null;
  defaults: boolean;
  /** People on the payroll. The pension notice names it against the threshold. */
  headcount: number;
  /** Non-empty means the stored settings could not produce a lawful payslip. */
  issues: { field: string; message: string }[];
  notices: StatutoryNotice[];
};

/** Every field optional; at least one required. Absent means "leave it alone". */
export type PayrollSettingsPatch = Partial<{
  workingDaysPerMonth: number;
  basicPercent: number;
  housingPercent: number;
  transportPercent: number;
  payeEnabled: boolean;
  pensionEnabled: boolean;
  pensionEmployeeRate: number;
  pensionEmployerRate: number;
  pensionOnBasic: boolean;
  pensionOnHousing: boolean;
  pensionOnTransport: boolean;
  nhfEnabled: boolean;
  nhfRate: number;
  nhfOnGross: boolean;
  bonusEnabled: boolean;
  walletPayoutEnabled: boolean;
  bonusReasons: string[];
  deductionReasons: string[];
  usualAmounts: Record<"bonus" | "deduction", Record<string, number>>;
  netSwingThreshold: number;
  requireBankAccount: boolean;
  requirePensionPin: boolean;
  blockNegativeNet: boolean;
}>;

/* ------------------------------------------------------------------- quotes */

/**
 * `POST /payroll/quote` — a payslip for a salary figure, attached to nobody.
 *
 * The endpoint three screens need and `/preview` cannot serve, because none of
 * them has an employee id: the settings form previewing an **unsaved** rate
 * change, and the add-an-employee form previewing a salary as it is typed.
 *
 * Until this existed those screens ran a second copy of the payroll engine in
 * the browser. That copy sat on the 2011 PAYE bands for a while after the
 * Nigeria Tax Act 2025 went into the API, so they quoted ₦63,266.67 on ₦500,000
 * a month where the answer was ₦63,950. It is deleted; this is the replacement.
 *
 * ## What you may send
 *
 * `settings` omitted means "this company's saved settings", which is what the
 * add-an-employee form wants — the figures a real run would produce. Supplying
 * it overrides them for the one call, which is what makes an unsaved change
 * previewable. **Bands are not part of it**: they are resolved from `period`,
 * because a company cannot choose its own tax brackets. Supplying settings that
 * could not produce a lawful payslip is refused with the reason, not computed.
 */
export type QuoteSettings = {
  workingDaysPerMonth: number;
  basicPercent: number;
  housingPercent: number;
  transportPercent: number;
  /** Whether this employer deducts PAYE at all. Off, the quote has no tax on it. */
  payeEnabled: boolean;
  pensionEnabled: boolean;
  pensionEmployeeRate: number;
  pensionEmployerRate: number;
  pensionOnBasic: boolean;
  pensionOnHousing: boolean;
  pensionOnTransport: boolean;
  nhfEnabled: boolean;
  nhfRate: number;
  nhfOnGross: boolean;
};

export type QuoteVariation = {
  /** One taxable, non-pensionable addition. A bonus, or overtime. */
  additionsKobo?: number;
  /** A loan instalment or an advance recovery. Never tax-deductible. */
  postTaxDeductionsKobo?: number;
  unpaidDays?: number;
  /** Declared annual rent. Absent means undeclared, which means no relief. */
  annualRentKobo?: number;
};

export type QuoteBody = {
  /** Contractual monthly gross, integer kobo. */
  grossMonthlyKobo: number;
  /** `YYYY-MM`. Omit for this month. The period picks the statute. */
  period?: string;
  settings?: QuoteSettings;
  variation?: QuoteVariation;
};

export type PayslipQuote = {
  slip: ComputedPayslip;
  period: { start: string; end: string };
  /** Which settings answered: the ones sent, or the company's saved ones. */
  settingsSource: "supplied" | "company";
  taxSchedule: {
    effectiveFrom: string;
    citation: string;
    confirmedThrough: string;
    /** Nobody has confirmed this schedule covers the period. Shown, not hidden. */
    stale: boolean;
  };
  /** Non-empty means the company's stored settings need attention first. */
  settingsIssues: { field: string; message: string }[];
};

/* ------------------------------------------------------------------ mapping */

type Decimalish = string | number;

type ApiRun = {
  id: string;
  period: string;
  payDate: string;
  status: PayrollRunStatus;
  label: string | null;
  sequence?: number;
  employeeCount: number;
  paidCount?: number;
  excludedCount: number;
  totalGross: Decimalish;
  totalNet: Decimalish;
  totalPaye: Decimalish;
  totalPensionEmployee: Decimalish;
  totalPensionEmployer: Decimalish;
  totalNhf: Decimalish;
  /* Written at prepare. Older runs answer without them, and true is what they
     were — every run that existed before the switches deducted all three. */
  deductsPaye?: boolean;
  deductsPension?: boolean;
  deductsNhf?: boolean;
  settingsSnapshot: unknown;
  preparedAt: string | null;
  approvedAt: string | null;
  paidAt: string | null;
};

type ApiPayslip = {
  id: string;
  employeeId: string;
  loans?: PayslipLoan[];
  paidTo?: Payslip["paidTo"];
  issuedAs?: Payslip["issuedAs"];
  employee: {
    employeeNo: string;
    firstName: string;
    lastName: string;
    jobTitle?: string | null;
    department?: { name: string } | null;
  };
  gross: Decimalish;
  basic: Decimalish;
  housing: Decimalish;
  transport: Decimalish;
  pensionEmployee: Decimalish;
  pensionEmployer: Decimalish;
  nhf: Decimalish;
  taxableIncome: Decimalish;
  consolidatedRelief: Decimalish;
  /**
   * Which relief regime the run's period granted.
   *
   * Optional on the wire because it is derived rather than stored, so an older
   * API answers without it. That absence has to survive as an absence — see
   * `Payslip.relief`.
   */
  relief?: ReliefRegime;
  /** Derived from the run, not stored on the payslip. See `Payslip.operates`. */
  operates?: StatutoryOperation;
  paye: Decimalish;
  /** Set once, at prepare time, from whichever `PayrollTaxOverride` existed
   *  for this person on this run. See `Payslip.payeOverridden`. */
  payeOverridden?: boolean;
  /**
   * Which statutory deductions were set by hand. See `Payslip
   * .overriddenDeductions`, which this feeds.
   *
   * Optional for the same reason `relief` and `operates` are: an older API
   * answers without it, and that silence has to survive as an absence. An
   * empty array is a different claim — "nothing was overridden" — and only the
   * API may make it.
   */
  overriddenDeductions?: DeductionKind[];
  payeOverrideReason?: string | null;
  otherDeductions: Decimalish;
  net: Decimalish;
  unpaidDays: number;
  notEmployed?: string | null;
  proratedDeduction: Decimalish;
  /** Optional on the wire: an older API answers without them. */
  daysWorked?: number | null;
  paidByDay?: boolean;
  workingDays?: number | null;
  publishedAt: string | null;
  emailedAt: string | null;
  viewedAt: string | null;
  lines: {
    id: string;
    kind: PayslipLineKind;
    label: string;
    amount: Decimalish;
    dueAmount?: Decimalish | null;
    taxable: boolean;
  }[];
};

type ApiRunDetail = ApiRun & {
  changedSince?: { count: number; names: string[] } | null;
  payslips: ApiPayslip[];
  exceptions: {
    id: string;
    employeeId: string | null;
    severity: ExceptionSeverity;
    code: string;
    message: string;
  }[];
  exclusions: {
    id: string;
    employeeId: string;
    reason: string;
    excludedAt: string;
    employee: { employeeNo: string; firstName: string; lastName: string };
    excludedBy: { firstName: string; lastName: string } | null;
    /**
     * The account behind the decision, where `excludedBy` — the employee
     * record — is null because the account has no staff record. BE-12's
     * backend half records it; older deployments omit the key, so optional.
     */
    excludedByUser?: { firstName: string; lastName: string } | null;
  }[];
  taxOverrides: {
    id: string;
    employeeId: string;
    paye: Decimalish;
    reason: string;
    setAt: string;
    employee: { employeeNo: string; firstName: string; lastName: string };
    setBy: { firstName: string; lastName: string } | null;
    /** Same pair as `excludedByUser` above, for the same reason. */
    setByUser?: { firstName: string; lastName: string } | null;
  }[];
  /* Already integer kobo on the wire — `wallet.ts` works in whole kobo so that
     exact comparison is a reasonable thing to demand of a figure that decides
     whether a payroll goes out. No `koboFromDecimal` here, deliberately. */
  funds?: RunFunds;
  batch: RunBatch | null;
  approval?: RunApproval | null;
  preparedByName?: string | null;
  approvedByName?: string | null;
};

type ApiBankRegister = {
  run: {
    id: string;
    period: string;
    status: PayrollRunStatus;
    label: string | null;
    organizationName: string;
    preparedAt: string | null;
    preparedBy: { firstName: string; lastName: string } | null;
    approvedAt: string | null;
    approvedBy: { firstName: string; lastName: string } | null;
    paidAt: string | null;
  };
  employees: {
    employeeNo: string;
    firstName: string;
    lastName: string;
    bankName: string;
    /** What a bank's bulk-payment upload calls "Destination Bank Code". Blank when unknown. */
    bankCode?: string;
    bankAccountNumber: string;
    bankAccountName: string;
    gross: string;
    basic: string;
    housing: string;
    transport: string;
    paye: string;
    pensionEmployee: string;
    pensionEmployer: string;
    nhf: string;
    otherDeductions: string;
    net: string;
    unpaidDays: number;
  }[];
  rowCount: number;
  generatedAt: string;
};

/**
 * Every calculated figure on a run, joined with unmasked bank details — a
 * document a company can hand straight to their bank, as an alternative to
 * paying through the wallet. See the API's own doc comment on
 * `payroll.bankRegister` for why this deliberately includes what
 * `payslips.csv` excludes.
 *
 * Every money field arrives already formatted (`"50000.00"`, no symbol) — the
 * same string the API's own CSV exports use — so it can go straight into an
 * `.xlsx` cell with no further conversion. Read these figures as text, never
 * through `koboFromDecimal`.
 */
export type BankRegister = {
  run: {
    id: string;
    period: string;
    status: PayrollRunStatus;
    label: string | null;
    organizationName: string;
    preparedAt: string | null;
    preparedByName: string | null;
    approvedAt: string | null;
    approvedByName: string | null;
    paidAt: string | null;
  };
  employees: ApiBankRegister["employees"];
  rowCount: number;
  generatedAt: string;
};

function toBankRegister(row: ApiBankRegister): BankRegister {
  return {
    run: {
      id: row.run.id,
      period: periodKey(row.run.period),
      status: row.run.status,
      label: row.run.label,
      organizationName: row.run.organizationName,
      preparedAt: row.run.preparedAt,
      preparedByName: nameOf(row.run.preparedBy),
      approvedAt: row.run.approvedAt,
      approvedByName: nameOf(row.run.approvedBy),
      paidAt: row.run.paidAt,
    },
    employees: row.employees,
    rowCount: row.rowCount,
    generatedAt: row.generatedAt,
  };
}

/** "First Last", or null — for the who-did-this pairs above. */
function nameOf(
  who: { firstName: string; lastName: string } | null | undefined,
): string | null {
  return who ? `${who.firstName} ${who.lastName}` : null;
}

function toRun(row: ApiRun): PayrollRun {
  const grossKobo = koboFromDecimal(row.totalGross);
  const pensionEmployerKobo = koboFromDecimal(row.totalPensionEmployer);
  return {
    id: row.id,
    period: periodKey(row.period),
    payDate: row.payDate.slice(0, 10),
    status: row.status,
    label: row.label,
    sequence: row.sequence ?? 1,
    employeeCount: row.employeeCount,
    ...(row.paidCount === undefined ? {} : { paidCount: row.paidCount }),
    excludedCount: row.excludedCount,
    grossKobo,
    netKobo: koboFromDecimal(row.totalNet),
    payeKobo: koboFromDecimal(row.totalPaye),
    pensionEmployeeKobo: koboFromDecimal(row.totalPensionEmployee),
    pensionEmployerKobo,
    nhfKobo: koboFromDecimal(row.totalNhf),
    totalCostKobo: grossKobo + pensionEmployerKobo,
    preparedAt: row.preparedAt,
    approvedAt: row.approvedAt,
    paidAt: row.paidAt,
    settingsFrozen:
      row.settingsSnapshot !== null && row.settingsSnapshot !== undefined,
    /* Defaulted to deducted, which is what a run written before these columns
       existed actually did. This is the one place a missing value is read as a
       positive: the alternative is telling somebody a historical payroll
       deducted no tax, which would be the wrong claim in every case. */
    operates: {
      paye: row.deductsPaye === false ? "NOT_OPERATED" : "DEDUCTED",
      pension: row.deductsPension === false ? "NOT_OPERATED" : "DEDUCTED",
      nhf: row.deductsNhf === false ? "NOT_OPERATED" : "DEDUCTED",
    },
  };
}

function toPayslip(row: ApiPayslip): Payslip {
  return {
    id: row.id,
    employeeId: row.employeeId,
    employeeNo: row.employee.employeeNo,
    name: `${row.employee.firstName} ${row.employee.lastName}`,
    jobTitle: row.employee.jobTitle ?? null,
    department: row.employee.department?.name ?? null,
    ...(row.paidTo ? { paidTo: row.paidTo } : {}),
    ...(row.issuedAs ? { issuedAs: row.issuedAs } : {}),
    grossKobo: koboFromDecimal(row.gross),
    basicKobo: koboFromDecimal(row.basic),
    housingKobo: koboFromDecimal(row.housing),
    transportKobo: koboFromDecimal(row.transport),
    pensionEmployeeKobo: koboFromDecimal(row.pensionEmployee),
    pensionEmployerKobo: koboFromDecimal(row.pensionEmployer),
    nhfKobo: koboFromDecimal(row.nhf),
    taxableIncomeKobo: koboFromDecimal(row.taxableIncome),
    reliefKobo: koboFromDecimal(row.consolidatedRelief),
    /* Spread rather than defaulted: no regime on the wire means the payslip
       cannot say which relief it granted, and inventing one here would put the
       old label back on a 2026 figure. */
    ...(row.relief ? { relief: row.relief } : {}),
    /* Same rule. An API that does not send it cannot say which deductions were
       operated, and `wasDeducted` treats that silence as "computed" rather than
       claiming an absence nobody reported. */
    ...(row.operates ? { operates: row.operates } : {}),
    ...(row.loans ? { loans: row.loans } : {}),
    payeKobo: koboFromDecimal(row.paye),
    /* Conditional, not `?? []`. An empty array says "nothing was set by hand",
       which is a claim about the payslip; the absence of the field says the API
       did not tell us. `adjustment-sheet.ts` reads this to decide whether a
       pension cell is a hand-set figure being carried, and a fabricated `[]`
       there is what made an overridden pension download blank. */
    ...(row.overriddenDeductions
      ? { overriddenDeductions: row.overriddenDeductions }
      : {}),
    payeOverridden: row.payeOverridden ?? false,
    payeOverrideReason: row.payeOverrideReason ?? null,
    otherDeductionsKobo: koboFromDecimal(row.otherDeductions),
    netKobo: koboFromDecimal(row.net),
    unpaidDays: row.unpaidDays,
    notEmployed: row.notEmployed ?? null,
    proratedDeductionKobo: koboFromDecimal(row.proratedDeduction),
    daysWorked: row.daysWorked ?? null,
    ...(row.paidByDay ? { paidByDay: true } : {}),
    workingDays: row.workingDays ?? null,
    publishedAt: row.publishedAt,
    emailedAt: row.emailedAt,
    viewedAt: row.viewedAt,
    lines: row.lines.map((line) => ({
      id: line.id,
      kind: line.kind,
      label: line.label,
      amountKobo: koboFromDecimal(line.amount),
      ...(line.dueAmount != null
        ? { dueAmountKobo: koboFromDecimal(line.dueAmount) }
        : {}),
      taxable: line.taxable,
    })),
  };
}

/* ------------------------------------------------------- paged payslip list */

export type PayslipDelivery = "not_sent" | "sent" | "opened";

/**
 * What `GET /payroll/runs/:id/payslips` accepts.
 *
 * Two parameters, not a generic three, because a payslip list is asked two
 * questions: **which month** — which is the run id in the path — and **who has
 * not got theirs**. There is no status filter, because a payslip has no status of
 * its own, and no date range, because the period *is* the run.
 */
export type PayslipListParams = {
  page?: number;
  pageSize?: number;
  /** A name or a staff number. */
  q?: string;
  delivery?: PayslipDelivery;
  sort?:
    "name" | "employeeNo" | "gross" | "net" | "paye" | "emailedAt" | "viewedAt";
  order?: "asc" | "desc";
};

/** How many payslips are in each delivery state, across the whole run. */
export type PayslipCounts = { notSent: number; sent: number; opened: number };

type PayslipMetaExtra = { counts: PayslipCounts };

export type PayslipPage = {
  payslips: Payslip[];
  /** The server's total under this filter. Never the length of `payslips`. */
  total: number;
  counts: PayslipCounts;
};

/**
 * Just enough of a run to place a payslip in time — the period it paid, when,
 * and whether it is still a draft. Not the full `PayrollRun`: a single payslip
 * has no business computing the run's totals to answer "when was this paid".
 */
export type PayslipRunSummary = {
  id: string;
  period: string;
  payDate: string;
  status: PayrollRunStatus;
};

/** One of an employee's own payslips, with the run it belongs to attached —
 *  their own history has no "which month" picker to hang the period on. */
export type OwnPayslip = Payslip & { run: PayslipRunSummary };

type ApiPayslipWithRun = ApiPayslip & { run: PayslipRunSummary };

/* ---------------------------------------------------------------- endpoints */

export const payrollApi = {
  runs: async (
    params: {
      take?: number;
      skip?: number;
      year?: number;
      month?: number;
    } = {},
    signal?: AbortSignal,
  ): Promise<{ runs: PayrollRun[]; total: number }> => {
    const result = await request<{ runs: ApiRun[]; total: number }>(
      "/payroll/runs",
      {
        query: {
          take: params.take ?? 24,
          skip: params.skip ?? 0,
          ...(params.year !== undefined ? { year: params.year } : {}),
          ...(params.month !== undefined ? { month: params.month } : {}),
        },
        ...(signal ? { signal } : {}),
      },
    );
    return { runs: result.runs.map(toRun), total: result.total };
  },

  run: async (id: string, signal?: AbortSignal): Promise<PayrollRunDetail> => {
    const row = await request<ApiRunDetail>(`/payroll/runs/${id}`, {
      ...(signal ? { signal } : {}),
    });
    return {
      ...toRun(row),
      payslips: row.payslips.map(toPayslip),
      exceptions: row.exceptions.filter(
        (exception) => !STATUTORY_SWITCH_CODES.has(exception.code),
      ),
      exclusions: row.exclusions.map((row) => ({
        id: row.id,
        employeeId: row.employeeId,
        employeeNo: row.employee.employeeNo,
        name: `${row.employee.firstName} ${row.employee.lastName}`,
        reason: row.reason,
        /* The employee record where one exists, else the account — a decision
           made by an administrator with no staff record is still a decision
           with a name on it, and "Decided by" rendering nothing was the gap
           BE-12 closed. Null only when the deployment recorded neither. */
        decidedBy: nameOf(row.excludedBy ?? row.excludedByUser),
        excludedAt: row.excludedAt,
      })),
      taxOverrides: row.taxOverrides.map((row) => ({
        id: row.id,
        employeeId: row.employeeId,
        employeeNo: row.employee.employeeNo,
        name: `${row.employee.firstName} ${row.employee.lastName}`,
        payeKobo: koboFromDecimal(row.paye),
        reason: row.reason,
        setBy: nameOf(row.setBy ?? row.setByUser),
        setAt: row.setAt,
      })),
      /* `compact`-style: present when the API sent it, absent otherwise.
         Spreading `funds: row.funds` unconditionally would put an explicit
         `undefined` on the object, which `exactOptionalPropertyTypes` refuses
         and which reads on a screen as a figure that arrived empty rather than
         one that never arrived. */
      ...(row.funds ? { funds: row.funds } : {}),
      batch: row.batch ?? null,
      ...(row.approval !== undefined ? { approval: row.approval } : {}),
      preparedByName: row.preparedByName ?? null,
      approvedByName: row.approvedByName ?? null,
      changedSince: row.changedSince ?? null,
    };
  },

  /**
   * A bank-actionable register for a run that has been prepared: every
   * calculated payslip figure joined with unmasked bank details, for handing
   * straight to a bank. See `BankRegister`'s own doc comment.
   */
  bankRegister: async (
    id: string,
    signal?: AbortSignal,
  ): Promise<BankRegister> => {
    const row = await request<ApiBankRegister>(
      `/payroll/runs/${id}/bank-register`,
      { ...(signal ? { signal } : {}) },
    );
    return toBankRegister(row);
  },

  /**
   * One run's payslips, filtered, sorted and paged **by the API**.
   *
   * Not the same read as `run(id)`, and the difference matters. `run` nests every
   * payslip with every line — right for the wizard, which needs the whole period
   * at once, and a multi-megabyte response for a company of two thousand. This is
   * the read a *table* makes.
   *
   * `counts` rides on `meta` and is the server's count of each delivery state
   * across the whole run under the current search. That is the only honest source
   * for the three figures above the distribution table: counting the array in
   * hand made "Not sent: 0" mean "none on this page".
   */
  payslips: async (
    runId: string,
    params: PayslipListParams = {},
    signal?: AbortSignal,
  ): Promise<PayslipPage> => {
    const result = await requestPaged<ApiPayslip, PayslipMetaExtra>(
      `/payroll/runs/${runId}/payslips`,
      {
        query: { ...params },
        ...(signal ? { signal } : {}),
      },
    );
    return {
      payslips: result.data.map(toPayslip),
      total: result.meta.total,
      counts: result.meta.counts,
    };
  },

  /**
   * Prepare, or re-prepare, a period.
   *
   * Safe to press twice. It replaces the payslips on a draft rather than adding
   * to them, and it settles nothing in any other module — that is what makes
   * "run it, read the exceptions, fix a bank account, run it again" the normal
   * loop rather than something to be nervous about.
   */
  prepare: (body: {
    period: string;
    payDate: string;
    label?: string;
    /**
     * Start an extra run beside a month that already has one — a final
     * settlement, a bonus, a correction to a month already approved.
     *
     * It always makes a **new** run rather than resuming an open one: "prepare
     * off-cycle" that resumed whichever extra run happened to be open would
     * mean somebody adding a bonus silently overwrites a settlement.
     */
    offCycle?: boolean;
    /** With `offCycle`: who it is for. Nobody else is on it. */
    employeeIds?: string[];
    /** Work on a specific run in the month. 1 is the regular payroll. */
    runSequence?: number;
  }) => request<PreparedRun>("/payroll/runs", { method: "POST", body }),

  /**
   * The one-way door. Freezes the settings and settles loans and claims.
   *
   * `netKobo` is the figure on the button. If the payroll moved since it was read, in another
   * tab or by somebody else, the API refuses rather than approving a figure nobody saw.
   */
  approve: (id: string, seen: { netKobo?: number } = {}) =>
    request<ApprovedRun>(`/payroll/runs/${id}/approve`, {
      method: "POST",
      body: seen,
    }),

  cancel: (id: string) =>
    request<{ id: string }>(`/payroll/runs/${id}/cancel`, { method: "POST" }),

  /**
   * Email the payslips on a run.
   *
   * Only an approved run — the API refuses a draft, because `prepare` deletes
   * and rebuilds every payslip and an email cannot be taken back.
   *
   * `resend` defaults to false, so the common press ("send the ones that have
   * not gone") cannot re-mail a whole company by being pressed twice.
   */
  sendPayslips: (
    id: string,
    body: { employeeIds?: string[]; resend?: boolean } = {},
  ) =>
    request<PayslipSendOutcome>(`/payroll/runs/${id}/payslips/send`, {
      method: "POST",
      body,
    }),

  /**
   * Leaves somebody off this payroll, with the reason on the record.
   *
   * `RUN_PAYROLL`, same as preparing, because it is part of working a period up
   * rather than releasing it. It **rebuilds the period** — the response carries
   * the new `PreparedRun`, so a screen reloads from that rather than guessing
   * what the totals became.
   */
  /** `reason` is optional — see `PayrollExclusion.reason`. Omit it rather than
   *  sending an empty string: the API's floor refuses a token answer, not an
   *  absent one. */
  exclude: (id: string, body: { employeeId: string; reason?: string }) =>
    request<ExclusionChange>(`/payroll/runs/${id}/exclusions`, {
      method: "POST",
      body,
    }),

  /** Puts them back. Whatever blocked them returns with them. */
  putBack: (id: string, employeeId: string) =>
    request<ExclusionChange>(`/payroll/runs/${id}/exclusions/${employeeId}`, {
      method: "DELETE",
    }),

  /**
   * Enters somebody's PAYE by hand for this one payroll, in place of the
   * engine's own bands. Upserts — entering a second figure while one already
   * exists corrects it rather than refusing. `alsoStanding` also opens this
   * person's PAYE editable by default on future runs.
   */
  setTaxOverride: (
    id: string,
    body: {
      employeeId: string;
      payeKobo: number;
      reason?: string;
      alsoStanding?: boolean;
    },
  ) =>
    request<TaxOverrideChange>(`/payroll/runs/${id}/tax-overrides`, {
      method: "POST",
      body,
    }),

  /**
   * A pension or NHF figure entered by hand for one person on this run.
   *
   * `kind` travels in the body rather than the path because one control edits
   * either line — a route per deduction is a route to add every time the list
   * grows.
   */
  setDeductionOverride: (
    id: string,
    body: {
      employeeId: string;
      kind: DeductionKind;
      amountKobo: number;
      reason?: string;
    },
  ) =>
    request<DeductionOverrideChange>(
      `/payroll/runs/${id}/deduction-overrides`,
      { method: "POST", body },
    ),

  /** Puts one deduction back to the engine's own figure for this period. */
  clearDeductionOverride: (
    id: string,
    employeeId: string,
    kind: DeductionKind,
  ) =>
    request<DeductionOverrideChange>(
      `/payroll/runs/${id}/deduction-overrides/${employeeId}/${kind}`,
      { method: "DELETE" },
    ),

  /** Clears this period's hand-entered PAYE. The next figure comes from the
   *  bands again. Does not touch the standing preference. */
  clearTaxOverride: (id: string, employeeId: string) =>
    request<TaxOverrideChange>(
      `/payroll/runs/${id}/tax-overrides/${employeeId}`,
      {
        method: "DELETE",
      },
    ),

  /**
   * Overtime hours entered by hand for one person on this run.
   *
   * **Hours and a kind, never a rate.** The multiplier is the company's own
   * overtime policy, applied server-side — so a typed Saturday hour and a
   * clocked one are worth the same. There is deliberately no field to send one.
   *
   * Replaces whatever the clock produced for that person in that period. The
   * displaced records stay approved and unpaid, and the rebuilt run carries a
   * warning naming them.
   */
  setOvertimeOverride: (
    id: string,
    body: {
      employeeId: string;
      hours: number;
      kind: OvertimeOverrideKind;
      /** Optional — see `PayrollTaxOverride.reason` on the API. */
      reason?: string;
    },
  ) =>
    request<OvertimeOverrideChange>(`/payroll/runs/${id}/overtime-overrides`, {
      method: "POST",
      body,
    }),

  /** The maker says the run is ready: the approvers are told, once. */
  submitForApproval: (id: string) =>
    request<{ runId: string; told: number }>(
      `/payroll/runs/${id}/submit-for-approval`,
      { method: "POST" },
    ),

  /** Every loan on the run as its payslip reports it. Nobody without a loan appears. */
  runLoans: (id: string) =>
    request<{ employeeId: string; loans: PayslipLoan[] }[]>(
      `/payroll/runs/${id}/loans`,
    ),

  /** What one loan takes from this month's pay, in place of the scheduled instalment. */
  setLoanDeduction: (
    id: string,
    body: { loanId: string; amountKobo: number; reason?: string },
  ) =>
    request<PreparedRun>(`/payroll/runs/${id}/loan-deductions`, {
      method: "POST",
      body,
    }),

  /** Back to the scheduled instalment for this month. */
  clearLoanDeduction: (id: string, loanId: string) =>
    request<PreparedRun>(`/payroll/runs/${id}/loan-deductions/${loanId}`, {
      method: "DELETE",
    }),

  /**
   * What one person's payslip takes every month on this payroll (the HMO
   * premium, any other benefit plan, a standing deduction) and which of it this
   * payroll leaves off.
   */
  recurringDeductions: (id: string, employeeId: string) =>
    request<{ employeeId: string; lines: RecurringDeduction[] }>(
      `/payroll/runs/${id}/benefit-waivers/${employeeId}`,
    ),

  /**
   * Leaves these lines off one person's payslip on this payroll only. `codes`
   * is the whole list for the payslip, so switching one back on sends it
   * without that code.
   */
  leaveOffRecurring: (
    id: string,
    body: { employeeId: string; codes: string[]; reason?: string },
  ) =>
    request<{ employeeId: string; lines: string[]; removedKobo: number }>(
      `/payroll/runs/${id}/benefit-waivers`,
      { method: "POST", body },
    ),

  /** Puts every line back on that payslip. */
  putBackRecurring: (id: string, employeeId: string) =>
    request<PreparedRun>(`/payroll/runs/${id}/benefit-waivers/${employeeId}`, {
      method: "DELETE",
    }),

  /** Takes the typed hours off, so the clock's records pay again. */
  clearOvertimeOverride: (id: string, employeeId: string) =>
    request<PreparedRun>(
      `/payroll/runs/${id}/overtime-overrides/${employeeId}`,
      { method: "DELETE" },
    ),

  /**
   * Pays one person for the days they worked this period, not the whole
   * month. The API prorates: monthly ÷ working days × days.
   */
  setDaysWorked: (
    id: string,
    body: { employeeId: string; days: number; reason?: string },
  ) =>
    request<DaysWorkedChange>(`/payroll/runs/${id}/days-worked`, {
      method: "POST",
      body,
    }),

  /** What their month is made of on this payroll, before any day is typed. */
  dayRate: (id: string, employeeId: string, signal?: AbortSignal) =>
    request<DayRate>(`/payroll/runs/${id}/days-worked/${employeeId}`, {
      ...(signal ? { signal } : {}),
    }),

  /** Takes the typed days off, so the person is paid the whole month again. */
  clearDaysWorked: (id: string, employeeId: string) =>
    request<PreparedRun>(`/payroll/runs/${id}/days-worked/${employeeId}`, {
      method: "DELETE",
    }),

  /**
   * A one-off payment for one person on this run.
   *
   * Per run: a bonus belongs to one month, so next month starts with none. A
   * standing arrangement is a pay component, not this.
   */
  setBonus: (
    id: string,
    body: { employeeId: string; amountKobo: number; reason?: string },
  ) =>
    request<BonusChange>(`/payroll/runs/${id}/bonuses`, {
      method: "POST",
      body,
    }),

  clearBonus: (id: string, employeeId: string) =>
    request<PreparedRun>(`/payroll/runs/${id}/bonuses/${employeeId}`, {
      method: "DELETE",
    }),

  /** Every bonus and deduction line one person carries, for the modal. */
  lines: (id: string, employeeId: string, signal?: AbortSignal) =>
    request<AdjustmentLines>(`/payroll/runs/${id}/lines/${employeeId}`, {
      ...(signal ? { signal } : {}),
    }),

  /**
   * Every person's bonus and deduction summary, for the whole run in one
   * call. What `adjustment-sheet.ts` downloads into the `bonus` / `deduction`
   * columns — see `LineSummary`'s own note for why a payslip's rendered
   * lines cannot answer this instead.
   */
  lineSummary: (id: string, signal?: AbortSignal) =>
    request<{
      bonuses: LineSummaryByEmployee;
      deductions: LineSummaryByEmployee;
    }>(`/payroll/runs/${id}/lines-summary`, { ...(signal ? { signal } : {}) }),

  /**
   * Replaces every line of one kind for one person, in one call.
   *
   * Whole-list rather than an add per row and a delete per removal, and the
   * shape is the point: a modal where somebody adds two lines, edits a third
   * and removes a fourth is **one** decision, and sending it as four requests
   * makes four of them — any of which can fail on its own and leave the person
   * carrying half of what somebody meant. It also means the table's total
   * moves once instead of flickering through four intermediate figures.
   *
   * An empty list removes every line of that kind. That is the only way to
   * clear them and it is deliberate: "no lines" is a list, not a missing one.
   */
  setLines: (
    id: string,
    body: {
      employeeId: string;
      kind: "bonus" | "deduction";
      lines: readonly { amountKobo: number; reason?: string }[];
    },
  ) =>
    request<LinesSaved>(`/payroll/runs/${id}/lines`, { method: "PUT", body }),

  /** Every line of one kind on the run, to fill in the many-people form. */
  lineList: (id: string, kind: "bonus" | "deduction", signal?: AbortSignal) =>
    request<
      { employeeId: string; amountKobo: number; reason: string | null }[]
    >(`/payroll/runs/${id}/lines`, {
      query: { kind },
      ...(signal ? { signal } : {}),
    }),

  /**
   * One type of bonus or deduction, with an amount for each person. Zero takes it
   * off. Anything else they carry is left alone, and the run is rebuilt once.
   */
  setLineType: (
    id: string,
    body: {
      kind: "bonus" | "deduction";
      name: string;
      amounts: readonly { employeeId: string; amountKobo: number }[];
    },
  ) =>
    request<{ people: number; totalKobo: number }>(
      `/payroll/runs/${id}/line-types`,
      { method: "PUT", body },
    ),

  /**
   * A whole payroll's figures, from one uploaded spreadsheet.
   *
   * **Not a loop over the four routes above.** Each of those rebuilds every
   * payslip on the run when it returns, so three hundred rows would be six
   * hundred requests and six hundred rebuilds of the whole payroll. This writes
   * them all and rebuilds once, which is the only reason it exists.
   *
   * A row key is present only when the file carried that column, and `null`
   * only when it carried it blank. `parseSheet` builds the rows that way, and
   * nothing between here and the server may spread an `undefined` into one —
   * the API reads which columns a sheet carried with `in`, so a stray key would
   * clear a figure nobody mentioned.
   */
  uploadAdjustments: (id: string, body: AdjustmentUpload) =>
    request<SheetOutcome>(`/payroll/runs/${id}/adjustments`, {
      method: "POST",
      body,
    }),

  /**
   * Somebody's contractual monthly pay, changed from the payroll table.
   *
   * **Not an override.** The two above are figures for one run and expire with
   * the period; this writes the employment record, so it changes every future
   * payroll too. Any control that calls this has to say so — see
   * `MONTHLY_PAY_EFFECT`.
   */
  setMonthlyPay: (
    id: string,
    body: { employeeId: string; grossMonthlyKobo: number; reason: string },
  ) =>
    request<MonthlyPayChange>(`/payroll/runs/${id}/monthly-pay`, {
      method: "PATCH",
      body,
    }),

  preview: (employeeId: string, period: string, signal?: AbortSignal) =>
    request<PayslipPreview>("/payroll/preview", {
      query: { employeeId, period },
      ...(signal ? { signal } : {}),
    }),

  /**
   * A payslip for a salary figure. POST, and it still writes nothing — the body
   * is a nested object with a settings block in it, which is the only reason it
   * is not a GET.
   */
  quote: (body: QuoteBody, signal?: AbortSignal) =>
    request<PayslipQuote>("/payroll/quote", {
      method: "POST",
      body,
      ...(signal ? { signal } : {}),
    }),

  /**
   * One employee's own payslip history, across every run.
   *
   * The self-service read: the API accepts this without `VIEW_SALARIES` when
   * the id is the caller's own. See `payslips` above for the company register.
   */
  employeePayslips: async (
    employeeId: string,
    params: { page?: number; pageSize?: number } = {},
    signal?: AbortSignal,
  ): Promise<{ payslips: OwnPayslip[]; total: number }> => {
    const result = await requestPaged<ApiPayslipWithRun>(
      `/payroll/employees/${employeeId}/payslips`,
      { query: { ...params }, ...(signal ? { signal } : {}) },
    );
    return {
      payslips: result.data.map((row) => ({ ...toPayslip(row), run: row.run })),
      total: result.meta.total,
    };
  },

  /**
   * One payslip, by its own id.
   *
   * The owner reads this without `VIEW_SALARIES`; anybody else needs it. A 403
   * here means it exists and is somebody else's; a 404 means it does not.
   */
  payslip: async (
    id: string,
    signal?: AbortSignal,
  ): Promise<{ payslip: Payslip; run: PayslipRunSummary }> => {
    const row = await request<ApiPayslipWithRun>(`/payroll/payslips/${id}`, {
      ...(signal ? { signal } : {}),
    });
    const { run, ...slip } = row;
    return { payslip: toPayslip(slip), run };
  },

  /** The company's payroll policy, and what switching a deduction off means. */
  settings: (signal?: AbortSignal) =>
    request<ApiPayrollSettings>("/payroll/settings", {
      ...(signal ? { signal } : {}),
    }),

  /** Changes policy for the next run. Nothing before it moves — see the type. */
  updateSettings: (body: PayrollSettingsPatch) =>
    request<ApiPayrollSettings>("/payroll/settings", { method: "PATCH", body }),
};

/* ----------------------------------------------------------------- helpers */

/**
 * Where a run *is*, never what may be done to it next.
 *
 * `IN_REVIEW` read "Ready to approve", and that was a claim the API refuses:
 * approval is refused while any blocker is open, so the badge sat at the top
 * of the Check step saying ready while the exception list below it said two
 * things stop the run. It also reached employees on their own payslip index,
 * where it was a sentence about somebody else's inbox entirely.
 *
 * A status label that describes an available action has to be recomputed every
 * time the rules around it change. One that describes a state does not.
 */
export const STATUS_LABEL: Record<PayrollRunStatus, string> = {
  DRAFT: "Draft",
  IN_REVIEW: "In review",
  APPROVED: "Approved",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

/* ----------------------------------------------------------- honest counts */

/**
 * The headcount on a run, said once so three screens cannot say it differently.
 *
 * `employeeCount` is payslips. It is the right figure for "how many people were
 * paid" and the wrong figure for "how many people work here", and rendering it
 * under a label like **People** is a wrong claim the moment anybody has been
 * excluded: nine, where ten people work and one was deliberately left off, is
 * the same class of statement as a zero standing in for an absent figure.
 *
 * So: `"9 of 10 — 1 excluded"` when somebody was, and a bare `"9"` when nobody
 * was. Never a bare 9 in the first case, and never the noise of "9 of 9 — 0
 * excluded" in the second.
 */
export function headcountLabel(run: {
  employeeCount: number;
  excludedCount: number;
}): string {
  if (run.excludedCount === 0) return String(run.employeeCount);
  return (
    `${run.employeeCount} of ${run.employeeCount + run.excludedCount}` +
    `, ${run.excludedCount} excluded`
  );
}

/**
 * How many people a figure is actually divided between.
 *
 * `headcountLabel` returns "9 of 10 — 1 excluded", which is right in a `Stat`
 * where the label carries the noun and **wrong inside a sentence**: "Pay
 * ₦8,497,077.00 to 9 of 10 — 1 excluded" reads as though the money were being
 * split with somebody who is not being paid.
 *
 * This exists because that mistake has now been made twice — on the run's pay
 * button and on the payroll home — which is one more time than a local helper
 * should be allowed to be rewritten. The totals panel's badge already says
 * "43 of 47, 4 excluded", so no sentence repeats it.
 */
export function paidPeopleLabel(run: {
  employeeCount: number;
  paidCount?: number;
}): string {
  /* Somebody whose pay all went to deductions has a payslip and is not paid. */
  const paid = run.paidCount || run.employeeCount;
  return `${String(paid)} ${paid === 1 ? "person" : "people"}`;
}

/**
 * The same fact with the noun in it, for prose rather than a labelled figure.
 *
 * `headcountLabel` is for a `Stat` or a `Badge`, where the label already says
 * what is being counted. In a sentence the noun has to sit next to its number —
 * "9 of 10 payslips — 1 excluded", never "9 of 10 — 1 excluded payslips", which
 * is what appending a noun to the other helper produces and which reads as
 * though one payslip was excluded.
 */
export function payslipCountLabel(run: {
  employeeCount: number;
  excludedCount: number;
}): string {
  const noun = run.employeeCount === 1 ? "payslip" : "payslips";
  if (run.excludedCount === 0) return `${run.employeeCount} ${noun}`;
  return (
    `${run.employeeCount} of ${run.employeeCount + run.excludedCount} ${noun}` +
    `, ${run.excludedCount} excluded`
  );
}

/**
 * Which exceptions have a screen that fixes them.
 *
 * A list of problems with nowhere to go is a list somebody reads twice and
 * acts on once. Where the fix is a field on a record, the row links straight
 * at it; where it is a judgement call, it does not pretend otherwise.
 *
 * `tab` and `field` are read by the record screen and have to name a real
 * one: `field` only opens its section pre-focused when `tab` is the section
 * that field actually lives on — `grossMonthly` is on `employment`, not
 * `pay`, and a mismatched pair silently opens nothing. A code with no field
 * worth naming — a judgement call, or a fact about the whole run rather than
 * one record — links at the record, or the screen the fact is actually
 * about, and does not pretend otherwise.
 */
/**
 * The three statutory-switch WARNINGs: PAYE, pension and National Housing Fund
 * switched off for this payroll.
 *
 * Not shown. They said again, on every run, what the company chose in Settings,
 * and offered to undo it. The switches themselves are on `/settings/payroll`, and
 * what leaving one off commits a company to is on the statutory screen.
 */
const STATUTORY_SWITCH_CODES: ReadonlySet<string> = new Set([
  "paye_not_deducted",
  "pension_not_operated",
  "nhf_not_deducted",
]);

export function fixFor(
  code: string,
  employeeId: string | null,
): { href: string; label: string } | null {
  /* Not employee-scoped: a count of pending overtime across the run, not one
     person's record. The only code here answered before the `employeeId`
     gate, because it does not need one. */
  if (code === "overtime_awaiting_approval") {
    return { href: `/people/overtime`, label: "Review overtime" };
  }
  if (!employeeId) return null;
  switch (code) {
    case "missing_bank_account":
      return {
        href: `/people/${employeeId}?tab=pay&field=bankAccount`,
        label: "Add account number",
      };
    case "missing_pension_pin":
      return {
        href: `/people/${employeeId}?tab=pay&field=pensionPin`,
        label: "Add pension PIN",
      };
    case "missing_tax_state":
      return {
        href: `/people/${employeeId}?tab=pay&field=taxState`,
        label: "Add PAYE state",
      };
    /* `employment`, not `pay` — this is the tab `grossMonthly` actually
       renders on, beside job title and department. */
    case "missing_pay":
      return {
        href: `/people/${employeeId}?tab=employment&field=grossMonthly`,
        label: "Set their pay",
      };
    case "deduction_carried":
      return { href: `/payroll/loans`, label: "Open loans" };
    /* Deliberately the record and not a fix. The fix for an exclusion is
       putting the person back on the run, which is a write rather than a screen
       — the wizard offers it inline beside the row. */
    case "excluded_from_payroll":
      return { href: `/people/${employeeId}`, label: "Open record" };
    default:
      return { href: `/people/${employeeId}`, label: "Open record" };
  }
}

/**
 * The link that opens one particular run.
 *
 * A month can hold several runs: the regular payroll and any extra ones beside
 * it. The run page used to pick "the" run for a month, which was always the
 * first, so an extra run could be created but never opened again. Naming the run
 * by its id says which one is meant. The regular run needs no `run`, which keeps
 * every link and email that carries only a month working as before.
 */
export function runHref(
  run: { id: string; period: string; sequence?: number },
  step?: string,
): string {
  const query = new URLSearchParams({ period: run.period });
  if ((run.sequence ?? 1) > 1) query.set("run", run.id);
  if (step) query.set("step", step);
  return `/payroll/runs/new?${query.toString()}`;
}

/**
 * Which run a month's page should show.
 *
 * The one named by `run` if it is in that month and not cancelled; otherwise the
 * month's regular run (the lowest sequence), so a link with only a month opens
 * the payroll it always opened, whatever order the API listed the runs in.
 */
export function pickRun<
  T extends { id: string; period: string; status: string; sequence?: number },
>(runs: readonly T[], period: string, runId: string | null): T | null {
  const inMonth = runs.filter(
    (run) => run.period === period && run.status !== "CANCELLED",
  );
  const named = runId ? inMonth.find((run) => run.id === runId) : undefined;
  if (named) return named;
  return (
    [...inMonth].sort((a, b) => (a.sequence ?? 1) - (b.sequence ?? 1))[0] ??
    null
  );
}
