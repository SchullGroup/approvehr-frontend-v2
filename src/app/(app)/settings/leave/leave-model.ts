import type {
  LeaveAccrualWire,
  LeaveAttachmentPolicy,
  LeaveTypePatch,
  LeaveTypeRow,
} from "@/lib/api/leave";

/** How the days arrive, in the words the settings store keeps them under. */
export type Accrual = "annual_upfront" | "monthly" | "on_completion";

export const ACCRUAL_LABEL: Record<Accrual, string> = {
  annual_upfront: "All on 1 January",
  monthly: "A little each month",
  on_completion: "When the event happens",
};

const WIRE_TO_LOCAL: Record<LeaveAccrualWire, Accrual> = {
  ANNUAL_UPFRONT: "annual_upfront",
  MONTHLY: "monthly",
  ON_COMPLETION: "on_completion",
};
export const LOCAL_TO_WIRE: Record<Accrual, LeaveAccrualWire> = {
  annual_upfront: "ANNUAL_UPFRONT",
  monthly: "MONTHLY",
  on_completion: "ON_COMPLETION",
};

/** One leave type, the same shape from the API and from the demo's own store. */
export type LeaveTypeAnswers = {
  /** Null in demo mode: a type is matched by name, not an id. */
  id: string | null;
  name: string;
  entitled: number;
  accrual: Accrual;
  carryOverMax: number;
  minNoticeDays: number;
  attachmentPolicy: LeaveAttachmentPolicy;
  /** With `REQUIRED` only. Null is a request of any length. */
  attachmentRequiredOverDays: number | null;
  /** Null is "this server does not say", which is not "no": it gets no switch. */
  reasonRequired: boolean | null;
  /** Null is everyone. */
  eligibleGender: "female" | "male" | "other" | null;
};

export type LeaveTypeChange = Partial<Omit<LeaveTypeAnswers, "id" | "name">>;

export const WHO_LABEL: Record<"female" | "male" | "other", string> = {
  female: "Women",
  male: "Men",
  other: "Neither women nor men",
};

export const whoGetsIt = (type: LeaveTypeAnswers): string =>
  type.eligibleGender === null ? "Everyone" : WHO_LABEL[type.eligibleGender];

export const answersOf = (row: LeaveTypeRow): LeaveTypeAnswers => ({
  id: row.id,
  name: row.name,
  entitled: row.entitledDays,
  accrual: WIRE_TO_LOCAL[row.accrual],
  carryOverMax: row.carryOverMax,
  minNoticeDays: row.minNoticeDays,
  attachmentPolicy: row.attachmentPolicy,
  attachmentRequiredOverDays: row.attachmentRequiredOverDays,
  reasonRequired: row.reasonRequired,
  eligibleGender: row.eligibleGender,
});

/**
 * What to send for a change, and nothing that did not change.
 *
 * The file policy goes alone when the number did not change with it: the API
 * refuses a number under any policy but Required, and clears one itself when the
 * policy moves off it. `null` is a real answer twice here: "a request of any
 * length", and "everyone".
 */
export function patchFor(change: LeaveTypeChange): LeaveTypePatch {
  return {
    ...(change.entitled !== undefined ? { entitledDays: change.entitled } : {}),
    ...(change.accrual !== undefined
      ? { accrual: LOCAL_TO_WIRE[change.accrual] }
      : {}),
    ...(change.carryOverMax !== undefined
      ? { carryOverMax: change.carryOverMax }
      : {}),
    ...(change.minNoticeDays !== undefined
      ? { minNoticeDays: change.minNoticeDays }
      : {}),
    ...(change.attachmentPolicy !== undefined
      ? { attachmentPolicy: change.attachmentPolicy }
      : {}),
    ...(change.attachmentRequiredOverDays !== undefined
      ? { attachmentRequiredOverDays: change.attachmentRequiredOverDays }
      : {}),
    ...(typeof change.reasonRequired === "boolean"
      ? { reasonRequired: change.reasonRequired }
      : {}),
    ...(change.eligibleGender !== undefined
      ? { eligibleGender: change.eligibleGender }
      : {}),
  };
}

/** A box somebody typed a whole number of days into, or null if it is not one. */
export function wholeDays(typed: string): number | null {
  const clean = typed.trim();
  if (!/^\d{1,3}$/.test(clean)) return null;
  const days = Number(clean);
  return days <= 365 ? days : null;
}
