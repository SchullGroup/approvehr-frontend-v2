"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  LedgerHead,
  LoadState,
  Skeleton,
  Tabs,
  useHasAnswered,
  type TabItem,
} from "@/components/ui";
import { ApproveDialog } from "@/components/portal/approve-dialog";
import { DeclineDialog } from "@/components/portal/decline-dialog";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import { daysLabel, type LeaveRow } from "@/lib/api/leave";
import { sourceNote } from "@/lib/demo";
import { leaveLabel } from "@/lib/leave-label";
import {
  hasAnyPermission,
  useCan,
  useIsManager,
  usePermissions,
} from "@/lib/permissions";
import {
  useLeaveBalancesFor,
  useLeaveMutations,
  useLeaveRequestDetail,
  useLeaveRequests,
} from "@/lib/store/leave-api";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDayRange, todayIn } from "@/lib/time";
import { TODAY } from "@/lib/today";
import { DayFigure } from "../attendance/day-people";
import { PageMenu } from "../attendance/page-menu";
import { useOpened } from "../attendance/use-opened";
import { BookLeaveDialog } from "./book-leave";
import {
  leaveRowActions,
  waitingOnDecision,
  type LeaveRowActions,
} from "./leave-actions";
import { LeaveDecidedMoment, type LeaveDecision } from "./leave-decided";
import { LeaveList } from "./leave-list";
import { PublicHolidays } from "./public-holidays";
import { RequestPanel } from "./request-panel";
import { useOpensRecord } from "@/lib/opens-record";
import { DECLINE_EXAMPLE } from "../../approvals/words";

/** The API's limit on the note with a decision (`decideLeaveSchema`). */
const NOTE_MAX = 500;

/** The server's sentence, or one that says to try again. */
const reasonOf = (failure: unknown): string =>
  failure instanceof ApiError
    ? failure.message
    : "That did not work. Try again.";

/**
 * What a refused decision says, for the dialog it was asked in.
 *
 * The field's own message where the API named one ("Say why, so they know what
 * to change." is a 400 on `note`), and its sentence otherwise. Either way the
 * dialog shows it and stays open, with what was typed still there.
 */
function refusalOf(failure: unknown): Error {
  if (failure instanceof ApiError) {
    return new Error(failure.messageFor("note") ?? failure.message);
  }
  return new Error("That did not work. Try again.");
}

/**
 * What the screen is showing.
 *
 * `mine` is the only list somebody without `APPROVE_LEAVE_ALL` gets. The API
 * does not restrict `GET /leave/requests` (anyone signed in can list the whole
 * company), so this is the interface declining to offer something it should not,
 * which is what `lib/permissions.ts` is for.
 */
type View = "everyone" | "mine" | "holidays";

/**
 * A stable empty array.
 *
 * Used when the signed-in account has no employee record and the list is
 * "mine": there is exactly one `requests` binding on this screen and everything
 * reads it, rather than a filtered copy some panel forgets to use.
 */
const NO_REQUESTS: LeaveRow[] = [];

/**
 * Time off.
 *
 * Reads whichever source is live, `/api/v1/leave` when the API answers and this
 * browser's store when it does not, through `lib/store/leave-api.ts`.
 *
 * ## What leads
 *
 * For somebody reading their own leave, the days they have left. For somebody
 * who decides everybody's, how many are waiting. One figure each: the counts of
 * days taken and entitlement used were true and nobody did anything with them.
 *
 * ## Decided in My approvals
 *
 * The list has no Approve on it. My approvals is where a morning's decisions are
 * made, and a request opened here can be decided from its panel, because HR may
 * decide one that is waiting on somebody else and it will never be in their own
 * approvals. Both write to the same leave service, so a decision made on either
 * has already happened by the time you look at the other.
 *
 * ## Why every row opens
 *
 * The list cannot answer the question that actually decides leave: **who else is
 * off those days.** That comes from `GET /leave/requests/:id`, one request at a
 * time, so it lives in the panel, along with the balance the request draws down.
 */
export function LeaveScreen() {
  const opens = useOpensRecord();
  const search = useSearchParams();
  const canDecide = useCan("APPROVE_LEAVE_ALL");
  /* Only for whether the ways into settings are offered. Nothing on this screen
     writes a holiday or an entitlement. */
  const canManageSettings = useCan("MANAGE_SETTINGS");
  const session = useSession();
  const timeZone = useOrgTimezone();

  /* `session.employeeId` is the person on the payroll. Never `user.id`, which is
     an account: both carry an `id`, a `firstName` and a `lastName`, so nothing
     in the type system catches the swap. It only shows up as one person's name
     beside another person's leave. */
  const employeeId = session.employeeId;

  const [chosen, setView] = useState<View>(() =>
    search.get("tab") === "holidays" ? "holidays" : "everyone",
  );
  /* Somebody who cannot decide leave for everyone is only shown their own. */
  const view: View = !canDecide && chosen === "everyone" ? "mine" : chosen;
  const onlyMine = !canDecide || view === "mine";
  /* Whether anything of anybody else's leave reaches this reader's approvals: a
     manager decides their reports' requests there, not on this screen. */
  const isManager = useIsManager();
  const { permissions } = usePermissions();
  const decidesLeave =
    canDecide ||
    isManager ||
    hasAnyPermission(permissions, [
      "APPROVE_LEAVE",
      "APPROVE_LEAVE_DEPARTMENT",
    ]);

  /**
   * The column the **server** orders by, and which way.
   *
   * Server-side, which is the only kind that is not a lie here: this screen
   * holds up to 200 rows out of however many the company has, and reordering
   * those 200 in the browser would present the top of a page as the top of the
   * list. `SortableTH`'s own header says the same thing.
   *
   * `null` is the queue's own order — pending first, then by start date — which
   * is what somebody gets before they touch anything. The API keeps that
   * default and lets an explicit sort take over, so a header does what it says.
   */
  const [sort, setSort] = useState<string | null>(null);
  const [order, setOrder] = useState<"asc" | "desc">("asc");
  const toggleSort = (column: string, startDescending = false) => {
    if (sort !== column) {
      setSort(column);
      setOrder(startDescending ? "desc" : "asc");
      return;
    }
    /* Third press returns to the queue rather than cycling asc/desc for ever:
       "pending first" is a view somebody wants back, and there is otherwise no
       way to ask for it short of reloading. */
    if (order === (startDescending ? "asc" : "desc")) {
      setSort(null);
      setOrder("asc");
      return;
    }
    setOrder(order === "asc" ? "desc" : "asc");
  };

  const {
    requests: fetched,
    total,
    loading,
    error,
    connected,
    reload,
  } = useLeaveRequests({
    pageSize: 200,
    ...(sort ? { sort, order } : {}),
    /* Connected this is the API's own filter, so the count in the header is the
       real one rather than the length of a page filtered afterwards. */
    ...(onlyMine && employeeId ? { employeeId } : {}),
  });

  /* Whether the requests have answered once. Changing tab and sorting change the
     request, and a screen that read that as "nothing yet" would collapse to
     skeletons and take the control somebody is pressing with it. */
  const answered = useHasAnswered(loading);

  /* An account with no employee record has no leave of its own, and must not be
     shown everybody else's as a consolation. */
  const noRecord = onlyMine && employeeId === null && !session.isLoading;
  const requests = noRecord ? NO_REQUESTS : fetched;

  const mutations = useLeaveMutations();

  /* Opened from My approvals as `?request=<id>`, so "decide this" and "look at
     it properly" are one click apart. Read once, as the initial value: a click
     after that is the user's, and an effect syncing the two would fight them for
     control of the panel. */
  const [openId, setOpenId] = useState<string | null>(() =>
    search.get("request"),
  );
  const booking = useOpened<true>();
  const changing = useOpened<LeaveRow>();
  const declining = useOpened<LeaveRow>();
  /** The request the panel is about to approve, asking for an optional note. */
  const approving = useOpened<LeaveRow>();
  const withdrawing = useOpened<LeaveRow>();
  const [takingBack, setTakingBack] = useState(false);
  const [notTaken, setNotTaken] = useState<string | null>(null);
  /** The approval just made, said back at the top of the list. */
  const [decided, setDecided] = useState<LeaveDecision | null>(null);
  /** Why the last thing done from a row's menu was turned down. */
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(
    null,
  );

  const detail = useLeaveRequestDetail(openId);

  /* Connected, the data is real and so is the date. In demo mode the seed is a
     fixed snapshot and `TODAY` is its "now": using the real clock there would
     age the whole dataset until it stopped making sense. */
  const today = connected ? todayIn(timeZone) : TODAY;

  const away = requests.filter(
    (r) => r.status === "approved" && r.from <= today && r.to >= today,
  ).length;

  /* Waiting on *them*, which for somebody who decides is both steps: a
     request with HR is as much theirs to do as a fresh one, and their own
     request is nobody's to decide, so it is not counted. */
  const waiting = waitingOnDecision(requests, canDecide, today, employeeId);

  /* Said beside the figure, so it adds up to the waiting rows under it. */
  const yours = requests.filter(
    (r) =>
      r.employeeId === employeeId &&
      (r.status === "pending" || r.status === "awaitingHr"),
  ).length;

  /* The reader's own Annual balance, which is what their own list leads with. */
  const mine = view === "mine" ? employeeId : null;
  const balances = useLeaveBalancesFor(mine ? [mine] : [], "Annual");
  const own = mine ? balances.of(mine) : undefined;

  const approve = async (request: LeaveRow, note?: string) => {
    try {
      /* The note only when there is one, so a plain approval is a plain
         approval on the record too. */
      const result = note
        ? await mutations.decide(request.id, "approved", note)
        : await mutations.decide(request.id, "approved");
      reload();
      /* What happened is read from the API's answer: a first approval in a
         two-step workflow leaves the request waiting on HR, and that is not
         "approved". */
      setDecided((current) => ({
        request,
        stage: result?.status === "awaitingHr" ? "first" : "final",
        n: (current?.n ?? 0) + 1,
      }));
    } catch (failure) {
      throw refusalOf(failure);
    }
  };

  /** The approval said back at the top is about a request that has moved on. */
  const forget = (request: LeaveRow) =>
    setDecided((current) =>
      current?.request.id === request.id ? null : current,
    );

  const sendBack = async (request: LeaveRow, note: string) => {
    forget(request);
    try {
      await mutations.decide(request.id, "declined", note);
    } catch (failure) {
      /* Thrown: the reason is the whole of this dialog, and a refusal about it
         (the server's own "Say why") belongs in the field the person is typing
         in, with what they typed still there. */
      throw refusalOf(failure);
    }
    reload();
  };

  /** Answers with why not, for whoever asked to say it where it was asked. */
  const undo = async (request: LeaveRow): Promise<string | null> => {
    setRefused(null);
    try {
      await mutations.reopen(request.id);
      forget(request);
      reload();
      return null;
    } catch (failure) {
      return reasonOf(failure);
    }
  };
  const undoFromRow = async (request: LeaveRow) => {
    const why = await undo(request);
    if (why) setRefused({ id: request.id, why });
  };

  const withdraw = async () => {
    if (!withdrawing.value) return;
    setTakingBack(true);
    setNotTaken(null);
    try {
      await mutations.cancel(withdrawing.value.id);
      withdrawing.hide();
      setOpenId(null);
      reload();
    } catch (failure) {
      setNotTaken(reasonOf(failure));
    } finally {
      setTakingBack(false);
    }
  };

  /**
   * Whether the person reading this can take their own request back.
   *
   * Their own only, although the API also lets `APPROVE_LEAVE_ALL` and
   * `EDIT_RECORDS` cancel on somebody's behalf. Withdrawing and declining are
   * two different acts with two different records (cancelled is "they changed
   * their mind", declined is "it was refused"), and offering an approver both on
   * one request is how the two come to mean the same thing.
   *
   * Declined and cancelled rows are left out: the leave is already not
   * happening, so it would only rewrite a label.
   */
  /* Approved leave only until the day it starts: the server refuses after that,
     and the menu used to promise the days back first. */
  const canWithdraw = (request: LeaveRow) =>
    request.employeeId === employeeId &&
    (request.status === "pending" ||
      request.status === "awaitingHr" ||
      (request.status === "approved" && request.from > today));

  /* Until somebody says yes to it. After that, what they said yes to stays put. */
  const canChange = (request: LeaveRow) =>
    request.employeeId === employeeId && request.status === "pending";

  /** What a request offers this reader. See `leave-actions.ts` for the rule. */
  const actionsFor = (request: LeaveRow): LeaveRowActions =>
    leaveRowActions({
      status: request.status,
      canDecide,
      isOwn: employeeId !== null && request.employeeId === employeeId,
    });

  const tabs: TabItem[] = [
    ...(canDecide ? [{ id: "everyone", label: "Everyone" }] : []),
    { id: "mine", label: canDecide ? "Yours" : "Your leave" },
    { id: "holidays", label: "Public holidays" },
  ];

  const changeView = (next: string) => {
    setView(next as View);
    /* Kept in the address so a link can open on the calendar; a replace, not a
       navigation, so Back still leaves the page. */
    const url = new URL(window.location.href);
    if (next === "holidays") url.searchParams.set("tab", next);
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", url);
  };

  return (
    <LedgerPage>
      <PageHeader
        title="Leave"
        meta={
          sourceNote(connected) ? (
            <span className="text-meta text-muted">
              {sourceNote(connected)}
            </span>
          ) : undefined
        }
        action={
          <>
            {decidesLeave && (
              <ButtonLink href="/approvals" variant="outline">
                My approvals
              </ButtonLink>
            )}
            <Button variant="accent" onClick={() => booking.show(true)}>
              Book leave
            </Button>
            {canManageSettings && (
              <PageMenu
                label="Leave actions"
                items={[
                  { label: "Change leave days", href: "/settings/leave" },
                  {
                    label: "Change public holidays",
                    href: "/settings/leave?tab=holidays",
                  },
                ]}
              />
            )}
          </>
        }
        tabs={
          <Tabs look="plain" items={tabs} value={view} onChange={changeView} />
        }
      />

      <PageBody className="flex flex-col gap-10">
        {decided && (
          <LeaveDecidedMoment
            key={decided.n}
            decision={decided}
            onUndo={() => undo(decided.request)}
            onDismiss={() => setDecided(null)}
          />
        )}

        {view === "holidays" ? (
          <PublicHolidays today={today} />
        ) : noRecord ? (
          <EmptyState
            plain
            title="This account has no employee record"
            description="Leave belongs to a person on the payroll. Ask HR to connect this sign-in to one."
          />
        ) : (
          /* Nothing about anybody's leave is said until the requests have
             answered, or after they fail. */
          <LoadState
            loading={loading}
            error={error}
            subject="the leave requests"
            onRetry={reload}
            skeleton="table"
            hasData={answered}
            className="flex flex-col gap-10"
          >
            {view === "mine" ? (
              balances.loading ? (
                <Skeleton className="h-24 w-56" />
              ) : (
                own &&
                own.entitled > 0 && (
                  <LedgerHead
                    title="Annual leave left"
                    figure={
                      <DayFigure rest={` of ${String(own.entitled)}`}>
                        {daysLabel(own.remaining)}
                      </DayFigure>
                    }
                    subline={
                      own.taken > 0 || own.pending > 0 ? (
                        <>
                          {own.taken > 0 && (
                            <span>{`${daysLabel(own.taken)} booked this year`}</span>
                          )}
                          {own.pending > 0 && (
                            <span>{`${daysLabel(own.pending)} waiting for a decision`}</span>
                          )}
                        </>
                      ) : undefined
                    }
                  />
                )
              )
            ) : requests.length > 0 ? (
              <LedgerHead
                title={waiting.count > 0 ? "Waiting for a decision" : "Today"}
                figure={
                  <DayFigure>
                    {waiting.count > 0
                      ? `${String(waiting.count)} ${waiting.count === 1 ? "request" : "requests"}`
                      : away === 0
                        ? "Nobody away"
                        : `${String(away)} away`}
                  </DayFigure>
                }
                subline={
                  waiting.count > 0 &&
                  (waiting.oldestDays || away > 0 || yours > 0) ? (
                    <>
                      {waiting.oldestDays ? (
                        <span>{`Oldest ${daysLabel(waiting.oldestDays)}`}</span>
                      ) : null}
                      {yours > 0 && (
                        <span>{`Plus ${String(yours)} of your own`}</span>
                      )}
                      {away > 0 && (
                        <span>{`${String(away)} ${away === 1 ? "person" : "people"} away today`}</span>
                      )}
                    </>
                  ) : undefined
                }
              />
            ) : null}

            {requests.length === 0 ? (
              <EmptyState
                plain
                title={
                  onlyMine ? "You have no leave booked" : "No leave booked yet"
                }
              />
            ) : (
              <LeaveList
                requests={requests}
                mine={onlyMine}
                sort={{ column: sort, order, toggle: toggleSort }}
                refused={refused}
                onOpen={setOpenId}
                menuFor={(request) => [
                  {
                    label: "Undo the decision",
                    available: actionsFor(request) === "undo",
                    onSelect: () => void undoFromRow(request),
                  },
                  {
                    label: "Change",
                    available: canChange(request),
                    onSelect: () => changing.show(request),
                  },
                  {
                    label: "Withdraw",
                    available: canWithdraw(request),
                    onSelect: () => withdrawing.show(request),
                  },
                  {
                    label: "See their record",
                    available: !onlyMine && opens(request.employeeId),
                    href: `/people/${request.employeeId}`,
                  },
                ]}
              />
            )}
            {/* The API caps a page at 200 requests. Saying so beats a figure
                that quietly disagrees with the company. */}
            {total > requests.length && (
              <p className="text-body-sm text-muted">
                {`The first ${String(requests.length)} of ${String(total)} requests are shown and counted.`}
              </p>
            )}
          </LoadState>
        )}
      </PageBody>

      <RequestPanel
        open={openId !== null}
        onClose={() => setOpenId(null)}
        loading={detail.loading}
        detail={detail.detail}
        refused={detail.refused}
        actionsFor={actionsFor}
        canWithdraw={canWithdraw}
        canChange={canChange}
        onChange={changing.show}
        onApprove={approving.show}
        onSendBack={declining.show}
        onUndo={undo}
        onWithdraw={withdrawing.show}
        readerEmployeeId={employeeId}
        isHr={canDecide}
      />

      <ApproveDialog
        open={approving.open}
        what={
          approving.value
            ? `${approving.value.employeeName}'s ${leaveLabel(approving.value.leaveType)}`
            : ""
        }
        maxLength={NOTE_MAX}
        onClose={approving.hide}
        onConfirm={async (note) => {
          if (!approving.value) return;
          await approve(approving.value, note);
          /* Decided: the panel has nothing left to show about a request that is
             no longer waiting on this person. */
          setOpenId(null);
        }}
      />

      <DeclineDialog
        open={declining.open}
        reader="reject"
        example={DECLINE_EXAMPLE.leave}
        maxLength={NOTE_MAX}
        what={
          declining.value
            ? `${declining.value.employeeName}'s ${leaveLabel(declining.value.leaveType)}`
            : ""
        }
        onClose={declining.hide}
        onConfirm={async (note) => {
          if (!declining.value) return;
          await sendBack(declining.value, note);
          setOpenId(null);
        }}
      />

      <ConfirmDialog
        open={withdrawing.open}
        onClose={() => {
          withdrawing.hide();
          setNotTaken(null);
        }}
        onConfirm={() => void withdraw()}
        title="Withdraw this request?"
        confirmLabel="Withdraw it"
        cancelLabel="Keep it"
        tone="primary"
        loading={takingBack}
        {...(notTaken ? { notice: notTaken } : {})}
        body={
          withdrawing.value && (
            <div className="flex flex-col gap-2 text-body-sm text-body">
              <p className="text-ink">
                {`${leaveLabel(withdrawing.value.leaveType)}, ${formatDayRange(withdrawing.value.from, withdrawing.value.to)}, ${daysLabel(withdrawing.value.days)}.`}
              </p>
              <p>
                {/* `reopen` needs APPROVE_LEAVE_ALL, so the filer genuinely
                    cannot put it back themselves. */}
                {withdrawing.value.status === "approved"
                  ? "It is already approved, so the days go back on your balance and come off the roster. You cannot undo this yourself."
                  : "Nobody will decide it. You cannot undo this yourself."}
              </p>
            </div>
          )
        }
      />

      {booking.value && (
        <BookLeaveDialog
          key={booking.key}
          open={booking.open}
          onClose={booking.hide}
          onCreated={reload}
          requests={requests}
          forSelf={view === "mine"}
        />
      )}
      {changing.value && (
        <BookLeaveDialog
          key={`change-${String(changing.key)}`}
          open={changing.open}
          onClose={changing.hide}
          onCreated={() => {
            /* The one the panel was open on has been replaced. */
            setOpenId(null);
            reload();
          }}
          requests={requests}
          changing={changing.value}
        />
      )}
    </LedgerPage>
  );
}
