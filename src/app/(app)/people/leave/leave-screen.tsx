"use client";

import { leaveLabel } from "@/lib/leave-label";
import { sourceNote } from "@/lib/demo";
import { useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import {
  Ban,
  CalendarDays,
  Check,
  ChevronRight,
  Plus,
  Undo2,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Badge,
  Button,
  ButtonLink,
  Callout,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  ConfirmDialog,
  DescriptionList,
  Drawer,
  DrawerSection,
  EmptyState,
  IconButton,
  LoadState,
  ProgressMeter,
  StackedBar,
  SegmentedControl,
  Stat,
  StatGrid,
  TBody,
  TD,
  TDPrimary,
  TH,
  SortableTH,
  THead,
  TR,
  TableWrap,
  TextLink,
  useHasAnswered,
  useToast,
  type BadgeTone,
} from "@/components/ui";
import { ApproveDialog } from "@/components/portal/approve-dialog";
import { DeclineDialog } from "@/components/portal/decline-dialog";
import { LeaveHistory } from "@/components/leave/leave-history";
import { LeaveRequestFiles } from "@/components/leave/leave-request-files";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import { daysLabel, type LeaveRow, type LeaveRowStatus } from "@/lib/api/leave";
import { LeaveDecidedMoment, type LeaveDecision } from "./leave-decided";
import {
  leaveRowActions,
  waitingOnDecision,
  type LeaveRowActions,
} from "./leave-actions";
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
import { TODAY, shortDate } from "@/lib/today";
import { BookLeaveDialog } from "./book-leave";
import { HolidayCalendarCard } from "./holiday-calendar";

const STATUS: Record<LeaveRowStatus, { tone: BadgeTone; label: string }> = {
  pending: { tone: "warning", label: "Waiting" },
  /* Warning, not success. Half-approved is still outstanding, and colouring it
     green would tell the employee to book a flight on a decision nobody has
     made — which is the same wrong claim as the notification that used to say
     "approved" at this point. The label says who has it. */
  awaitingHr: { tone: "warning", label: "With HR" },
  approved: { tone: "success", label: "Approved" },
  declined: { tone: "danger", label: "Declined" },
  cancelled: { tone: "neutral", label: "Withdrawn" },
};

/** The API's limit on the note with a decision (`decideLeaveSchema`). */
const NOTE_MAX = 500;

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

/** How many balances the side card asks for. Connected, each one is a request. */
const BALANCES_SHOWN = 8;

/**
 * Whose leave the screen is about.
 *
 * `mine` is the only scope somebody without `APPROVE_LEAVE_ALL` gets. The API
 * does not restrict `GET /leave/requests` — anyone signed in can list the whole
 * company — so this is the interface declining to offer something it should not,
 * which is what `lib/permissions.ts` is for.
 */
type Scope = "everyone" | "mine";

/**
 * A stable empty array.
 *
 * Used when the signed-in account has no employee record and the scope is
 * "mine": there is exactly one `requests` binding on this screen and everything
 * reads it, rather than a filtered copy some panel forgets to use. That mistake
 * — rendering the unfiltered rows while computing a filtered `visible` — already
 * shipped once on the directory.
 */
const NO_REQUESTS: LeaveRow[] = [];

/**
 * Time off.
 *
 * Reads whichever source is live — `/api/v1/leave` when the API answers, this
 * browser's store when it does not — through `lib/store/leave-api.ts`. The badge
 * beside the title says which, because a demo that looks connected is worse than
 * one that says it is a demo.
 *
 * ## Approving here and approving in the inbox are one action
 *
 * Not two writes that have to agree. Connected, `/approvals` posts its decision
 * to an endpoint that routes into the same leave service this screen calls; in
 * demo mode the inbox's leave rows are derived from these requests. So a
 * decision made on either screen has already happened by the time you look at
 * the other one, and the balance has already moved with it.
 *
 * ## Why every row opens
 *
 * The list cannot answer the question that actually decides leave: **who else is
 * off those days.** That comes from `GET /leave/requests/:id`, one request at a
 * time, so it lives in the panel rather than in a column — along with the
 * balance the request draws down, which the API computes from the requests
 * themselves and never stores.
 */
export function LeaveScreen() {
  const search = useSearchParams();
  const toast = useToast();
  const canDecide = useCan("APPROVE_LEAVE_ALL");
  /* Only for whether the "manage the calendar" link is offered. Nothing on this
     screen writes a holiday — that lives in settings, where the consequences of
     deleting one can be stated at the size they deserve. */
  const canManageSettings = useCan("MANAGE_SETTINGS");
  const session = useSession();
  const timeZone = useOrgTimezone();

  /* `session.employeeId` is the person on the payroll. Never `user.id`, which is
     an account: both carry an `id`, a `firstName` and a `lastName`, so nothing
     in the type system catches the swap — it only shows up as one person's name
     beside another person's leave. */
  const employeeId = session.employeeId;

  const [scope, setScope] = useState<Scope>("everyone");
  /* Somebody who cannot decide leave for everyone is only shown their own. */
  const onlyMine = !canDecide || scope === "mine";
  /* Their own page, then: their balance, their requests, and none of the parts
     that are about deciding other people's leave (UAT 23 Nov, U64: SELF-11). */
  const personal = !canDecide;
  /* Whether anything of anybody else's leave reaches this reader's inbox: a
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

  /* Whether the requests have answered once. The Everyone / Mine switch and the
     sort change the request, and a screen that read that as "nothing yet" would
     collapse to skeletons and take the control somebody is pressing with it. */
  const answered = useHasAnswered(loading);

  /* An account with no employee record has no leave of its own, and must not be
     shown everybody else's as a consolation. */
  const noRecord = onlyMine && employeeId === null && !session.isLoading;
  const requests = noRecord ? NO_REQUESTS : fetched;

  const mutations = useLeaveMutations();

  /* Opened from the approvals inbox as `?request=<id>`, so "decide this" and
     "look at it properly" are one click apart. Read once, as the initial value:
     a click after that is the user's, and an effect syncing the two would fight
     them for control of the panel. */
  const [openId, setOpenId] = useState<string | null>(() =>
    search.get("request"),
  );
  const [booking, setBooking] = useState(false);
  const [declining, setDeclining] = useState<LeaveRow | null>(null);
  /** The request the panel is about to approve, asking for an optional note. */
  const [approving, setApproving] = useState<LeaveRow | null>(null);
  const [withdrawing, setWithdrawing] = useState<LeaveRow | null>(null);
  /** The approval just made, said back at the top of the list. */
  const [decided, setDecided] = useState<LeaveDecision | null>(null);

  const detail = useLeaveRequestDetail(openId);

  /* Connected, the data is real and so is the date. In demo mode the seed is a
     fixed snapshot and `TODAY` is its "now" — using the real clock there would
     age the whole dataset until it stopped making sense. */
  const today = connected ? todayIn(timeZone) : TODAY;

  /* From `today`, not `new Date()`: demo mode runs on `TODAY`, and the real clock
     would open the calendar on a year the seed has nothing in. */
  const calendarYear = Number(today.slice(0, 4));

  const monthAhead = useMemo(() => {
    const edge = new Date(`${today}T00:00:00.000Z`);
    edge.setUTCDate(edge.getUTCDate() + 31);
    const limit = edge.toISOString().slice(0, 10);
    return requests.filter(
      (r) => r.status === "approved" && r.from >= today && r.from <= limit,
    );
  }, [requests, today]);

  const daysBooked = requests
    .filter((r) => r.status === "approved")
    .reduce((sum, r) => sum + r.days, 0);

  /* Waiting on *them*, which for somebody who decides is both steps: a
     request with HR is as much theirs to do as a fresh one, and their own
     request is nobody's to decide, so it is not counted. Everybody else sees
     only their own requests and the figure is the one it always was.

     Below `monthAhead` rather than beside it: with this call first, the React
     Compiler reports `today` as possibly modified and gives up on that memo,
     which `npm run lint` fails on. */
  const waiting = waitingOnDecision(requests, canDecide, today, employeeId);

  /* The people this screen is actually showing, so the balances card is about
     them rather than about whoever happens to be first in the directory. */
  const shown = useMemo(() => {
    const seen = new Map<string, string>();
    for (const request of requests) {
      if (!seen.has(request.employeeId)) {
        seen.set(request.employeeId, request.employeeName);
      }
      if (seen.size >= BALANCES_SHOWN) break;
    }
    return [...seen].map(([id, name]) => ({ id, name }));
  }, [requests]);

  const balances = useLeaveBalancesFor(
    personal && employeeId ? [employeeId] : shown.map((person) => person.id),
    "Annual",
  );
  /* The reader's own Annual balance, which is what their page leads with. */
  const own = personal && employeeId ? balances.of(employeeId) : undefined;

  /* Annual leave taken against annual leave granted, for the people on screen.
     A low figure late in the year is a liability, not a saving: untaken leave
     still has to be paid out. */
  const utilisation = useMemo(() => {
    let entitled = 0;
    let taken = 0;
    for (const person of shown) {
      const balance = balances.of(person.id);
      if (!balance) continue;
      entitled += balance.entitled;
      taken += balance.taken;
    }
    return entitled === 0 ? null : Math.round((taken / entitled) * 100);
  }, [shown, balances]);

  const reportFailure = (failure: unknown) =>
    toast.push({
      title: "That did not work",
      tone: "danger",
      detail:
        failure instanceof ApiError
          ? failure.message
          : "Something went wrong. Try again.",
    });

  /** Every write reports its own failure. The API's message is the useful part. */
  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      reload();
      toast.push({ title: success, tone: "success" });
    } catch (failure) {
      reportFailure(failure);
    }
  };

  /**
   * Approving says what happened, at the top of the list, rather than in a
   * toast that is gone in six seconds. What happened is read from the API's
   * answer: a first approval in a two-step workflow leaves the request waiting
   * on HR, and that is not "approved".
   */
  const approve = async (
    request: LeaveRow,
    note?: string,
    /* The dialog shows a refusal itself, in the field the person is looking at,
       and stays open with what they typed. Reporting it here as well would also
       close it, as though it had worked. */
    options?: { throwOnFailure?: boolean },
  ) => {
    try {
      /* The note only when there is one: a quick approve from a row sends the
         same two arguments it always did. */
      const result = note
        ? await mutations.decide(request.id, "approved", note)
        : await mutations.decide(request.id, "approved");
      reload();
      setDecided((current) => ({
        request,
        stage: result?.status === "awaitingHr" ? "first" : "final",
        n: (current?.n ?? 0) + 1,
      }));
    } catch (failure) {
      if (options?.throwOnFailure) throw refusalOf(failure);
      reportFailure(failure);
    }
  };

  const sendBack = async (request: LeaveRow, note: string) => {
    setDecided((current) =>
      current?.request.id === request.id ? null : current,
    );
    try {
      await mutations.decide(request.id, "declined", note);
    } catch (failure) {
      /* Thrown, not toasted: the reason is the whole of this dialog, and a
         refusal about it (the server's own "Say why") belongs in the field the
         person is typing in, with what they typed still there. */
      throw refusalOf(failure);
    }
    reload();
    toast.push({
      title: `${request.employeeName}'s request was declined`,
      tone: "success",
    });
  };

  const undo = (request: LeaveRow) => {
    setDecided((current) =>
      current?.request.id === request.id ? null : current,
    );
    return run(
      () => mutations.reopen(request.id),
      `${request.employeeName}'s request is waiting again`,
    );
  };

  const withdraw = (request: LeaveRow) =>
    run(
      () => mutations.cancel(request.id),
      `Your ${leaveLabel(request.leaveType, "lower")} was withdrawn`,
    );

  /**
   * Whether the person reading this can take their own request back.
   *
   * `POST /leave/requests/:id/cancel`, `leaveApi.cancel` and
   * `useLeaveMutations().cancel` have all existed for a while and **nothing
   * called any of them** — so a request filed by mistake, or for dates that
   * moved, could be raised and never taken back. The drawer's only control on
   * somebody's own waiting request was "Close panel".
   *
   * Their own only, although the API also lets `APPROVE_LEAVE_ALL` and
   * `EDIT_RECORDS` cancel on somebody's behalf. Withdrawing and sending back
   * are two different acts with two different records — cancelled is "they
   * changed their mind", declined is "it was refused" — and offering an
   * approver both buttons on one request is how the two come to mean the same
   * thing. An approver has Send back, which is the door for them.
   *
   * Declined and cancelled rows are left out. The API accepts a cancel on a
   * declined request and it would change nothing anybody can act on: the leave
   * is already not happening, so the button would only rewrite a label.
   */
  const canWithdraw = (request: LeaveRow) =>
    request.employeeId === employeeId &&
    (request.status === "pending" ||
      request.status === "awaitingHr" ||
      request.status === "approved");

  /** What the row offers this reader. See `leave-actions.ts` for the rule. */
  const actionsFor = (request: LeaveRow): LeaveRowActions =>
    leaveRowActions({
      status: request.status,
      canDecide,
      isOwn: employeeId !== null && request.employeeId === employeeId,
    });

  return (
    <>
      <PageHeader
        title="Leave"
        meta={
          sourceNote(connected) && (
            <Badge tone="warning" size="sm" dot>
              {sourceNote(connected)}
            </Badge>
          )
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {decidesLeave && (
              <ButtonLink href="/approvals" variant="secondary" size="sm">
                Approvals inbox
              </ButtonLink>
            )}
            <Button variant="accent" size="sm" onClick={() => setBooking(true)}>
              <Plus aria-hidden="true" className="size-4" />
              Book leave
            </Button>
          </div>
        }
      />

      <PageBody className="flex flex-col gap-6">
        {noRecord && (
          <Callout tone="info" title="This account has no employee record">
            Leave belongs to a person on the payroll, and this sign-in is not
            linked to one yet. Ask HR to connect them.
          </Callout>
        )}

        {decided && (
          <LeaveDecidedMoment
            key={decided.n}
            decision={decided}
            onUndo={() => void undo(decided.request)}
            onDismiss={() => setDecided(null)}
          />
        )}

        {/* Everything from the counts down is a statement about the company's
            leave, so none of it is said until the requests have answered. It
            used to open on zero counts and "Nobody has booked leave yet" while
            they were still on their way, and after a failure it showed the
            failure callout *and then* "No leave booked yet" with a Book leave
            button under it. */}
        <LoadState
          loading={loading}
          error={error}
          subject="the leave requests"
          onRetry={reload}
          hasData={answered}
          className="flex flex-col gap-6"
        >
          {personal ? (
            /* One set of numbers, the balance's own (U64): the counts this used
               to show were worked out from the request list, counted future
               leave as taken and left out the days carried in. */
            <StatGrid>
              <Stat
                label="Days left"
                value={own ? String(own.remaining) : "—"}
                hint={own ? `of ${own.entitled} annual leave` : undefined}
              />
              <Stat
                label="Booked"
                value={own ? String(own.taken) : "—"}
                hint="approved this year"
              />
              <Stat
                label="Waiting"
                value={own ? String(own.pending) : "—"}
                hint="days waiting on a decision"
              />
            </StatGrid>
          ) : (
            <StatGrid>
              <Stat
                label="Waiting on a decision"
                value={String(waiting.count)}
                hint={
                  waiting.oldestDays !== null
                    ? `oldest ${daysLabel(waiting.oldestDays)}`
                    : undefined
                }
              />
              <Stat
                label="Away in the next month"
                value={String(monthAhead.length)}
                hint="approved, starting within 31 days"
              />
              {/* Not "Days approved" — read on a plain employee's own screen, that
                sounds like an action they took ("did I approve my own leave?"),
                when it is a fact about their leave: days of theirs an approver
                has signed off this year. "Taken" matches "Annual leave used" /
                "Annual days left" beside it, and cannot be misread either way. */}
              <Stat label="Days taken this year" value={String(daysBooked)} />
              <Stat
                label="Annual leave used"
                value={utilisation === null ? "—" : `${utilisation}%`}
                trend={
                  utilisation !== null && utilisation < 50
                    ? { direction: "down", label: "Accruing liability" }
                    : undefined
                }
                hint="of entitlement, people shown below"
              />
            </StatGrid>
          )}

          <Card className="min-w-0">
            <CardHeader
              title="Requests"
              description={
                sort === null
                  ? "Waiting first, then by start date."
                  : "In the order you asked for, across every request, not just this page."
              }
              action={
                <div className="flex items-center gap-3">
                  {/* Offered only to somebody who can see everybody's. For
                      anyone else there is nothing to switch between. */}
                  {canDecide && (
                    <SegmentedControl
                      label="Whose leave to show"
                      value={scope}
                      onChange={setScope}
                      options={[
                        { value: "everyone", label: "Everyone" },
                        { value: "mine", label: "Mine" },
                      ]}
                    />
                  )}
                </div>
              }
            />
            {requests.length === 0 ? (
              <EmptyState
                icon={<CalendarDays aria-hidden="true" />}
                title={
                  onlyMine ? "You have no leave booked" : "No leave booked yet"
                }
                description="Book leave and it appears here, and in the approvals inbox, straight away."
                action={
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => setBooking(true)}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    Book leave
                  </Button>
                }
              />
            ) : (
              <>
                {/* Eight columns of a request — employee, type, dates, days,
                  approver, status, decision, open — is a lot to keep readable
                  under 375px, so below `sm` this becomes one card per request
                  instead of a table nobody can read a row of without scrolling
                  it sideways. Same data, same actions, same `requests` map —
                  never two competing reads of "what a request is". */}
                <div className="hidden sm:block">
                  <TableWrap className="rounded-none border-0">
                    <THead>
                      {!personal && <TH>Employee</TH>}
                      <TH>Type</TH>
                      {/* `startDate` — the API's allow-list name, not the column's
                        label. A name it does not recognise falls back to the queue,
                        which is a header that appears to do nothing. */}
                      <SortableTH
                        column="startDate"
                        active={sort ?? ""}
                        order={order}
                        onSort={(column) => toggleSort(column, true)}
                        startDescending
                      >
                        Dates
                      </SortableTH>
                      <SortableTH
                        column="days"
                        active={sort ?? ""}
                        order={order}
                        onSort={(column) => toggleSort(column, true)}
                        align="right"
                        startDescending
                      >
                        Days
                      </SortableTH>
                      <TH>Approver</TH>
                      <SortableTH
                        column="status"
                        active={sort ?? ""}
                        order={order}
                        onSort={(column) => toggleSort(column)}
                      >
                        Status
                      </SortableTH>
                      {!personal && <TH align="right">Decision</TH>}
                      <TH align="right">
                        <span className="sr-only">Open</span>
                      </TH>
                    </THead>
                    <TBody>
                      {requests.map((r) => (
                        <TR key={r.id}>
                          {personal ? (
                            <TDPrimary
                              title={r.leaveType}
                              subtitle={rowNote(r)}
                            />
                          ) : (
                            <>
                              <TDPrimary
                                title={
                                  <TextLink href={`/people/${r.employeeId}`}>
                                    {r.employeeName}
                                  </TextLink>
                                }
                                subtitle={rowNote(r)}
                              />
                              <TD>{r.leaveType}</TD>
                            </>
                          )}
                          <TD className="tabular whitespace-nowrap">
                            {formatDayRange(r.from, r.to)}
                          </TD>
                          <TD
                            align="right"
                            className="tabular font-medium text-ink"
                          >
                            {r.days}
                          </TD>
                          <TD>
                            {r.decidedByName ? (
                              <>
                                {r.decidedByName}
                                {r.decidedByJobTitle && (
                                  <span className="mt-0.5 block text-meta text-faint">
                                    {r.decidedByJobTitle}
                                  </span>
                                )}
                              </>
                            ) : (
                              (r.approverName ?? "—")
                            )}
                          </TD>
                          <TD>
                            <Badge tone={STATUS[r.status].tone} size="sm" dot>
                              {STATUS[r.status].label}
                            </Badge>
                            {r.decidedAt && r.status !== "pending" && (
                              <span className="mt-0.5 block text-meta text-faint">
                                {shortDate(r.decidedAt)}
                              </span>
                            )}
                          </TD>
                          {!personal && (
                            <TD align="right">
                              <RowActions
                                request={r}
                                actions={actionsFor(r)}
                                onApprove={approve}
                                onSendBack={setDeclining}
                                onUndo={undo}
                                className="justify-end"
                                empty={
                                  <span className="text-meta text-faint">
                                    —
                                  </span>
                                }
                              />
                            </TD>
                          )}
                          <TD align="right">
                            <IconButton
                              label={`Open ${r.employeeName}'s ${r.leaveType} request`}
                              size="sm"
                              variant="ghost"
                              onClick={() => setOpenId(r.id)}
                            >
                              <ChevronRight
                                aria-hidden="true"
                                className="size-4"
                              />
                            </IconButton>
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </TableWrap>
                </div>

                <ul className="divide-y divide-line sm:hidden">
                  {requests.map((r) => (
                    <li key={r.id} className="flex flex-col gap-2 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          {personal ? (
                            <span className="font-medium text-ink">
                              {r.leaveType}
                            </span>
                          ) : (
                            <TextLink href={`/people/${r.employeeId}`}>
                              {r.employeeName}
                            </TextLink>
                          )}
                          {rowNote(r) && (
                            <p className="mt-0.5 text-body-sm text-muted">
                              {rowNote(r)}
                            </p>
                          )}
                        </div>
                        <IconButton
                          label={`Open ${r.employeeName}'s ${r.leaveType} request`}
                          size="sm"
                          variant="ghost"
                          onClick={() => setOpenId(r.id)}
                        >
                          <ChevronRight aria-hidden="true" className="size-4" />
                        </IconButton>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-muted">
                        {!personal && <span>{r.leaveType}</span>}
                        <span className="tabular whitespace-nowrap">
                          {formatDayRange(r.from, r.to)}
                        </span>
                        <span className="tabular">{daysLabel(r.days)}</span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <Badge tone={STATUS[r.status].tone} size="sm" dot>
                            {STATUS[r.status].label}
                          </Badge>
                          {r.decidedAt && r.status !== "pending" && (
                            <span className="ml-2 text-meta text-faint">
                              {shortDate(r.decidedAt)}
                            </span>
                          )}
                        </div>
                        <RowActions
                          request={r}
                          actions={actionsFor(r)}
                          onApprove={approve}
                          onSendBack={setDeclining}
                          onUndo={undo}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {/* The API caps a page at 200 requests. Saying so beats a total
                that quietly disagrees with the rows above it. Skipped for a
                signed-in account with no employee record: the callout above
                already explains why the table is empty, and `total` there
                describes everybody's requests, not this account's. */}
            {!noRecord && total > requests.length && (
              <CardFooter>
                <p className="text-body-sm text-muted">
                  The first {requests.length} of {total} requests are shown, and
                  the figures above cover those.
                </p>
              </CardFooter>
            )}
          </Card>

          {!personal && (
            <Card>
              <CardHeader
                title="Annual leave left"
                description="Pending days are already held back."
                /* The number on this card is a company setting — `entitledDays` on
               the leave type — and until now nothing on the screen said so.
               Somebody looking at "20 left" and wondering where 20 came from
               had to already know `/settings/leave` exists.

               A figure that is configured should say where it is configured,
               from the screen where somebody reads it. Behind `MANAGE_SETTINGS`
               because the API is: an employee reading their own balance is not
               being kept from anything they could act on. */
                action={
                  canManageSettings ? (
                    <ButtonLink
                      href="/settings/leave"
                      variant="ghost"
                      size="sm"
                    >
                      Change leave days
                    </ButtonLink>
                  ) : undefined
                }
              />
              <CardBody>
                {/* Said, not skipped. When the balances read fails — the batch
                  route is one some API revisions do not have, and then every
                  row below used to vanish with no explanation — this is the
                  whole card, with a way to try again. `module` because a 404
                  here means the service has not been released with it, which is
                  a different sentence from "it was deleted". */}
                <LoadState
                  loading={balances.loading}
                  error={balances.error}
                  subject="the leave balance panel"
                  missingMeans="module"
                  onRetry={balances.reload}
                  skeleton="list"
                >
                  <div className="grid gap-x-8 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {shown.length === 0 && (
                      <p className="text-body-sm text-muted">
                        {onlyMine
                          ? "You have not booked any annual leave yet."
                          : "Nobody has booked leave yet."}
                      </p>
                    )}
                    {shown.map((person) => {
                      const balance = balances.of(person.id);
                      if (!balance) return null;
                      return (
                        <div key={person.id}>
                          <div className="mb-1 flex items-baseline justify-between gap-2">
                            <span className="truncate text-body-sm text-body">
                              {person.name}
                            </span>
                            <span
                              className={cn(
                                "tabular shrink-0 text-meta",
                                balance.remaining <= 3
                                  ? "text-warning-text"
                                  : "text-muted",
                              )}
                            >
                              {balance.remaining} left
                              {balance.pending > 0 &&
                                ` · ${balance.pending} pending`}
                            </span>
                          </div>
                          {/* Taken **and** pending, on one track.
                      ------------------------------------
                      A `ProgressMeter` filled by `taken` alone said 12 of 20
                      while three more days were already held back — the bar and
                      the "· 3 pending" beside it were describing different
                      facts, which is the same two-numbers-for-one-thing defect
                      the drawer meter on this screen already records fixing.

                      `entitled - taken - pending` is `remaining` by definition
                      (see `LeaveBalanceRow`), so the three segments and the
                      empty tail account for the entitlement exactly, with no
                      residue to explain. `StackedBar` draws anything past the
                      end past the end rather than clamping, which matters here:
                      `remaining` genuinely goes negative when somebody is
                      approved beyond their entitlement, and this screen already
                      has the sentence for it. */}
                          <StackedBar
                            total={balance.entitled}
                            format={(n) => `${String(n)}`}
                            segments={[
                              {
                                label: "Taken",
                                value: balance.taken,
                                color: "var(--color-accent)",
                              },
                              ...(balance.pending > 0
                                ? [
                                    {
                                      label: "Pending",
                                      value: balance.pending,
                                      color: "var(--color-warning)",
                                    },
                                  ]
                                : []),
                            ]}
                            caption={`${person.name}: ${String(balance.taken)} days taken, ${String(balance.pending)} pending, of ${String(balance.entitled)} entitled.`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </LoadState>
              </CardBody>
            </Card>
          )}
        </LoadState>

        {/* Full width rather than in the 340px column it used to hold a
            four-line list in: twelve months do not fit in a rail, and the reason
            it was a list was that no endpoint served the dates.

            Closed by default — `PARITY.md` Rule 5. This screen answers "whose
            leave do I decide"; a year of public holidays answers something else,
            so it renders as a summary with its counts and opens on request. The
            ungazetted-dates warning renders outside the reveal, because payroll
            is already costing those days. */}
        <HolidayCalendarCard
          defaultYear={calendarYear}
          canManage={canManageSettings}
        />
      </PageBody>

      <RequestPanel
        open={openId !== null}
        onClose={() => setOpenId(null)}
        loading={detail.loading}
        detail={detail.detail}
        refused={detail.refused}
        actionsFor={actionsFor}
        canWithdraw={canWithdraw}
        onApprove={setApproving}
        onSendBack={setDeclining}
        onUndo={undo}
        onWithdraw={setWithdrawing}
        readerEmployeeId={employeeId}
        isHr={canDecide}
      />

      <ApproveDialog
        open={approving !== null}
        what={
          approving
            ? `${approving.employeeName}'s ${leaveLabel(approving.leaveType)}`
            : ""
        }
        maxLength={NOTE_MAX}
        onClose={() => setApproving(null)}
        onConfirm={async (note) => {
          if (!approving) return;
          await approve(approving, note, { throwOnFailure: true });
          /* Decided: the panel has nothing left to show about a request that is
             no longer waiting on this person. */
          setOpenId(null);
        }}
      />

      <DeclineDialog
        open={declining !== null}
        reader="reject"
        maxLength={NOTE_MAX}
        what={
          declining
            ? `${declining.employeeName}'s ${leaveLabel(declining.leaveType)}`
            : ""
        }
        onClose={() => setDeclining(null)}
        onConfirm={async (note) => {
          if (!declining) return;
          await sendBack(declining, note);
          /* Decided: a panel still open on it would go on offering the same
             two buttons until the next refresh, for a request no longer waiting. */
          if (openId === declining.id) setOpenId(null);
        }}
      />

      <ConfirmDialog
        open={withdrawing !== null}
        onClose={() => setWithdrawing(null)}
        onConfirm={() => {
          if (withdrawing) void withdraw(withdrawing);
          setWithdrawing(null);
          setOpenId(null);
        }}
        title="Withdraw this request?"
        confirmLabel="Withdraw it"
        cancelLabel="Keep it"
        body={
          <div className="flex flex-col gap-2 text-body-sm text-body">
            <p>
              {withdrawing
                ? `${leaveLabel(withdrawing.leaveType)}, ${formatDayRange(withdrawing.from, withdrawing.to)} · ${daysLabel(withdrawing.days)}.`
                : ""}
            </p>
            <p>
              {/* Two different consequences, and the approved one is the reason
                  this asks at all: those days are already off the balance and
                  already on the roster, so taking them back moves both. */}
              {withdrawing?.status === "approved"
                ? "The leave is already approved, so the days go back on your balance and come off the roster."
                : "It comes out of your approver's inbox, so nobody will decide it."}
            </p>
            <p className="text-muted">
              {/* `reopen` needs APPROVE_LEAVE_ALL, so the filer genuinely cannot
                  put it back themselves. Saying so is the whole value of the
                  step — without it this reads as a control you can try. */}
              You cannot undo this yourself. Book the leave again if you change
              your mind.
            </p>
          </div>
        }
      />

      <BookLeaveDialog
        open={booking}
        onClose={() => setBooking(false)}
        onCreated={reload}
        requests={requests}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The decision cell of a row, in the table and in the narrow list.
 *
 * One component for both so the two cannot disagree about what a row offers —
 * each used to restate the same `pending ? … : Undo` test, and both missed
 * `awaitingHr`. What each reader gets is `leaveRowActions`.
 */
function RowActions({
  request,
  actions,
  onApprove,
  onSendBack,
  onUndo,
  className,
  empty,
}: {
  request: LeaveRow;
  actions: LeaveRowActions;
  onApprove: (request: LeaveRow) => Promise<void>;
  onSendBack: (request: LeaveRow) => void;
  onUndo: (request: LeaveRow) => Promise<unknown>;
  className?: string;
  /** What to show when there is nothing to offer. The table keeps a dash. */
  empty?: ReactNode;
}) {
  if (actions === "decide") {
    return (
      <div className={cn("flex gap-1.5", className)}>
        <Button
          variant="approve"
          size="sm"
          onClick={() => void onApprove(request)}
          aria-label={`Approve ${request.employeeName}'s leave`}
        >
          <Check aria-hidden="true" className="size-3.5" />
          Approve
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onSendBack(request)}
          aria-label={`Decline ${request.employeeName}'s request`}
        >
          <X aria-hidden="true" className="size-3.5" />
        </Button>
      </div>
    );
  }
  if (actions === "undo") {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void onUndo(request)}
        aria-label={`Undo the decision on ${request.employeeName}'s request`}
      >
        <Undo2 aria-hidden="true" className="size-3.5" />
        Undo
      </Button>
    );
  }
  if (actions === "somebodyElse") {
    return (
      <span className="text-meta whitespace-nowrap text-faint">
        Somebody else decides
      </span>
    );
  }
  return <>{empty}</>;
}

/**
 * One request, with the two things a decision actually turns on.
 *
 * The balance, and who else is off. Connected they come from the API, which can
 * see the whole company; in demo mode they are derived from this browser's
 * requests, which can only see what it holds. Neither is presented as the other.
 */
function RequestPanel({
  open,
  onClose,
  loading,
  detail,
  refused,
  actionsFor,
  canWithdraw,
  onApprove,
  onSendBack,
  onUndo,
  onWithdraw,
  readerEmployeeId,
  isHr,
}: {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  detail: ReturnType<typeof useLeaveRequestDetail>["detail"];
  /** The API's sentence when it refused this request to this reader (L30). */
  refused?: string | null | undefined;
  /** Who is reading, so the files know whether this is their own leave. */
  readerEmployeeId: string | null;
  /** Holds `APPROVE_LEAVE_ALL`. */
  isHr: boolean;
  actionsFor: (request: LeaveRow) => LeaveRowActions;
  canWithdraw: (request: LeaveRow) => boolean;
  onApprove: (request: LeaveRow) => void;
  onSendBack: (request: LeaveRow) => void;
  onUndo: (request: LeaveRow) => void;
  onWithdraw: (request: LeaveRow) => void;
}) {
  const request = detail?.request;

  /* Both can be true at once, and that is not a conflict: an approver looking
     at their own waiting request may approve it or take it back, and those are
     different acts with different records. The footer renders whichever apply
     and is absent when neither does, rather than rendering an empty bar. */
  /* A manager who decides this request is the one reader the screen cannot
     know about from their permissions alone: they hold `APPROVE_LEAVE` and the
     person reports to them, which is a relationship and not a permission. The
     API says so by sending the reduced read, so that is what this goes by.
     They decide the first step and not the second: a request already with HR is
     HR's to finish, and the API refuses another approver the same way. So the
     controls are offered while it is waiting, and a request that is with HR
     says whose it is instead of offering a button that can only refuse. */
  const reduced = detail?.reduced === true;
  const actions: LeaveRowActions = !request
    ? "none"
    : reduced
      ? request.status === "pending"
        ? "decide"
        : "none"
      : actionsFor(request);
  const withHr = reduced && request?.status === "awaitingHr";
  const withdrawable = request !== undefined && canWithdraw(request);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={
        request
          ? `${leaveLabel(request.leaveType)} · ${request.employeeName}`
          : "Request"
      }
      description={
        request
          ? `${formatDayRange(request.from, request.to)} · ${daysLabel(request.days)}`
          : undefined
      }
      /* Six short facts and two buttons. Anything wider is a decision panel
         pretending to be a page. */
      size="sm"
      /* No wrapper of its own: the footer already lays its children out in a
         wrapping row, right-aligned, at the system gap. The old
         `flex flex-wrap justify-end gap-2` div restated all three and quietly
         overrode the gap. */
      footer={
        request && (actions !== "none" || withdrawable || withHr) ? (
          <>
            {withHr && (
              <span className="mr-auto text-meta text-muted">
                With HR now. They make the final decision.
              </span>
            )}
            {/* The reader's own open request: no button, because the API
                refuses one, and a line that says so instead of a gap. First
                in the source so `mr-auto` keeps it at the left and the
                requester's own door at the right. */}
            {actions === "somebodyElse" && (
              <span className="mr-auto text-meta text-muted">
                Somebody else decides
              </span>
            )}
            {/* The requester's own door, first among the buttons and so first
                in the wrapping row — it is the only control on this panel for
                the person who filed the leave, and on their own screen it
                should not sit behind two they cannot use. */}
            {withdrawable && (
              <Button variant="ghost" onClick={() => onWithdraw(request)}>
                <Ban aria-hidden="true" className="size-3.5" />
                Withdraw request
              </Button>
            )}
            {/* `awaitingHr` is decided exactly like `pending` — see
                `leave-actions.ts`. Undo is only for what is already decided. */}
            {actions === "decide" && (
              <>
                {/*
                 * `ghost`, not `secondary`.
                 *
                 * Measured on this panel: "Send back" as `secondary` is ink at
                 * 17.1:1 inside a 4.3:1 border, while "Approve" as `approve` is
                 * success-text at 5.4:1 on a soft tint. The rejecting option was
                 * more prominent than the approving one, and the two read as equal
                 * weight — on a decision with no confirmation step behind it.
                 *
                 * Green stays on Approve, which is the product owner's decision.
                 * This demotes the partner instead, which restores the hierarchy
                 * without touching the palette or the contrast budget.
                 */}
                <Button variant="ghost" onClick={() => onSendBack(request)}>
                  <X aria-hidden="true" className="size-3.5" />
                  Decline
                </Button>
                <Button variant="approve" onClick={() => onApprove(request)}>
                  <Check aria-hidden="true" className="size-3.5" />
                  Approve
                </Button>
              </>
            )}
            {actions === "undo" && (
              <Button
                variant="ghost"
                onClick={() => {
                  onUndo(request);
                  onClose();
                }}
              >
                <Undo2 aria-hidden="true" className="size-3.5" />
                Undo the decision
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {loading && <p className="text-body-sm text-muted">Loading…</p>}

      {!loading && !request && (
        <p className="text-body-sm text-muted">
          {refused ??
            "That request is no longer here. It may have been withdrawn."}
        </p>
      )}

      {request && (
        <div className="flex flex-col gap-5">
          <DescriptionList
            layout="rows"
            items={[
              { term: "Status", value: STATUS[request.status].label },
              { term: "Job title", value: request.employeeJobTitle ?? "—" },
              {
                term: "Raised",
                value: request.requestedAt
                  ? shortDate(request.requestedAt)
                  : "—",
              },
              {
                term: request.decidedByName ? "Decided by" : "Approver",
                value: request.decidedByName
                  ? `${request.decidedByName}${request.decidedByJobTitle ? `, ${request.decidedByJobTitle}` : ""}`
                  : (request.approverName ?? "Not routed"),
              },
              /* Only when the API says so. A request with HR has had one yes
                 already, and HR deciding it should be able to see whose. */
              ...(request.firstApprovedByName
                ? [
                    {
                      term: "Approved first by",
                      value: `${request.firstApprovedByName}${request.firstApprovedByJobTitle ? `, ${request.firstApprovedByJobTitle}` : ""}${request.firstApprovedAt ? ` · ${shortDate(request.firstApprovedAt)}` : ""}`,
                    },
                  ]
                : []),
              /* What the first approver said, for whoever finishes it. HR's own
                 note never replaces it, so it is still here when HR decides. */
              ...(request.status === "awaitingHr" && request.firstApprovalNote
                ? [
                    {
                      term: "First approver's note",
                      value: request.firstApprovalNote,
                    },
                  ]
                : []),
              { term: "Reason given", value: request.reason ?? "None given" },
              /* What was said when it was decided. With a history the same
                 words are a line in it, so only a request that was sent back
                 repeats its reason here: that is the one thing the person who
                 filed it opens this to read. Without a history (demo mode, an
                 API that predates it) the row is the only place it is. */
              ...(detail && detail.history.length > 0
                ? request.status === "declined" && request.decisionNote
                  ? [
                      {
                        term: "Why it was declined",
                        value: request.decisionNote,
                      },
                    ]
                  : []
                : [
                    {
                      term: "Decision note",
                      value: request.decisionNote ?? "—",
                    },
                  ]),
            ]}
          />

          {/* Files, when the API says this reader may see them. */}
          <LeaveRequestFiles
            requestId={request.id}
            employeeId={request.employeeId}
            attachmentCount={request.attachmentCount}
            reader={{
              isOwner:
                readerEmployeeId !== null &&
                request.employeeId === readerEmployeeId,
              isHr,
              reduced: detail?.reduced === true,
            }}
          />

          {detail && <LeaveHistory history={detail.history} />}

          {detail?.balance && (
            <DrawerSection title={`${detail.balance.leaveType} balance`}>
              {/*
               * The bar and the sentence used to disagree. The meter was filled
               * by days *taken* and given no label, so it emitted a bare "35%"
               * on a line of its own directly above a sentence reading "8 of 20
               * days left" — two numbers for one fact, neither explaining the
               * other, and the percentage counting the opposite way from the
               * words. It now fills by what is left, and the sentence is its
               * label.
               */}
              <ProgressMeter
                label={`${detail.balance.remaining} of ${detail.balance.entitled} days left`}
                value={detail.balance.remaining}
                max={detail.balance.entitled}
                size="sm"
                showValue={false}
                tone={detail.balance.remaining <= 3 ? "warning" : "accent"}
              />
              {detail.balance.pending > 0 && (
                <p className="mt-2 text-meta text-muted">
                  {daysLabel(detail.balance.pending)} still waiting on a
                  decision.
                </p>
              )}
              {detail.balance.remaining < 0 && (
                <p className="mt-2 text-body-sm text-warning-text">
                  Approving this takes them past their entitlement. The days
                  over are unpaid unless you say otherwise.
                </p>
              )}
            </DrawerSection>
          )}

          <DrawerSection
            title={
              detail?.clashesAmong === "team"
                ? "Who else in your team is off those days"
                : "Who else is off those days"
            }
          >
            {detail && detail.clashes === null ? (
              /* Withheld, not empty. A manager who decides the request gets the
                 reduced read, and "Nobody else" here would be a statement about
                 cover that the API did not make. */
              <p className="text-body-sm text-muted">
                Who else is off is not shown to you.
              </p>
            ) : detail && detail.clashes?.length === 0 ? (
              <p className="text-body-sm text-body">
                {detail.clashesAmong === "team"
                  ? "Nobody else in your team."
                  : "Nobody else. Cover is not a problem here."}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {detail?.clashes?.map((clash) => (
                  <li
                    key={clash.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-canvas px-3 py-2.5 text-body-sm"
                  >
                    {/* A manager cannot open a teammate's full record, so
                        their names are not links to one (U22). */}
                    {detail?.clashesAmong === "team" ? (
                      <span className="min-w-0 flex-1 truncate">
                        {clash.employeeName}
                      </span>
                    ) : (
                      <TextLink
                        href={`/people/${clash.employeeId}`}
                        className="min-w-0 flex-1 truncate font-normal"
                      >
                        {clash.employeeName}
                      </TextLink>
                    )}
                    <span className="tabular text-meta text-muted">
                      {formatDayRange(clash.from, clash.to)}
                    </span>
                    <Badge tone={STATUS[clash.status].tone} size="sm">
                      {STATUS[clash.status].label}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </DrawerSection>
        </div>
      )}
    </Drawer>
  );
}

/**
 * The line under a request. Once it is decided, what the decider wrote (UAT 23
 * Nov, U64: the refusal reason was only visible after opening the request);
 * until then, the reason the person gave.
 */
function rowNote(request: LeaveRow): string | undefined {
  if (request.status !== "pending" && request.decisionNote) {
    return request.decisionNote;
  }
  return request.reason ?? undefined;
}
