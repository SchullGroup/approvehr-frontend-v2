"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  ButtonLink,
  LoadState,
  ApprovalMark,
  SegmentedControl,
  Skeleton,
  loadPhase,
  useHasAnswered,
  useToast,
} from "@/components/ui";
import { DeclineDialog } from "@/components/portal/decline-dialog";
import { ApiError } from "@/lib/api/client";
import { mayDecideLeave } from "@/lib/api/approvals";
import { cn } from "@/lib/cn";
import { sourceNote } from "@/lib/demo";
import { announceApprovalChange } from "@/lib/store/approval-bus";
import {
  hasAnyPermission,
  useIsManager,
  usePermissions,
} from "@/lib/permissions";
import {
  useApprovalQueue,
  useDecidedApprovals,
  useSentApprovals,
  type QueueFilters,
} from "@/lib/store/approvals-api";
import type { QueueItem } from "@/lib/workflows/queue";
import { APPROVE_PERMISSIONS } from "./approve-permissions";
import { onDecisionKey, useArrival, type DetailProps } from "./detail-parts";
import { HistoryList } from "./history-list";
import { InboxFilters, START_FILTERS, isFiltered } from "./inbox-filters";
import { LoanDetail } from "./loan-detail";
import { PayrollDetail, RowsLoading, type NextStep } from "./payroll-detail";
import { DecidedHere, WaitingList } from "./queue-list";
import { RequestDetail } from "./request-detail";
import { DECLINE_EXAMPLE } from "./words";

/** The list is a screen of its own there, so what it shows is out of sight. */
const onPhone = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(max-width: 63.99rem)").matches;

const wentStale = (failure: unknown): failure is ApiError =>
  failure instanceof ApiError &&
  (failure.status === 409 || failure.status === 404);

const saidWhy = (failure: unknown): string =>
  failure instanceof ApiError
    ? failure.message
    : "Something went wrong. Try again.";

/**
 * My approvals: the list on the left, the decision on the right.
 *
 * Deciding opens the next one by itself, so a morning's approvals are one run of
 * decisions rather than a trip back to the list after each. The order is the
 * server's: people's requests, the longest wait first, then holidays.
 *
 * Nothing about the queue lives here. A leave row *is* the leave request, and a
 * payroll or a loan is decided through its own module, so deciding here is the
 * same write as deciding there. `lib/store/approvals-api.ts` holds that choice.
 *
 * On a phone the list comes first, and a request is a page of its own with a way
 * back.
 */
export function ApprovalInbox() {
  const [view, setView] = useState<"waiting" | "decided" | "sent">("waiting");
  const [outcome, setOutcome] = useState<"approved" | "declined">("approved");
  const [filters, setFilters] = useState<QueueFilters>(START_FILTERS);
  const [openId, setOpenId] = useState<string | null>(null);
  /* Undone, and not back in the list yet. What is open stays open until it is,
     so nothing else flashes up in between. */
  const [returningId, setReturningId] = useState<string | null>(null);
  const [declining, setDeclining] = useState<QueueItem | null>(null);
  const [nextStep, setNextStep] = useState<NextStep | null>(null);
  /* Decided, and still in the list the server last sent. Kept with that list, so
     the next answer is believed whatever it says. */
  const [gone, setGone] = useState<{
    ids: readonly string[];
    from: readonly QueueItem[];
  } | null>(null);

  const queue = useApprovalQueue(filters);
  /* A filter changes the request, so `loading` goes true again; once the queue
     has answered, a later read replaces it rather than blanking the screen. */
  const answered = useHasAnswered(queue.loading);
  const sent = useSentApprovals();
  const decided = useDecidedApprovals(outcome, filters, view === "decided");
  const toast = useToast();
  const isManager = useIsManager();
  const { permissions } = usePermissions();
  const canApprove =
    isManager || hasAnyPermission(permissions, APPROVE_PERMISSIONS);

  const items =
    gone && gone.from === queue.items
      ? queue.items.filter((item) => !gone.ids.includes(item.id))
      : queue.items;
  const opened =
    items.find((item) => item.id === returningId) ??
    items.find((item) => item.id === openId) ??
    null;
  const current = opened ?? items[0] ?? null;

  /* What is on screen when an answer comes back, not when it was asked for. */
  const latest = useRef({ all: queue.items, items, current });
  useEffect(() => {
    latest.current = { all: queue.items, items, current };
  });

  /* Where the keyboard goes next: to the request that opens, or on a phone back
     to the row it was opened from. */
  const focusNext = useRef(false);
  const claimFocus = useCallback(() => {
    const asked = focusNext.current;
    focusNext.current = false;
    return asked;
  }, []);
  const root = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<string | null>(null);
  useEffect(() => {
    if (cameFrom.current === null) return;
    root.current
      ?.querySelector<HTMLElement>(`[data-queue-row="${cameFrom.current}"]`)
      ?.focus();
    cameFrom.current = null;
  }, [openId]);

  const open = (item: QueueItem) => {
    focusNext.current = true;
    setReturningId(null);
    setOpenId(item.id);
  };

  /** Take a decided one off the list and open the one after it. */
  const moveOn = (item: QueueItem) => {
    const { all, items: shown, current: open } = latest.current;
    setGone((was) => ({
      ids: [...(was?.from === all ? was.ids : []), item.id],
      from: all,
    }));
    /* Somebody who has already opened another one stays there. */
    if (open && open.id !== item.id) return;
    const at = shown.findIndex((row) => row.id === item.id);
    const next = shown[at + 1] ?? shown[at - 1] ?? null;
    focusNext.current = true;
    setReturningId(null);
    setOpenId(next?.id ?? null);
  };

  const decide = async (
    item: QueueItem,
    decision: "approved" | "declined",
    note?: string,
  ) => {
    const result = await (note === undefined
      ? queue.decide(item, decision)
      : queue.decide(item, decision, note));
    moveOn(item);
    const word = result.halfway
      ? "is with HR"
      : decision === "approved"
        ? "approved"
        : "declined";
    /* Beside the list the row says so itself. */
    if (!result.subjectMoved && result.note) {
      toast.push({
        title: `${item.title} ${word}`,
        tone: "info",
        detail: result.note,
      });
    } else if (onPhone()) {
      toast.push({
        title: `${item.title} ${word}`,
        tone: result.halfway || decision === "declined" ? "info" : "success",
      });
    }
  };

  /** Answers with why it was refused, for the line beside the button. */
  const approve = async (item: QueueItem): Promise<string | null> => {
    try {
      await decide(item, "approved");
      return null;
    } catch (failure) {
      const why = saidWhy(failure);
      const elsewhere = latest.current.current?.id !== item.id;
      /* No longer what the list says it is: decided by somebody else, or taken
         back. Everything that counts it asks again, the badge in the menu too, so it
         leaves instead of failing here a second time. */
      if (wentStale(failure)) {
        announceApprovalChange();
        moveOn(item);
      }
      if (wentStale(failure) || elsewhere) {
        toast.push({ title: item.title, tone: "info", detail: why });
        return null;
      }
      return why;
    }
  };

  const decidedElsewhere = (
    item: QueueItem,
    decision: "approved" | "declined",
  ) => {
    queue.noteDecision(item, decision);
    moveOn(item);
    if (onPhone()) {
      toast.push({
        title: `${item.title} ${decision}`,
        tone: decision === "approved" ? "success" : "info",
      });
    }
  };

  const undo = async (item: QueueItem) => {
    try {
      await queue.reopen(item);
      setGone((was) =>
        was ? { ...was, ids: was.ids.filter((id) => id !== item.id) } : was,
      );
      if (!onPhone()) {
        focusNext.current = true;
        setReturningId(item.id);
      }
    } catch (failure) {
      toast.push({
        title: "Not undone",
        tone: "info",
        detail: saidWhy(failure),
      });
    }
  };

  const waiting = view === "waiting" && canApprove;
  const ready =
    loadPhase({
      loading: queue.loading,
      error: queue.error,
      hasData: answered,
    }) === "ready";
  const frame: Omit<DetailProps, "item"> = {
    onBack: () => {
      cameFrom.current = opened?.id ?? null;
      setReturningId(null);
      setOpenId(null);
    },
    claimFocus,
  };
  const source = sourceNote(queue.connected);

  const views = (
    <SegmentedControl
      label="Which approvals to show"
      value={view}
      onChange={setView}
      options={[
        {
          value: "waiting",
          label:
            waiting && ready && items.length > 0
              ? `Waiting ${String(items.length)}`
              : "Waiting",
        },
        /* Connected only: without the API this browser's own decisions are
           under "Just decided", and there is no second list to offer. */
        ...(queue.connected
          ? [{ value: "decided" as const, label: "Decided" }]
          : []),
        { value: "sent", label: "Sent" },
      ]}
    />
  );

  return (
    <div
      ref={root}
      onKeyDown={onDecisionKey}
      className={cn(
        "flex min-h-[calc(100dvh-3.5rem)] flex-col bg-surface",
        waiting && "lg:grid lg:grid-cols-[23.25rem_minmax(0,1fr)]",
      )}
    >
      <div
        className={cn(
          waiting
            ? "max-lg:contents lg:sticky lg:top-14 lg:flex lg:h-[calc(100dvh-3.5rem)] lg:flex-col lg:self-start lg:border-r lg:border-line"
            : "w-full max-w-[47rem] pb-16",
        )}
      >
        <header
          className={cn(
            "max-lg:order-1 flex flex-col gap-4 px-5 pt-6 pb-4 sm:px-6",
            opened && waiting && "max-lg:hidden",
          )}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h1 className="text-h3 text-ink">My approvals</h1>
            {source && <span className="text-meta text-muted">{source}</span>}
          </div>
          {waiting || view === "decided" ? (
            <InboxFilters
              view={views}
              filters={filters}
              onChange={setFilters}
            />
          ) : (
            <div>{views}</div>
          )}
        </header>

        {waiting && (
          <div className="max-lg:contents lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-3 lg:pb-6">
            {ready ? (
              <>
                {items.length > 0 && (
                  <WaitingList
                    items={items}
                    currentId={current?.id ?? null}
                    onOpen={open}
                    className={cn(
                      "max-lg:order-2 max-lg:px-2 max-lg:pb-6 sm:max-lg:px-3",
                      opened && "max-lg:hidden",
                    )}
                  />
                )}
                <DecidedHere
                  rows={queue.decided}
                  onUndo={(item) => void undo(item)}
                  className={cn(
                    "max-lg:order-4 max-lg:px-2 max-lg:pb-8 sm:max-lg:px-3",
                    items.length > 0 && "lg:mt-7",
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
        )}

        {view === "sent" && (
          <div className="px-5 sm:px-6">
            <HistoryList
              state={sent}
              subject="what you've sent"
              empty="Nothing sent yet"
              lead="Sent"
            />
          </div>
        )}

        {view === "decided" && (
          <div className="flex flex-col gap-5 px-5 sm:px-6">
            <SegmentedControl
              label="Which decisions to show"
              value={outcome}
              onChange={setOutcome}
              options={[
                { value: "approved", label: "Approved" },
                { value: "declined", label: "Declined" },
              ]}
              className="self-start"
            />
            <HistoryList
              state={decided}
              subject="your decided approvals"
              empty={`Nothing ${outcome} yet`}
              lead="Raised"
            />
          </div>
        )}
      </div>

      {view === "waiting" && (
        <div
          data-queue-pane
          className={cn(
            "max-lg:order-3 flex min-w-0 flex-col",
            waiting ? "lg:min-h-[calc(100dvh-3.5rem)]" : "flex-1",
            opened ? "max-lg:min-h-[calc(100dvh-3.5rem)]" : "",
            ready && current && !opened && "max-lg:hidden",
          )}
        >
          {!canApprove ? (
            <Rest title="Nothing for you to approve" claimFocus={claimFocus} />
          ) : (
            <LoadState
              loading={queue.loading}
              error={queue.error}
              subject="your approvals"
              onRetry={queue.reload}
              hasData={answered}
              skeleton={<RowsLoading />}
              className="w-full max-w-[45rem] px-5 pt-7 sm:px-10"
            >
              {!current ? (
                <Rest
                  key="rest"
                  title={
                    isFiltered(filters)
                      ? "Nothing matches these filters"
                      : "Nothing left to approve"
                  }
                  done={queue.decided.length > 0 && !isFiltered(filters)}
                  claimFocus={claimFocus}
                  action={
                    isFiltered(filters) ? (
                      <Button
                        variant="outline"
                        onClick={() => setFilters(START_FILTERS)}
                      >
                        Clear filters
                      </Button>
                    ) : (
                      nextStep && (
                        <ButtonLink href={nextStep.href} variant="accent">
                          {nextStep.label}
                        </ButtonLink>
                      )
                    )
                  }
                />
              ) : current.kind === "payroll_run" && current.subjectId ? (
                <PayrollDetail
                  key={current.id}
                  item={current}
                  {...frame}
                  onApproved={(next) => {
                    setNextStep(next);
                    decidedElsewhere(current, "approved");
                  }}
                />
              ) : current.kind === "loan" && current.subjectId ? (
                <LoanDetail
                  key={current.id}
                  item={current}
                  {...frame}
                  onDecided={(decision) => decidedElsewhere(current, decision)}
                />
              ) : (
                <RequestDetail
                  key={current.id}
                  item={current}
                  {...frame}
                  mayDecideLeave={mayDecideLeave(permissions)}
                  onApprove={approve}
                  onDecline={setDeclining}
                />
              )}
            </LoadState>
          )}
        </div>
      )}

      <DeclineDialog
        open={declining !== null}
        what={declining ? declining.title : ""}
        reader={declining?.kind === "holiday" ? "record" : "reject"}
        example={declining ? DECLINE_EXAMPLE[declining.kind] : undefined}
        onClose={() => setDeclining(null)}
        /* A refusal is thrown back to the dialog, which stays open and shows it
           with what was typed still there. */
        onConfirm={async (note) => {
          if (!declining) return;
          try {
            await decide(declining, "declined", note);
          } catch (failure) {
            if (wentStale(failure)) announceApprovalChange();
            throw failure instanceof ApiError
              ? failure
              : new Error(saidWhy(failure));
          }
        }}
      />
    </div>
  );
}

/** Nothing on the right: finished, or nothing that was ever theirs. */
function Rest({
  title,
  done = false,
  action,
  claimFocus,
}: {
  title: string;
  /** Something was decided here just now. */
  done?: boolean;
  action?: React.ReactNode;
  claimFocus: DetailProps["claimFocus"];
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
        {title}
      </h2>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
