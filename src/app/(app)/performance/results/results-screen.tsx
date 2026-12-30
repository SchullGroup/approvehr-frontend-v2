"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Users } from "lucide-react";
import {
  ButtonLink,
  Disclosure,
  EmptyState,
  LoadState,
  SegmentedControl,
  Select,
  Skeleton,
  Tabs,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { AreasTable } from "@/components/performance/results/areas-table";
import {
  departmentHref,
  DepartmentResultCards,
} from "@/components/performance/results/department-results";
import { DownloadAnswers } from "@/components/performance/results/download-answers";
import { OverviewCard } from "@/components/performance/results/overview-card";
import { PeopleResults } from "@/components/performance/results/people-results";
import {
  AverageFigure,
  SnapshotCard,
} from "@/components/performance/results/snapshot-card";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { sentenceOf } from "@/lib/api/department-weights";
import type { ApiCycle, ApiCycleReport } from "@/lib/api/performance";
import type { ApiCycleInsights } from "@/lib/api/performance-insights";
import { useCan } from "@/lib/permissions";
import {
  averageWords,
  departmentResults,
  headlineWords,
  listedParts,
  NO_DEPARTMENT,
  type DepartmentResult,
  type ListedPart,
} from "@/lib/performance/results";
import { selfGapWords, sinceWords } from "@/lib/performance/insights";
import {
  NO_RESULTS_PERIOD,
  RESULTS_RESTRICTED,
  chooseResultsPeriod,
  resultsPeriods,
} from "@/lib/performance/results-period";
import { stageWords, appraisalWords } from "@/lib/performance/stage-words";
import {
  useAppraisals,
  useCycleReport,
  useCycleScores,
} from "@/lib/store/performance";
import { useCycleInsights } from "@/lib/store/performance-insights";
import { ScoringSettingsBody } from "../overview/how-scores";
import { AverageBar, DepartmentTable } from "./average-tables";

/**
 * How the whole company came out in one appraisal period, on one screen: the
 * company summed up, then each department, what was rated, and everybody.
 *
 * It opens on the latest period whose results have been shared, or on the one in
 * play when none has. Every figure is an average of a score the server already
 * worked out (`lib/performance/results`), and one nobody has a score for is
 * said to have none, never drawn as a low average.
 */
export function ResultsHome() {
  const appraisals = useAppraisals();
  /* A link from a period's own page opens on that period. */
  const [picked, setPicked] = useState<string | null>(
    useSearchParams()?.get("period") ?? null,
  );

  const choices = resultsPeriods(appraisals.cycles);
  const cycleId = chooseResultsPeriod(choices, picked);

  if (appraisals.loading || appraisals.error || cycleId === null) {
    return (
      <>
        <PageHeader title="Results" />
        <PageBody>
          <LoadState
            loading={appraisals.loading}
            error={appraisals.error}
            subject="the appraisal periods"
            onRetry={appraisals.reload}
            hasData={!appraisals.loading && appraisals.error === null}
          >
            <EmptyState
              title={NO_RESULTS_PERIOD.title}
              description={NO_RESULTS_PERIOD.description}
            />
          </LoadState>
        </PageBody>
      </>
    );
  }

  return (
    <ResultsScreen
      key={cycleId}
      cycleId={cycleId}
      choices={choices}
      onPick={setPicked}
    />
  );
}

function ResultsScreen({
  cycleId,
  choices,
  onPick,
}: {
  cycleId: string;
  choices: readonly ApiCycle[];
  onPick: (id: string) => void;
}) {
  const canSeeCompany = useCan("EDIT_RECORDS");
  const detail = useCycleReport(cycleId, canSeeCompany);
  const scores = useCycleScores(cycleId, canSeeCompany);
  const { insights, loading: summing } = useCycleInsights(
    cycleId,
    canSeeCompany,
  );
  const report = detail.report;
  const cycle = detail.cycle ?? choices.find((one) => one.id === cycleId);

  return (
    <>
      <PageHeader
        title="Results"
        action={
          <>
            {choices.length > 1 && (
              <Select
                aria-label="Appraisal period"
                value={cycleId}
                onChange={(event) => onPick(event.target.value)}
              >
                {choices.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </Select>
            )}
            {canSeeCompany && (
              <>
                <ButtonLink
                  href={`/performance/periods/${cycleId}/report`}
                  variant="outline"
                >
                  Full report
                </ButtonLink>
                <DownloadAnswers cycleId={cycleId} />
              </>
            )}
          </>
        }
      />

      <PageBody>
        {!canSeeCompany ? (
          <EmptyState
            plain
            icon={<Users aria-hidden="true" />}
            title={RESULTS_RESTRICTED.title}
            description={RESULTS_RESTRICTED.description}
            action={
              <ButtonLink href="/performance" variant="outline">
                Your own rating
              </ButtonLink>
            }
          />
        ) : (
          <LoadState
            loading={detail.loading}
            error={detail.error}
            subject="this period's results"
            onRetry={detail.reload}
            hasData={Boolean(report)}
            skeleton="page"
          >
            {report && report.marks.people === 0 && (
              <EmptyState title="Nobody is in this period" />
            )}
            {report && report.marks.people > 0 && (
              <div className="flex flex-col gap-4">
                {summing ? (
                  <Skeleton className="h-56 w-full rounded-2xl" />
                ) : (
                  <Headline
                    report={report}
                    stage={cycle?.stageLabel ?? report.stage}
                    insights={insights}
                  />
                )}
                {report.marks.scored > 0 && insights && (
                  <OverviewCard
                    cycleId={cycleId}
                    what={{ of: "COMPANY" }}
                    settled={report.stage === "PUBLISHED"}
                  />
                )}
                {report.marks.scored > 0 && (
                  <Breakdown
                    cycle={cycle}
                    insights={insights}
                    report={report}
                    register={scores.register}
                    loading={scores.loading}
                    error={scores.error}
                    onRetry={scores.reload}
                  />
                )}
              </div>
            )}
          </LoadState>
        )}
      </PageBody>
    </>
  );
}

/** The company summed up: its average, whether it can still move, and what stands out. */
function Headline({
  report,
  stage,
  insights,
}: {
  report: ApiCycleReport;
  stage: string;
  insights: ApiCycleInsights | null;
}) {
  const { scored, people } = report.marks;
  const published = report.stage === "PUBLISHED";
  const company = insights?.company ?? null;
  return (
    <SnapshotCard
      title="Company average"
      figure={<AverageFigure bp={report.distribution.meanBp} />}
      lines={[
        <StatusLine key="stage" tone={published ? "good" : "moving"}>
          {headlineWords(stageWords(stage))}
          {!published && scored > 0 && ". These can still change"}
        </StatusLine>,
        `${String(scored)} of ${String(people)} people have a score`,
        company && sinceWords(company.before, company.scored),
        company && selfGapWords(company.selfAndManager, "group"),
      ]}
      snapshot={company}
      spread
    />
  );
}

const TABS = [
  { id: "departments", label: "Departments" },
  { id: "rated", label: "What was rated" },
  { id: "people", label: "People" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** The same results three ways: by department, by what was rated, and person by person. */
function Breakdown({
  cycle,
  insights,
  report,
  register,
  loading,
  error,
  onRetry,
}: {
  cycle: ApiCycle | undefined;
  insights: ApiCycleInsights | null;
  report: ApiCycleReport;
  register: ReturnType<typeof useCycleScores>["register"];
  loading: boolean;
  error: ReturnType<typeof useCycleScores>["error"];
  onRetry: () => void;
}) {
  const [tab, setTab] = useState<Tab>("departments");
  const [layout, setLayout] = useState<"cards" | "table">("cards");
  const parts = listedParts(report);
  const departments = register ? departmentResults(register, parts) : [];
  /* The server's own sentence, where some department is scored on weights of its own: it says the
     averages are less comparable across them, and names them. Never a ranking. */
  const comparison = sentenceOf(
    report.departmentWeights?.sentence ?? register?.departmentWeights?.sentence,
  );
  const counted = parts.filter((part) => part.meanBp !== null);
  const scored = departments.filter((one) => one.meanBp !== null);
  const cards = insights !== null && layout === "cards";

  return (
    <Tabs
      className="mt-6"
      items={[...TABS]}
      value={tab}
      onChange={(id) => setTab(id as Tab)}
      aside={
        tab === "departments" &&
        insights && (
          <SegmentedControl<"cards" | "table">
            label="How to show the departments"
            value={layout}
            onChange={setLayout}
            options={[
              { value: "cards", label: "Cards" },
              { value: "table", label: "Table" },
            ]}
          />
        )
      }
    >
      <div className="flex flex-col gap-10 pt-4">
        {tab === "rated" ? (
          <>
            <PartsAverages parts={parts} people={report.marks.people} />
            {insights && <AreasTable areas={insights.company.areas} />}
            <div>
              {counted.length > 0 && scored.length > 0 && (
                <PartsByDepartment parts={counted} departments={scored} />
              )}
              <Disclosure title="How scores are worked out" dense>
                <ScoringSettingsBody period={cycle} />
              </Disclosure>
            </div>
          </>
        ) : tab === "departments" && cards ? (
          <div className="flex flex-col gap-3">
            {comparison && (
              <p className="text-body-sm text-muted">{comparison}</p>
            )}
            <DepartmentResultCards
              cycleId={report.cycleId}
              departments={insights.departments}
              companyBp={insights.company.averageBp}
            />
          </div>
        ) : (
          <LoadState
            loading={loading}
            error={error}
            subject={
              tab === "people"
                ? "everybody's scores"
                : "the departments' scores"
            }
            onRetry={onRetry}
            hasData={register !== null}
            skeleton="list"
          >
            {tab === "people" ? (
              <PeopleResults
                cycleId={report.cycleId}
                rows={register?.rows ?? []}
                before={insights?.before ?? null}
                showDepartment
              />
            ) : (
              <DepartmentTable
                departments={departments}
                note={comparison}
                hrefOf={(name) => {
                  const one = insights?.departments.find(
                    (found) => (found.departmentName ?? NO_DEPARTMENT) === name,
                  );
                  return one
                    ? departmentHref(one.departmentId, report.cycleId)
                    : null;
                }}
              />
            )}
          </LoadState>
        )}
      </div>
    </Tabs>
  );
}

/** Each part of the score: its average across the people it counted for, and how many that was. */
function PartsAverages({
  parts,
  people,
}: {
  parts: readonly ListedPart[];
  people: number;
}) {
  const counted = parts.filter((part) => part.meanBp !== null);
  const without = parts.filter((part) => part.meanBp === null);
  if (counted.length === 0) return null;
  return (
    <LedgerSection title="By part of the score">
      <TableWrap caption="Average of each part of the score">
        <THead>
          <TH>Part</TH>
          <TH align="right" className="hidden sm:table-cell">
            Counted for
          </TH>
          <TH align="right" className="w-1/2">
            Average
          </TH>
        </THead>
        <TBody>
          {counted.map((part) => (
            <TR key={part.key}>
              <TDPrimary
                title={appraisalWords(part.label)}
                subtitle={
                  <span className="sm:hidden">
                    Counted for {part.includedPeople} of {people}
                  </span>
                }
              />
              <TD align="right" className="tabular hidden sm:table-cell">
                {part.includedPeople} of {people}
              </TD>
              <TD align="right">
                <AverageBar bp={part.meanBp ?? 0} />
              </TD>
            </TR>
          ))}
        </TBody>
      </TableWrap>
      {without.length > 0 && (
        <p className="mt-3 text-body-sm text-muted">
          Counted for nobody: {without.map((part) => part.label).join(", ")}
        </p>
      )}
    </LedgerSection>
  );
}

/** Every part for every department: the detail behind the two tables above. */
function PartsByDepartment({
  parts,
  departments,
}: {
  parts: readonly ListedPart[];
  departments: readonly DepartmentResult[];
}) {
  return (
    <Disclosure title="Each part, by department" dense>
      <TableWrap caption="Average of each part of the score for each department">
        <THead>
          <TH>Department</TH>
          {parts.map((part) => (
            <TH key={part.key} align="right">
              {appraisalWords(part.label)}
            </TH>
          ))}
        </THead>
        <TBody>
          {departments.map((department) => (
            <TR key={department.name}>
              <TDPrimary title={department.name} />
              {parts.map((part) => {
                const words = averageWords(
                  department.parts[part.key]?.meanBp ?? null,
                );
                return (
                  <TD key={part.key} align="right" className="tabular">
                    {words ?? <span className="sr-only">No scores</span>}
                  </TD>
                );
              })}
            </TR>
          ))}
        </TBody>
      </TableWrap>
    </Disclosure>
  );
}
