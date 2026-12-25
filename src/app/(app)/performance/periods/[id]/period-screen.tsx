"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ButtonLink,
  LoadState,
  RowActions,
  StatusLine,
  Tabs,
  type RowActionItem,
} from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { EXCEPTION_CODE_SUMMARY, dayLabel, dayOf } from "@/lib/api/performance";
import type { ApiAppraiserException, ApiCycle } from "@/lib/api/performance";
import { useCan, usePermissions } from "@/lib/permissions";
import { ADVANCED_BUTTON } from "@/lib/performance/advanced-settings-wording";
import { dueLabel } from "@/lib/performance/due-time";
import {
  ARCHIVE_LABEL,
  END_EARLY_LABEL,
  RESTORE_LABEL,
  archiveOffer,
  canEndEarly,
} from "@/lib/performance/period-end";
import { groupOf, hasGroup } from "@/lib/performance/period-group";
import { stageName } from "@/lib/performance/person-period";
import { resultsHrefFor } from "@/lib/performance/results-period";
import { countsFromReport, overallShare } from "@/lib/performance/stage-fill";
import { StageProgress } from "@/components/performance/stage-progress";
import { departmentTone } from "@/components/ui/department-card";
import { useAdvancedSettings } from "@/lib/store/advanced-settings";
import { useAppraiserTiers } from "@/lib/store/appraiser-tiers";
import {
  useCycleMutations,
  useCycleRegister,
  useCycleReport,
  useReviewFlags,
} from "@/lib/store/performance";
import { useAction } from "@/lib/use-action";
import { QuestionsDialog } from "../../period-dialogs";
import { periodWords } from "../../review-parts";
import { AdvancedSettingsDialog } from "./advanced-settings-dialog";
import { EditPeriodDialog } from "./edit-period";
import { CalibrationAudit } from "./fairness/calibration-audit";
import { flaggedCount } from "./fairness/people-to-review";
import { publishLock, undecidedScores } from "./fairness/publish-lock";
import { nudgeAudience } from "./nudge";
import {
  PeriodFinishPage,
  PeriodQuestions,
  finaliseLabel,
  type PeriodAct,
  type PeriodFinish,
} from "./period-acts";
import { PeriodPeople } from "./period-people";
import { QuestionsPanel } from "./period-questions";
import { PeriodReady, useReadySteps } from "./period-ready";
import { PeriodSettings } from "./period-settings";
import { STAGE_AFTER, STAGE_MOVE } from "./stage-move";

type TabId = "ready" | "people" | "questions" | "settings";

/**
 * One appraisal period: where it stands, the one thing to do next, and
 * everybody in it. Everything else that can be done to it is in the menu.
 *
 * It asks one question, which is who is not finished. Somebody is left out in two
 * opposite ways, a form nobody got round to and a person nobody was asked to
 * appraise. The first is the button and the list; the second is a line above the
 * list, whether or not the company uses more than one appraiser, because the
 * company that never opens that page is the one that will lose somebody.
 *
 * A score that was never recorded is an empty cell, never a nought.
 */
export function PeriodScreen({
  cycleId,
  initialTab,
}: {
  cycleId: string;
  /** Which tab to open on, for a link that is about one of them. */
  initialTab?: "questions";
}) {
  const router = useRouter();
  const { loading: accessLoading } = usePermissions();
  const canSeeCompany = useCan("EDIT_RECORDS");
  const canManage = useCan("MANAGE_SETTINGS");
  const canSeeFairness = useCan("VIEW_FAIRNESS");
  const canExport = useCan("EXPORT_DATA");

  const detail = useCycleRegister(cycleId, canSeeCompany, canManage);
  const report = useCycleReport(cycleId, canSeeCompany);
  const review = useReviewFlags(cycleId, canSeeFairness);
  /* Under the read every reader of the period has, never asked for by name of
     the settings permission: the pop-up is read only without it. */
  const advanced = useAdvancedSettings(cycleId);
  const periods = useCycleMutations();

  const period = detail.cycle;
  const draft = period?.stage === "DRAFT";
  const published = period?.stage === "PUBLISHED";
  const running = period !== null && !draft && !published;
  const tiers = useAppraiserTiers(canManage && !published ? cycleId : null);

  const [chosenTab, setTab] = useState<TabId | null>(initialTab ?? null);
  const [act, setAct] = useState<PeriodAct | null>(null);
  const [finish, setFinish] = useState<PeriodFinish | null>(null);
  const [editing, setEditing] = useState<
    "details" | "questions" | "advanced" | null
  >(null);
  const restore = useAction();

  const reload = () => {
    detail.reload();
    report.reload();
    advanced.reload();
  };

  const covered = detail.exceptions?.counts.people ?? null;
  const group = period ? groupOf(period) : null;
  const narrowed =
    period !== null &&
    (period.departmentIds.length > 0 || (group !== null && hasGroup(group)));
  /* "restore" is a period already put away: it is read, and brought back. */
  const archiveAs = period ? archiveOffer(period) : null;
  const archived = archiveAs === "restore";
  const { steps, ready } = useReadySteps({
    period: draft && canManage ? period : null,
    covered,
    narrowed,
    tiers: tiers.map,
    advanced,
    openSettings: () => setTab("settings"),
    openAdvanced: () => setEditing("advanced"),
  });

  /* Nothing here is for somebody who may not read the company's appraisals, and
     their own are on the Performance page. */
  const sendAway = !accessLoading && !canSeeCompany;
  useEffect(() => {
    if (sendAway) router.replace("/performance");
  }, [sendAway, router]);
  if (sendAway) return null;

  const audience = nudgeAudience(detail.participants);
  const waiting = audience ? audience.names.length : null;
  const nextStage = running && period ? STAGE_AFTER[period.stage] : undefined;
  const flagged = review.flags ? flaggedCount(review.flags) : 0;
  const undecided = undecidedScores(review.flags, period?.stage ?? null);
  /* What the server would refuse. While the check is still on its way it may
     hold a flag, so Publish waits for it. */
  const lock = publishLock(review.flags, period?.stage ?? null);
  const fairnessKnown =
    !canSeeFairness || !review.loading || review.flags !== null;
  const moveOn: { act: PeriodAct; label: string } | null =
    !canManage || !running
      ? null
      : nextStage
        ? { act: "move", label: STAGE_MOVE[nextStage].button }
        : period?.stage === "CALIBRATION" && lock === null && fairnessKnown
          ? { act: "publish", label: "Publish results" }
          : null;
  const resultsHref = period ? resultsHrefFor(period, archived) : null;
  /* Written and not final. Offered from score review on, once no flagged score
     waits for a decision, which is when the server allows it. */
  const written = report.report?.unfinalised.length ?? 0;
  const notFinal =
    !archived &&
    (published ||
      (period?.stage === "CALIBRATION" && lock === null && fairnessKnown))
      ? written
      : 0;
  const main = nextFor({
    archived,
    draft,
    ready,
    published,
    canManage: canManage && period !== null,
    waiting: running ? waiting : null,
    undecided: canSeeFairness ? undecided : 0,
    notFinal,
    moveOn,
    resultsHref,
    fairnessHref: `/performance/periods/${cycleId}/fairness?tab=people`,
  });

  const tabs: { id: TabId; label: string }[] = !period
    ? []
    : [
        ...(draft
          ? canManage
            ? [{ id: "ready" as const, label: "Get ready" }]
            : []
          : detail.available
            ? [{ id: "people" as const, label: "People" }]
            : []),
        ...(canManage && (draft || period.questionCount > 0)
          ? [{ id: "questions" as const, label: "Questions" }]
          : []),
        ...(canManage && !published
          ? [{ id: "settings" as const, label: "Settings" }]
          : []),
      ];
  const tab = tabs.find((one) => one.id === chosenTab)?.id ?? tabs[0]?.id;

  const button = (item: PeriodAct) => () => setAct(item);
  const link = (place: string) => `/performance/periods/${cycleId}/${place}`;
  const inMain = main?.act;
  const groups: RowActionItem[][] = !period
    ? []
    : [
        [
          ...(moveOn && inMain !== moveOn.act
            ? [{ label: moveOn.label, onSelect: button(moveOn.act) }]
            : []),
          ...(notFinal > 0 && inMain !== "finalise"
            ? [
                {
                  label: finaliseLabel(notFinal),
                  onSelect: button("finalise"),
                },
              ]
            : []),
          ...(canManage && running && canEndEarly(period.stage)
            ? [{ label: END_EARLY_LABEL, onSelect: button("end") }]
            : []),
        ],
        [
          ...(resultsHref !== null && main?.href !== resultsHref
            ? [{ label: "Results", href: resultsHref }]
            : []),
          ...(draft
            ? []
            : [
                { label: "Report", href: link("report") },
                { label: "Talent map", href: link("nine-box") },
                ...(canSeeFairness
                  ? [
                      {
                        label:
                          flagged > 0
                            ? `Fairness check, ${String(flagged)} flagged`
                            : "Fairness check",
                        href: link("fairness"),
                      },
                    ]
                  : []),
              ]),
          {
            label: "Who appraises whom",
            href: `/performance/appraisers?period=${cycleId}`,
          },
        ],
        [
          ...(canManage && !published
            ? [
                {
                  label: "Edit details",
                  onSelect: () => setEditing("details"),
                },
              ]
            : []),
          /* A server without these settings sends nothing at all, and then there
             is nothing to open. A refusal or a failed read still opens, because
             the pop-up says which. */
          ...(advanced.read !== null ||
          advanced.oldMaths !== null ||
          advanced.error !== null
            ? [
                {
                  label: ADVANCED_BUTTON,
                  onSelect: () => setEditing("advanced"),
                },
              ]
            : []),
        ],
        [
          ...(canManage && archiveAs === "archive"
            ? [{ label: ARCHIVE_LABEL, onSelect: button("archive") }]
            : []),
          ...(canManage && draft && !archived
            ? [
                {
                  label: "Delete period",
                  tone: "danger" as const,
                  onSelect: button("delete"),
                },
              ]
            : []),
        ],
      ];
  const items = groups
    .filter((one) => one.length > 0)
    .flatMap((one, index) =>
      index === 0 ? one : (["separator", ...one] as RowActionItem[]),
    );

  const counts = countsFromReport(report.report);
  /* Before it starts nobody has been given an appraiser, so nothing is wrong. */
  const unassigned =
    running && detail.exceptions?.started
      ? exceptionLine(detail.exceptions.rows)
      : null;

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/performance", label: "Performance" }]}
        title={period?.name ?? "Appraisal period"}
        subline={period ? <Subline period={period} /> : undefined}
        action={
          <>
            {main &&
              (main.href !== undefined ? (
                <ButtonLink variant="accent" href={main.href}>
                  {main.label}
                </ButtonLink>
              ) : main.act === "restore" ? (
                <Button
                  variant="accent"
                  loading={restore.pending}
                  onClick={() =>
                    void restore.run(() => periods.restore(cycleId), {
                      onDone: () => detail.reload(),
                    })
                  }
                >
                  {main.label}
                </Button>
              ) : (
                <Button variant="accent" onClick={button(main.act)}>
                  {main.label}
                </Button>
              ))}
            {items.length > 0 && (
              <RowActions label="More for this period" items={items} />
            )}
          </>
        }
      />

      <PageBody className="flex flex-col gap-8">
        {/* One brought in from before the product has scores and no forms: an
            empty bar over it would say nobody did anything. */}
        {!draft &&
          period &&
          counts &&
          !(published && overallShare(counts) === 0) && (
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
              <StageProgress
                stage={period.stage}
                counts={counts}
                tone={departmentTone(period.name)}
                label={period.name}
                detailed
              />
            </div>
          )}
        {unassigned !== null && canManage && (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-line bg-surface px-5 py-3">
            <p className="text-body-sm text-muted">{unassigned}</p>
            <ButtonLink
              variant="outline"
              size="sm"
              href={`/performance/appraisers?period=${cycleId}`}
            >
              Choose who
            </ButtonLink>
          </div>
        )}
        {!detail.available && detail.refusal && (
          <p className="text-body-sm text-muted">{detail.refusal}</p>
        )}
        {detail.error ? (
          <LoadFailure
            subject="this appraisal period"
            error={detail.error}
            onRetry={reload}
          />
        ) : (
          <LoadState
            loading={detail.loading && period === null}
            error={null}
            subject="this appraisal period"
            skeleton="table"
          >
            {period && tab !== undefined && (
              <PeriodTabs items={tabs} value={tab} onChange={setTab}>
                {tab === "ready" && (
                  <Sheet>
                    <PeriodReady steps={steps} />
                  </Sheet>
                )}
                {tab === "people" && detail.participants && (
                  <div className="flex flex-col gap-12">
                    <PeriodPeople
                      cycleId={cycleId}
                      periodName={period.name}
                      participants={detail.participants.rows}
                      register={detail.register}
                      published={published}
                      revisionRequests={detail.revisionRequests}
                      canExport={canExport}
                      acts={{
                        remind: running,
                        askColleagues: running,
                        /* Only in score review: a score moved while a manager
                           is still writing is moved again by their next
                           answer. */
                        changeScore:
                          canManage && period.stage === "CALIBRATION",
                        sendBack:
                          canManage && running && !detail.revisionsUnavailable,
                      }}
                      onChanged={reload}
                    />
                    {(period.stage === "CALIBRATION" || published) &&
                      detail.register?.rows.some((row) => row.calibration) && (
                        <CalibrationAudit cycleId={cycleId} />
                      )}
                  </div>
                )}
                {tab === "questions" && (
                  <Sheet>
                    <QuestionsPanel
                      cycleId={cycleId}
                      editable={canManage && !published}
                      draft={draft}
                      onEdit={() => setEditing("questions")}
                      onChanged={reload}
                    />
                  </Sheet>
                )}
                {tab === "settings" && (
                  <Sheet>
                    <PeriodSettings
                      period={period}
                      draft={draft}
                      onChanged={reload}
                      advanced={advanced}
                      onOpenAdvanced={() => setEditing("advanced")}
                      tiers={tiers.map}
                    />
                  </Sheet>
                )}
              </PeriodTabs>
            )}
          </LoadState>
        )}
      </PageBody>

      {period && (
        <>
          <PeriodQuestions
            act={act}
            period={period}
            nextStage={nextStage}
            audience={audience}
            covered={covered}
            narrowed={narrowed}
            notFinal={notFinal}
            onAct={setAct}
            onClose={() => setAct(null)}
            onDone={reload}
            onFinish={setFinish}
          />
          <PeriodFinishPage
            finish={finish}
            period={period}
            resultsHref={resultsHref}
            onFinalise={() => {
              setFinish(null);
              setAct("finalise");
            }}
            onClose={() => {
              setFinish(null);
              setTab("people");
            }}
          />
          <AdvancedSettingsDialog
            open={editing === "advanced"}
            onClose={() => setEditing(null)}
            cycleId={cycleId}
            periodName={period.name}
            advanced={advanced}
          />
          <EditPeriodDialog
            period={period}
            open={editing === "details"}
            onClose={() => setEditing(null)}
            onSaved={reload}
          />
          {/* A draft's questions are written step by step on their own page, and a
              published period's cannot change, so this is for one that is
              running. */}
          {canManage && running && (
            <QuestionsDialog
              open={editing === "questions"}
              cycleId={cycleId}
              onClose={() => {
                setEditing(null);
                reload();
              }}
              onUpdate={(id, body) => periods.updateQuestion(id, body)}
              onRemove={(id) => periods.removeQuestion(id).then(() => {})}
              onReorder={(ids: string[]) =>
                periods.reorderQuestions(cycleId, ids).then(() => {})
              }
              periodSays={period.allowAnswerComments}
            />
          )}
        </>
      )}
    </>
  );
}

/** One tab is not a choice, so it is drawn as the page. */
function PeriodTabs({
  items,
  value,
  onChange,
  children,
}: {
  items: { id: TabId; label: string }[];
  value: TabId;
  onChange: (next: TabId) => void;
  children: React.ReactNode;
}) {
  if (items.length < 2) return children;
  return (
    <Tabs
      items={items}
      value={value}
      onChange={(next) => onChange(next as TabId)}
    >
      {children}
    </Tabs>
  );
}

type Main =
  | { label: string; href: string; act?: undefined }
  | { label: string; href?: undefined; act: PeriodAct | "restore" };

/** The one button. Whoever still owes something comes before moving on. */
function nextFor({
  archived,
  draft,
  ready,
  published,
  canManage,
  waiting,
  undecided,
  notFinal,
  moveOn,
  resultsHref,
  fairnessHref,
}: {
  archived: boolean;
  draft: boolean;
  ready: boolean;
  published: boolean;
  canManage: boolean;
  /** How many people still have something to send. Null where it is not known. */
  waiting: number | null;
  undecided: number;
  notFinal: number;
  moveOn: { act: PeriodAct; label: string } | null;
  resultsHref: string | null;
  fairnessHref: string;
}): Main | null {
  if (published && !archived) {
    return resultsHref === null
      ? null
      : { label: "See the results", href: resultsHref };
  }
  if (!canManage) return null;
  if (archived) return { label: RESTORE_LABEL, act: "restore" };
  /* The list under it says what is left, so there is no button that refuses. */
  if (draft) return ready ? { label: "Start period", act: "start" } : null;
  if (waiting === null) return null;
  if (waiting > 0) {
    return {
      label: `Remind ${waiting === 1 ? "1 person" : `${String(waiting)} people`}`,
      act: "remind",
    };
  }
  if (undecided > 0) {
    return {
      label: `Decide ${String(undecided)} flagged ${undecided === 1 ? "score" : "scores"}`,
      href: fairnessHref,
    };
  }
  if (notFinal > 0) return { label: finaliseLabel(notFinal), act: "finalise" };
  return moveOn;
}

/** One white card on the page's grey ground, for a tab that is read down. */
function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
      {children}
    </div>
  );
}

function Subline({ period }: { period: ApiCycle }) {
  const dates = periodWords(period.periodStart, period.periodEnd);
  const due = period.stage === "PUBLISHED" ? null : dueLabel(period);
  const departments = period.departmentIds.length;
  return (
    <>
      <StatusLine
        tone={
          period.stage === "PUBLISHED"
            ? "good"
            : period.stage === "DRAFT"
              ? "quiet"
              : "moving"
        }
      >
        {stageName(period.stage)}
      </StatusLine>
      {dates && <span>{dates}</span>}
      {due && <span>Due {due}</span>}
      {departments > 0 && (
        <span>
          {departments === 1
            ? "1 department"
            : `${String(departments)} departments`}
        </span>
      )}
      {typeof period.archivedAt === "string" && (
        <span>Archived {dayLabel(dayOf(period.archivedAt))}</span>
      )}
    </>
  );
}

/** The worst thing wrong with who appraises whom, said once for everybody it is true of. */
function exceptionLine(
  rows: readonly { exceptions: ApiAppraiserException[] }[] | undefined,
): string | null {
  const counts = new Map<
    ApiAppraiserException["code"],
    { stops: boolean; count: number }
  >();
  for (const { exceptions } of rows ?? []) {
    for (const { code, severity } of exceptions) {
      const seen = counts.get(code) ?? { stops: false, count: 0 };
      counts.set(code, {
        stops: seen.stops || severity === "BLOCKER",
        count: seen.count + 1,
      });
    }
  }
  const [worst] = [...counts].sort(
    ([, a], [, b]) => Number(b.stops) - Number(a.stops) || b.count - a.count,
  );
  return worst ? EXCEPTION_CODE_SUMMARY[worst[0]](worst[1].count) : null;
}
