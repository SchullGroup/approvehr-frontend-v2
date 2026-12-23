"use client";

import { useState, type ReactNode } from "react";
import {
  Button,
  ButtonLink,
  EmptyState,
  LedgerSection,
  Skeleton,
  StatusLine,
  useToast,
  type StatusTone,
} from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { CalendarMenu } from "@/components/hiring/interviews/calendar-menu";
import { JoinLink } from "@/components/hiring/interviews/join-link";
import { OpenCv } from "@/components/hiring/open-cv";
import { InterviewScoreCard } from "@/components/hiring/record-comms";
import { FitScoreCard } from "@/components/hiring/screening/fit-score-card";
import { ScorecardDialog } from "@/components/hiring/scorecard-dialog";
import { ApiError } from "@/lib/api/client";
import {
  RECOMMENDATION_LABEL,
  type ScorecardRecommendation,
} from "@/lib/api/recruitment";
import type { MyApplication, MyScorecard } from "@/lib/hiring/comms/model";
import {
  panelistStatus,
  scorecardDue,
  stillToCome,
  type PanelistStatus,
} from "@/lib/hiring/interviews/due";
import { useInterviewsGateway } from "@/lib/hiring/interviews/use-interviews";
import { viewFromMyInterview } from "@/lib/hiring/interviews/wire";
import { usePipelineGateway } from "@/lib/hiring/pipeline/use-pipeline";
import { useOrgTimezone } from "@/lib/store/session";
import { formatWeekdayTime, zoneLabel } from "@/lib/time";
import { useLoaded } from "@/lib/use-loaded";

/**
 * One candidate, as somebody who is not in hiring may see them.
 *
 * ## What is here, and what is not
 *
 * A name, the job, the stage, their CV, the interviews this person was invited to
 * and their own scorecard for each. No email address, no phone number, no salary
 * figures, no screening answers, no history, no offer. A person outside the
 * candidate's reach is not told whether they exist: it reads as "not one you can
 * see", the same sentence for both.
 *
 * ## Scoring is blind
 *
 * A panelist sees their own scorecard and nobody else's. What a colleague wrote is
 * for the hiring manager, who sees every submitted scorecard and the score, because
 * deciding between candidates is what they are there for.
 */

const recommendation = (code: string | null): string | null =>
  code ? (RECOMMENDATION_LABEL[code as ScorecardRecommendation] ?? code) : null;

const DOT: Record<PanelistStatus["tone"], StatusTone> = {
  info: "moving",
  success: "good",
  neutral: "quiet",
  danger: "quiet",
};

function Frame({
  title,
  meta,
  subline,
  action,
  children,
}: {
  title: string;
  meta?: ReactNode;
  subline?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <LedgerPage>
      <PageHeader
        title={title}
        breadcrumb={[{ href: "/hiring/my-interviews", label: "My interviews" }]}
        {...(meta ? { meta } : {})}
        {...(subline ? { subline } : {})}
        {...(action ? { action } : {})}
      />
      <PageBody className="flex flex-col gap-10">{children}</PageBody>
    </LedgerPage>
  );
}

export function MyApplicationScreen({ id }: { id: string }) {
  const gateway = usePipelineGateway();
  const interviewsGateway = useInterviewsGateway();
  /* The time now, on the gateway's clock: a practice board keeps its own. */
  const clock = Date.parse(interviewsGateway.now());
  const toast = useToast();
  const [scoring, setScoring] = useState<string | null>(null);

  const loaded = useLoaded<MyApplication>(
    `my-application:${gateway.mode}:${id}`,
    true,
    (signal) => gateway.mine.application(id, signal),
  );

  const application = loaded.data;
  const notFound =
    loaded.error instanceof ApiError && loaded.error.status === 404;

  if (loaded.loading) {
    return (
      <Frame title="Candidate">
        <Skeleton className="h-40 w-full" />
        <span className="sr-only-focusable">Loading this candidate</span>
      </Frame>
    );
  }

  if (notFound || (!application && !loaded.error)) {
    return (
      <Frame title="Candidate">
        <EmptyState
          mood="nothing"
          title="That is not a candidate you can see"
          description="You can see the candidates in a stage you sit on, or for a job you hire for."
          action={
            <ButtonLink
              href="/hiring/my-interviews"
              variant="outline"
              size="sm"
            >
              Back to my interviews
            </ButtonLink>
          }
        />
      </Frame>
    );
  }

  if (!application) {
    return (
      <Frame title="Candidate">
        <LoadFailure
          subject="this candidate"
          error={loaded.error}
          onRetry={loaded.reload}
        />
      </Frame>
    );
  }

  /* The one still to hand in, oldest first: the page's one coloured button. */
  const next = application.interviews
    .filter(
      (interview) =>
        interview.iAmPanelist &&
        interview.mine === null &&
        scorecardDue(interview, clock),
    )
    .sort((a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor))[0];

  return (
    <Frame
      title={application.candidateName}
      subline={[application.role, application.stageName]
        .filter(Boolean)
        .join(" · ")}
      action={
        application.hasCv ? (
          gateway.mine.openCv ? (
            <OpenCv open={() => gateway.mine.openCv!(application.id)} />
          ) : undefined
        ) : (
          <p className="text-body-sm text-muted">No CV on file</p>
        )
      }
    >
      <LedgerSection title="Interviews">
        {application.interviews.length === 0 ? (
          <p className="text-body-sm text-muted">Nothing is booked yet.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {application.interviews.map((interview) => (
              <InterviewRow
                key={interview.id}
                application={application}
                interview={interview}
                clock={clock}
                lead={next?.id === interview.id}
                onScore={() => setScoring(interview.id)}
              />
            ))}
          </ul>
        )}
      </LedgerSection>

      {application.screening && (
        <FitScoreCard screening={application.screening} />
      )}
      {application.score && <InterviewScoreCard score={application.score} />}

      <ScorecardDialog
        open={scoring !== null}
        onClose={() => setScoring(null)}
        description="Only you and the hiring manager see what you write."
        onConfirm={async (input) => {
          if (!scoring) return;
          /* A refusal is thrown to the dialog, which shows it and keeps what was
             written. The scorecard then shows on the page, which says it is in. */
          await gateway.mine.submitScorecard(scoring, input);
          setScoring(null);
          loaded.reload();
          toast.push({
            title: `Scorecard saved for ${application.candidateName}`,
            tone: "success",
          });
        }}
      />
    </Frame>
  );
}

function InterviewRow({
  application,
  interview,
  clock,
  lead,
  onScore,
}: {
  application: MyApplication;
  interview: MyApplication["interviews"][number];
  clock: number;
  /** The one to hand in next. */
  lead: boolean;
  onScore: () => void;
}) {
  const gateway = useInterviewsGateway();
  const company = useOrgTimezone();
  const zone = interview.timeZone ?? company;
  const status = panelistStatus(interview, clock);
  const due = scorecardDue(interview, clock);
  const canScore =
    interview.iAmPanelist &&
    interview.mine === null &&
    (interview.status === "SCHEDULED" || interview.status === "COMPLETED");
  const about = [
    `${String(interview.durationMins)} mins`,
    zone === company ? null : zoneLabel(zone),
    interview.location,
    interview.stageName === interview.kind ? null : interview.stageName,
  ].filter(Boolean);
  const view = viewFromMyInterview(application, interview);

  return (
    <li className="flex flex-col gap-4 py-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="text-body-md font-medium text-ink">{interview.kind}</p>
          <p className="tabular text-body-sm text-body">
            {formatWeekdayTime(interview.scheduledFor, zone)}
          </p>
          <p className="text-body-sm text-muted">{about.join(" · ")}</p>
          {interview.panel.length > 0 && (
            <p className="text-body-sm text-muted">
              Invited to score it:{" "}
              {interview.panel
                .map(
                  (person) =>
                    `${person.name}${person.submitted ? " (scorecard in)" : " (waiting)"}`,
                )
                .join(", ")}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canScore && due ? (
            <StatusLine tone="waiting">Scorecard due</StatusLine>
          ) : (
            <StatusLine tone={DOT[status.tone]}>{status.label}</StatusLine>
          )}
          {canScore && (
            <Button
              variant={lead ? "accent" : "outline"}
              size="sm"
              onClick={onScore}
            >
              Add my scorecard
            </Button>
          )}
        </div>
      </div>
      {stillToCome(interview, clock) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <JoinLink url={interview.joinUrl ?? null} />
          <CalendarMenu
            interview={view}
            who="panelist"
            getFile={() => gateway.calendarFile(view, "panelist")}
          />
        </div>
      )}
      {interview.mine && (
        <ScorecardView title="Your scorecard" card={interview.mine} />
      )}
      {interview.everyones && interview.everyones.length > 0 && (
        <div className="flex flex-col gap-4">
          <p className="text-body-sm font-medium text-ink">
            Everyone&apos;s scorecards
          </p>
          {interview.everyones.map((card) => (
            <ScorecardView
              key={card.id}
              title={card.by ?? "An interviewer"}
              card={card}
            />
          ))}
        </div>
      )}
    </li>
  );
}

function ScorecardView({ title, card }: { title: string; card: MyScorecard }) {
  const said = [
    recommendation(card.recommendation),
    card.composite === null ? null : `Score ${card.composite.toFixed(2)}`,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-1.5 border-l-2 border-line pl-4">
      <p className="text-body-sm text-body">
        <span className="font-medium text-ink">{title}</span>
        {said.length > 0 && ` · ${said.join(" · ")}`}
      </p>
      {card.ratings.length > 0 && (
        <ul className="flex flex-col gap-1 text-body-sm text-body">
          {card.ratings.map((rating) => (
            <li key={rating.competency}>
              {rating.competency}:{" "}
              <span className="tabular font-medium text-ink">
                {rating.score} / 5
              </span>
              {rating.weight !== 1 && (
                <span className="text-muted">
                  {" "}
                  (counts {rating.weight} times)
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {card.notes && <p className="text-body-sm text-body">{card.notes}</p>}
    </div>
  );
}
