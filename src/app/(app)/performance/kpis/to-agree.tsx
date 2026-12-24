"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  ApprovalMark,
  ButtonLink,
  EmptyState,
  LoadState,
  TableWrap,
  TBody,
  TD,
  TextLink,
  TH,
  THead,
  TR,
  useToast,
} from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { CompletedWork } from "@/components/performance/completed-work";
import { DeclineList } from "@/components/performance/decline-trail";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  DecisionBar,
  DetailFrame,
  onDecisionKey,
  useArrival,
  type FrameProps,
} from "@/components/queue/detail-parts";
import { cn } from "@/lib/cn";
import {
  formatMeasure,
  hasNoReading,
  isDoneMeasure,
  type ApiGoal,
  type ApiKeyResult,
} from "@/lib/api/performance";
import { declineEntries } from "@/lib/performance/declines";
import {
  groupQueue,
  periodOf,
  whoseWords,
} from "@/lib/performance/objective-queue";
import { useDepartments } from "@/lib/store/departments";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useFeatures } from "@/lib/store/features";
import {
  useObjectiveMutations,
  type useObjectiveApprovals,
} from "@/lib/store/performance";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { actionMessage } from "@/lib/use-action";
import { ApprovalReasonDialog } from "../approval-dialogs";
import { objectiveHref } from "./objective-cards";

type Decided = { goal: ApiGoal; agreed: boolean };

const onPhone = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(max-width: 63.99rem)").matches;

/**
 * The objectives waiting for this reader, one after another: agree it, or
 * decline it with the feedback its owner needs to change it. What agreeing
 * means is said on every one of them, above the button that does it.
 */
export function ObjectivesToAgree({
  approvals,
  views,
}: {
  approvals: ReturnType<typeof useObjectiveApprovals>;
  /** The switch back to the lists, with how many are left. */
  views: (waiting: number) => React.ReactNode;
}) {
  const objectives = useObjectiveMutations();
  const features = useFeatures();
  const toast = useToast();
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const { flat } = useDepartments();

  const [openId, setOpenId] = useState<string | null>(null);
  const [decided, setDecided] = useState<readonly Decided[]>([]);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [declining, setDeclining] = useState<ApiGoal | null>(null);

  /* A reload answers with nothing until it lands, and the list must not blink
     empty between one decision and the next. */
  const [kept, setKept] = useState<readonly ApiGoal[] | null>(null);
  if (!approvals.loading && !approvals.error && approvals.queue !== kept) {
    setKept(approvals.queue);
  }
  const waiting = approvals.loading ? (kept ?? []) : approvals.queue;

  const owners = useMemo(
    () =>
      new Map(
        directory.people.map((person) => [person.id, person.departmentId]),
      ),
    [directory.people],
  );
  const names = useMemo(
    () => new Map(flat.map((one) => [one.id, one.name])),
    [flat],
  );
  const gone = new Set(decided.map((one) => one.goal.id));
  const groups = groupQueue(
    waiting.filter((goal) => !gone.has(goal.id)),
    owners,
    names,
  );
  const rows = groups.flatMap((group) => group.goals);
  const opened = rows.find((goal) => goal.id === openId) ?? null;
  const current = opened ?? rows[0] ?? null;

  const focusNext = useRef(false);
  const claimFocus = useCallback(() => {
    const asked = focusNext.current;
    focusNext.current = false;
    return asked;
  }, []);

  const moveOn = (goal: ApiGoal, agreed: boolean) => {
    const at = rows.findIndex((one) => one.id === goal.id);
    const next = rows[at + 1] ?? rows[at - 1] ?? null;
    setDecided((was) => [{ goal, agreed }, ...was]);
    setRefused(null);
    focusNext.current = true;
    setOpenId(next?.id ?? null);
    approvals.reload();
    /* On a phone the "Just decided" list is a scroll away. */
    if (onPhone()) {
      toast.push({
        title: agreed ? "Agreed" : `Sent back to ${whoseWords(goal)}`,
        tone: agreed ? "success" : "info",
      });
    }
  };

  const agree = async (goal: ApiGoal) => {
    setBusy(true);
    setRefused(null);
    try {
      await objectives.agree(goal.id);
      moveOn(goal, true);
    } catch (error) {
      setRefused(actionMessage(error, "the objective"));
    } finally {
      setBusy(false);
    }
  };

  if (!features.loading && !features.appraisals) {
    return (
      <>
        <PageHeader title="Objectives" />
        <PageBody>
          <EmptyState
            art={null}
            title="Appraisals are switched off"
            action={
              <TextLink href="/settings/features">
                Open feature settings
              </TextLink>
            }
          />
        </PageBody>
      </>
    );
  }

  return (
    <div
      onKeyDown={onDecisionKey}
      className="flex min-h-[calc(100dvh-3.5rem)] flex-col bg-surface lg:grid lg:grid-cols-[23.25rem_minmax(0,1fr)]"
    >
      <div className="max-lg:contents lg:sticky lg:top-14 lg:flex lg:h-[calc(100dvh-3.5rem)] lg:flex-col lg:self-start lg:border-r lg:border-line">
        <header
          className={cn(
            "flex flex-col gap-4 px-5 pt-6 pb-4 max-lg:order-1 sm:px-6",
            opened && "max-lg:hidden",
          )}
        >
          <h1 className="text-h3 text-ink">Objectives</h1>
          <div className="max-w-full self-start">{views(rows.length)}</div>
        </header>
        <div className="max-lg:contents lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-3 lg:pb-6">
          {rows.length > 0 && (
            <div
              className={cn(
                "flex flex-col gap-5 max-lg:order-2 max-lg:px-2 max-lg:pb-6 sm:max-lg:px-3",
                opened && "max-lg:hidden",
              )}
            >
              {groups.map((group) => (
                <section key={group.key} aria-label={group.name}>
                  {groups.length > 1 && (
                    <h2 className="mb-1.5 px-3 text-body-sm font-semibold text-muted">
                      {group.name}
                    </h2>
                  )}
                  <ul className="flex flex-col gap-0.5">
                    {group.goals.map((goal) => (
                      <li key={goal.id}>
                        <QueueRow
                          goal={goal}
                          current={goal.id === current?.id}
                          onOpen={() => {
                            focusNext.current = true;
                            setRefused(null);
                            setOpenId(goal.id);
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
          <JustDecided
            rows={decided}
            className={cn(
              "max-lg:order-4 max-lg:px-2 max-lg:pb-8 sm:max-lg:px-3",
              rows.length > 0 && "lg:mt-7",
              opened && "max-lg:hidden",
            )}
          />
        </div>
      </div>

      <div
        data-queue-pane
        data-sheet=""
        className={cn(
          "flex min-w-0 flex-col max-lg:order-3 lg:min-h-[calc(100dvh-3.5rem)]",
          opened && "max-lg:min-h-[calc(100dvh-3.5rem)]",
          current && !opened && "max-lg:hidden",
        )}
      >
        <LoadState
          loading={approvals.loading}
          error={approvals.error}
          subject="the objectives waiting for you"
          onRetry={approvals.reload}
          hasData={kept !== null}
          skeleton="detail"
          className="w-full max-w-[45rem] px-5 pt-7 sm:px-10"
        >
          {current ? (
            <Detail
              key={current.id}
              goal={current}
              busy={busy}
              refused={refused}
              claimFocus={claimFocus}
              onBack={() => setOpenId(null)}
              onAgree={() => void agree(current)}
              onDecline={() => {
                setRefused(null);
                setDeclining(current);
              }}
            />
          ) : (
            <Rest claimFocus={claimFocus} done={decided.length > 0} />
          )}
        </LoadState>
      </div>

      <ApprovalReasonDialog
        act={declining ? "decline" : null}
        goalTitle={declining?.title ?? null}
        open={declining !== null}
        onClose={() => setDeclining(null)}
        onConfirm={async (reason) => {
          if (!declining) return;
          /* Its own catch keeps the dialog and the feedback open on a refusal. */
          await objectives.sendBack(declining.id, reason);
          setDeclining(null);
          moveOn(declining, false);
        }}
      />
    </div>
  );
}

const ROW = "flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left";

function QueueRow({
  goal,
  current,
  onOpen,
}: {
  goal: ApiGoal;
  current: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-queue-row={goal.id}
      {...(current ? { "aria-current": "true" as const } : {})}
      onClick={onOpen}
      className={cn(
        ROW,
        "rounded-lg transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
        current ? "lg:bg-accent-soft" : "hover:bg-canvas active:bg-sunken",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-sm font-medium text-ink">
          {goal.title}
        </span>
        <span className="block truncate text-meta text-muted">
          {/* The heading above says whose, unless it is one person's. */}
          {goal.ownerName ?? periodOf(goal).name}
        </span>
      </span>
    </button>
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
        {rows.map(({ goal, agreed }) => (
          <li key={goal.id} className={cn(ROW, "motion-swap-in")}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body-sm font-medium text-body">
                {goal.title}
              </span>
              <StatusLine
                tone={agreed ? "good" : "quiet"}
                className="text-meta text-muted"
              >
                {agreed ? "Agreed" : "Declined"}
              </StatusLine>
            </span>
            <TextLink
              href={objectiveHref(goal)}
              aria-label={`Open ${goal.title}`}
            >
              Open
            </TextLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Detail({
  goal,
  busy,
  refused,
  onAgree,
  onDecline,
  ...frame
}: FrameProps & {
  goal: ApiGoal;
  busy: boolean;
  refused: string | null;
  onAgree: () => void;
  onDecline: () => void;
}) {
  const timeZone = useOrgTimezone();
  const period = periodOf(goal).name;
  const before = declineEntries(goal).length > 0;
  return (
    <DetailFrame
      {...frame}
      what={`${whoseWords(goal)} · ${period}`}
      who={goal.title}
      line={
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {goal.submittedAt && (
            <span>Sent {formatDateShort(goal.submittedAt, timeZone)}</span>
          )}
          {goal.revisionCount > 0 && (
            <span>
              Reopened{" "}
              {goal.revisionCount === 1
                ? "once"
                : `${String(goal.revisionCount)} times`}
            </span>
          )}
          {goal.parentId && goal.parentTitle && (
            <span>
              Supports{" "}
              <TextLink href={`/performance/kpis/${goal.parentId}`}>
                {goal.parentTitle}
              </TextLink>
            </span>
          )}
        </span>
      }
      bar={
        <DecisionBar
          words={{ yes: "Agree", no: "Decline" }}
          busy={busy}
          refused={refused}
          onApprove={onAgree}
          onDecline={onDecline}
        />
      }
    >
      {goal.description && (
        <p className="text-body-md leading-relaxed whitespace-pre-line text-body">
          {goal.description}
        </p>
      )}
      <Targets goal={goal} />
      {before ? (
        <LedgerSection title="Feedback it was given before">
          <DeclineList goal={goal} />
        </LedgerSection>
      ) : (
        goal.approvalNote && (
          <p className="border-l-2 border-line-strong pl-3 text-body-sm leading-relaxed text-body">
            {goal.approvalNote}
          </p>
        )
      )}
      <CompletedWork goal={goal} />
      <p className="border-t border-line pt-4 text-body-sm text-muted">
        Once agreed it is fixed
        {goal.ownerName
          ? `, and ${goal.ownerName} will be judged on it in ${period}`
          : ""}
        . Progress can still change; changing the objective needs it reopened,
        with who and why recorded.
      </p>
    </DetailFrame>
  );
}

function Targets({ goal }: { goal: ApiGoal }) {
  if (goal.keyResults.length === 0) {
    return (
      <p className="text-body-sm text-body">
        No target. Its progress will be the figure the owner gives.
      </p>
    );
  }
  return (
    <TableWrap caption={`Targets of ${goal.title}`}>
      <THead>
        <TH>Target</TH>
        <TH align="right">From</TH>
        <TH align="right">To</TH>
        <TH align="right">Now</TH>
      </THead>
      <TBody>
        {goal.keyResults.map((measure) => (
          <TR key={measure.id}>
            <TD className="font-medium text-ink">{measure.label}</TD>
            {isDoneMeasure(measure) ? (
              <TD align="right" colSpan={2}>
                Done or not done
              </TD>
            ) : (
              <>
                <TD align="right" className="tabular">
                  {formatMeasure(measure.startValue, measure.unit)}
                </TD>
                <TD align="right" className="tabular font-medium text-ink">
                  {formatMeasure(measure.targetValue, measure.unit)}
                </TD>
              </>
            )}
            <TD align="right" className="tabular">
              <Now measure={measure} />
            </TD>
          </TR>
        ))}
      </TBody>
    </TableWrap>
  );
}

/** A target already met before it is agreed is worth a second look. */
function Now({ measure }: { measure: ApiKeyResult }) {
  if (isDoneMeasure(measure)) {
    return measure.confirmedAt ? (
      <StatusLine tone="waiting">Already done</StatusLine>
    ) : (
      <span className="text-muted">Not done</span>
    );
  }
  if (hasNoReading(measure)) {
    return <span className="text-muted">Not recorded</span>;
  }
  const now = formatMeasure(measure.currentValue, measure.unit);
  return measure.met ? (
    <StatusLine tone="waiting">{now}, already met</StatusLine>
  ) : (
    now
  );
}

/** The end of the queue: somebody who has just finished is told so, plainly. */
function Rest({
  claimFocus,
  done,
}: {
  claimFocus: FrameProps["claimFocus"];
  done: boolean;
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
        {done
          ? "Every objective has an answer"
          : "Nothing waiting to be agreed"}
      </h2>
      <div className="mt-6">
        <ButtonLink href="/performance/kpis" variant="outline">
          Go to objectives
        </ButtonLink>
      </div>
    </div>
  );
}
