"use client";

import { useState } from "react";
import { Scale } from "lucide-react";
import {
  ButtonLink,
  Callout,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Disclosure,
  SegmentedControl,
  Stat,
  StatGrid,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  Tabs,
  LoadState,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type {
  ApiFairness,
  ApiFairnessDimension,
  FairnessPeriods,
} from "@/lib/api/performance";
import { useCan } from "@/lib/permissions";
import {
  FAIRNESS_OFFLINE,
  useCycleFairness,
  useReviewFlags,
} from "@/lib/store/performance";
import { pct, points } from "./charts";
import { DivergingBars, type DivergingRow } from "./visuals";
import { pointsWord } from "@/components/performance/record-check";
import { PeopleToReview, flaggedCount } from "./people-to-review";

type Tab = "groups" | "managers" | "people";

export function FairnessScreen({
  cycleId,
  picker,
  initialTab,
}: {
  cycleId: string;
  /** Set when this is the Performance module page rather than one period's. */
  picker?: React.ReactNode;
  initialTab?: "people" | undefined;
}) {
  const allowed = useCan("VIEW_FAIRNESS");
  const [periods, setPeriods] = useState<FairnessPeriods>(1);
  const [chosen, setTab] = useState<Tab | null>(initialTab ?? null);
  const detail = useCycleFairness(cycleId, periods, allowed);
  const data = detail.fairness;
  const review = useReviewFlags(cycleId, allowed);
  /* It opens on the people to review whenever anybody is flagged, because that
     is the one thing to do; the statistics are what you read to understand it. */
  const flagged = flaggedCount(review.flags);
  const tab: Tab = chosen ?? (flagged > 0 ? "people" : "groups");

  return (
    <>
      <PageHeader
        breadcrumb={
          picker
            ? [{ href: "/performance", label: "Performance" }]
            : [
                { href: "/performance", label: "Performance" },
                {
                  href: `/performance/periods/${cycleId}`,
                  label: detail.cycle?.name ?? "Appraisal period",
                },
              ]
        }
        title="Fairness check"
        meta={
          picker || detail.cycle || data ? (
            <span className="flex flex-wrap items-center gap-2">
              {picker}
              {data && (
                <InfoTooltip label="How flags work" text={flagRules(data)} />
              )}
            </span>
          ) : undefined
        }
        action={
          allowed && tab !== "people" ? (
            <SegmentedControl
              label="Periods counted"
              value={String(periods) as "1" | "3"}
              onChange={(value) => setPeriods(value === "3" ? 3 : 1)}
              options={[
                { value: "1", label: "This period" },
                { value: "3", label: "Last 3 periods" },
              ]}
            />
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-6">
        {!allowed ? (
          <Card>
            <EmptyState
              plain
              icon={<Scale aria-hidden="true" />}
              title="You don't have access to the fairness check"
              description="It needs the “See the fairness check” permission."
              action={
                <ButtonLink
                  href={`/performance/periods/${cycleId}`}
                  variant="secondary"
                >
                  Back to the period
                </ButtonLink>
              }
            />
          </Card>
        ) : !detail.available ? (
          <Callout tone="neutral">{FAIRNESS_OFFLINE}</Callout>
        ) : null}

        <LoadState
          loading={detail.loading}
          error={detail.error}
          subject="the fairness check"
          onRetry={detail.reload}
          hasData={Boolean(data)}
          skeleton="detail"
        >
          {data && (
            <>
              {tab !== "people" && (
                <Summary data={data} flaggedPeople={flagged} />
              )}
              <Tabs
                items={[
                  {
                    id: "groups",
                    label: "Groups",
                    count: flagCount(data) || undefined,
                  },
                  { id: "managers", label: "Managers" },
                  {
                    id: "people",
                    label: "People to review",
                    count: flagged || undefined,
                  },
                ]}
                value={tab}
                onChange={(id) => setTab(id as Tab)}
              >
                {tab === "groups" && <Groups data={data} />}
                {tab === "managers" && <Managers data={data} />}
                {tab === "people" && (
                  <PeopleToReview
                    cycleId={cycleId}
                    flags={review.flags}
                    loading={review.loading}
                    error={review.error}
                    reload={review.reload}
                    stage={detail.cycle?.stage ?? null}
                  />
                )}
              </Tabs>
            </>
          )}
        </LoadState>
      </PageBody>
    </>
  );
}

/** Three figures to anchor the page before any of the detail. */
function Summary({
  data,
  flaggedPeople,
}: {
  data: ApiFairness;
  flaggedPeople: number;
}) {
  const groups = flagCount(data);
  const managers = data.managers.managers.filter(
    (m) => m.flags.length > 0,
  ).length;
  const total = groups + managers + flaggedPeople;
  const parts = [
    flaggedPeople > 0 &&
      `${String(flaggedPeople)} ${flaggedPeople === 1 ? "person" : "people"}`,
    groups > 0 && `${String(groups)} ${groups === 1 ? "group" : "groups"}`,
    managers > 0 &&
      `${String(managers)} ${managers === 1 ? "manager" : "managers"}`,
  ].filter(Boolean);
  return (
    <StatGrid columns={3}>
      <Stat label="People compared" value={String(data.compared)} />
      <Stat
        label="Company average"
        value={data.averageBp === null ? "None yet" : pct(data.averageBp)}
      />
      <Stat
        label="Need a look"
        value={
          <span className={total > 0 ? "text-warning-text" : undefined}>
            {String(total)}
          </span>
        }
        hint={parts.length ? parts.join(", ") : "Nothing flagged"}
      />
    </StatGrid>
  );
}

function flagCount(data: ApiFairness) {
  return data.dimensions.reduce((n, d) => n + d.flags.length, 0);
}

/**
 * How a flag is decided, and who is left out of the comparison, as one tooltip
 * on the title. Rules are said once and out of the way.
 */
function flagRules(data: ApiFairness): string {
  const skipped =
    data.skipped.length > 0
      ? ` Not counted: ${data.skipped.map((s) => `${s.name} (${s.reason.toLowerCase()})`).join(", ")}.`
      : "";
  return (
    `Scores are compared before the score review. A group is flagged when its gap is at least ${pct(data.rules.minGapBp).replace("%", "")} points and the likely range doesn't cross zero. ` +
    `Groups under ${String(data.rules.minGroup)} people are hidden. Religion and state of origin aren't checked. ` +
    `A manager is flagged at ${pct(data.managers.rules.apartBp).replace("%", "")} points from everyone else, or when their scores barely vary.` +
    skipped
  );
}

function Groups({ data }: { data: ApiFairness }) {
  const flagged = data.dimensions.filter(
    (dimension) => dimension.flags.length > 0,
  );
  const moves = data.calibration.byGroup.filter(
    (dimension) => dimension.comparable && dimension.groups,
  );
  if (data.compared === 0) {
    return (
      <Card>
        <EmptyState
          compact
          icon={<Scale aria-hidden="true" />}
          title="No scores yet"
        />
      </Card>
    );
  }
  if (flagged.length === 0 && (data.calibration.moved === 0 || !moves.length)) {
    return (
      <Card>
        <EmptyState
          compact
          icon={<Scale aria-hidden="true" />}
          title="No gaps flagged"
        />
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {flagged.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {flagged.map((dimension) => (
            <GroupCard
              key={dimension.key}
              dimension={dimension}
              averageBp={data.averageBp}
            />
          ))}
        </div>
      )}
      {data.calibration.moved > 0 && moves.length > 0 && (
        <CalibrationByGroup data={data} />
      )}
    </div>
  );
}

/**
 * Who calibration moved, by group: the average move for each, either side of
 * "no move". Only groups big enough to compare are listed.
 */
function CalibrationByGroup({ data }: { data: ApiFairness }) {
  const { moved, up, down, byGroup } = data.calibration;
  return (
    <Card>
      <CardHeader
        level={3}
        title="Who the score review moved"
        description="Average move in score, by group"
      />
      <CardBody className="flex flex-col gap-6">
        <StatGrid columns={3}>
          <Stat label="Scores changed" value={String(moved)} />
          <Stat label="Moved up" value={String(up)} />
          <Stat label="Moved down" value={String(down)} />
        </StatGrid>
        <div className="grid gap-8 lg:grid-cols-2">
          {byGroup.map((dimension) =>
            dimension.comparable && dimension.groups ? (
              <section key={dimension.key} className="min-w-0">
                <h4 className="mb-2 text-body-sm font-semibold text-ink">
                  {dimension.label}
                </h4>
                <DivergingBars
                  caption={`Average score change by ${dimension.label.toLowerCase()}`}
                  centreLabel="no change"
                  countUnit="changes"
                  rows={dimension.groups.map((g) => ({
                    label: g.label,
                    valueBp: g.averageMoveBp,
                    count: g.moves,
                    flagged: Math.abs(g.averageMoveBp) >= data.rules.minGapBp,
                    tip: `${g.label}: ${points(g.averageMoveBp)} on average over ${String(g.moves)} changes`,
                  }))}
                />
              </section>
            ) : null,
          )}
        </div>
      </CardBody>
    </Card>
  );
}

/**
 * One card for a grouping where a gap was found: the averages on one chart, and
 * who is flagged against whom underneath. Only flagged groupings get a card, so
 * there is no "no clear gap" badge and no switch to a table or bands.
 */
export function GroupCard({
  dimension,
  averageBp,
}: {
  dimension: ApiFairnessDimension;
  averageBp: number | null;
}) {
  const flagged = new Set(
    dimension.flags.flatMap((f) => [
      f.label,
      ...(f.against ? [f.against] : []),
    ]),
  );
  const finding = dimension.flags[0]!;
  const title = `${finding.label} scores ${pointsWord(finding.gapBp)} ${finding.gapBp < 0 ? "lower" : "higher"} than ${finding.against ? finding.against.toLowerCase() : "everyone else"}`;
  const centre = averageBp ?? 0;
  const rows: DivergingRow[] = dimension.groups.map((g) => ({
    label: g.label,
    valueBp: g.meanBp - centre,
    lowBp: g.lowBp === null ? null : g.lowBp - centre,
    highBp: g.highBp === null ? null : g.highBp - centre,
    count: g.people,
    flagged: flagged.has(g.label),
    tip: `${g.label}: ${pct(g.meanBp)} average, ${String(g.people)} people`,
  }));
  const hiddenPeople = dimension.hidden.reduce((n, h) => n + h.people, 0);
  const footer = [
    dimension.hidden.length
      ? `${String(dimension.hidden.length)} small ${dimension.hidden.length === 1 ? "group" : "groups"} not shown (${String(hiddenPeople)} people)`
      : null,
    dimension.notRecorded
      ? `${String(dimension.notRecorded)} not recorded`
      : null,
  ].filter(Boolean);

  return (
    <Card className="min-w-0">
      <CardHeader level={3} title={title} description={dimension.label} />
      <CardBody>
        <DivergingBars
          caption={`Average score by ${dimension.label.toLowerCase()}, against the company average`}
          centreLabel="company average"
          countUnit="people"
          rows={rows}
        />
      </CardBody>
      {footer.length > 0 && (
        <div className="border-t border-line px-5 py-3 text-body-sm text-muted">
          {footer.join(" · ")}
        </div>
      )}
    </Card>
  );
}

const MANAGER_NOTE = (
  m: ApiFairness["managers"]["managers"][number],
): string | undefined => {
  if (m.flags.includes("flat")) return "Scores everyone the same";
  if (m.flags.includes("apart") && m.gap)
    return m.gap.gapBp < 0
      ? "Marks lower than others"
      : "Marks higher than others";
  return undefined;
};

function Managers({ data }: { data: ApiFairness }) {
  const { managers, hidden } = data.managers;
  const centre = data.averageBp ?? 0;

  return (
    <Card>
      <CardHeader
        level={3}
        title="How managers score their teams"
        description="Average score given, against the company average"
      />
      {managers.length === 0 ? (
        <CardBody className="text-body-sm text-muted">
          No manager has rated enough people to show yet.
        </CardBody>
      ) : (
        <>
          <CardBody>
            <DivergingBars
              caption="Average score given by each manager, against the company average"
              centreLabel="company average"
              countUnit="rated"
              rows={managers.map((m) => ({
                label: m.name,
                valueBp: m.meanBp - centre,
                lowBp: m.lowBp === null ? null : m.lowBp - centre,
                highBp: m.highBp === null ? null : m.highBp - centre,
                count: m.people,
                flagged: m.flags.length > 0,
                note: MANAGER_NOTE(m),
                tip: `${m.name}: ${pct(m.meanBp)} average over ${String(m.people)} people`,
              }))}
            />
          </CardBody>
          <div className="border-t border-line px-5 py-1">
            <Disclosure dense title="View as table">
              <TableWrap caption="Managers">
                <THead>
                  <TH>Manager</TH>
                  <TH className="text-right">Rated</TH>
                  <TH className="text-right">Average</TH>
                  <TH className="text-right">Vs others</TH>
                  <TH className="text-right">Spread</TH>
                </THead>
                <TBody>
                  {managers.map((m) => (
                    <TR key={m.name}>
                      <TD>{m.name}</TD>
                      <TD className="text-right tabular-nums">{m.people}</TD>
                      <TD className="text-right tabular-nums">
                        {pct(m.meanBp)}
                      </TD>
                      <TD className="text-right tabular-nums">
                        {m.gap ? points(m.gap.gapBp) : "No gap"}
                      </TD>
                      <TD className="text-right tabular-nums">
                        {m.spreadBp === null
                          ? "No data"
                          : points(m.spreadBp).replace("+", "")}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            </Disclosure>
          </div>
        </>
      )}
      {hidden.managers > 0 && (
        <div className="border-t border-line px-5 py-3 text-body-sm text-muted">
          {hidden.managers} {hidden.managers === 1 ? "manager" : "managers"} who
          rated fewer than {data.managers.rules.minRated} people{" "}
          {hidden.managers === 1 ? "isn’t" : "aren’t"} shown
        </div>
      )}
    </Card>
  );
}
