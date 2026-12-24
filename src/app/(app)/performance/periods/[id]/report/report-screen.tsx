"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Users } from "lucide-react";
import {
  ButtonLink,
  Callout,
  EmptyState,
  LoadState,
  TableWrap,
  Tabs,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
} from "@/components/ui";
import type { TabItem } from "@/components/ui";
import { rowClick } from "@/components/ui/table";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  outOf5FromBp,
  outOf5Label,
  scoreWords,
  weightLabel,
  type ApiBandCount,
  type ApiCycleReport,
  type ApiNamedOnList,
  type ApiScoreRegister,
  type ApiScoreRow,
} from "@/lib/api/performance";
import {
  departmentResults,
  headlineWords,
  listedParts,
} from "@/lib/performance/results";
import { sentenceOf } from "@/lib/api/department-weights";
import { useUrlTab } from "@/hooks/use-url-tab";
import { cn } from "@/lib/cn";
import { useCan } from "@/lib/permissions";
import { useCycleRegister, useCycleReport } from "@/lib/store/performance";
import { inOurWords, sharedNote } from "@/lib/performance/follow-up-words";
import { scoreHeadline } from "@/lib/performance/score-wording";
import { appraisalWords, stageWords } from "@/lib/performance/stage-words";
import { AverageBar, DepartmentTable } from "../../../results/average-tables";
import { REPORT_TABS, type ReportTabId } from "./tabs";
import { AppraisersTab } from "./appraisers-tab";

const SCORES_TAB: TabItem = { id: "marks", label: "Scores" };
const PARTS_TAB: TabItem = { id: "parts", label: "Parts of the score" };
const APPRAISERS_TAB: TabItem = { id: "appraisers", label: "Appraisers" };

/** How many people are on any of the four follow-up lists. */
function followUpCount(report: ApiCycleReport): number {
  return (
    report.unscored.length +
    report.unfinalised.length +
    report.awaitingAcknowledgement.length +
    report.disputed.length
  );
}

/**
 * How a period came out: the spread of scores, the parts they are made of, the
 * people who wrote them, and who is still missing something.
 *
 * Every count has what it is out of beside it. A person with no score is in no
 * rating at all, never in the lowest one, and a part left out for somebody is
 * said to be left out, in the server's words, rather than shown as nought. The
 * rating of a score is the server's: nothing here compares one with a threshold.
 */
export function PeriodReportScreen({
  cycleId,
  initialTab,
}: {
  cycleId: string;
  initialTab: ReportTabId;
}) {
  const [tab, changeTab] = useUrlTab<ReportTabId>(initialTab, REPORT_TABS);
  const canSeeCompany = useCan("EDIT_RECORDS");
  /* Taking a table away as a file is the act `EXPORT_DATA` names. */
  const canExport = useCan("EXPORT_DATA");
  const detail = useCycleReport(cycleId, canSeeCompany);
  const cycle = detail.cycle;
  const report = detail.report;
  /* The report has every figure by headcount and none of it by department or
     by name — `unscored`/`unfinalised`/etc are deliberately thin, name-only
     lists. The register is the one read with a row per person, each already
     carrying its own department and score, so department performance and a
     top-performers ranking are grouped and sorted from it here rather than
     computed a second way on the API. */
  const register = useCycleRegister(cycleId, canSeeCompany);

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/performance", label: "Performance" },
          {
            href: `/performance/periods/${cycleId}`,
            label: cycle?.name ?? "Appraisal period",
          },
        ]}
        title="Report"
        {...(cycle
          ? {
              meta: (
                <StatusLine
                  tone={cycle.stage === "PUBLISHED" ? "good" : "moving"}
                >
                  {headlineWords(stageWords(cycle.stageLabel))}
                </StatusLine>
              ),
            }
          : {})}
      />

      <PageBody>
        {!canSeeCompany ? (
          <EmptyState
            plain
            icon={<Users aria-hidden="true" />}
            title="This page covers the whole company"
            description="It shows everyone's scores together, so it is only open to people who can see every employee's record."
            action={
              <ButtonLink href="/performance" variant="outline">
                Your own rating
              </ButtonLink>
            }
          />
        ) : DEMO_ENABLED && !detail.available ? (
          <Callout tone="warning" title="Demo data, this browser only">
            <p>{detail.refusal}</p>
          </Callout>
        ) : null}

        <LoadState
          loading={detail.loading}
          error={detail.error}
          subject="this period's report"
          onRetry={detail.reload}
          hasData={Boolean(report)}
          skeleton="page"
        >
          {report && report.marks.people === 0 && (
            <EmptyState title="Nobody is in this period" />
          )}

          {report && report.marks.people > 0 && (
            <ReportTabs
              report={report}
              register={register.register}
              tab={tab}
              onTab={changeTab}
              cycleId={cycleId}
              periodName={cycle?.name ?? "Appraisal period"}
              canExport={canExport}
            />
          )}
        </LoadState>
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/** The last tab is there only when somebody needs following up. */
export function ReportTabs({
  report,
  register,
  tab,
  onTab,
  cycleId,
  periodName,
  canExport,
}: {
  report: ApiCycleReport;
  register: ApiScoreRegister | null;
  tab: ReportTabId;
  onTab: (next: string) => void;
  cycleId: string;
  periodName: string;
  /** Holds `EXPORT_DATA`. */
  canExport: boolean;
}) {
  const followUps = followUpCount(report);
  const items: TabItem[] = [
    SCORES_TAB,
    PARTS_TAB,
    APPRAISERS_TAB,
    ...(followUps > 0
      ? [{ id: "follow-up", label: "To follow up", count: followUps }]
      : []),
  ];
  /* A link to a tab that is not there lands on the first one. */
  const shown: ReportTabId = items.some((item) => item.id === tab)
    ? tab
    : "marks";

  /* Present only where some department's frozen weights differ from the company's. The report and the
     register both carry it and say the same; either is the server's sentence, drawn as it came. It is on
     the two tabs that show scores and the weights behind them, and says nothing of any department's
     standing: this screen compares and ranks no department by it. */
  const comparison = sentenceOf(
    report.departmentWeights?.sentence ?? register?.departmentWeights?.sentence,
  );
  return (
    <Tabs items={items} value={shown} onChange={onTab}>
      {(shown === "marks" || shown === "parts") && comparison !== null && (
        <p className="mb-4 text-body-sm text-muted">{comparison}</p>
      )}
      {shown === "marks" && (
        <div className="flex flex-col gap-10">
          <Spread report={report} register={register} />
          <TopPerformers register={register} />
          {register && (
            <DepartmentTable departments={departmentResults(register, [])} />
          )}
          {report.marks.scored === 0 && <EmptyState title="No scores yet" />}
        </div>
      )}
      {shown === "parts" && <Parts report={report} />}
      {shown === "appraisers" && (
        <AppraisersTab
          cycleId={cycleId}
          periodName={periodName}
          register={register}
          canExport={canExport}
        />
      )}
      {shown === "follow-up" && (
        <div className="flex flex-col gap-10">
          <NamedList
            title="No score"
            rows={report.unscored}
            cycleId={cycleId}
          />
          <NamedList
            title="Written, not final"
            rows={report.unfinalised}
            cycleId={cycleId}
          />
          <NamedList
            title="Not acknowledged yet"
            rows={report.awaitingAcknowledgement}
            cycleId={cycleId}
          />
          <NamedList
            title="Disputed"
            rows={report.disputed}
            cycleId={cycleId}
          />
        </div>
      )}
    </Tabs>
  );
}

/* ----------------------------------------------------------------- scores */

const figure = (bp: number) => outOf5Label(outOf5FromBp(bp));

/**
 * How many people came out at each rating, highest first. A bar is a share of
 * everybody with a score, so the five add up to one whole, and a rating opens
 * the people behind it. Somebody with no score is in none of them.
 */
export function Spread({
  report,
  register,
}: {
  report: ApiCycleReport;
  register: ApiScoreRegister | null;
}) {
  const { distribution, marks } = report;
  const [open, setOpen] = useState<string | null>(null);
  if (distribution.scored === 0) return null;
  return (
    <LedgerSection
      title="The spread of scores"
      action={
        <span className="tabular text-body-sm text-muted">
          {distribution.scored} of {marks.people} people have a score
        </span>
      }
    >
      <ul className="divide-y divide-line border-y border-line">
        {distribution.bands.map((band) => (
          <Band
            key={band.band}
            band={band}
            of={distribution.scored}
            rows={
              register?.rows
                .filter((row) => row.band === band.band)
                .sort((a, b) => (b.scoreBp ?? 0) - (a.scoreBp ?? 0)) ?? null
            }
            cycleId={report.cycleId}
            open={open === band.band}
            onToggle={() =>
              setOpen((was) => (was === band.band ? null : band.band))
            }
          />
        ))}
      </ul>
    </LedgerSection>
  );
}

const BAND_GRID =
  "grid w-full grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-5 gap-y-2 py-3 text-left sm:grid-cols-[14rem_minmax(0,1fr)_2.5rem_1rem]";

function Band({
  band,
  of,
  rows,
  cycleId,
  open,
  onToggle,
}: {
  band: ApiBandCount;
  of: number;
  rows: ApiScoreRow[] | null;
  cycleId: string;
  open: boolean;
  onToggle: () => void;
}) {
  const row = (
    <>
      <span className="min-w-0">
        <span className="block text-body-sm font-medium text-ink">
          {band.label}
        </span>
        <span className="tabular block text-body-sm text-muted">
          {figure(band.fromBp)} to {figure(band.toBp)}
        </span>
      </span>
      <span
        aria-hidden="true"
        className="block h-1.5 overflow-hidden rounded-full bg-sunken max-sm:order-last max-sm:col-span-3"
      >
        <span
          data-band-bar=""
          className="block h-full rounded-full bg-accent-text"
          style={{ width: `${String((band.people / of) * 100)}%` }}
        />
      </span>
      <span
        className={cn(
          "tabular text-right text-body-sm",
          band.people > 0 ? "font-semibold text-ink" : "text-muted",
        )}
      >
        {band.people}
        <span className="sr-only">
          {" "}
          {band.people === 1 ? "person" : "people"}
        </span>
      </span>
      {band.people > 0 ? (
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 text-faint transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      ) : (
        <span />
      )}
    </>
  );
  if (band.people === 0) return <li className={BAND_GRID}>{row}</li>;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn(BAND_GRID, "hover:bg-canvas")}
      >
        {row}
      </button>
      {open && (
        <div className="pb-5">
          <p className="mb-3 text-body-sm text-muted">{band.meaning}</p>
          <ul className="grid gap-x-10 gap-y-2 text-body-sm sm:grid-cols-2 lg:grid-cols-3">
            {rows
              ? rows.map((person) => (
                  <li
                    key={person.employeeId}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <TextLink
                      href={`/performance/periods/${cycleId}/people/${person.employeeId}`}
                      className="min-w-0 truncate"
                    >
                      {person.employeeName}
                    </TextLink>
                    {person.scoreBp !== null && (
                      <span className="tabular text-muted">
                        {figure(person.scoreBp)}
                      </span>
                    )}
                  </li>
                ))
              : band.names.map((name) => <li key={name}>{name}</li>)}
          </ul>
        </div>
      )}
    </li>
  );
}

/**
 * The five highest scores, and nothing else. A ranking, not a judgement about
 * anybody who is not on it.
 */
export function TopPerformers({
  register,
}: {
  register: ApiScoreRegister | null;
}) {
  const router = useRouter();
  const ranked = (register?.rows ?? [])
    .filter((row) => row.scoreBp !== null)
    .sort((a, b) => (b.scoreBp ?? 0) - (a.scoreBp ?? 0))
    .slice(0, 5);
  if (!register || ranked.length === 0) return null;

  return (
    <LedgerSection title="Highest scores">
      <TableWrap caption="The five highest scores in this period">
        <THead>
          <TH>Person</TH>
          <TH className="hidden sm:table-cell">Department</TH>
          <TH align="right">Score</TH>
        </THead>
        <TBody>
          {ranked.map((row) => {
            const href = `/performance/periods/${register.cycleId}/people/${row.employeeId}`;
            return (
              <TR
                key={row.employeeId}
                interactive
                onClick={rowClick(() => router.push(href))}
              >
                <TDPrimary
                  avatar={row.employeeName}
                  personId={row.employeeId}
                  title={<TextLink href={href}>{row.employeeName}</TextLink>}
                  subtitle={
                    row.departmentName && (
                      <span className="sm:hidden">{row.departmentName}</span>
                    )
                  }
                />
                <TD className="hidden sm:table-cell">{row.departmentName}</TD>
                <TD align="right" className="tabular font-medium text-ink">
                  {scoreHeadline(scoreWords(row) ?? "")}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </TableWrap>
    </LedgerSection>
  );
}

/* ------------------------------------------------------------------ parts */

/**
 * How each part of the score came out: its weight, who it counted for, their
 * average, and in the server's own words who it was left out for and why.
 *
 * A part that counted for nobody has no average, which is not an average of
 * nothing. One the period weights at 0% is not listed: the company is not
 * appraising on it.
 */
export function Parts({ report }: { report: ApiCycleReport }) {
  /* One list for this table and the Results page, so the two never differ. */
  const parts = listedParts(report);
  return (
    <TableWrap caption="Each part of the score across this period">
      <THead>
        <TH>Part</TH>
        <TH align="right">Weight</TH>
        <TH align="right" className="hidden sm:table-cell">
          Counted for
        </TH>
        <TH align="right" className="hidden w-2/5 sm:table-cell">
          Average
        </TH>
      </THead>
      <TBody>
        {parts.map((part) => (
          <TR key={part.key}>
            <TDPrimary
              title={appraisalWords(part.label)}
              subtitle={
                <>
                  <span className="tabular block sm:hidden">
                    {part.includedPeople} of {report.marks.people} people
                    {part.meanBp !== null && `, ${figure(part.meanBp)} average`}
                  </span>
                  {part.excluded.map((reason) => (
                    <span key={reason.reason} className="block">
                      Left out for {reason.people}: {reason.note}
                    </span>
                  ))}
                </>
              }
            />
            <TD align="right" className="tabular">
              {weightLabel(part.weightBp)}
            </TD>
            <TD align="right" className="tabular hidden sm:table-cell">
              {part.includedPeople} of {report.marks.people}
            </TD>
            <TD align="right" className="hidden sm:table-cell">
              {part.meanBp === null ? (
                <span className="text-muted">No average</span>
              ) : (
                <AverageBar bp={part.meanBp} />
              )}
            </TD>
          </TR>
        ))}
      </TBody>
    </TableWrap>
  );
}

/* -------------------------------------------------------------- follow up */

type Named = ApiNamedOnList & {
  reviewId?: string | null;
  employeeComment?: string | null;
};

/**
 * The people one thing is still missing for. The server's sentence is said once
 * where it is the same for everybody, and a person who disputed is quoted. A
 * list with nobody on it is not drawn.
 */
function NamedList({
  title,
  rows,
  cycleId,
}: {
  title: string;
  rows: readonly Named[];
  cycleId: string;
}) {
  const router = useRouter();
  if (rows.length === 0) return null;
  const shared = sharedNote(rows);
  const said = rows.some((row) => row.employeeComment);
  return (
    <LedgerSection title={`${title} (${String(rows.length)})`}>
      {shared && <p className="mb-3 text-body-sm text-muted">{shared}</p>}
      <TableWrap caption={title}>
        <THead>
          <TH>Person</TH>
          <TH className="hidden sm:table-cell">
            {shared === null || said ? "Why" : "Department"}
          </TH>
          <TH align="right">
            <span className="sr-only">Past scores</span>
          </TH>
        </THead>
        <TBody>
          {rows.map((row) => {
            const href = row.reviewId
              ? `/performance/reviews/${row.reviewId}`
              : `/performance/periods/${cycleId}/people/${row.employeeId}`;
            /* Their own words, or the row's own reason where the rows differ. */
            const own =
              row.employeeComment ||
              (shared === null ? inOurWords(row.note) : null);
            return (
              <TR
                key={row.employeeId}
                interactive
                onClick={rowClick(() => router.push(href))}
              >
                <TDPrimary
                  avatar={row.employeeName}
                  personId={row.employeeId}
                  title={<TextLink href={href}>{row.employeeName}</TextLink>}
                  subtitle={
                    <>
                      {row.jobTitle}
                      <span className="block sm:hidden">
                        {own ?? row.departmentName}
                      </span>
                    </>
                  }
                />
                <TD className="hidden sm:table-cell">
                  {own ?? row.departmentName}
                </TD>
                <TD align="right" className="whitespace-nowrap">
                  <TextLink href={`/performance/history/${row.employeeId}`}>
                    Past scores
                  </TextLink>
                </TD>
              </TR>
            );
          })}
        </TBody>
      </TableWrap>
    </LedgerSection>
  );
}
