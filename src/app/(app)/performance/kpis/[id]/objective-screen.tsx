"use client";

import { useCallback, useState } from "react";
import {
  Avatar,
  Button,
  ButtonLink,
  LoadState,
  ProgressMeter,
  RowActions,
  TableWrap,
  TBody,
  TD,
  TextLink,
  TH,
  THead,
  TR,
} from "@/components/ui";
import {
  Fact,
  Facts,
  LedgerHead,
  LedgerSection,
  StatusLine,
} from "@/components/ui/ledger";
import { DeclineList } from "@/components/performance/decline-trail";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  formatMeasure,
  isDoneMeasure,
  isUnread,
  performanceApi,
  type ApiGoal,
  type ApiKeyResult,
} from "@/lib/api/performance";
import { useDemoObjectives } from "@/lib/store/performance";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { useFetched } from "@/lib/use-fetched";
import { DoneMeasureRow, MeasureConfirmProvider } from "../../done-measure";
import { quarterText, useAssignablePeople } from "../../goal-dialogs";
import { goalFacts } from "../../goal-facts";
import { missingWords } from "../../send-for-agreement";
import { ownerWords, standingOf, standingWords } from "../list";
import { useObjectiveActions, type ObjectiveLead } from "../objective-actions";
import { ObjectiveTasks } from "./objective-tasks";

/** One objective and what sits under it, from the API or this browser's demo. */
function useObjective(id: string) {
  const { isConnected } = useSession();
  const demo = useDemoObjectives();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [goal, under] = await Promise.allSettled([
        performanceApi.goal(id, signal),
        performanceApi.goals({ parentId: id, pageSize: 200 }, signal),
      ]);
      if (goal.status === "rejected") throw goal.reason;
      return {
        goal: goal.value,
        under: under.status === "fulfilled" ? under.value.data : [],
      };
    },
    [id],
  );
  const fetched = useFetched<{ goal: ApiGoal; under: ApiGoal[] }>(
    `objective:${id}`,
    isConnected,
    load,
  );
  if (isConnected) return fetched;
  const goal = demo.find((one) => one.id === id);
  return {
    data: goal
      ? { goal, under: demo.filter((one) => one.parentId === id) }
      : null,
    loading: false,
    error: null,
    reload: () => undefined,
  };
}

export function ObjectiveScreen({ id }: { id: string }) {
  const { isConnected } = useSession();
  const read = useObjective(id);
  /* A reload answers with nothing until it lands. The page stays as it was
     until then, so saving a number does not blank the screen it was saved on. */
  const [kept, setKept] = useState(read.data);
  if (read.data && read.data !== kept && isConnected) setKept(read.data);
  const shown = read.data ?? (read.error ? null : kept);

  if (shown) {
    const { goal, under } = shown;
    const page = { goal, under, reload: read.reload };
    /* Only an objective nobody owns can be handed to people, and finding out
       whether there is anybody to hand it to costs a read of the directory. */
    return goal.ownerId === null ? (
      <SharedObjective key={goal.id} {...page} />
    ) : (
      <Objective key={goal.id} {...page} canAssign={false} />
    );
  }

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/performance/kpis", label: "Objectives" }]}
        title="Objective"
      />
      <PageBody>
        <LoadState
          loading={read.loading}
          error={read.error}
          subject="this objective"
          onRetry={read.reload}
          missingMeans="record"
          skeleton="detail"
        >
          <p className="text-body-sm text-muted">
            This objective was deleted, or it is not one you can open.
          </p>
        </LoadState>
      </PageBody>
    </>
  );
}

type PageProps = { goal: ApiGoal; under: ApiGoal[]; reload: () => void };

function SharedObjective(props: PageProps) {
  const { employees, loading } = useAssignablePeople(props.goal.departmentId);
  return <Objective {...props} canAssign={loading || employees.length > 0} />;
}

function Objective({
  goal,
  under,
  reload,
  canAssign,
}: PageProps & { canAssign: boolean }) {
  const actions = useObjectiveActions({ goal, canAssign, reload });
  const { done } = goalFacts(goal);
  const standing = standingWords(goal);

  return (
    <MeasureConfirmProvider value={actions.measureConfirm}>
      <PageHeader
        breadcrumb={[{ href: "/performance/kpis", label: "Objectives" }]}
        title={goal.title}
        subline={
          <>
            <span className="inline-flex items-center gap-2">
              {goal.ownerName && (
                <Avatar
                  name={goal.ownerName}
                  employeeId={goal.ownerId}
                  size="xs"
                />
              )}
              {ownerWords(goal)}
            </span>
            <StatusLine tone={standing.tone}>{standing.words}</StatusLine>
          </>
        }
        action={
          <>
            {actions.lead && <LeadButton lead={actions.lead} />}
            {actions.menu.length > 0 && (
              <RowActions
                label="More for this objective"
                items={actions.menu}
              />
            )}
          </>
        }
      />
      <PageBody>
        {/* Beside it where there is room; below it on a phone, where how it is
            going comes before when it is due. */}
        <div className="@container">
          <div className="grid gap-x-12 gap-y-9 @min-[68rem]:grid-cols-[minmax(0,1fr)_14.5rem]">
            <div className="flex min-w-0 flex-col gap-9">
              {goal.approval === "NEEDS_REVISION" && (
                <LedgerSection title="Feedback when it was declined">
                  <DeclineList goal={goal} />
                </LedgerSection>
              )}
              {goal.description && (
                <p className="max-w-prose text-body-md leading-relaxed whitespace-pre-line text-body">
                  {goal.description}
                </p>
              )}
              <Missing
                goal={goal}
                addTarget={actions.addTarget}
                addPeriod={actions.addPeriod}
              />
              <Progress goal={goal} />
              <ObjectiveTasks goal={goal} mayLink={!done} />
              <Under goals={under} />
            </div>
            <About goal={goal} />
          </div>
        </div>
      </PageBody>
      {actions.dialogs}
    </MeasureConfirmProvider>
  );
}

function LeadButton({ lead }: { lead: ObjectiveLead }) {
  return "href" in lead ? (
    <ButtonLink variant="accent" href={lead.href}>
      {lead.label}
    </ButtonLink>
  ) : (
    <Button variant="primary" onClick={lead.onSelect}>
      {lead.label}
    </Button>
  );
}

/**
 * What a draft still lacks, one line with the button that fixes it. Once it is
 * agreed the target is fixed, so there is nothing left to nudge about.
 */
function Missing({
  goal,
  addTarget,
  addPeriod,
}: {
  goal: ApiGoal;
  addTarget: (() => void) | null;
  addPeriod: (() => void) | null;
}) {
  const standing = standingOf(goal);
  if (standing !== "draft" && standing !== "declined") return null;
  const words = missingWords(goal);
  const fix =
    goal.keyResults.length === 0 && goal.childCount === 0 && addTarget
      ? { label: "Add a target", run: addTarget }
      : addPeriod
        ? { label: "Add a period", run: addPeriod }
        : null;
  if (!words || !fix) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-3">
      <p className="text-body-sm text-muted">{words}</p>
      <Button variant="outline" size="sm" onClick={fix.run}>
        {fix.label}
      </Button>
    </div>
  );
}

/* --------------------------------------------------------------- progress -- */

/**
 * One target is said in its own words ("₦6.2m of ₦10m"); several are one
 * percentage with the targets beneath. Nothing recorded yet is said as that and
 * never drawn as 0%.
 */
function Progress({ goal }: { goal: ApiGoal }) {
  const { progress, reads } = goalFacts(goal);
  const measures = goal.keyResults;
  const [only] = measures;
  const nothingRead = reads?.read === 0;

  if (measures.length === 0) {
    /* No targets: the only figure is the one somebody set by finishing it, or
       the average of what sits under it. */
    if (progress === 0) return null;
    return (
      <LedgerHead
        title="Progress"
        figure={<Figure>{progress}%</Figure>}
        subline={<Meter value={progress} />}
      />
    );
  }

  if (measures.length === 1 && only && !isDoneMeasure(only)) {
    return (
      <LedgerHead
        title={only.label}
        figure={
          nothingRead ? (
            <p className="text-h4 text-ink">Nothing recorded yet</p>
          ) : (
            <Figure>{formatMeasure(only.currentValue, only.unit)}</Figure>
          )
        }
        subline={
          <>
            {!nothingRead && <Meter value={shareOf(only)} />}
            <span>{aim(only)}</span>
            <LastRead measure={only} />
          </>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {measures.length > 1 && (
        <LedgerHead
          title="Progress"
          figure={
            nothingRead ? (
              <p className="text-h4 text-ink">Nothing recorded yet</p>
            ) : (
              <Figure>{progress}%</Figure>
            )
          }
          subline={!nothingRead && <Meter value={progress} />}
        />
      )}
      <Targets goal={goal} />
    </div>
  );
}

const Figure = ({ children }: { children: React.ReactNode }) => (
  <p className="tabular text-h1 font-semibold text-ink">{children}</p>
);

const Meter = ({ value }: { value: number }) => (
  <span className="block w-44">
    <ProgressMeter value={value} size="sm" />
  </span>
);

const shareOf = (measure: ApiKeyResult) =>
  Math.round(Math.min(100, Math.max(0, measure.percent)));

const aim = (measure: ApiKeyResult) =>
  measure.lowerIsBetter
    ? `Down to ${formatMeasure(measure.targetValue, measure.unit)} from ${formatMeasure(measure.startValue, measure.unit)}`
    : `Target ${formatMeasure(measure.targetValue, measure.unit)}`;

function LastRead({ measure }: { measure: ApiKeyResult }) {
  const timeZone = useOrgTimezone();
  if (isUnread(measure) || !measure.lastReadAt) return null;
  return <span>Updated {formatDateShort(measure.lastReadAt, timeZone)}</span>;
}

function Targets({ goal }: { goal: ApiGoal }) {
  const timeZone = useOrgTimezone();
  const numbers = goal.keyResults.filter((one) => !isDoneMeasure(one));
  const milestones = goal.keyResults.filter(isDoneMeasure);
  return (
    <LedgerSection title={goal.keyResults.length === 1 ? "Target" : "Targets"}>
      {numbers.length > 0 && (
        <TableWrap caption={`Targets of ${goal.title}`}>
          <THead>
            <TH>Target</TH>
            <TH align="right">Now</TH>
            <TH align="right">Aim</TH>
            <TH align="right" className="hidden sm:table-cell">
              Updated
            </TH>
          </THead>
          <TBody>
            {numbers.map((measure) => (
              <TR key={measure.id}>
                <TD>
                  <span className="font-medium text-ink">{measure.label}</span>
                  {!isUnread(measure) && (
                    <span className="mt-1.5 flex items-center gap-2.5 text-meta text-muted">
                      <Meter value={shareOf(measure)} />
                      <span className="tabular">{shareOf(measure)}%</span>
                    </span>
                  )}
                </TD>
                <TD align="right" className="tabular font-medium text-ink">
                  {isUnread(measure) ? (
                    <span className="font-normal text-muted">Not recorded</span>
                  ) : (
                    formatMeasure(measure.currentValue, measure.unit)
                  )}
                </TD>
                <TD align="right" className="tabular">
                  {formatMeasure(measure.targetValue, measure.unit)}
                  {measure.lowerIsBetter && (
                    <span className="block text-meta text-muted">
                      from {formatMeasure(measure.startValue, measure.unit)}
                    </span>
                  )}
                </TD>
                <TD align="right" className="hidden sm:table-cell">
                  {!isUnread(measure) && measure.lastReadAt
                    ? formatDateShort(measure.lastReadAt, timeZone)
                    : null}
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      )}
      {milestones.length > 0 && (
        <ul className="divide-y divide-line border-y border-line [&>li]:py-3.5">
          {milestones.map((measure) => (
            <DoneMeasureRow
              key={measure.id}
              measure={measure}
              goalOwnerId={goal.ownerId}
            />
          ))}
        </ul>
      )}
    </LedgerSection>
  );
}

/* ----------------------------------------------------- what is around it -- */

function Under({ goals }: { goals: readonly ApiGoal[] }) {
  if (goals.length === 0) return null;
  return (
    <LedgerSection title="Objectives under this">
      <TableWrap caption="Objectives under this one">
        <THead>
          <TH>Objective</TH>
          <TH className="hidden sm:table-cell">Owner</TH>
          <TH align="right">Progress</TH>
          <TH className="hidden sm:table-cell">Status</TH>
        </THead>
        <TBody>
          {goals.map((goal) => {
            const { progress, reads } = goalFacts(goal);
            const standing = standingWords(goal);
            return (
              <TR key={goal.id}>
                <TD>
                  <TextLink
                    href={`/performance/kpis/${goal.id}`}
                    className="font-medium"
                  >
                    {goal.title}
                  </TextLink>
                  <span className="block text-meta text-muted sm:hidden">
                    {ownerWords(goal)}
                  </span>
                </TD>
                <TD className="hidden sm:table-cell">{ownerWords(goal)}</TD>
                <TD align="right" className="tabular">
                  {reads?.read === 0 ? null : `${String(progress)}%`}
                </TD>
                <TD className="hidden sm:table-cell">
                  <StatusLine tone={standing.tone}>{standing.words}</StatusLine>
                </TD>
              </TR>
            );
          })}
        </TBody>
      </TableWrap>
    </LedgerSection>
  );
}

function About({ goal }: { goal: ApiGoal }) {
  const timeZone = useOrgTimezone();
  return (
    <Facts>
      {goal.dueQuarter && (
        <Fact label="Due">{quarterText(goal.dueQuarter)}</Fact>
      )}
      {goal.reviewCycleName && (
        <Fact label="Counts in">{goal.reviewCycleName}</Fact>
      )}
      {goal.departmentName && goal.ownerName && (
        <Fact label="Department">{goal.departmentName}</Fact>
      )}
      {goal.parentId && goal.parentTitle && (
        <Fact label="Supports">
          <TextLink href={`/performance/kpis/${goal.parentId}`}>
            {goal.parentTitle}
          </TextLink>
        </Fact>
      )}
      {goal.agreedAt && (
        <Fact label="Agreed">{formatDateShort(goal.agreedAt, timeZone)}</Fact>
      )}
      {!goal.agreedAt && goal.submittedAt && (
        <Fact label="Sent">{formatDateShort(goal.submittedAt, timeZone)}</Fact>
      )}
    </Facts>
  );
}
