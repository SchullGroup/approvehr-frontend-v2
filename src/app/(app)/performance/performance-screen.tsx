"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  ButtonLink,
  LoadState,
  Modal,
  ProgressMeter,
  RowActions,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { LoadFailure } from "@/components/portal/load-failure";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { periodInPlay } from "@/lib/api/performance";
import { StageProgress } from "@/components/performance/stage-progress";
import { answeredIn, answeredLine } from "@/lib/performance/progress-words";
import { useCan, useIsManager } from "@/lib/permissions";
import { useHeadedDepartmentIds } from "@/lib/store/departments";
import { useFeatures } from "@/lib/store/features";
import {
  useAppraisalProgress,
  useAppraisals,
  useKpis,
  useMyAppraisers,
  useObjectiveApprovals,
  useReviewsIWrote,
  useScoringStructure,
  useScoringWeights,
} from "@/lib/store/performance";
import { useMyRounds } from "@/lib/store/review-rounds";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { todayIn } from "@/lib/time";
import { ManagerQuestionDialog } from "./manager-question";
import { ScoringSettingsBody } from "./overview/how-scores";
import { Lead, LeadCard, StepRows } from "./overview/lead";
import { PeriodCards } from "./overview/period-cards";
import {
  ownPeriods,
  ownProgress,
  teamRows,
  teamStep,
  yourSteps,
  type TeamRow,
} from "./overview/steps";
import { TeamTable } from "./overview/team-table";
import { PeerFeedback, YourAppraisals } from "./overview/your-appraisals";
import { SetupWizard } from "./setup/setup-wizard";
import { StartPeriodButton, StartPeriodDialog } from "./start-period";

/**
 * Performance, the module's front page: large cards (the owner's design), then
 * where things stand.
 *
 * | Who | What leads | What follows |
 * |---|---|---|
 * | Somebody who runs appraisals | every period, one large card each | what waits for them, then their team |
 * | A manager | the people waiting for their appraisal | their team, one row each |
 * | Everybody else | their own next step | their own record |
 *
 * A company with appraisals switched off keeps its objectives here and nothing
 * else: no period, no form, no score.
 */
export function PerformanceScreen() {
  const features = useFeatures();
  const canSeeCompany = useCan("EDIT_RECORDS");
  const canManage = useCan("MANAGE_SETTINGS");
  const isManager = useIsManager();
  const appraisals = useAppraisals();
  const [explaining, setExplaining] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const [asking, setAsking] = useState(false);

  const scored = features.appraisals;
  const inPlay = periodInPlay(appraisals.cycles);
  const mayAsk =
    isManager &&
    inPlay?.stage === "DRAFT" &&
    inPlay.managersCanAddQuestions === true;

  return (
    <>
      <PageHeader
        title="Performance"
        {...(DEMO_ENABLED && appraisals.source === "demo"
          ? {
              meta: (
                <Badge tone="warning" size="sm">
                  Demo, answers stay in this browser
                </Badge>
              ),
            }
          : {})}
        action={
          <>
            <StartPeriodButton variant="outline" size="md" />
            {scored && (
              <RowActions
                label="More for Performance"
                items={[
                  {
                    label: "Add your own question",
                    available: mayAsk,
                    onSelect: () => setAsking(true),
                  },
                  {
                    label: "How scores are made",
                    onSelect: () => setExplaining(true),
                  },
                  {
                    label: "How appraisals work",
                    href: "/performance/how-it-works",
                  },
                  {
                    label: "Appraisal settings",
                    href: "/settings/performance",
                    available: canManage,
                  },
                ]}
              />
            )}
          </>
        }
      />
      <PageBody>
        <Overview
          appraisals={appraisals}
          canSeeCompany={canSeeCompany}
          canManage={canManage}
          isManager={isManager}
          onSetUp={() => setSettingUp(true)}
        />
      </PageBody>

      <Modal
        open={explaining}
        onClose={() => setExplaining(false)}
        title="How scores are made"
        {...(canManage
          ? {
              footer: (
                <Button
                  variant="accent"
                  onClick={() => {
                    setExplaining(false);
                    setSettingUp(true);
                  }}
                >
                  Change this
                </Button>
              ),
            }
          : {})}
      >
        <ScoringSettingsBody period={inPlay} />
      </Modal>

      <SetUp
        open={settingUp}
        onClose={() => setSettingUp(false)}
        onDone={appraisals.reload}
      />

      {inPlay && (
        <ManagerQuestionDialog
          open={asking}
          cycleId={inPlay.id}
          onClose={() => setAsking(false)}
          onAdded={() => {
            setAsking(false);
            appraisals.reload();
          }}
        />
      )}
    </>
  );
}

/** What counts towards a score, one question at a time, and then the first period. */
function SetUp({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const router = useRouter();
  const scoring = useScoringWeights();
  const structure = useScoringStructure();
  const [starting, setStarting] = useState(false);
  return (
    <>
      {open && (
        <SetupWizard
          open
          onClose={onClose}
          onDone={(start) => {
            onClose();
            scoring.reload();
            structure.reload();
            onDone();
            if (start) setStarting(true);
          }}
        />
      )}
      {starting && (
        <StartPeriodDialog
          open
          onClose={() => setStarting(false)}
          onCreated={(period) => {
            setStarting(false);
            router.push(`/performance/periods/${period.id}`);
          }}
        />
      )}
    </>
  );
}

const answeredCount = (steps: Parameters<typeof answeredIn>[0]) => {
  const { answered, total } = answeredIn(steps);
  return { done: answered, of: total };
};

/** How many of the reader's team they have appraised, for the card about it. */
function TeamProgress({ rows }: { rows: readonly TeamRow[] }) {
  const done = rows.filter(
    (row) =>
      row.standing !== "to-write" &&
      row.standing !== "started" &&
      row.standing !== "locked",
  ).length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <span className="text-body-sm text-muted">Appraised</span>
        <span className="tabular text-h3 font-semibold text-ink">
          {done} of {rows.length}
        </span>
      </div>
      <ProgressMeter value={done} max={Math.max(rows.length, 1)} />
    </div>
  );
}

function Overview({
  appraisals,
  canSeeCompany,
  canManage,
  isManager,
  onSetUp,
}: {
  appraisals: ReturnType<typeof useAppraisals>;
  canSeeCompany: boolean;
  canManage: boolean;
  isManager: boolean;
  onSetUp: () => void;
}) {
  const features = useFeatures();
  const scored = features.appraisals;
  const { isConnected, actingId, employeeId } = useSession();
  const today = todayIn(useOrgTimezone());
  const runs = canSeeCompany || canManage;

  const approvals = useObjectiveApprovals();
  const mineGoals = useKpis("mine");
  const headed = useHeadedDepartmentIds();
  const rounds = useMyRounds(isConnected);

  const periods = appraisals.cycles;
  const inPlay = periodInPlay(periods);
  const running = periods.filter(
    (period) => period.stage !== "DRAFT" && period.stage !== "PUBLISHED",
  );

  /* ---- The company's side --------------------------------------------------- */
  const scoring = useScoringWeights();
  const structure = useScoringStructure();
  /* Whether anybody has decided what a score is made of. Asked only of a company with no period:
     one period means it has been. */
  const setUp =
    structure.structure !== null
      ? structure.structure.origin !== "default"
      : scoring.weights?.source === "saved";
  const deciding =
    canManage && periods.length === 0 && (scoring.loading || structure.loading);

  /* ---- The reader's team ---------------------------------------------------- */
  const owed = scored ? appraisals.mine.toComplete : [];
  const owedPeriods = new Set(
    owed.filter((form) => form.kind === "MANAGER").map((form) => form.cycleId),
  );
  const teamPeriods = running
    .filter((period) => owedPeriods.has(period.id) || period.id === inPlay?.id)
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  const [chosen, setChosen] = useState<string | null>(null);
  const teamPeriod =
    teamPeriods.find((period) => period.id === chosen) ??
    teamPeriods.find((period) => owedPeriods.has(period.id)) ??
    teamPeriods[0];
  const written = useReviewsIWrote(teamPeriod?.id ?? null, scored);
  const { progress } = useAppraisalProgress(
    scored && teamPeriod && (isManager || owedPeriods.has(teamPeriod.id))
      ? teamPeriod.id
      : null,
  );
  const team = teamPeriod
    ? teamRows({
        period: teamPeriod,
        owed,
        written: written.reviews,
        progress: progress?.team ?? null,
        answeredOf: (personId) => {
          const steps = progress?.team?.find(
            (person) => person.employeeId === personId,
          )?.steps;
          return steps ? answeredLine(steps) : null;
        },
      })
    : [];
  const teamNext = teamPeriod ? teamStep(teamPeriod, team, today) : null;

  /* ---- The reader's own ------------------------------------------------------ */
  const aboutMe = scored ? appraisals.mine.aboutMe : [];
  const myObjectives = mineGoals.goals.filter(
    (goal) =>
      (actingId !== null && goal.ownerId === actingId) ||
      (goal.ownerId === null &&
        goal.departmentId !== null &&
        headed.has(goal.departmentId)),
  );
  /* Who has still to write about the reader. `employeeId` and not `actingId`: the second is "" for a
     sign-in with no staff record, and nobody is appraising that. */
  const mine = useMyAppraisers(
    inPlay && inPlay.stage !== "PUBLISHED" ? inPlay.id : null,
    isConnected ? employeeId : actingId,
  );
  const appraisers =
    inPlay && mine.row
      ? {
          cycleId: inPlay.id,
          names: mine.row.appraisers
            .filter((one) => !one.submitted)
            .map((one) => one.appraiserName),
        }
      : null;
  const ownForm = owed
    .filter((form) => form.kind === "SELF" && form.answerCount > 0)
    .sort((a, b) =>
      (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
    )[0];
  const ownRead = useAppraisalProgress(
    ownForm && ownForm.cycleId !== progress?.cycleId ? ownForm.cycleId : null,
  );
  const ownSteps = (
    ownForm?.cycleId === progress?.cycleId ? progress : ownRead.progress
  )?.mine?.steps;
  const ownWords = ownSteps ? answeredLine(ownSteps) : null;
  const steps = yourSteps({
    owed,
    appraisers,
    answered:
      ownForm && ownWords
        ? { cycleId: ownForm.cycleId, words: ownWords }
        : null,
    toAnswer: aboutMe.filter(
      (review) => review.finalised && !review.acknowledged && !review.disputed,
    ),
    rounds: rounds.rounds ?? [],
    toSend: myObjectives.filter(
      (goal) => goal.approval === "DRAFT" || goal.approval === "NEEDS_REVISION",
    ),
    toAgree: approvals.queue.length,
    today,
  });
  const record = ownPeriods(aboutMe, appraisers);
  const withThem = record.find(
    (row) =>
      row.main.kind === "SELF" &&
      running.some((period) => period.id === row.cycleId),
  );

  /** The reader's own bar in one open period, for the card about it. */
  const own = (id: string | undefined) => {
    const period = running.find((one) => one.id === id);
    if (!period) return null;
    const counted = ownForm?.cycleId === id && ownSteps;
    return (
      <StageProgress
        {...ownProgress(period.id, {
          owed,
          aboutMe,
          answered: counted ? answeredCount(ownSteps) : null,
          waitingFor:
            appraisers?.cycleId === period.id ? appraisers.names.length : null,
        })}
        label={period.name}
      />
    );
  };

  /* ---- What leads ------------------------------------------------------------- */
  const ownFirst = steps[0];
  /* While people are writing about themselves the reader's own comes before their team's; after that
     the team is what everybody is waiting for. */
  const teamLeads =
    teamNext !== null &&
    !(
      ownFirst?.title.includes("self-appraisal") === true &&
      teamPeriod?.stage === "SELF"
    );
  const leading = runs ? null : teamLeads ? teamNext : (ownFirst ?? teamNext);
  /* The team has its own list below, so it is never a row here as well. */
  const others = steps.filter((step) => step !== leading);

  /* Everything the lead is chosen from, so it is never "Nothing is waiting for you" and then
     something. */
  const asking =
    (rounds.loading && rounds.rounds === null) ||
    (steps.length === 0 &&
      ((mineGoals.loading && mineGoals.goals.length === 0) ||
        (approvals.loading && approvals.queue.length === 0)));

  return (
    <LoadState
      loading={appraisals.loading || asking || deciding}
      error={appraisals.error}
      subject="the appraisal periods"
      onRetry={appraisals.reload}
      hasData={periods.length > 0 && !asking}
      skeleton="list"
    >
      <div className="flex flex-col gap-10">
        {employeeId !== null && appraisals.mineError && (
          <LoadFailure
            subject="your own appraisals"
            error={appraisals.mineError}
            onRetry={appraisals.reload}
          />
        )}

        {!scored ? (
          <LeadCard
            title="Appraisals"
            figure={
              <p className="text-h3 text-ink">Appraisals are switched off</p>
            }
            action={
              canManage && (
                <ButtonLink href="/settings/features" variant="accent">
                  Turn appraisals on
                </ButtonLink>
              )
            }
          />
        ) : runs && periods.length > 0 ? (
          <PeriodCards periods={periods} today={today} />
        ) : leading ? (
          <Lead
            step={leading}
            progress={
              leading === teamNext ? (
                <TeamProgress rows={team} />
              ) : (
                own(leading.cycleId)
              )
            }
          />
        ) : runs && canManage && periods.length === 0 && !setUp ? (
          <LeadCard
            title="Before the first appraisal"
            figure={
              <p className="text-h2 text-ink">Choose what a score is made of</p>
            }
            action={
              <Button variant="accent" onClick={onSetUp}>
                Get started
              </Button>
            }
          />
        ) : (
          <LeadCard
            title={withThem?.name ?? "Next"}
            progress={own(withThem?.cycleId)}
            figure={
              <p className="text-h3 text-ink">
                {withThem
                  ? withThem.waitingFor.length === 1
                    ? `Your appraisal is with ${withThem.waitingFor[0] ?? "your manager"}`
                    : "Your appraisal is with your manager"
                  : running.length > 0
                    ? "Nothing is waiting for you"
                    : "No appraisal is open"}
              </p>
            }
            action={
              runs &&
              canManage && (
                <StartPeriodButton
                  variant="accent"
                  size="md"
                  label="Start an appraisal"
                />
              )
            }
          />
        )}

        {others.length > 0 && (
          <LedgerSection
            title={
              runs || leading === teamNext
                ? "Waiting for you"
                : "Also waiting for you"
            }
          >
            <StepRows steps={others} />
          </LedgerSection>
        )}

        {scored && teamPeriod && team.length > 0 && (
          <TeamTable
            period={teamPeriod}
            periods={teamPeriods}
            rows={team}
            onPeriod={setChosen}
          />
        )}

        {scored && <YourAppraisals rows={record} />}
        {scored && <PeerFeedback entries={appraisals.mine.peerFeedback} />}
      </div>
    </LoadState>
  );
}
