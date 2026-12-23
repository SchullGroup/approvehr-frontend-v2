import type { ApiApplicationDetail } from "@/lib/api/recruitment";

/**
 * Somebody on a job, as `GET /recruitment/applications/:id` sends them.
 *
 * The whole candidate, because the page tells `null` (nobody asked) from a value:
 * a fixture that leaves a field out would read as a third thing the API never says.
 *
 * Not a test file (no `.test.`): vitest only runs `*.test.*`.
 */
export const onAJob = (
  over: Record<string, unknown> = {},
  candidate: Record<string, unknown> = {},
): ApiApplicationDetail =>
  ({
    id: "pa-1",
    requisitionId: "req-1",
    candidateId: "cand-1",
    candidateName: "Chioma Aduba",
    candidateEmail: "chioma@example.com",
    stageId: "s1",
    stageName: "Screening",
    stageEnteredAt: "2026-10-10T09:00:00.000Z",
    outcome: "IN_PROGRESS",
    rejectionReason: null,
    requisitionReference: "REQ-1",
    requisitionJobTitle: "Payroll Analyst",
    interviews: [],
    offer: null,
    history: [],
    ...over,
    candidate: {
      id: "cand-1",
      firstName: "Chioma",
      lastName: "Aduba",
      name: "Chioma Aduba",
      email: "chioma@example.com",
      phone: null,
      cvStorageKey: null,
      source: null,
      noticeDays: null,
      currentSalaryKobo: null,
      expectedSalaryKobo: null,
      rightToWork: null,
      talentPool: false,
      tags: [],
      ...candidate,
    },
  }) as unknown as ApiApplicationDetail;
