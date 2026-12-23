"use client";

import {
  ButtonLink,
  Disclosure,
  Fact,
  Facts,
  LedgerColumns,
  LedgerSection,
  Money,
  ProgressMeter,
  StatusLine,
  StepRail,
  Timeline,
  type StatusTone,
  type TimelineEntry,
} from "@/components/ui";
import { InterviewsCard } from "@/components/hiring/interviews/interviews-card";
import { stageLabel } from "@/components/hiring/stage-pill";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type { ApplicantRecord } from "@/lib/api/hiring";
import {
  INTERVIEW_KIND_LABEL,
  RECOMMENDATION_LABEL,
} from "@/lib/api/recruitment";
import { useDemoInterviewViews } from "@/lib/hiring/interviews/use-demo-interviews";
import { employeeById } from "@/lib/mock/people";
import { useCan } from "@/lib/permissions";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort, formatDay } from "@/lib/time";
import { STAGES, fullName, stageIndex, type PipelineCard } from "@/lib/types";
import { ContactLine, TheirApplication } from "./application-parts";

/** The same page for the seeded people a signed-out demo shows. Nothing is saved. */

const OUTCOME: Record<PipelineCard["outcome"], [StatusTone, string]> = {
  in_progress: ["moving", "In progress"],
  hired: ["good", "Hired"],
  rejected: ["quiet", "Turned down"],
  withdrawn: ["quiet", "Withdrew"],
};

const OFFER: Record<string, [StatusTone, string]> = {
  draft: ["quiet", "Draft"],
  pending_approval: ["waiting", "Waiting for approval"],
  approved: ["good", "Approved, not sent yet"],
  sent: ["moving", "Waiting for their answer"],
  accepted: ["good", "Accepted"],
  declined: ["quiet", "They said no"],
};

const SCORE = {
  strong_yes: "STRONG_YES",
  yes: "YES",
  no: "NO",
  strong_no: "STRONG_NO",
} as const;

export function SeededCandidate({
  card,
  record,
}: {
  card: PipelineCard;
  record: ApplicantRecord | null;
}) {
  const timeZone = useOrgTimezone();
  const canManage = useCan("MANAGE_HIRING");
  const interviews = useDemoInterviewViews(card.id);
  const name = fullName(card.candidate);
  const [tone, outcome] = OUTCOME[card.outcome];
  const going = card.outcome === "in_progress";
  const at = stageIndex(card.stage);
  const cards = card.scorecards.filter((one) => one.submittedAt);
  const offer = card.offer;
  const [offerTone, offerWords] = offer
    ? (OFFER[offer.status] ?? ["quiet", offer.status])
    : (["quiet", ""] as const);

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/hiring", label: "Jobs" },
          {
            href: `/hiring/requisitions/${card.requisitionId}`,
            label: card.requisition.title,
          },
        ]}
        title={name}
        subline={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <StatusLine tone={tone}>
              {going ? stageLabel(card.stage) : outcome}
            </StatusLine>
            <ContactLine
              email={card.candidate.email}
              phone={card.candidate.phone}
            />
          </span>
        }
        action={
          offer?.status === "pending_approval" ? (
            <ButtonLink href="/hiring/offers" variant="accent">
              Review offer
            </ButtonLink>
          ) : undefined
        }
      />
      <PageBody>
        <LedgerColumns
          rail={
            <StepRail
              title="Where they are"
              steps={STAGES.map((stage, i) => ({
                label: stage.label,
                state:
                  card.outcome === "hired" || i < at
                    ? "done"
                    : i === at
                      ? "now"
                      : "next",
              }))}
            />
          }
        >
          <div className="flex min-w-0 flex-col gap-10">
            {card.rejectionReason && !going && (
              <p className="text-body-sm text-body">{card.rejectionReason}</p>
            )}

            {offer && (
              <LedgerSection
                title="Offer"
                action={<StatusLine tone={offerTone}>{offerWords}</StatusLine>}
              >
                <p className="flex flex-wrap items-baseline gap-x-2 border-t border-line pt-4">
                  <Money amount={offer.grossMonthly} size="lg" />
                  <span className="text-body-sm text-muted">
                    a month, from {formatDay(offer.startDate)}
                  </span>
                </p>
              </LedgerSection>
            )}

            {interviews.length > 0 && (
              <InterviewsCard
                applicationId={card.id}
                requisitionId={card.requisitionId}
                stageId={`${card.requisitionId}:${card.stage}`}
                stageName={stageLabel(card.stage)}
                candidateName={name}
                role={card.requisition.title}
                interviews={interviews}
                canManage={canManage}
                onChanged={() => undefined}
              />
            )}

            {cards.length > 0 && (
              <LedgerSection title="Scorecards">
                <div className="divide-y divide-line border-t border-line">
                  {cards.map((one) => {
                    const who = employeeById(one.interviewerId);
                    return (
                      <div key={one.id} className="py-4">
                        <p className="text-body-sm font-semibold text-ink">
                          {who ? fullName(who) : "Somebody on the panel"}
                          {one.recommendation && (
                            <span className="font-normal text-muted">
                              {" "}
                              said{" "}
                              {RECOMMENDATION_LABEL[
                                SCORE[one.recommendation]
                              ].toLowerCase()}
                            </span>
                          )}
                        </p>
                        {one.notes && (
                          <p className="mt-1 text-body-sm leading-relaxed text-body">
                            {one.notes}
                          </p>
                        )}
                        <div className="mt-3 grid gap-x-10 gap-y-2.5 sm:grid-cols-2">
                          {one.ratings.map((rating) => (
                            <ProgressMeter
                              key={rating.competency}
                              size="sm"
                              label={rating.competency}
                              value={rating.score}
                              max={5}
                              valueLabel={`${String(rating.score)} of 5`}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </LedgerSection>
            )}

            {record ? (
              <TheirApplication record={record} />
            ) : (
              card.requisition.screeningQuestions.length > 0 && (
                <LedgerSection title="Their application">
                  <Facts>
                    {card.requisition.screeningQuestions.map((question) => (
                      <Fact key={question.id} label={question.question}>
                        {card.screeningAnswers?.[question.id] ?? (
                          <span className="font-normal text-faint">
                            Not answered yet
                          </span>
                        )}
                      </Fact>
                    ))}
                  </Facts>
                </LedgerSection>
              )
            )}

            <Disclosure title="History">
              <Timeline entries={historyOf(card, timeZone)} />
            </Disclosure>
          </div>
        </LedgerColumns>
      </PageBody>
    </>
  );
}

function historyOf(card: PipelineCard, timeZone: string): TimelineEntry[] {
  return [
    { id: "applied", title: "Applied", timestamp: card.appliedAt },
    ...card.interviews.map((one) => ({
      id: one.id,
      title: `${INTERVIEW_KIND_LABEL[one.kind.toUpperCase() as keyof typeof INTERVIEW_KIND_LABEL] ?? "Interview"} ${one.status}`,
      timestamp: formatDateShort(one.scheduledFor, timeZone),
    })),
    {
      id: "entered",
      title: `Moved to ${stageLabel(card.stage)}`,
      timestamp: card.stageEnteredAt,
    },
  ];
}
