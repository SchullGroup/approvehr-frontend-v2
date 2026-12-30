"use client";

import { useSearchParams } from "next/navigation";
import { Users } from "lucide-react";
import { AreasTable } from "@/components/performance/results/areas-table";
import { NO_DEPARTMENT_ID } from "@/components/performance/results/department-results";
import { DownloadAnswers } from "@/components/performance/results/download-answers";
import { OverviewCard } from "@/components/performance/results/overview-card";
import { PeopleResults } from "@/components/performance/results/people-results";
import {
  AverageFigure,
  SnapshotCard,
} from "@/components/performance/results/snapshot-card";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ButtonLink, EmptyState, LoadState } from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import {
  besideCompany,
  selfGapWords,
  sinceWords,
} from "@/lib/performance/insights";
import { NO_DEPARTMENT } from "@/lib/performance/results";
import {
  chooseResultsPeriod,
  RESULTS_RESTRICTED,
  resultsPeriods,
} from "@/lib/performance/results-period";
import { useCan } from "@/lib/permissions";
import { useAppraisals, useCycleScores } from "@/lib/store/performance";
import { useCycleInsights } from "@/lib/store/performance-insights";

/** One department in one period: its result, the summary, everybody in it, and what was rated. */
export function DepartmentResults({ departmentId }: { departmentId: string }) {
  const canSeeCompany = useCan("EDIT_RECORDS");
  const appraisals = useAppraisals();
  const choices = resultsPeriods(appraisals.cycles);
  const cycleId = chooseResultsPeriod(
    choices,
    useSearchParams()?.get("period") ?? null,
  );
  const cycle = choices.find((one) => one.id === cycleId);
  const scores = useCycleScores(cycleId, canSeeCompany);
  const { insights, loading } = useCycleInsights(cycleId, canSeeCompany);
  const one = insights?.departments.find(
    (found) => (found.departmentId ?? NO_DEPARTMENT_ID) === departmentId,
  );
  const rows = (scores.register?.rows ?? []).filter(
    (row) => (row.departmentId ?? NO_DEPARTMENT_ID) === departmentId,
  );
  const waiting = appraisals.loading || loading;

  return (
    <>
      <PageHeader
        breadcrumb={[
          {
            href: `/performance/results${cycleId ? `?period=${encodeURIComponent(cycleId)}` : ""}`,
            label: "Results",
          },
        ]}
        title={one ? (one.departmentName ?? NO_DEPARTMENT) : "Department"}
        {...(cycle ? { subline: <span>{cycle.name}</span> } : {})}
        action={
          one && cycleId ? (
            <DownloadAnswers cycleId={cycleId} departmentId={departmentId} />
          ) : undefined
        }
      />
      <PageBody>
        {!canSeeCompany ? (
          <EmptyState
            plain
            icon={<Users aria-hidden="true" />}
            title={RESULTS_RESTRICTED.title}
            description={RESULTS_RESTRICTED.description}
          />
        ) : (
          <LoadState
            loading={waiting}
            error={appraisals.error ?? scores.error}
            subject="this department's results"
            onRetry={scores.reload}
            hasData={!waiting && scores.error === null}
            skeleton="page"
          >
            {one && cycleId ? (
              <div className="flex flex-col gap-10">
                <div className="flex flex-col gap-4">
                  <SnapshotCard
                    title="Department average"
                    figure={<AverageFigure bp={one.averageBp} />}
                    lines={[
                      `${String(one.scored)} of ${String(one.people)} people have a score`,
                      besideCompany(
                        one.averageBp,
                        insights?.company.averageBp ?? null,
                      ),
                      sinceWords(one.before, one.scored),
                      selfGapWords(one.selfAndManager, "group"),
                    ]}
                    snapshot={one}
                    spread
                  />
                  {one.departmentId !== null && (
                    <OverviewCard
                      cycleId={cycleId}
                      what={{
                        of: "DEPARTMENT",
                        departmentId: one.departmentId,
                      }}
                      settled={cycle?.stage === "PUBLISHED"}
                    />
                  )}
                </div>
                <LedgerSection title="People">
                  <PeopleResults
                    cycleId={cycleId}
                    rows={rows}
                    before={insights?.before ?? null}
                  />
                </LedgerSection>
                <AreasTable
                  areas={one.areas}
                  company={insights?.company.areas ?? []}
                />
              </div>
            ) : (
              <EmptyState
                title="Nobody from this department is in this period"
                action={
                  <ButtonLink href="/performance/results" variant="outline">
                    All results
                  </ButtonLink>
                }
              />
            )}
          </LoadState>
        )}
      </PageBody>
    </>
  );
}
