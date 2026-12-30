import { request } from "./client";

/**
 * `/offsite`: who is working away from anywhere they could clock in, and from when to when.
 *
 * They count as at work on those days. A bonus for each day goes on their payslip by itself.
 */

export type ApiOffsiteStay = {
  id: string;
  employeeId: string;
  name: string;
  jobTitle: string;
  department: string | null;
  place: string;
  startDate: string;
  /** The last day away, counted. Null while nobody knows. */
  endDate: string | null;
  /** Null when nothing extra is paid, or the reader may not see pay. */
  dailyBonusKobo: number | null;
  /** Days an approved payroll has paid the bonus for. */
  paidDays: number;
  /** Days somebody said were paid another way. */
  settledDays: number;
};

export type ApiOffsite = {
  stays: ApiOffsiteStay[];
  /** The last day whose payroll is approved. Days up to it can only go on a later one. */
  approvedThrough: string | null;
};

export type OffsiteBody = {
  place: string;
  startDate: string;
  endDate: string | null;
  dailyBonusKobo?: number | null;
  /** Needed only when some of the days are in a month whose payroll is approved. */
  alreadyPaid?: boolean;
};

export const offsiteApi = {
  list: (signal?: AbortSignal) =>
    request<ApiOffsite>("/offsite", { ...(signal ? { signal } : {}) }),
  add: (body: OffsiteBody & { employeeIds: string[] }) =>
    request<ApiOffsiteStay[]>("/offsite", { method: "POST", body }),
  change: (id: string, body: OffsiteBody) =>
    request<ApiOffsiteStay>(`/offsite/${id}`, { method: "PATCH", body }),
  remove: (id: string) => request<void>(`/offsite/${id}`, { method: "DELETE" }),
};
