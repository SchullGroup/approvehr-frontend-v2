"use client";

import { useCallback, useRef, useState } from "react";
import {
  ApprovalMark,
  Button,
  ButtonLink,
  LoadFailure,
  LoadState,
  Select,
  Skeleton,
  StatusLine,
  TextLink,
  loadPhase,
  useHasAnswered,
  useToast,
} from "@/components/ui";
import { RejectDialog } from "@/components/hiring/reject-dialog";
import { ScreeningCard } from "@/components/hiring/screening/screening-card";
import {
  DecisionBar,
  DetailFrame,
  useArrival,
  type FrameProps,
} from "@/components/queue/detail-parts";
import {
  requisitionClosedNote,
  type ApiApplication,
  type ApiPosting,
} from "@/lib/api/careers";
import { cn } from "@/lib/cn";
import { candidateHref } from "@/lib/hiring/candidate-href";
import { useRejectionReasons } from "@/lib/hiring/pipeline/use-pipeline";
import {
  useApplications,
  usePostingIndex,
  usePostings,
} from "@/lib/store/careers";
import { useApplicantRecord } from "@/lib/store/hiring";
import { formatDateShort, formatDay } from "@/lib/time";
import { useOrgTimezone } from "@/lib/store/session";
import { actionMessage } from "@/lib/use-action";
import { ContactLine, TheirApplication } from "./[id]/application-parts";
import { PlaceDialog } from "./place-dialog";
import { reasonText } from "./reason-text";

/**
 * The people nobody has looked at, one at a time: who is waiting on the left, one
 * person's application on the right, and the next one opening by itself once this
 * one is decided. The same shape as My approvals.
 */

type Decided = {
  row: ApiApplication;
  /** Where they went, when they went forward. */
  candidateId: string | null;
};

const onPhone = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(max-width: 63.99rem)").matches;

export function NewApplicants({
  job,
  onJob,
  views,
}: {
  job: string;
  onJob: (postingId: string) => void;
  views: (waiting: number | null) => React.ReactNode;
}) {
  const postings = usePostings();
  const index = usePostingIndex(postings.postings);
  const queue = useApplications({
    status: "RECEIVED",
    ...(job ? { postingId: job } : {}),
  });
  const answered = useHasAnswered(queue.loading);
  const reasons = useRejectionReasons();
  const toast = useToast();

  const [openId, setOpenId] = useState<string | null>(null);
  const [decided, setDecided] = useState<readonly Decided[]>([]);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [placing, setPlacing] = useState<ApiApplication | null>(null);
  const [declining, setDeclining] = useState<ApiApplication | null>(null);

  /* Somebody decided leaves at once. The list is asked again behind them. */
  const gone = new Set(decided.map((one) => one.row.id));
  const rows = queue.applications.filter((row) => !gone.has(row.id));
  const opened = rows.find((row) => row.id === openId) ?? null;
  const current = opened ?? rows[0] ?? null;
  const total =
    queue.total === null
      ? null
      : Math.max(
          rows.length,
          queue.total -
            queue.applications.filter((row) => gone.has(row.id)).length,
        );

  const focusNext = useRef(false);
  const claimFocus = useCallback(() => {
    const asked = focusNext.current;
    focusNext.current = false;
    return asked;
  }, []);

  const moveOn = (row: ApiApplication, candidateId: string | null) => {
    const at = rows.findIndex((one) => one.id === row.id);
    const next = rows[at + 1] ?? rows[at - 1] ?? null;
    setDecided((was) => [{ row, candidateId }, ...was]);
    setRefused(null);
    focusNext.current = true;
    setOpenId(next?.id ?? null);
    if (onPhone())
      toast.push({
        title: candidateId
          ? `${row.name} moved forward`
          : `${row.name} turned down`,
        tone: candidateId ? "success" : "info",
      });
  };

  async function forward(row: ApiApplication, requisitionId?: string) {
    setBusy(true);
    setRefused(null);
    try {
      const result = await queue.advance(
        row.id,
        requisitionId ? { requisitionId } : {},
      );
      setPlacing(null);
      moveOn(row, result.candidateId);
    } catch (error) {
      setRefused(actionMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const ready =
    loadPhase({
      loading: queue.loading,
      error: queue.error,
      hasData: answered,
    }) === "ready";
  const jobs = postings.postings;

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col bg-surface lg:grid lg:grid-cols-[23.25rem_minmax(0,1fr)]">
      <div className="max-lg:contents lg:sticky lg:top-14 lg:flex lg:h-[calc(100dvh-3.5rem)] lg:flex-col lg:self-start lg:border-r lg:border-line">
        <header
          className={cn(
            "max-lg:order-1 flex flex-col gap-4 px-5 pt-6 pb-4 sm:px-6",
            opened && "max-lg:hidden",
          )}
        >
          <h1 className="text-h3 text-ink">Candidates</h1>
          <div className="flex flex-wrap items-center gap-2.5">
            {views(total)}
            {jobs.length > 1 && (
              <Select
                aria-label="Which job"
                value={job}
                onChange={(event) => onJob(event.target.value)}
                className="w-auto max-w-full min-w-0 flex-1"
              >
                <option value="">All jobs</option>
                {jobs.map((posting) => (
                  <option key={posting.id} value={posting.id}>
                    {posting.title}
                  </option>
                ))}
              </Select>
            )}
          </div>
        </header>

        <div className="max-lg:contents lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-3 lg:pb-6">
          {ready ? (
            <>
              {rows.length > 0 && (
                <Waiting
                  rows={rows}
                  currentId={current?.id ?? null}
                  onOpen={(row) => {
                    focusNext.current = true;
                    setRefused(null);
                    setOpenId(row.id);
                  }}
                  more={
                    queue.hasMore && (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={queue.loadingMore}
                        onClick={() => void queue.loadMore()}
                      >
                        Show more
                      </Button>
                    )
                  }
                  className={cn(
                    "max-lg:order-2 max-lg:px-2 max-lg:pb-6 sm:max-lg:px-3",
                    opened && "max-lg:hidden",
                  )}
                />
              )}
              <JustDecided
                rows={decided}
                className={cn(
                  "max-lg:order-4 max-lg:px-2 max-lg:pb-8 sm:max-lg:px-3",
                  rows.length > 0 && "lg:mt-7",
                  opened && "max-lg:hidden",
                )}
              />
            </>
          ) : (
            queue.error === null && (
              <div
                aria-hidden="true"
                className="hidden flex-col gap-3 px-3 lg:flex"
              >
                {[0, 1, 2, 3].map((row) => (
                  <Skeleton key={row} className="h-11 w-full" />
                ))}
              </div>
            )
          )}
        </div>
      </div>

      <div
        data-queue-pane
        data-sheet=""
        className={cn(
          "max-lg:order-3 flex min-w-0 flex-col lg:min-h-[calc(100dvh-3.5rem)]",
          opened && "max-lg:min-h-[calc(100dvh-3.5rem)]",
          ready && current && !opened && "max-lg:hidden",
        )}
      >
        <LoadState
          loading={queue.loading}
          error={queue.error}
          subject="new applicants"
          onRetry={() => void queue.reload()}
          hasData={answered}
          skeleton="detail"
          className="w-full max-w-[45rem] px-5 pt-7 sm:px-10"
        >
          {current ? (
            <Applicant
              key={current.id}
              row={current}
              posting={index.get(current.postingId)}
              busy={busy}
              refused={refused}
              claimFocus={claimFocus}
              onBack={() => setOpenId(null)}
              onForward={() =>
                /* An advert nobody tied to a job needs to be told which one. */
                index.get(current.postingId)?.requisitionId === null
                  ? setPlacing(current)
                  : void forward(current)
              }
              onTurnDown={() => {
                setRefused(null);
                setDeclining(current);
              }}
            />
          ) : (
            <Rest
              claimFocus={claimFocus}
              done={decided.length > 0}
              job={job}
              onAllJobs={() => onJob("")}
            />
          )}
        </LoadState>
      </div>

      <PlaceDialog
        who={placing}
        busy={busy}
        refused={placing ? refused : null}
        onClose={() => setPlacing(null)}
        onConfirm={(requisitionId) =>
          placing && void forward(placing, requisitionId)
        }
      />

      <RejectDialog
        open={declining !== null}
        onClose={() => setDeclining(null)}
        subject={declining?.name ?? ""}
        title={`Turn ${declining?.name ?? "them"} down?`}
        confirmLabel="Turn down"
        reasons={reasons.items}
        busy={busy}
        error={declining ? refused : null}
        onConfirm={(choice) => {
          if (!declining) return;
          setBusy(true);
          setRefused(null);
          queue
            .decline(declining.id, reasonText(reasons.items, choice))
            .then(() => {
              setDeclining(null);
              moveOn(declining, null);
            })
            .catch((error: unknown) => setRefused(actionMessage(error)))
            .finally(() => setBusy(false));
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------- the list */

const ROW = "flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left";

function Waiting({
  rows,
  currentId,
  onOpen,
  more,
  className,
}: {
  rows: readonly ApiApplication[];
  currentId: string | null;
  onOpen: (row: ApiApplication) => void;
  more: React.ReactNode;
  className?: string;
}) {
  const timeZone = useOrgTimezone();
  return (
    <div className={className}>
      <ul className="flex flex-col max-sm:divide-y max-sm:divide-line max-sm:border-y max-sm:border-line sm:gap-0.5">
        {rows.map((row) => {
          const current = row.id === currentId;
          const score = row.fit?.fit.score ?? null;
          return (
            <li key={row.id}>
              <button
                type="button"
                data-queue-row={row.id}
                {...(current ? { "aria-current": "true" as const } : {})}
                onClick={() => onOpen(row)}
                className={cn(
                  ROW,
                  "rounded-lg transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
                  current
                    ? "lg:bg-accent-soft"
                    : "hover:bg-canvas active:bg-sunken",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-medium text-ink">
                    {row.name}
                  </span>
                  <span className="block truncate text-meta text-muted">
                    {row.postingTitle}
                  </span>
                </span>
                <span className="tabular shrink-0 text-right text-meta text-muted">
                  {score !== null && (
                    <span className="block font-semibold text-ink">
                      {String(score)}
                      <span className="sr-only"> out of 100 fit</span>
                    </span>
                  )}
                  {formatDateShort(row.appliedAt, timeZone)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {more && <div className="mt-2 px-3">{more}</div>}
    </div>
  );
}

function JustDecided({
  rows,
  className,
}: {
  rows: readonly Decided[];
  className?: string;
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-label="Just decided" className={className}>
      <h2 className="px-3 text-body-sm font-semibold text-muted">
        Just decided
      </h2>
      <ul className="mt-1.5 flex flex-col gap-0.5">
        {rows.map(({ row, candidateId }) => (
          <li key={row.id} className={cn(ROW, "motion-swap-in")}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body-sm font-medium text-body">
                {row.name}
              </span>
              <StatusLine
                tone={candidateId ? "good" : "quiet"}
                className="text-meta text-muted"
              >
                {candidateId ? "Moved forward" : "Turned down"}
              </StatusLine>
            </span>
            {candidateId && (
              <TextLink href={candidateHref(candidateId, "candidate")}>
                Open
              </TextLink>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ----------------------------------------------------------------- one person */

function Applicant({
  row,
  posting,
  busy,
  refused,
  onForward,
  onTurnDown,
  ...frame
}: FrameProps & {
  row: ApiApplication;
  posting: ApiPosting | undefined;
  busy: boolean;
  refused: string | null;
  onForward: () => void;
  onTurnDown: () => void;
}) {
  const { record, loading, error, reload } = useApplicantRecord(
    row.id,
    "applicant",
  );
  const [testing, setTesting] = useState(false);
  const closed = posting
    ? requisitionClosedNote(posting.requisitionStatus)
    : null;

  return (
    <DetailFrame
      {...frame}
      what={row.postingTitle}
      who={row.name}
      line={
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>Applied {formatDay(row.appliedAt)}</span>
          <ContactLine email={row.email} phone={row.phone} />
        </span>
      }
      bar={
        closed && posting?.requisitionId ? (
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-x-6 gap-y-3 border-t border-line bg-surface px-5 py-4 sm:px-10">
            <span className="min-w-0 flex-1 basis-60 text-body-sm text-body">
              This job is no longer taking people.
            </span>
            <span className="flex gap-2.5">
              <Button variant="outline" onClick={onTurnDown}>
                Turn down
              </Button>
              <ButtonLink
                href={`/hiring/requisitions/${posting.requisitionId}`}
                variant="accent"
              >
                Open the job
              </ButtonLink>
            </span>
          </div>
        ) : (
          <DecisionBar
            words={{ yes: "Move forward", no: "Turn down" }}
            busy={busy}
            refused={refused}
            onApprove={onForward}
            onDecline={onTurnDown}
          />
        )
      }
    >
      {record ? (
        <TheirApplication record={record} />
      ) : loading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        /* Said, or somebody is decided about without their answers or CV. */
        error && (
          <LoadFailure
            subject="their application"
            error={error}
            onRetry={() => void reload()}
          />
        )
      )}
      <ScreeningCard
        subject={{ kind: "application", id: row.id }}
        postingId={row.postingId}
        adding={testing}
        onAdding={setTesting}
      />
    </DetailFrame>
  );
}

/** Everybody has been looked at. */
function Rest({
  claimFocus,
  done,
  job,
  onAllJobs,
}: {
  claimFocus: FrameProps["claimFocus"];
  done: boolean;
  job: string;
  onAllJobs: () => void;
}) {
  const heading = useArrival(claimFocus);
  return (
    <div className="motion-swap-in flex flex-1 flex-col items-center justify-center px-5 py-12 text-center">
      <ApprovalMark state={done ? "done" : "resting"} size={124} />
      <h2
        ref={heading}
        tabIndex={-1}
        className="mt-7 text-h3 text-balance text-ink outline-none"
      >
        {done ? "Everybody has been looked at" : "Nobody new"}
      </h2>
      <div className="mt-6">
        {job ? (
          <Button variant="outline" onClick={onAllJobs}>
            Show all jobs
          </Button>
        ) : (
          <ButtonLink href="/hiring" variant="outline">
            Go to jobs
          </ButtonLink>
        )}
      </div>
    </div>
  );
}
