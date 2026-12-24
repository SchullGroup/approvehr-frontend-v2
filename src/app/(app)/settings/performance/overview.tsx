"use client";

import { Badge, LoadState, Skeleton } from "@/components/ui";
import { SettingRows } from "@/components/settings/setting-rows";
import { PageBody } from "@/components/portal/shell";
import type { ScoreComponent } from "@/lib/api/performance";
import { sourceNote } from "@/lib/demo";
import { MANAGE_ONLY } from "@/lib/performance/appraiser-rule-options";
import type { ManagerAppraisalPart } from "@/lib/performance/overall-mark-wording";
import { useCan } from "@/lib/permissions";
import { useAppraiserRuleOptions } from "@/lib/store/appraiser-rule-options";
import { useFeatureSettings } from "@/lib/store/features";
import { useScoringParts } from "@/lib/store/performance";
import { AppraiserRows } from "./appraiser-rows";
import { OverallMarkRow } from "./overall-mark-row";
import { RatingNames } from "./rating-names";
import { ReviewRoundsRow } from "./review-rounds-row";
import {
  LOAD_FAILED,
  NOT_ON_SERVER,
  NO_SERVER,
  READ_ONLY_MANY,
} from "./setting-copy";
import type { ScoringTabId } from "./places";
import { ScoringHeader } from "./scoring-header";
import { WorkAssistsRow } from "./work-assists-row";
import { WorkInAnswersRow } from "./work-in-answers-row";
import { WorkRecordRow } from "./work-record-row";

/** The source the appraisers' overall mark is scored from. */
const MANAGER_SOURCE: ScoreComponent = "MANAGER_APPRAISAL";

/**
 * Three of the tabs of Appraisal scoring: the appraisers, the rating names and what
 * is kept with a final rating. Each choice says what it is now, and one press changes it.
 *
 * ## What is unknown is not "off"
 *
 * A setting the server has not said has no row, because a switch over a value nobody
 * sent would look saved and decide nothing. When a whole group is unknown the group
 * says why once: it is loading, it did not load, the server does not have it yet, or
 * there is no server.
 */
export function ScoringOverview({
  tab,
}: {
  tab: Exclude<ScoringTabId, "weights" | "sections" | "departments">;
}) {
  const canManage = useCan("MANAGE_SETTINGS");
  const scoring = useScoringParts();
  const connected = scoring.source === "api";
  const demo = sourceNote(connected);

  return (
    <>
      <ScoringHeader
        tab={tab}
        meta={
          demo && (
            <Badge tone="warning" size="sm" dot>
              {demo}
            </Badge>
          )
        }
      />
      <PageBody className="flex flex-col gap-6">
        {!canManage && (
          <p className="text-body-sm text-muted">{READ_ONLY_MANY}</p>
        )}
        {tab === "marks" && (
          <>
            <RatingNames />
            {connected && (
              <FeatureRows>
                <OverallMarkRow
                  onChanged={scoring.reload}
                  managerAppraisal={managerPart(scoring.parts)}
                />
              </FeatureRows>
            )}
          </>
        )}
        {tab === "appraisers" && connected && <AppraiserSettings />}
        {tab === "records" && connected && (
          <FeatureRows>
            <WorkRecordRow />
            <WorkInAnswersRow />
            <WorkAssistsRow />
            <ReviewRoundsRow />
          </FeatureRows>
        )}
        {!connected && <p className="text-body-sm text-muted">{NO_SERVER}</p>}
      </PageBody>
    </>
  );
}

/**
 * What is known about the Manager appraisal source, for the overall rating switch. A
 * server that lists it has the part, whether or not the company has written one from
 * it; one that does not list it predates it; and with the parts not in, nothing is
 * known and nothing is said.
 */
function managerPart(
  parts: ReturnType<typeof useScoringParts>["parts"],
): ManagerAppraisalPart {
  if (parts === null) return { state: "unknown" };
  const source = parts.sources.find((one) => one.source === MANAGER_SOURCE);
  if (!source) return { state: "none" };
  const part = parts.parts.find((one) => one.source === MANAGER_SOURCE);
  return { state: "has", label: part?.name ?? source.label };
}

const waiting = (width: string) => <Skeleton className={`h-4 ${width}`} />;

/** Rows read from the company's settings, or the one line that says why there are none. */
function FeatureRows({ children }: { children: React.ReactNode }) {
  const features = useFeatureSettings();
  /* The oldest of them: a server that has said this has said what it has. */
  const known = features.overallMark !== null;
  if (!known && features.loading)
    return (
      <div
        role="status"
        aria-label="Loading these settings"
        className="divide-y divide-line border-y border-line"
      >
        {[0, 1].map((row) => (
          <div key={row} className="flex min-h-12 items-center py-3">
            {waiting("w-72 max-w-full")}
          </div>
        ))}
      </div>
    );
  if (!known)
    return (
      <p className="text-body-sm text-muted">
        {features.error != null ? LOAD_FAILED : NOT_ON_SERVER}
      </p>
    );
  return <SettingRows>{children}</SettingRows>;
}

function AppraiserSettings() {
  const options = useAppraiserRuleOptions();
  const { view } = options;
  /* The server refuses these to anybody who may not change settings, so nothing
     was asked and there is nothing to draw. */
  if (!options.editable)
    return <p className="text-body-sm text-muted">{MANAGE_ONLY}</p>;
  if (options.predates)
    return <p className="text-body-sm text-muted">{NOT_ON_SERVER}</p>;
  return (
    <LoadState
      loading={options.loading}
      error={options.error}
      hasData={view !== null}
      subject="the appraiser rule settings"
      onRetry={options.reload}
      skeleton="list"
    >
      {view && <AppraiserRows view={view} save={options.save} />}
    </LoadState>
  );
}
