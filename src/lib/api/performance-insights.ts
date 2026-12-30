import { request } from "./client";
import type { ScoreBand } from "./performance";

/**
 * How an appraisal period came out, summed up: for the company, a department or
 * one person. The server works every figure out; nothing here does.
 */

export type ApiAreaAverage = {
  key: string;
  name: string;
  managerBp: number;
  people: number;
  selfBp: number | null;
};

export type ApiSnapshot = {
  people: number;
  scored: number;
  averageBp: number | null;
  bands: { band: ScoreBand; label: string; people: number }[];
  areas: ApiAreaAverage[];
  objectives: { averageBp: number; people: number } | null;
  highest: { key: string; name: string; bp: number }[];
  lowest: { key: string; name: string; bp: number }[];
  selfAndManager: { selfBp: number; managerBp: number; people: number } | null;
  /** The last period scored the same way, over the people with a score in both. */
  before: {
    cycleName: string;
    thenBp: number;
    nowBp: number;
    people: number;
  } | null;
};

export type ApiDepartmentSnapshot = ApiSnapshot & {
  departmentId: string | null;
  departmentName: string | null;
};

export type ApiCycleInsights = {
  cycleId: string;
  cycleName: string;
  company: ApiSnapshot;
  departments: ApiDepartmentSnapshot[];
  before: { cycleName: string; scores: Record<string, number> } | null;
};

export type ApiPersonInsights = {
  cycleId: string;
  employeeId: string;
  employeeName: string;
  snapshot: ApiSnapshot;
};

/** What a written summary is about. */
export type OverviewOf =
  | { of: "COMPANY" }
  | { of: "DEPARTMENT"; departmentId: string }
  | { of: "PERSON"; employeeId: string };

export type ApiOverview = {
  canWrite: boolean;
  reason: string | null;
  written: {
    parts: { heading: string; text: string }[];
    writtenAt: string;
    outOfDate: boolean;
  } | null;
};

const path = (cycleId: string) => `/performance/cycles/${cycleId}`;
const signalOf = (signal?: AbortSignal) => (signal ? { signal } : {});

export const insightsApi = {
  cycle: (cycleId: string, signal?: AbortSignal) =>
    request<ApiCycleInsights>(`${path(cycleId)}/insights`, signalOf(signal)),
  person: (cycleId: string, employeeId: string, signal?: AbortSignal) =>
    request<ApiPersonInsights>(
      `${path(cycleId)}/insights/${employeeId}`,
      signalOf(signal),
    ),
  overview: (cycleId: string, what: OverviewOf, signal?: AbortSignal) =>
    request<ApiOverview>(`${path(cycleId)}/overview`, {
      query: what,
      ...signalOf(signal),
    }),
  writeOverview: (cycleId: string, what: OverviewOf) =>
    request<ApiOverview>(`${path(cycleId)}/overview`, {
      method: "POST",
      body: what,
    }),
};
