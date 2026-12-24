"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Users } from "lucide-react";
import {
  ButtonLink,
  Disclosure,
  EmptyState,
  LoadState,
  Select,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { LedgerHead, LedgerSection, StatusLine } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { sentenceOf } from "@/lib/api/department-weights";
import type { ApiCycle, ApiCycleReport } from "@/lib/api/performance";
import { useCan } from "@/lib/permissions";
import {
  averageWords,
  companyAverage,
  departmentResults,
  headlineWords,
  listedParts,
  type DepartmentResult,
  type ListedPart,
} from "@/lib/performance/results";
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
import { AverageBar, DepartmentTable } from "./average-tables";

/**
 * How the whole company came out in one appraisal period, on one screen: the
 * company's average, then each department's, then each part of the score.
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
              <ButtonLink
                href={`/performance/periods/${cycleId}/report`}
                variant="outline"
              >
                Full report
              </ButtonLink>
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
              <div className="flex flex-col gap-10">
                <Headline
                  report={report}
                  stage={cycle?.stageLabel ?? report.stage}
                />
                {report.marks.scored > 0 && (
                  <Breakdown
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

/** The company's average, how many people it rests on, and whether it can still move. */
function Headline({
  report,
  stage,
}: {
  report: ApiCycleReport;
  stage: string;
}) {
  const average = companyAverage(report);
  const { scored, people } = report.marks;
  const published = report.stage === "PUBLISHED";
  return (
    <LedgerHead
      title="Company average"
      figure={
        average === null ? (
          <p className="text-h3 text-ink">No scores yet</p>
        ) : (
          <p className="tabular text-h1 font-semibold text-ink">
            {average}
            {/* An average of many ratings has no one word to read back in, so the
                scale is named beside it. */}
            <span className="ml-2 text-body-md font-normal tracking-normal text-muted">
              {/* rating-scale-prose */}
              out of 5
            </span>
          </p>
        )
      }
      subline={
        <>
          <StatusLine tone={published ? "good" : "moving"}>
            {headlineWords(stageWords(stage))}
          </StatusLine>
          <span>
            {scored} of {people} people have a score
          </span>
          {!published && scored > 0 && <span>These can still change</span>}
        </>
      }
    />
  );
}

/** By department, then by part of the score, then the two together on request. */
function Breakdown({
  report,
  register,
  loading,
  error,
  onRetry,
}: {
  report: ApiCycleReport;
  register: ReturnType<typeof useCycleScores>["register"];
  loading: boolean;
  error: ReturnType<typeof useCycleScores>["error"];
  onRetry: () => void;
}) {
  const parts = listedParts(report);
  const departments = register ? departmentResults(register, parts) : [];
  /* The server's own sentence, where some department is scored on weights of its own: it says the
     averages are less comparable across them, and names them. Never a ranking. */
  const comparison = sentenceOf(
    report.departmentWeights?.sentence ?? register?.departmentWeights?.sentence,
  );
  const counted = parts.filter((part) => part.meanBp !== null);
  const scored = departments.filter((one) => one.meanBp !== null);

  return (
    <>
      <LoadState
        loading={loading}
        error={error}
        subject="the departments' scores"
        onRetry={onRetry}
        hasData={register !== null}
        skeleton="list"
      >
        <DepartmentTable departments={departments} note={comparison} />
      </LoadState>
      <PartsAverages parts={parts} people={report.marks.people} />
      {counted.length > 0 && scored.length > 0 && (
        <PartsByDepartment parts={counted} departments={scored} />
      )}
    </>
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
