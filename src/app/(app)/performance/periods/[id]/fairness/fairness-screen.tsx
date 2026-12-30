"use client";

import { useState } from "react";
import { Scale } from "lucide-react";
import {
  ButtonLink,
  Callout,
  Disclosure,
  EmptyState,
  LoadState,
  SegmentedControl,
  Tabs,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { LedgerSection } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type {
  ApiFairness,
  ApiFairnessDimension,
  ApiFairnessManager,
  FairnessPeriods,
} from "@/lib/api/performance";
import { useCan } from "@/lib/permissions";
import {
  gapOutOf5,
  outOf5,
  sizeOutOf5,
} from "@/lib/performance/fairness-words";
import {
  FAIRNESS_OFFLINE,
  useCycleFairness,
  useReviewFlags,
} from "@/lib/store/performance";
import { PeopleToReview, flaggedCount } from "./people-to-review";
import { ComparisonTable } from "./visuals";

type Tab = "people" | "groups" | "managers";

export function FairnessScreen({
  cycleId,
  picker,
  home = false,
  initialTab,
}: {
  cycleId: string;
  /** The period to look at, where this is the module's page and there are several. */
  picker?: React.ReactNode;
  /** The module's own page, rather than one opened from inside a period. */
  home?: boolean;
  initialTab?: "people" | undefined;
}) {
  const allowed = useCan("VIEW_FAIRNESS");
  const [periods, setPeriods] = useState<FairnessPeriods>(1);
  const [chosen, setTab] = useState<Tab | null>(initialTab ?? null);
  const detail = useCycleFairness(cycleId, periods, allowed);
  const data = detail.fairness;
  const review = useReviewFlags(cycleId, allowed);
  /* It opens on the people to review whenever anybody is flagged, because that
     is the one thing to do; the averages are what you read to understand it.
     Settled once, so deciding the last one does not move the reader. */
  const [first, setFirst] = useState<Tab | null>(null);
  if (first === null && review.flags) {
    setFirst(flaggedCount(review.flags) > 0 ? "people" : "groups");
  }
  const tab: Tab = chosen ?? first ?? "groups";
  const open = review.flags?.counts.open ?? 0;

  return (
    <>
      <PageHeader
        {...(home
          ? {}
          : {
              breadcrumb: [
                { href: "/performance", label: "Performance" },
                {
                  href: `/performance/periods/${cycleId}`,
                  label: detail.cycle?.name ?? "Appraisal period",
                },
              ],
            })}
        title="Fairness check"
        {...(data
          ? {
              meta: (
                <InfoTooltip label="How flags work" text={flagRules(data)} />
              ),
            }
          : {})}
        action={
          <>
            {allowed && data && tab !== "people" && (
              <SegmentedControl
                label="Periods counted"
                value={String(periods) as "1" | "3"}
                onChange={(value) => setPeriods(value === "3" ? 3 : 1)}
                options={[
                  { value: "1", label: "This period" },
                  { value: "3", label: "Last 3 periods" },
                ]}
              />
            )}
            {picker}
          </>
        }
      />

      <PageBody>
        {!allowed ? (
          <EmptyState
            plain
            icon={<Scale aria-hidden="true" />}
            title="You don't have access to the fairness check"
            description="It needs the “See the fairness check” permission."
            action={
              <ButtonLink
                href={`/performance/periods/${cycleId}`}
                variant="outline"
              >
                Back to the period
              </ButtonLink>
            }
          />
        ) : !detail.available ? (
          <Callout tone="neutral">{FAIRNESS_OFFLINE}</Callout>
        ) : (
          <LoadState
            loading={detail.loading}
            error={detail.error}
            subject="the fairness check"
            onRetry={detail.reload}
            hasData={Boolean(data)}
            skeleton="detail"
          >
            {data && (
              <Tabs
                items={[
                  {
                    id: "people",
                    label: "People to review",
                    ...(open > 0 ? { count: open } : {}),
                  },
                  { id: "groups", label: "Groups" },
                  { id: "managers", label: "Managers" },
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
            )}
          </LoadState>
        )}
      </PageBody>
    </>
  );
}

/** How a flag is decided, said once, behind one icon on the title. */
function flagRules(data: ApiFairness): string {
  return (
    `Scores are compared before the score review. A group is flagged when its gap is ${sizeOutOf5(data.rules.minGapBp)} or more and is unlikely to be chance. ` +
    `Groups under ${String(data.rules.minGroup)} people are hidden. Religion and state of origin aren't checked. ` +
    `A manager is flagged at ${sizeOutOf5(data.managers.rules.apartBp)} from everyone else, or when their scores barely vary. The thin line is the likely range.`
  );
}

const against = (data: ApiFairness) =>
  data.averageBp === null
    ? "Against the average"
    : `Against the average, ${outOf5(data.averageBp)}`;

function Groups({ data }: { data: ApiFairness }) {
  const flagged = data.dimensions.filter(
    (dimension) => dimension.flags.length > 0,
  );
  const moves = data.calibration.byGroup.filter(
    (dimension) => dimension.comparable && dimension.groups,
  );
  const moved = data.calibration.moved > 0 && moves.length > 0;
  return (
    <div className="flex flex-col gap-10">
      {flagged.map((dimension) => (
        <GroupGap key={dimension.key} dimension={dimension} data={data} />
      ))}
      {flagged.length === 0 && (
        <EmptyState
          title={
            data.compared === 0 ? "No scores yet" : "No gaps between groups"
          }
        />
      )}
      {moved && <MovedByGroup data={data} />}
      {data.skipped.length > 0 && data.compared > 0 && (
        <Disclosure
          dense
          title={`${String(data.skipped.length)} ${data.skipped.length === 1 ? "person" : "people"} not counted`}
        >
          <ul className="grid gap-x-8 gap-y-1.5 text-body-sm text-body sm:grid-cols-2">
            {data.skipped.map((one) => (
              <li key={one.name}>
                {one.name}
                <span className="text-muted">, {one.reason.toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}

/**
 * A grouping where a gap was found: what the gap is, in one line, over
 * everybody's averages. A grouping with nothing flagged is not drawn.
 */
function GroupGap({
  dimension,
  data,
}: {
  dimension: ApiFairnessDimension;
  data: ApiFairness;
}) {
  const named = new Set(
    dimension.flags.flatMap((flag) => [
      flag.label,
      ...(flag.against ? [flag.against] : []),
    ]),
  );
  const centre = data.averageBp ?? 0;
  const hidden = dimension.hidden.reduce((n, one) => n + one.people, 0);
  const left = [
    hidden > 0 ? `${String(hidden)} in groups too small to show` : null,
    dimension.notRecorded > 0
      ? `${String(dimension.notRecorded)} not recorded`
      : null,
  ].filter(Boolean);
  return (
    <LedgerSection title={findingWords(dimension)}>
      <ComparisonTable
        caption={`Average score by ${dimension.label.toLowerCase()}`}
        what={dimension.label}
        counted="People"
        centre={against(data)}
        centreBp={data.averageBp}
        rows={dimension.groups.map((group) => ({
          label: group.label,
          count: group.people,
          meanBp: group.meanBp,
          valueBp: group.meanBp - centre,
          lowBp: group.lowBp === null ? null : group.lowBp - centre,
          highBp: group.highBp === null ? null : group.highBp - centre,
          flagged: named.has(group.label),
        }))}
      />
      {left.length > 0 && (
        <p className="mt-3 text-body-sm text-muted">{left.join(", ")}</p>
      )}
    </LedgerSection>
  );
}

/** "Women: 0.3 lower than men". */
function findingWords(dimension: ApiFairnessDimension): string {
  const finding = dimension.flags[0]!;
  const mean = (label: string | null) =>
    dimension.groups.find((group) => group.label === label)?.meanBp;
  const [own, other] = [mean(finding.label), mean(finding.against)];
  /* The difference of the two averages in the table, where both are in it. */
  const size =
    own !== undefined && other !== undefined
      ? Math.abs(gapOutOf5(own, other)).toFixed(1)
      : sizeOutOf5(finding.gapBp);
  return `${finding.label}: ${size} ${finding.gapBp < 0 ? "lower" : "higher"} than ${finding.against ? finding.against.toLowerCase() : "everyone else"}`;
}

/** Whose scores the score review changed, by group: the average change for each. */
function MovedByGroup({ data }: { data: ApiFairness }) {
  const { moved, up, down, byGroup } = data.calibration;
  return (
    <LedgerSection title="What the score review changed">
      <p className="mb-6 text-body-sm text-muted">
        {moved} {moved === 1 ? "score" : "scores"} changed: {up} up, {down} down
      </p>
      <div className="flex flex-col gap-8">
        {byGroup.map((dimension) =>
          dimension.comparable && dimension.groups ? (
            <ComparisonTable
              key={dimension.key}
              caption={`Average score change by ${dimension.label.toLowerCase()}`}
              what={dimension.label}
              counted="Changes"
              centre="Average change"
              rows={dimension.groups.map((group) => ({
                label: group.label,
                count: group.moves,
                valueBp: group.averageMoveBp,
                flagged: Math.abs(group.averageMoveBp) >= data.rules.minGapBp,
              }))}
            />
          ) : null,
        )}
      </div>
    </LedgerSection>
  );
}

function managerNote(manager: ApiFairnessManager): string | undefined {
  if (manager.flags.includes("flat")) return "Scores everyone the same";
  if (manager.flags.includes("apart") && manager.gap) {
    return `${sizeOutOf5(manager.gap.gapBp)} ${manager.gap.gapBp < 0 ? "lower" : "higher"} than other managers`;
  }
  return undefined;
}

function Managers({ data }: { data: ApiFairness }) {
  const { managers, hidden, rules } = data.managers;
  const centre = data.averageBp ?? 0;
  if (managers.length === 0) {
    return (
      <EmptyState
        title="Nobody has scored enough people yet"
        description={`A manager is compared once they have scored ${String(rules.minRated)} people.`}
      />
    );
  }
  return (
    <>
      <ComparisonTable
        caption="Average score given by each manager"
        what="Manager"
        counted="Scored"
        centre={against(data)}
        centreBp={data.averageBp}
        rows={managers.map((manager) => ({
          label: manager.name,
          count: manager.people,
          meanBp: manager.meanBp,
          valueBp: manager.meanBp - centre,
          lowBp: manager.lowBp === null ? null : manager.lowBp - centre,
          highBp: manager.highBp === null ? null : manager.highBp - centre,
          spreadBp: manager.spreadBp,
          flagged: manager.flags.length > 0,
          note: managerNote(manager),
        }))}
      />
      {hidden.managers > 0 && (
        <p className="mt-3 text-body-sm text-muted">
          {hidden.managers} {hidden.managers === 1 ? "manager" : "managers"} who
          scored fewer than {rules.minRated} people{" "}
          {hidden.managers === 1 ? "isn’t" : "aren’t"} shown
        </p>
      )}
    </>
  );
}
