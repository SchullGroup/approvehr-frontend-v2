"use client";

import { useEffect } from "react";
import { Badge, LedgerSection, LoadState, Skeleton } from "@/components/ui";
import { SettingRow, SettingRows } from "@/components/settings/setting-rows";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { weightLabel, type ScoreComponent } from "@/lib/api/performance";
import { sourceNote } from "@/lib/demo";
import {
  APPRAISERS_TAB,
  MANAGE_ONLY,
} from "@/lib/performance/appraiser-rule-options";
import type { ManagerAppraisalPart } from "@/lib/performance/overall-mark-wording";
import { useCan } from "@/lib/permissions";
import { useAppraiserRuleOptions } from "@/lib/store/appraiser-rule-options";
import { useDepartmentWeights } from "@/lib/store/department-weights";
import { useFeatureSettings } from "@/lib/store/features";
import {
  useScoringParts,
  useScoringStructure,
  useSections,
} from "@/lib/store/performance";
import { AppraiserRows } from "./appraiser-rows";
import { OverallMarkRow } from "./overall-mark-row";
import { RatingNamesRow } from "./rating-names";
import { ReviewRoundsRow } from "./review-rounds-row";
import {
  LOAD_FAILED,
  NOT_ON_SERVER,
  NO_SERVER,
  READ_ONLY_MANY,
} from "./setting-copy";
import {
  DEPARTMENTS_HREF,
  PARTS_HREF,
  SECTIONS_HREF,
  type ScoringTabId,
} from "./places";
import { WorkAssistsRow } from "./work-assists-row";
import { WorkInAnswersRow } from "./work-in-answers-row";
import { WorkRecordRow } from "./work-record-row";

/** The source the appraisers' overall mark is scored from. */
const MANAGER_SOURCE: ScoreComponent = "MANAGER_APPRAISAL";

/**
 * How a score is made, as answers: what each thing is set to now, and one press to
 * change it.
 *
 * ## What is unknown is not "off"
 *
 * A setting the server has not said has no row, because a switch over a value nobody
 * sent would look saved and decide nothing. When a whole group is unknown the group
 * says why once: it is loading, it did not load, the server does not have it yet, or
 * there is no server.
 */
export function ScoringOverview({ at }: { at: ScoringTabId }) {
  const canManage = useCan("MANAGE_SETTINGS");
  const scoring = useScoringParts();
  const connected = scoring.source === "api";
  const demo = sourceNote(connected);

  /* A link to a place on this page lands on it. */
  useEffect(() => {
    if (at === "appraisers" || at === "records")
      document.getElementById(at)?.scrollIntoView({ block: "start" });
  }, [at]);

  return (
    <>
      <PageHeader
        title="Appraisal scoring"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        meta={
          demo && (
            <Badge tone="warning" size="sm" dot>
              {demo}
            </Badge>
          )
        }
      />
      <PageBody className="flex flex-col gap-10">
        <div className="flex flex-col gap-3">
          {!canManage && (
            <p className="text-body-sm text-muted">{READ_ONLY_MANY}</p>
          )}
          <SettingRows>
            <PartsRow scoring={scoring} />
            {connected && <SectionsRow />}
            {connected && <DepartmentsRow />}
            <RatingNamesRow />
          </SettingRows>
        </div>

        {connected ? (
          <>
            <LedgerSection title="On the form">
              <FeatureRows>
                <OverallMarkRow
                  onChanged={scoring.reload}
                  managerAppraisal={managerPart(scoring.parts)}
                />
                <WorkInAnswersRow />
                <ReviewRoundsRow />
              </FeatureRows>
            </LedgerSection>
            <div id="appraisers" className="scroll-mt-6">
              <LedgerSection title={APPRAISERS_TAB}>
                <AppraiserSettings />
              </LedgerSection>
            </div>
            <div id="records" className="scroll-mt-6">
              <LedgerSection title="Work done in the period">
                <FeatureRows>
                  <WorkRecordRow />
                  <WorkAssistsRow />
                </FeatureRows>
              </LedgerSection>
            </div>
          </>
        ) : (
          <p className="text-body-sm text-muted">{NO_SERVER}</p>
        )}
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

function PartsRow({
  scoring,
}: {
  scoring: ReturnType<typeof useScoringParts>;
}) {
  const structure = useScoringStructure();
  const older = structure.predates || structure.source === "demo";
  const named = older
    ? scoring.parts?.parts.map((part) => ({
        label: part.name,
        weightBp: part.weightBp,
      }))
    : structure.structure?.appraisals;
  const failed = older ? scoring.error : structure.error;
  const counted = named?.filter((one) => one.weightBp > 0);
  return (
    <SettingRow
      label="Parts of the score"
      value={
        counted
          ? counted.length === 0
            ? "Nothing counts yet"
            : counted
                .map((one) => `${one.label} ${weightLabel(one.weightBp)}`)
                .join(", ")
          : failed
            ? "Didn't load"
            : waiting("w-48")
      }
      href={PARTS_HREF}
    />
  );
}

function SectionsRow() {
  const { sections, loading } = useSections();
  const count = sections.length;
  return (
    <SettingRow
      label="Sections"
      value={
        loading
          ? waiting("w-20")
          : count === 0
            ? "None yet"
            : `${String(count)} ${count === 1 ? "section" : "sections"}`
      }
      href={SECTIONS_HREF}
    />
  );
}

function DepartmentsRow() {
  const { view, error, predates } = useDepartmentWeights();
  /* A server without department weights has nothing behind the row. */
  if (predates) return null;
  const own = view?.departments.filter((one) => one.state === "OWN").length;
  return (
    <SettingRow
      label="Departments"
      value={
        own === undefined
          ? error
            ? "Didn't load"
            : waiting("w-32")
          : own === 0
            ? "All follow the company"
            : `${String(own)} with ${own === 1 ? "its" : "their"} own weights`
      }
      href={DEPARTMENTS_HREF}
    />
  );
}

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
