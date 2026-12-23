"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileQuestion, Lock } from "lucide-react";
import {
  Button,
  ButtonLink,
  EmptyState,
  RowActions,
  Skeleton,
  StatusLine,
  TextLink,
  type StatusTone,
} from "@/components/ui";
import { DeclineDialog } from "@/components/hiring/screening-dialogs";
import { ScreeningCard } from "@/components/hiring/screening/screening-card";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import type { ApplicantRecord } from "@/lib/api/hiring";
import { kindFrom } from "@/lib/hiring/candidate-href";
import { useCan, usePermissions } from "@/lib/permissions";
import { useApplicantRecord } from "@/lib/store/hiring";
import { useRealPipelineApplication } from "@/lib/store/recruitment";
import { useSession } from "@/lib/store/session";
import { formatDay } from "@/lib/time";
import { actionMessage } from "@/lib/use-action";
import { ContactLine, TheirApplication } from "./application-parts";
import { InPipeline } from "./in-pipeline";
import { SeededCandidate } from "./seeded-candidate";

/**
 * One person who wants a job, whichever half of hiring they are in: somebody whose
 * form has only just arrived, or somebody going through a job's stages. The address
 * takes any of the three ids they can be known by.
 */

const HOME = [{ href: "/hiring/candidates", label: "Candidates" }];

export function CandidateScreen({ id }: { id: string }) {
  return (
    <LedgerPage>
      <Gate id={id} />
    </LedgerPage>
  );
}

function Gate({ id }: { id: string }) {
  const { can, loading } = usePermissions();
  if (loading) return <Loading />;
  if (!can("MANAGE_HIRING") && !can("APPROVE_HIRING"))
    return (
      <Nothing
        icon={<Lock aria-hidden="true" />}
        title="You cannot see candidates"
        description="Ask whoever runs hiring to add you."
      />
    );
  return <Person id={id} />;
}

function Loading() {
  return (
    <>
      <PageHeader breadcrumb={HOME} title="Candidate" />
      <PageBody>
        <Skeleton className="h-64 w-full" />
        <span className="sr-only-focusable">Loading this candidate</span>
      </PageBody>
    </>
  );
}

function Nothing({
  icon,
  title,
  description,
  onRetry,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onRetry?: () => void;
}) {
  return (
    <>
      <PageHeader breadcrumb={HOME} title="Candidate" />
      <PageBody>
        <EmptyState
          plain
          icon={icon}
          title={title}
          description={description}
          action={
            onRetry ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Try again
              </Button>
            ) : (
              <ButtonLink href="/hiring" variant="secondary" size="sm">
                Back to jobs
              </ButtonLink>
            )
          }
        />
      </PageBody>
    </>
  );
}

function Person({ id }: { id: string }) {
  const kind = kindFrom(useSearchParams().get("kind"));
  const { isConnected } = useSession();
  const view = useApplicantRecord(id, kind);
  const real = useRealPipelineApplication(
    id,
    view.record?.candidateId ?? null,
    kind,
  );
  const { record, card } = view;

  /* Connected, the seeded card is never looked at, though it is compiled in. */
  if (isConnected && real.application)
    return (
      <InPipeline
        key={real.application.id}
        application={real.application}
        record={record}
        onChanged={real.reload}
      />
    );
  if (view.loading || (isConnected && real.loading)) return <Loading />;
  if (!isConnected && card)
    return <SeededCandidate card={card} record={record} />;
  if (record)
    return (
      <Applicant
        record={record}
        editable={view.editable}
        onMoveForward={async () => {
          await view.screenIn({});
          real.reload();
        }}
        onTurnDown={(reason) => view.screenOut(reason)}
      />
    );

  const error = view.error ?? real.error;
  return error && error.status !== 404 ? (
    <Nothing
      icon={<FileQuestion aria-hidden="true" />}
      title="This person did not load"
      description={error.message}
      onRetry={() => {
        void view.reload();
        real.reload();
      }}
    />
  ) : (
    <Nothing
      icon={<FileQuestion aria-hidden="true" />}
      title="That person is not here"
      description="They may have been deleted, or the link is an old one."
    />
  );
}

/* ----------------------------------------------- somebody who has just applied */

const STATUS: Record<ApplicantRecord["status"], [StatusTone, string]> = {
  RECEIVED: ["waiting", "New"],
  ADVANCED: ["moving", "Moved forward"],
  DECLINED: ["quiet", "Turned down"],
  WITHDRAWN: ["quiet", "Withdrew"],
};

function Applicant({
  record,
  editable,
  onMoveForward,
  onTurnDown,
}: {
  record: ApplicantRecord;
  editable: boolean;
  onMoveForward: () => Promise<void>;
  onTurnDown: (reason: string | undefined) => Promise<unknown>;
}) {
  const canManage = useCan("MANAGE_HIRING");
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [testing, setTesting] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [tone, label] = STATUS[record.status];
  const decide = record.waiting && editable && canManage;

  return (
    <>
      <PageHeader
        breadcrumb={HOME}
        title={record.name}
        subline={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <StatusLine tone={tone}>{label}</StatusLine>
            <span>
              Applied for {record.postingTitle} on {formatDay(record.appliedOn)}
            </span>
            <ContactLine email={record.email} phone={record.phone} />
          </span>
        }
        action={
          decide ? (
            <>
              <Button
                variant="secondary"
                onClick={() => setDeclining(true)}
                className="max-sm:h-11"
              >
                Turn down
              </Button>
              <Button
                variant="accent"
                loading={busy}
                onClick={() => {
                  setBusy(true);
                  setRefused(null);
                  onMoveForward()
                    .catch((error: unknown) => setRefused(actionMessage(error)))
                    .finally(() => setBusy(false));
                }}
                className="max-sm:h-11"
              >
                Move forward
              </Button>
              <RowActions
                label={`More actions for ${record.name}`}
                items={[
                  {
                    label: "Add a test result",
                    onSelect: () => setTesting(true),
                  },
                ]}
              />
            </>
          ) : undefined
        }
      />
      <PageBody className="flex flex-col gap-10">
        {refused && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}{" "}
            <TextLink href={`/hiring/postings/${record.postingId}`}>
              Open the job
            </TextLink>
          </p>
        )}
        {record.declineReason && (
          <p className="text-body-sm text-body">{record.declineReason}</p>
        )}
        <TheirApplication record={record} />
        <ScreeningCard
          subject={{ kind: "application", id: record.applicationId }}
          postingId={record.postingId}
          adding={testing}
          onAdding={setTesting}
        />
      </PageBody>

      <DeclineDialog
        open={declining}
        applicantName={record.name}
        onClose={() => setDeclining(false)}
        onConfirm={async (reason) => {
          try {
            await onTurnDown(reason.trim() || undefined);
          } catch (error) {
            setRefused(actionMessage(error));
          }
          setDeclining(false);
        }}
      />
    </>
  );
}
