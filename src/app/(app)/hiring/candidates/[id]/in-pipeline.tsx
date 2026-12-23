"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Disclosure,
  Fact,
  Facts,
  LedgerColumns,
  LedgerSection,
  Money,
  RowActions,
  Skeleton,
  StatusLine,
  StepRail,
  Tag,
  type LedgerStep,
  type RowActionItem,
  type StatusTone,
} from "@/components/ui";
import { ApplicationAnswers } from "@/components/hiring/application-answers";
import { InterviewsCard } from "@/components/hiring/interviews/interviews-card";
import { MoveEmailDialog } from "@/components/hiring/move-email-dialog";
import { OpenCv, useCanOpenCv } from "@/components/hiring/open-cv";
import {
  DeletionNotice,
  InterviewScoreCard,
  RecordEmails,
} from "@/components/hiring/record-comms";
import { RecordTags } from "@/components/hiring/record-tags";
import { RejectDialog } from "@/components/hiring/reject-dialog";
import { ScheduleInterview } from "@/components/hiring/schedule-interview";
import { ScorecardDialog } from "@/components/hiring/scorecard-dialog";
import { extrasFromPipeline } from "@/components/hiring/screening/pipeline-answers";
import { ScreeningCard } from "@/components/hiring/screening/screening-card";
import { StageHistory } from "@/components/hiring/stage-history";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import type { ApplicantRecord } from "@/lib/api/hiring";
import {
  naira,
  recruitmentApi,
  type ApiApplicationDetail,
} from "@/lib/api/recruitment";
import type { ScorecardInput } from "@/lib/hiring/comms/model";
import { noticeSentence } from "@/lib/hiring/comms/status";
import { useConnectedInterviews } from "@/lib/hiring/interviews/use-connected-interviews";
import { emailLogFrom, scoreFrom } from "@/lib/hiring/pipeline/api-comms";
import { noticeFrom } from "@/lib/hiring/pipeline/api-gateway";
import { isTerminalType } from "@/lib/hiring/pipeline/stage-types";
import {
  useEmailReadiness,
  useStageMail,
} from "@/lib/hiring/pipeline/use-comms";
import {
  usePipelineGateway,
  useRejectionReasons,
} from "@/lib/hiring/pipeline/use-pipeline";
import { useCan } from "@/lib/permissions";
import {
  useApplicationMutations,
  useInterviewMutations,
  useStages,
} from "@/lib/store/recruitment";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { ContactLine, TheirApplication } from "./application-parts";
import { InterviewScorecards } from "./interview-scorecards";
import { useOffer, type NextStep } from "./offer";
import { ScreeningAnswersDialog } from "./screening-answers-dialog";
import { WithdrewDialog } from "./withdrew-dialog";

/**
 * Somebody who is going for a job.
 *
 * The page has one button, and it is whatever has to happen next to this person:
 * book the interview, hand in a scorecard, make the offer, send it, record the
 * answer, or move them on. Everything else that can be done is behind "…".
 */

const OUTCOME: Record<ApiApplicationDetail["outcome"], [StatusTone, string]> = {
  IN_PROGRESS: ["moving", "In progress"],
  OFFER_MADE: ["waiting", "Offer made"],
  HIRED: ["good", "Hired"],
  REJECTED: ["quiet", "Turned down"],
  WITHDRAWN: ["quiet", "Withdrew"],
};

const scorecardBody = (input: ScorecardInput) => ({
  recommendation: input.recommendation,
  ...(input.notes.trim() ? { notes: input.notes.trim() } : {}),
  ratings: input.ratings.map((rating) => ({
    competency: rating.competency,
    score: rating.score,
    weight: rating.weight,
    ...(rating.comment.trim() ? { comment: rating.comment.trim() } : {}),
  })),
});

const messageOf = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";

export function InPipeline({
  application,
  record,
  onChanged,
}: {
  application: ApiApplicationDetail;
  /** The form they filled in on the careers page, where they came that way. */
  record: ApplicantRecord | null;
  onChanged: () => void;
}) {
  const { candidate, candidateName: name } = application;
  const canManage = useCan("MANAGE_HIRING");
  const canOpenCv = useCanOpenCv();
  const timeZone = useOrgTimezone();
  const { employeeId } = useSession();

  const stages = useStages(application.requisitionId);
  const applications = useApplicationMutations();
  const interviews = useInterviewMutations();
  const gateway = usePipelineGateway();
  const reasons = useRejectionReasons();
  const readiness = useEmailReadiness(canManage);
  const emails = readiness.data?.supported === true;
  const blockedBy = readiness.data?.blockedBy ?? [];
  const mail = useStageMail(application.requisitionId, canManage);
  const booked = useConnectedInterviews(application.interviews, {
    applicationId: application.id,
    candidateName: name,
    role: application.requisitionJobTitle,
  });
  const raw = useMemo(
    () => new Map(application.interviews.map((iv) => [iv.id, iv])),
    [application.interviews],
  );

  const [said, setSaid] = useState<{ tone: StatusTone; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [movingTo, setMovingTo] = useState<string | null>(null);
  const [booking, setBooking] = useState<{
    id: string | null;
    name: string | null;
  } | null>(null);
  const [scoring, setScoring] = useState<string | null>(null);
  const [showing, setShowing] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<
    "reject" | "withdrew" | "tags" | "answers" | "test" | null
  >(null);
  const [refused, setRefused] = useState<string | null>(null);
  const close = () => setOpen(null);

  const offer = useOffer({
    application,
    emailsSupported: emails,
    blockedBy,
    onChanged,
    onSaid: (tone, text) => setSaid({ tone, text }),
  });

  /* ------------------------------------------------------------- moving on */

  const path = [...stages.stages]
    .sort((a, b) => a.order - b.order)
    .filter((stage) => !isTerminalType(stage.type));
  const at = path.findIndex((stage) => stage.id === application.stageId);
  const here = path[at];
  const after = at >= 0 ? path[at + 1] : path[0];
  const going = application.outcome === "IN_PROGRESS";

  async function moveTo(stageId: string, sendEmail: boolean) {
    setBusy(true);
    setSaid(null);
    try {
      const result = await applications.move(
        application.id,
        stageId,
        sendEmail,
      );
      const email = noticeSentence(noticeFrom(result.email), name);
      /* Where they are now is on the page. Only the email needs saying. */
      if (email)
        setSaid({
          tone: email.tone === "success" ? "good" : "waiting",
          text: email.text,
        });
      const stage = path.find((one) => one.id === stageId);
      if (stage?.type === "INTERVIEW")
        setBooking({ id: stage.id, name: stage.name });
      onChanged();
    } catch (error) {
      setSaid({ tone: "waiting", text: messageOf(error) });
    } finally {
      setMovingTo(null);
      setBusy(false);
    }
  }

  /* A stage with an email attached asks first: nothing is sent to anybody by
     moving them. */
  const move = (stageId: string) =>
    emails && mail.known && mail.byStage.has(stageId)
      ? setMovingTo(stageId)
      : void moveTo(stageId, false);

  /** The interview this reader still owes a scorecard for. */
  const owed = application.interviews.find(
    (iv) =>
      iv.status === "COMPLETED" &&
      employeeId !== null &&
      iv.panelists?.some(
        (person) => person.employeeId === employeeId && !person.submitted,
      ),
  );
  const [now] = useState(() => Date.now()); // reads-the-clock: an instant, to see whether an interview is over, never a calendar day
  const waiting = application.interviews.filter(
    (iv) => iv.status === "SCHEDULED",
  );
  const passed = waiting.find(
    (iv) => Date.parse(iv.scheduledFor) + iv.durationMins * 60_000 < now,
  );
  const metHere = application.interviews.some(
    (iv) =>
      iv.status === "COMPLETED" && (!iv.stageId || iv.stageId === here?.id),
  );

  async function finish(interviewId: string) {
    setBusy(true);
    try {
      await interviews.complete(interviewId);
      onChanged();
      booked.reload();
    } catch (error) {
      setSaid({ tone: "waiting", text: messageOf(error) });
    } finally {
      setBusy(false);
    }
  }

  const book = () =>
    setBooking({ id: application.stageId, name: application.stageName });
  const offerLive =
    application.offer !== null &&
    application.offer.status !== "DECLINED" &&
    application.offer.status !== "WITHDRAWN";
  const makeOffer = offer.menu.find(
    (item): item is Exclude<RowActionItem, "separator"> =>
      item !== "separator" &&
      item.available !== false &&
      (item.label === "Make an offer" || item.label === "Make a new offer"),
  );

  const next: NextStep | null =
    offer.next ??
    (owed
      ? { label: "Add your scorecard", onClick: () => setScoring(owed.id) }
      : !going || !canManage || offerLive || stages.loading
        ? null
        : passed
          ? {
              label: "Mark interview done",
              onClick: () => void finish(passed.id),
            }
          : waiting.length > 0
            ? null
            : here?.type === "INTERVIEW" && !metHere
              ? { label: "Schedule interview", onClick: book }
              : here?.type !== "OFFER" && after
                ? {
                    label: `Move to ${after.name}`,
                    onClick: () => move(after.id),
                  }
                : makeOffer?.onSelect
                  ? { label: makeOffer.label, onClick: makeOffer.onSelect }
                  : null);

  const menu: RowActionItem[] = [
    ...path
      .filter((stage) => stage.id !== application.stageId)
      .map((stage) => ({
        label: `Move to ${stage.name}`,
        available:
          going &&
          canManage &&
          !offerLive &&
          next?.label !== `Move to ${stage.name}`,
        onSelect: () => move(stage.id),
      })),
    "separator",
    {
      label: "Schedule interview",
      available: going && canManage && next?.label !== "Schedule interview",
      onSelect: book,
    },
    ...offer.menu.filter(
      (item) => item === "separator" || item.label !== next?.label,
    ),
    {
      label: "Add a test result",
      available: going && canManage,
      onSelect: () => setOpen("test"),
    },
    {
      label: "Tags and talent pool",
      available: canManage,
      onSelect: () => setOpen("tags"),
    },
    "separator",
    {
      label: "They withdrew",
      available: going && canManage,
      onSelect: () => setOpen("withdrew"),
    },
    {
      label: "Turn down",
      tone: "danger",
      available: going && canManage,
      onSelect: () => {
        setRefused(null);
        setOpen("reject");
      },
    },
  ];

  /* -------------------------------------------------------------- the page */

  const steps: LedgerStep[] = path.map((stage, i) => ({
    label: stage.name,
    state:
      application.outcome === "HIRED" || i < at
        ? "done"
        : i === at
          ? "now"
          : "next",
  }));
  const over =
    application.outcome === "REJECTED" || application.outcome === "WITHDRAWN";
  const [tone, outcome] = OUTCOME[application.outcome];
  const tags = candidate.tags ?? [];
  const screening = application.screening
    ? extrasFromPipeline(application.screening)
    : null;

  const sections = (
    <div className="flex min-w-0 flex-col gap-10">
      {said && (
        <p role="status">
          <StatusLine tone={said.tone} strong className="whitespace-normal">
            {said.text}
          </StatusLine>
        </p>
      )}
      {over && application.rejectionReason && (
        <p className="text-body-sm text-body">{application.rejectionReason}</p>
      )}

      {offer.section}

      {application.interviews.length > 0 && (
        <InterviewsCard
          applicationId={application.id}
          requisitionId={application.requisitionId}
          stageId={application.stageId}
          stageName={application.stageName}
          candidateName={name}
          role={application.requisitionJobTitle}
          interviews={booked.views}
          canManage={canManage && going}
          onChanged={() => {
            onChanged();
            booked.reload();
          }}
          onNotice={(kind, text) =>
            setSaid({ tone: kind === "success" ? "good" : "waiting", text })
          }
          scorecardActions={(view) => {
            const iv = raw.get(view.id);
            if (!iv || iv.status === "CANCELLED" || iv.status === "NO_SHOW")
              return null;
            const done = iv.scorecards.filter((card) => card.submitted).length;
            const seats = iv.panelists?.length || iv.scorecards.length || 1;
            return (
              <>
                <span className="tabular text-body-sm text-muted">
                  {done} of {seats} {seats === 1 ? "scorecard" : "scorecards"}{" "}
                  in
                </span>
                {done > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setShowing((prev) => {
                        const now = new Set(prev);
                        if (!now.delete(iv.id)) now.add(iv.id);
                        return now;
                      })
                    }
                  >
                    {showing.has(iv.id) ? "Hide" : "Read"}
                  </Button>
                )}
                {/* The API takes a scorecard from an employee record. Somebody
                    invited by email hands theirs in from My interviews. */}
                {employeeId !== null && iv.id !== owed?.id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setScoring(iv.id)}
                  >
                    Add a scorecard
                  </Button>
                )}
              </>
            );
          }}
          scorecardPanel={(view) =>
            showing.has(view.id) ? (
              <InterviewScorecards interviewId={view.id} />
            ) : null
          }
        />
      )}

      {application.scores && application.scores.composite !== null && (
        <InterviewScoreCard score={scoreFrom(application.scores)} />
      )}

      <LedgerSection
        title="About them"
        action={
          <span className="flex items-center gap-1">
            {candidate.cvStorageKey && canOpenCv && !record?.hasCv && (
              <OpenCv
                open={() => recruitmentApi.openCandidateCv(candidate.id)}
              />
            )}
            {canManage && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setOpen("answers")}
              >
                Edit
              </Button>
            )}
          </span>
        }
      >
        <Facts>
          {candidate.expectedSalaryKobo !== null && (
            <Fact label="Wants, a month">
              <Money
                amount={naira(candidate.expectedSalaryKobo)}
                size="inherit"
              />
            </Fact>
          )}
          {candidate.currentSalaryKobo !== null && (
            <Fact label="Earns now, a month">
              <Money
                amount={naira(candidate.currentSalaryKobo)}
                size="inherit"
              />
            </Fact>
          )}
          <Fact label="Can start">
            {candidate.noticeDays === null ? (
              <span className="font-normal text-faint">Not asked</span>
            ) : candidate.noticeDays === 0 ? (
              "Straight away"
            ) : (
              `After ${String(candidate.noticeDays)} days' notice`
            )}
          </Fact>
          <Fact label="Allowed to work here">
            {candidate.rightToWork === null ? (
              <span className="font-normal text-faint">Not asked</span>
            ) : candidate.rightToWork ? (
              "Yes"
            ) : (
              "Not confirmed"
            )}
          </Fact>
          {candidate.source && (
            <Fact label="Came from">{candidate.source}</Fact>
          )}
          {(tags.length > 0 || candidate.talentPool) && (
            <Fact label="Tags">
              <span className="flex flex-wrap justify-end gap-1.5 font-normal">
                {candidate.talentPool && <Tag>Talent pool</Tag>}
                {tags.map((tag) => (
                  <Tag key={tag.id}>{tag.name}</Tag>
                ))}
              </span>
            </Fact>
          )}
        </Facts>
      </LedgerSection>

      {record ? (
        <TheirApplication record={record} />
      ) : (
        screening &&
        screening.answers.length > 0 && (
          <LedgerSection title="Their application">
            <ApplicationAnswers extras={screening} />
          </LedgerSection>
        )
      )}

      <ScreeningCard
        subject={
          record
            ? { kind: "application", id: record.applicationId }
            : { kind: "pipeline", id: application.id }
        }
        postingId={record?.postingId}
        adding={open === "test"}
        onAdding={(on) => setOpen(on ? "test" : null)}
      />

      <div>
        {application.history && application.history.length > 0 && (
          <Disclosure title="History" keepMounted={false}>
            <StageHistory events={application.history} />
          </Disclosure>
        )}
        {application.emails && application.emails.length > 0 && (
          <Disclosure title="Emails to them">
            <RecordEmails
              emails={emailLogFrom(application.emails)}
              timeZone={timeZone}
            />
          </Disclosure>
        )}
        {application.retention && over && (
          <div className="mt-4">
            <DeletionNotice line={application.retention} />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/hiring", label: "Jobs" },
          {
            href: `/hiring/requisitions/${application.requisitionId}`,
            label: application.requisitionJobTitle,
          },
        ]}
        title={name}
        subline={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <StatusLine tone={tone}>
              {going ? (application.stageName ?? outcome) : outcome}
            </StatusLine>
            <ContactLine email={candidate.email} phone={candidate.phone} />
          </span>
        }
        action={
          <>
            {next && (
              <Button
                variant={next.tone === "approve" ? "approve" : "accent"}
                loading={busy || offer.busy}
                onClick={next.onClick}
                className="max-sm:h-11"
              >
                {next.label}
              </Button>
            )}
            <RowActions label={`More actions for ${name}`} items={menu} />
          </>
        }
      />
      <PageBody>
        {stages.loading ? (
          <Skeleton className="h-64 w-full" />
        ) : steps.length > 1 && !over ? (
          <LedgerColumns
            rail={<StepRail title="Where they are" steps={steps} />}
          >
            {sections}
          </LedgerColumns>
        ) : (
          sections
        )}
      </PageBody>

      {offer.dialogs}

      <ScheduleInterview
        who={
          booking && {
            applicationId: application.id,
            requisitionId: application.requisitionId,
            candidateName: name,
            role: application.requisitionJobTitle,
            stageId: booking.id,
            stageName: booking.name,
          }
        }
        onClose={() => setBooking(null)}
        onScheduled={() => {
          onChanged();
          booked.reload();
        }}
      />

      <ScorecardDialog
        open={scoring !== null}
        onClose={() => setScoring(null)}
        onConfirm={async (input) => {
          if (!scoring) return;
          /* Thrown on: the dialog says why in place and keeps what they wrote. */
          await interviews.submitScorecard(scoring, scorecardBody(input));
          setScoring(null);
          onChanged();
        }}
      />

      <MoveEmailDialog
        open={movingTo !== null}
        onClose={() => setMovingTo(null)}
        who={name}
        stage={path.find((one) => one.id === movingTo)?.name ?? "this stage"}
        mail={(movingTo && mail.byStage.get(movingTo)) || null}
        readiness={readiness.data}
        busy={busy}
        onChoose={(send) => movingTo && void moveTo(movingTo, send)}
      />

      <RejectDialog
        open={open === "reject"}
        busy={busy}
        error={refused}
        subject={name}
        title={`Turn ${name} down?`}
        confirmLabel="Turn down"
        reasons={reasons.items}
        onClose={close}
        emailOffer={
          emails ? { label: "Send them a decline email", blockedBy } : null
        }
        onConfirm={(choice) => {
          setBusy(true);
          setRefused(null);
          gateway
            .reject(
              {
                id: application.id,
                candidateId: candidate.id,
                name,
                email: application.candidateEmail,
                reference: null,
                source: null,
                flagged: false,
                duplicate: false,
                tags: [],
                talentPool: false,
                stageId: application.stageId,
                stageName: application.stageName,
                stageEnteredAt: application.stageEnteredAt,
                outcome: application.outcome,
                rejectionReason: application.rejectionReason,
              },
              choice,
            )
            .then((result) => {
              const email = noticeSentence(result.email, name);
              setSaid(
                email
                  ? {
                      tone: email.tone === "success" ? "good" : "waiting",
                      text: email.text,
                    }
                  : {
                      tone: "quiet",
                      text: "They have not been told. Write to them yourself.",
                    },
              );
              close();
              onChanged();
            })
            .catch((error: unknown) => setRefused(messageOf(error)))
            .finally(() => setBusy(false));
        }}
      />

      <WithdrewDialog
        open={open === "withdrew"}
        name={name}
        onClose={close}
        onConfirm={async (reason) => {
          await applications.withdraw(application.id, reason);
          close();
          onChanged();
        }}
      />

      <RecordTags
        application={application}
        open={open === "tags"}
        onClose={close}
        onChanged={onChanged}
      />

      <ScreeningAnswersDialog
        open={open === "answers"}
        candidate={candidate}
        onClose={close}
        onSaved={() => {
          close();
          onChanged();
        }}
      />
    </>
  );
}
