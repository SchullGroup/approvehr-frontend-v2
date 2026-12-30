"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpen, Inbox, Settings } from "lucide-react";
import {
  Badge,
  BarChart,
  Button,
  Drawer,
  EmptyState,
  Field,
  FilterBar,
  Input,
  Modal,
  Pagination,
  RowActions,
  SegmentedControl,
  Select,
  Skeleton,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  Textarea,
} from "@/components/ui";
import {
  LEDGER_TABLE,
  LedgerSection,
  StatusLine,
} from "@/components/ui/ledger";
import { LoadFailure } from "@/components/portal/load-failure";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import { responseTargetLine } from "@/lib/api/helpdesk";
import { useCan } from "@/lib/permissions";
import {
  useHelpdeskPulse,
  useRaiseTicket,
  useTickets,
  type TicketScope,
  type TicketView,
} from "@/lib/store/helpdesk";
import { PRIORITY, TicketClock, TicketStatusLine } from "./ticket-labels";
import { TicketThread } from "./ticket-thread";
import { KbSearch } from "@/app/(app)/help/kb/kb-search";
import { CategoriesAndSlaPanel } from "@/app/(app)/settings/helpdesk/helpdesk-screen";

/**
 * `/help` — one route, two readers.
 *
 * ## Why one route
 *
 * The system we are replacing has a page per audience, so a business with thirty
 * staff has to learn a filing system before it can ask a question. This is one
 * URL: a staff member sees the requests they raised and a button that gets them
 * help; somebody who handles tickets sees the queue. The link a colleague sends
 * works for whoever opens it.
 *
 * `EDIT_RECORDS` is the line, because it is the line the API draws — there is no
 * separate help desk permission in the enum, and a screen that invented one
 * would be gating on something the roles editor cannot grant.
 *
 * ## The queue row carries what triage needs, and nothing else
 *
 * Who, what, how urgent, how long they have waited, whether the promise is about
 * to break, and who has it. Everything else is one click into the thread.
 *
 * ## Working minutes, never clock hours
 *
 * Every duration here arrived already counted against the company's own working
 * day — 08:00 to 17:00 by default, weekends and public holidays excluded. So a
 * request sent at 5pm on Friday has used none of a four-working-hour target by
 * Monday morning. `formatWorkingMinutes` is the only formatter and it always says
 * "working"; converting one of these figures into a clock time would invent a
 * promise nothing behind the screen made.
 */
export function HelpScreen() {
  const handlesTickets = useCan("EDIT_RECORDS");
  return handlesTickets ? <QueueView /> : <MyRequestsView />;
}

/* ------------------------------------------------------------------- the queue */

/**
 * Five views, each one server query.
 *
 * `scope:view` in one value so the control is one control. The alternative — a
 * scope picker beside a status picker — offers combinations that mean nothing
 * ("overdue, on my desk, sorted") and makes the reader assemble the question
 * they wanted.
 */
const DEFAULT_QUEUE_VIEW = "queue:open";

const QUEUE_VIEWS: { value: string; label: string }[] = [
  { value: "queue:open", label: "Everything open" },
  { value: "queue:overdue", label: "Overdue" },
  { value: "assigned:open", label: "On my desk" },
  { value: "mine:open", label: "I raised" },
  { value: "queue:resolved", label: "Sorted" },
];

function QueueView() {
  const search = useSearchParams();
  const [choice, setChoice] = useState(DEFAULT_QUEUE_VIEW);
  const [q, setQ] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [page, setPage] = useState(1);
  /* Read once as the initial value — a notification carries `?ticket=<id>` and
     we want it open immediately; subsequent opens/closes are the user's. */
  const [openId, setOpenId] = useState<string | null>(() =>
    search.get("ticket"),
  );
  const [raising, setRaising] = useState(false);
  const [setting, setSetting] = useState(false);
  const [bump, setBump] = useState(0);

  const [scope, view] = choice.split(":") as [TicketScope, TicketView];
  const { categories, workingDay } = useRaiseTicket();
  const list = useTickets({ scope, view, q, categoryId, page }, bump);
  const pulse = useHelpdeskPulse(true, bump);
  /* Narrower than `EDIT_RECORDS`, which is what admits somebody to this whole
     view — a manager who can triage tickets may still lack the permission to
     change what a category or a reply-time promise means for everybody. */
  const canManageCatalogue = useCan("MANAGE_SETTINGS");

  const refresh = () => setBump((n) => n + 1);
  const show = (next: string) => {
    setChoice(next);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Help desk"
        meta={<DemoMark live={list.live} />}
        action={
          <>
            <Button variant="accent" size="sm" onClick={() => setRaising(true)}>
              Raise a request
            </Button>
            <RowActions
              label="More for the help desk"
              items={[
                {
                  label: "Help articles",
                  icon: <BookOpen aria-hidden="true" className="size-4" />,
                  href: "/help/kb",
                },
                ...(canManageCatalogue
                  ? [
                      {
                        label: "Categories and reply times",
                        icon: (
                          <Settings aria-hidden="true" className="size-4" />
                        ),
                        onSelect: () => setSetting(true),
                      },
                    ]
                  : []),
              ]}
            />
          </>
        }
      />

      <PageBody className="flex flex-col gap-12">
        <div className="flex flex-col gap-5">
          {/* The five views and the category sit behind the filter icon beside
              the search box, as on every other list. A view other than the
              default shows as a chip, so a narrowed queue never looks like the
              whole queue. */}
          <FilterBar
            search={q}
            onSearchChange={(value) => {
              setQ(value);
              setPage(1);
            }}
            searchPlaceholder="Subject, reference or wording"
            searchLabel="Search the queue"
            applied={[
              ...(choice !== DEFAULT_QUEUE_VIEW
                ? [
                    {
                      label: "Show",
                      value:
                        QUEUE_VIEWS.find((entry) => entry.value === choice)
                          ?.label ?? choice,
                      onClear: () => show(DEFAULT_QUEUE_VIEW),
                    },
                  ]
                : []),
              ...(categoryId !== ""
                ? [
                    {
                      label: "Category",
                      value:
                        categories.find((entry) => entry.id === categoryId)
                          ?.name ?? "One category",
                      onClear: () => setCategoryId(""),
                    },
                  ]
                : []),
            ]}
            onClearAll={() => {
              show(DEFAULT_QUEUE_VIEW);
              setCategoryId("");
            }}
          >
            <Field label="Which requests">
              <Select
                value={choice}
                onChange={(event) => show(event.target.value)}
              >
                {QUEUE_VIEWS.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Category">
              <Select
                value={categoryId}
                onChange={(event) => {
                  setCategoryId(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">Every category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>
          </FilterBar>

          {pulse.overdue > 0 && choice === DEFAULT_QUEUE_VIEW && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <StatusLine tone="waiting">
                {pulse.overdue === 1
                  ? "1 request is overdue"
                  : `${pulse.overdue} requests are overdue`}
              </StatusLine>
              <Button
                variant="outline"
                size="sm"
                onClick={() => show("queue:overdue")}
              >
                Show them
              </Button>
            </p>
          )}

          <TicketTable
            list={list}
            minutesPerDay={workingDay.minutesPerDay}
            triage
            onOpen={setOpenId}
            onPage={setPage}
            emptyTitle={
              view === "overdue"
                ? "Nothing is overdue"
                : view === "resolved"
                  ? "Nothing sorted yet"
                  : "Nobody is waiting"
            }
          />
        </div>

        {/* Under the queue, not above it: what is waiting comes before what it
            was about. Absent rather than empty: null means the request has not
            answered or this is demo mode, where the seed carries no category. */}
        {pulse.byCategory && pulse.byCategory.length > 0 && (
          <LedgerSection title="What people asked about, last 30 days">
            <div className="pt-5">
              <BarChart
                colorBy="series"
                format={(n) => String(n)}
                caption="Requests raised by category over the last 30 days"
                points={[...pulse.byCategory]
                  .sort((a, b) => b.count - a.count)
                  .map((row) => ({ label: row.name, value: row.count }))}
              />
            </div>
          </LedgerSection>
        )}
      </PageBody>

      {/* The same panel `/settings/helpdesk` renders, so changing a category
          never means leaving the queue. */}
      {canManageCatalogue && (
        <Drawer
          open={setting}
          onClose={() => setSetting(false)}
          title="Categories and reply times"
          size="xl"
        >
          <div className="flex flex-col gap-6">
            <CategoriesAndSlaPanel />
          </div>
        </Drawer>
      )}

      {/* Always mounted: `TicketThread`'s own `Drawer` decides whether to
          render, from the `open` prop passed here. Unmounting this whenever
          `openId` goes back to null would remove the Drawer before it could
          play its close animation — the same reasoning applies to
          `RaiseRequestModal` below. */}
      <TicketThread
        open={openId !== null}
        id={openId}
        onClose={() => setOpenId(null)}
        onChanged={refresh}
        minutesPerDay={workingDay.minutesPerDay}
      />

      <RaiseRequestModal
        open={raising}
        onClose={() => setRaising(false)}
        onRaised={refresh}
      />
    </>
  );
}

function DemoMark({ live }: { live: boolean }) {
  return live || !DEMO_ENABLED ? null : (
    <Badge tone="neutral" size="sm">
      Demo data
    </Badge>
  );
}

/* ---------------------------------------------------------- a staff member's own */

function MyRequestsView() {
  const search = useSearchParams();
  const [view, setView] = useState<TicketView>("open");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(() =>
    search.get("ticket"),
  );
  const [raising, setRaising] = useState(false);
  const [bump, setBump] = useState(0);

  const { workingDay } = useRaiseTicket();
  const list = useTickets({ scope: "mine", view, page }, bump);

  return (
    <>
      <PageHeader
        title="Get help"
        meta={<DemoMark live={list.live} />}
        action={
          <Button variant="accent" size="sm" onClick={() => setRaising(true)}>
            Ask for help
          </Button>
        }
      />

      <PageBody className="flex flex-col gap-10">
        {/* Search first. Most requests are questions somebody already answered. */}
        <KbSearch
          label="What do you need help with?"
          className="max-w-2xl"
          browse
        />

        <LedgerSection
          title="Your requests"
          action={
            <SegmentedControl
              label="Which of your requests"
              options={[
                { value: "open", label: "Still open" },
                { value: "resolved", label: "Sorted" },
              ]}
              value={view}
              onChange={(value) => {
                setView(value);
                setPage(1);
              }}
            />
          }
        >
          <TicketTable
            list={list}
            minutesPerDay={workingDay.minutesPerDay}
            triage={false}
            onOpen={setOpenId}
            onPage={setPage}
            emptyTitle={
              view === "resolved"
                ? "Nothing sorted yet"
                : "You have not asked for anything"
            }
          />
        </LedgerSection>
      </PageBody>

      <TicketThread
        open={openId !== null}
        id={openId}
        onClose={() => setOpenId(null)}
        onChanged={() => setBump((n) => n + 1)}
        minutesPerDay={workingDay.minutesPerDay}
      />

      <RaiseRequestModal
        open={raising}
        onClose={() => setRaising(false)}
        onRaised={() => setBump((n) => n + 1)}
      />
    </>
  );
}

/* -------------------------------------------------------------------- the table */

/**
 * One list for both readers. A handler sees who raised each and who has it; the
 * person who raised it sees how it is going.
 */
function TicketTable({
  list,
  minutesPerDay,
  triage,
  onOpen,
  onPage,
  emptyTitle,
}: {
  list: ReturnType<typeof useTickets>;
  minutesPerDay: number;
  triage: boolean;
  onOpen: (id: string) => void;
  onPage: (page: number) => void;
  emptyTitle: string;
}) {
  const { tickets, loading, error } = list;

  if (error) return <LoadFailure subject="the requests" error={error} />;

  if (loading && tickets.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
    );
  }

  if (tickets.length === 0) {
    return (
      <EmptyState
        plain
        icon={<Inbox aria-hidden="true" />}
        title={emptyTitle}
      />
    );
  }

  return (
    <div>
      <TableWrap
        className={LEDGER_TABLE}
        caption="Requests, soonest promise first"
      >
        <THead>
          <TH>Request</TH>
          {triage && <TH className="hidden md:table-cell">Raised by</TH>}
          <TH className="hidden sm:table-cell">Due</TH>
          {triage && <TH className="hidden lg:table-cell">Who has it</TH>}
          <TH className="hidden sm:table-cell">Status</TH>
        </THead>
        <TBody>
          {tickets.map((ticket) => (
            <TR key={ticket.id} interactive onClick={() => onOpen(ticket.id)}>
              <TDPrimary
                title={
                  /* A button, not only a clickable row. A `tr` with an onClick
                     is unreachable by keyboard and absent from the
                     accessibility tree — the row click stays a convenience for
                     a mouse, and this is the control that opens the thread. */
                  <button
                    type="button"
                    className="text-left font-medium text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpen(ticket.id);
                    }}
                  >
                    {ticket.subject}
                  </button>
                }
                subtitle={
                  <span className="flex flex-col gap-1.5">
                    <span className="flex flex-wrap gap-x-3">
                      <span>{ticket.categoryName ?? ticket.category}</span>
                      {ticket.priority === "HIGH" && (
                        <span className="font-medium text-ink">
                          {PRIORITY.HIGH.label}
                        </span>
                      )}
                      {triage && ticket.requester && (
                        <span className="md:hidden">
                          {ticket.requester.name}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:hidden">
                      <TicketStatusLine ticket={ticket} mine={!triage} />
                      {ticket.status !== "RESOLVED" && (
                        <TicketClock
                          ticket={ticket}
                          minutesPerDay={minutesPerDay}
                        />
                      )}
                    </span>
                  </span>
                }
              />
              {triage && (
                <TD className="hidden md:table-cell">
                  {ticket.requester?.name ?? "Not recorded"}
                </TD>
              )}
              <TD className="hidden sm:table-cell">
                <TicketClock ticket={ticket} minutesPerDay={minutesPerDay} />
              </TD>
              {triage && (
                <TD className="hidden lg:table-cell">
                  {ticket.assignee?.name ?? (
                    <span className="text-muted">Nobody yet</span>
                  )}
                </TD>
              )}
              <TD className="hidden sm:table-cell">
                <TicketStatusLine ticket={ticket} mine={!triage} />
              </TD>
            </TR>
          ))}
        </TBody>
      </TableWrap>

      {list.totalPages > 1 && (
        <Pagination
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          onPageChange={onPage}
          noun={["request", "requests"]}
          loading={loading}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------ raising a request */

/**
 * Three fields, and the one number the person actually wants.
 *
 * Category, subject, description. **No priority field**: asking somebody to
 * grade their own problem produces a queue of urgent everything, and whoever
 * triages sets it in a second. The API defaults it to normal.
 *
 * Picking a category prints its promise — "Usually answered within 4 working
 * hours" — because that is the only thing on this form the person came for. It
 * stays in working hours and is never turned into a clock time: the target is
 * measured against the company's open hours, so a request sent at 5pm on Friday
 * is not late by Monday.
 */
function RaiseRequestModal({
  open,
  onClose,
  onRaised,
}: {
  open: boolean;
  onClose: () => void;
  onRaised: () => void;
}) {
  const { categories, workingDay, raise } = useRaiseTicket();
  const [categoryId, setCategoryId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const chosen =
    categories.find((category) => category.id === categoryId) ?? null;
  const promise = chosen
    ? (responseTargetLine(
        chosen.sla?.firstResponseMinutes ?? null,
        workingDay.minutesPerDay,
      ) ?? "No reply target set for this category.")
    : undefined;

  /**
   * What the API actually requires, which is a subject and nothing else.
   *
   * This used to demand a category as well — `categoryId !== ""` — and
   * `createTicketSchema` has always had `categoryId` as `.optional()`. So the
   * form invented a requirement the server does not have, and on a company with
   * **no categories yet** that requirement could never be met: the picker holds
   * only "Pick one", `ready` is never true, and Send is disabled for ever. An
   * employee could not raise a help request at all, on the one screen that
   * exists for people who need help.
   *
   * A category routes a ticket and sets its reply target. Where a company has
   * defined some, choosing one is worth encouraging. Where it has not, an
   * unrouted ticket on somebody's desk beats a request nobody could send.
   */
  const ready = subject.trim().length >= 4;

  const submit = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await raise({
        subject: subject.trim(),
        /* Omitted when nothing is picked, never sent as "". The label says
           optional and the API agrees (`categoryId` is `.optional()` there) —
           but it is an optional *UUID*, and an empty string fails that as
           "Invalid UUID". Taking the offer the label makes then bounced the
           whole request with "Some fields are not valid", naming nothing the
           reader could see. Absent and empty are different facts on this
           wire, the same as everywhere else in this product. */
        ...(categoryId ? { categoryId } : {}),
        ...(body.trim() ? { body: body.trim() } : {}),
      });
      onRaised();
      onClose();
    } catch (error) {
      setFailure(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Get help"
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready}
            onClick={() => void submit()}
          >
            Send request
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label="What is it about"
          optional
          {...(promise
            ? { help: promise }
            : categories.length === 0
              ? {
                  /* Said rather than left as an empty picker somebody stares
                     at. The company has not set categories up; that is a fact
                     about the company, not a mistake this person made. */
                  help: "No categories are set up yet. You can still send it.",
                }
              : {})}
        >
          <Select
            value={categoryId}
            disabled={categories.length === 0}
            onChange={(event) => {
              const value = event.target.value;
              setCategoryId(value);
            }}
          >
            <option value="">
              {categories.length === 0 ? "No categories yet" : "Pick one"}
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="In a few words" required>
          <Input
            value={subject}
            autoFocus
            placeholder="My July payslip is missing"
            onChange={(event) => {
              const value = event.target.value;
              setSubject(value);
            }}
          />
        </Field>

        <Field label="What is happening">
          <Textarea
            value={body}
            rows={5}
            placeholder="What you expected, and what happened instead."
            onChange={(event) => {
              const value = event.target.value;
              setBody(value);
            }}
          />
        </Field>

        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </div>
    </Modal>
  );
}
