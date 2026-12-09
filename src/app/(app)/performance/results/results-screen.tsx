"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChartColumn, Users } from "lucide-react";
import {
  BarChart,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Disclosure,
  EmptyState,
  LoadState,
  Select,
  Stat,
  StatGrid,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { sentenceOf } from "@/lib/api/department-weights";
import type { ApiCycle } from "@/lib/api/performance";
import {
  NO_RESULTS_PERIOD,
  RESULTS_PERIOD_RUNNING,
  RESULTS_RESTRICTED,
  chooseResultsPeriod,
  resultsPeriods,
} from "@/lib/performance/results-period";
import {
  averageWords,
  basisWords,
  companyAverage,
  departmentResults,
  headlineWords,
  listedParts,
} from "@/lib/performance/results";
import { stageWords } from "@/lib/performance/stage-words";
import { useCan } from "@/lib/permissions";
import {
  useAppraisals,
  useCycleReport,
  useCycleScores,
} from "@/lib/store/performance";

/**
 * How the whole company came out in one appraisal period, on one screen.
 *
 * The period's report has all of this and more, a tab at a time, behind the period's own page. This is
 * the same figures put side by side, with a door of its own: the company's average, the average of each
 * part of the score, and the average of each department, with the people each rests on beside it.
 *
 * It opens on the latest period whose results have been shared, or on the one in play when none has,
 * and a picker changes the period. Every figure is an average of a score the server already worked
 * out (`lib/performance/results`), and a department or a part nobody has a score for is drawn as having
 * none, never as a low average.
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
        <PageHeader
          breadcrumb={[{ href: "/performance", label: "Performance" }]}
          title="Results"
        />
        <PageBody>
          <LoadState
            loading={appraisals.loading}
            error={appraisals.error}
            subject="the appraisal periods"
            onRetry={appraisals.reload}
            hasData={!appraisals.loading && appraisals.error === null}
          >
            <Card>
              <EmptyState
                icon={<ChartColumn aria-hidden="true" />}
                title={NO_RESULTS_PERIOD.title}
                description={NO_RESULTS_PERIOD.description}
              />
            </Card>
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

  const picker =
    choices.length > 1 ? (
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
    ) : undefined;

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/performance", label: "Performance" }]}
        title="Results"
        action={
          <>
            {picker}
            {canSeeCompany && (
              <ButtonLink
                href={`/performance/periods/${cycleId}/report`}
                variant="secondary"
                size="sm"
              >
                Full report
              </ButtonLink>
            )}
          </>
        }
      />

      <PageBody className="flex flex-col gap-6">
        {!canSeeCompany ? (
          <Card>
            <EmptyState
              plain
              icon={<Users aria-hidden="true" />}
              title={RESULTS_RESTRICTED.title}
              description={RESULTS_RESTRICTED.description}
              action={
                <ButtonLink href="/performance" variant="secondary">
                  Your own rating
                </ButtonLink>
              }
            />
          </Card>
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
              <Card>
                <EmptyState
                  compact
                  icon={<Users aria-hidden="true" />}
                  title="Nobody is in this period"
                />
              </Card>
            )}
            {report && report.marks.people > 0 && (
              <>
                <Headline
                  report={report}
                  stage={cycle?.stageLabel ?? report.stage}
                />
                {report.stage !== "PUBLISHED" && (
                  <p className="text-body-sm text-muted">
                    {RESULTS_PERIOD_RUNNING}
                  </p>
                )}
                <PartsAverages report={report} />
                <DepartmentAverages
                  report={report}
                  register={scores.register}
                  loading={scores.loading}
                  error={scores.error}
                  onRetry={scores.reload}
                />
              </>
            )}
          </LoadState>
        )}
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/** The three figures first: the company's average, who it rests on, and where the period stands. */
function Headline({
  report,
  stage,
}: {
  report: NonNullable<ReturnType<typeof useCycleReport>["report"]>;
  stage: string;
}) {
  const average = companyAverage(report);
  const { scored, unscored, people } = report.marks;
  /* An average of many ratings has no one word to read back in, so the figure is given with the
     scale it is read on. It is prose about the scale, not a rating somebody gave. rating-scale-prose */
  const averageBasis = `Out of 5, across ${String(scored)} ${scored === 1 ? "person" : "people"} with a score.`;
  return (
    <StatGrid columns={3}>
      <Stat
        label="Company average"
        value={average ?? "No score yet"}
        hint={
          average === null
            ? "Nobody has a score in this period yet."
            : averageBasis
        }
      />
      <Stat
        label="People with a score"
        value={basisWords(scored, people)}
        hint={
          unscored === 0
            ? "Everybody has one."
            : `${String(unscored)} ${unscored === 1 ? "has" : "have"} no score.`
        }
      />
      <Stat
        label="Where the period stands"
        value={headlineWords(stageWords(stage))}
        hint={
          report.stage === "PUBLISHED"
            ? "The results have been shared."
            : "Not shared yet."
        }
      />
    </StatGrid>
  );
}

/** Each part of the score: its average across the people it counted for, and how many that was. */
function PartsAverages({
  report,
}: {
  report: NonNullable<ReturnType<typeof useCycleReport>["report"]>;
}) {
  const parts = listedParts(report);
  if (parts.length === 0) return null;
  return (
    <Card>
      <CardHeader
        title="By part of the score"
        // An average is read on the scale, so the scale is named. rating-scale-prose
        description="Each part's average across the people it counted for, out of 5. The count beside a part is how many people that is."
      />
      <CardBody>
        <BarChart
          points={parts.map((part) => ({
            label: `${part.label} (${basisWords(part.includedPeople, report.marks.people)})`,
            value: part.meanBp,
          }))}
          scaleMax={10_000}
          format={(bp) => averageWords(bp) ?? ""}
          // An average is read on the scale, so the scale is named. rating-scale-prose
          caption="The average of each part of the score, out of 5, across the people it counted for."
        />
      </CardBody>
    </Card>
  );
}

/** Each department's average, and behind a disclosure every part of the score by department. */
function DepartmentAverages({
  report,
  register,
  loading,
  error,
  onRetry,
}: {
  report: NonNullable<ReturnType<typeof useCycleReport>["report"]>;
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

  return (
    <LoadState
      loading={loading}
      error={error}
      subject="the departments' scores"
      onRetry={onRetry}
      hasData={register !== null}
      skeleton="list"
    >
      {departments.length > 0 && (
        <>
          <Card>
            <CardHeader
              title="By department"
              // An average is read on the scale, so the scale is named. rating-scale-prose
              description="Each department's average score, out of 5, A to Z. The count beside a department is how many of its people have a score."
            />
            <CardBody className="flex flex-col gap-4">
              {comparison !== null && (
                <p className="text-body-sm text-muted">{comparison}</p>
              )}
              <BarChart
                points={departments.map((department) => ({
                  label: `${department.name} (${basisWords(department.scored, department.people)})`,
                  value: department.meanBp,
                }))}
                scaleMax={10_000}
                format={(bp) => averageWords(bp) ?? ""}
                // An average is read on the scale, so the scale is named. rating-scale-prose
                caption="The average score of each department, out of 5, among the people in it who have one."
              />
            </CardBody>
          </Card>

          {parts.length > 0 && (
            <Disclosure title="Each part of the score, by department">
              {/* An average is read on the scale, so the scale is named. rating-scale-prose */}
              <TableWrap caption="The average of each part of the score for each department, out of 5">
                <THead>
                  <TH>Department</TH>
                  {parts.map((part) => (
                    <TH key={part.key} align="right">
                      {part.label}
                    </TH>
                  ))}
                  <TH align="right">Overall</TH>
                </THead>
                <TBody>
                  {departments.map((department) => (
                    <TR key={department.name}>
                      <TD>
                        <span className="font-medium text-ink">
                          {department.name}
                        </span>
                      </TD>
                      {parts.map((part) => (
                        <TD key={part.key} align="right">
                          <Figure
                            bp={department.parts[part.key]?.meanBp ?? null}
                          />
                        </TD>
                      ))}
                      <TD align="right">
                        <Figure bp={department.meanBp} strong />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            </Disclosure>
          )}
        </>
      )}
    </LoadState>
  );
}

/** A figure out of 5, or the sign that there is none: never a 0 for an absence. */
function Figure({
  bp,
  strong = false,
}: {
  bp: number | null;
  strong?: boolean;
}) {
  if (bp === null) {
    return (
      <span className="text-muted">
        <span aria-hidden="true">–</span>
        <span className="sr-only">Nothing recorded</span>
      </span>
    );
  }
  return (
    <span className={strong ? "tabular font-medium text-ink" : "tabular"}>
      {averageWords(bp)}
    </span>
  );
}
