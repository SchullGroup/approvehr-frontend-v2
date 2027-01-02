"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, CreditCard, Plus } from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  FilterBar,
  LEDGER_TABLE,
  LedgerHead,
  LedgerSection,
  LoadState,
  Money,
  Pagination,
  ProgressMeter,
  rowClick,
  Skeleton,
  StatusLine,
  TableWrap,
  Tabs,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
  formatMoney,
  useToast,
  type StatusTone,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import {
  FeatureOffLine,
  useNotOffered,
} from "@/components/portal/feature-off-line";
import { ApiError } from "@/lib/api/client";
import { naira, type ApiLoan, type LoanStatus } from "@/lib/api/loans";
import { sourceNote } from "@/lib/demo";
import {
  borrowedOf,
  groupLoansByPerson,
  loanFigures,
  matchesLoanSearch,
  sortPeople,
  type LoanPerson,
} from "@/lib/loans/group";
import { monthLabel, shortMonthLabel } from "@/lib/loans/schedule";
import { proposedLoan } from "@/lib/loans/proposed";
import {
  useLoanActions,
  useLoanStartMonth,
  useLoanToday,
  useLoans,
} from "@/lib/store/loans";
import { usePermissions } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import { shortDate } from "@/lib/today";
import { useDebounced } from "@/lib/use-debounced";
import { ApplyLoanModal } from "./apply-loan";
import { DeclineLoanModal } from "./decisions";
import { loanApprovedTitle } from "./loan-moments-copy";
import { OwnLoan } from "./own-loan";
import { cn } from "@/lib/cn";

/**
 * Staff loans: one address, and what is on it depends on who is looking.
 *
 * - **Whoever keeps the book** (`VIEW_SALARIES`) gets the request that has
 *   waited longest, then everybody repaying, one row a person. Loans that are
 *   over are a second tab, there only once there are some.
 * - **An approver who may not see salaries** gets the requests and their own.
 * - **Everybody else** gets their own loan, and asks for one here.
 *
 * Where the company has switched staff loans off, nobody is offered a way to ask
 * for one. Whoever can switch them on, or records loans for other people, keeps
 * the button: there may be loans still being repaid.
 *
 * ## Requests are answered where they are read
 *
 * The page leads with one request, the way a loan's own page does: how much,
 * what it takes a month, what for, and the two answers. Answering it brings up
 * the next. Any others are rows under it with the same two answers. Approve is
 * one press. A refusal is said under that request.
 *
 * ## A book bigger than one request
 *
 * The API gives at most 200 loans at a time, unfinished ones first. That is the
 * whole book for every company there is today, so searching filters what is in
 * hand. Past that the screen says how many it is showing, pages, and sends the
 * search to the API as well.
 */

type View = "current" | "finished";

/** The API's page cap. */
const BOOK_PAGE_SIZE = 200;

/** Below this a list is read, not searched. */
const SEARCH_FROM = 9;

const isRepaying = (loan: ApiLoan): boolean =>
  loan.status === "ACTIVE" || loan.status === "APPROVED";

const isFinished = (loan: ApiLoan): boolean =>
  !isRepaying(loan) && loan.status !== "PENDING";

const OUTCOME: Partial<Record<LoanStatus, [StatusTone, string]>> = {
  SETTLED: ["good", "Fully repaid"],
  DECLINED: ["quiet", "Declined"],
  CANCELLED: ["quiet", "Cancelled"],
  CONSOLIDATED: ["quiet", "Moved to another loan"],
};

const money = (amountKobo: number) =>
  formatMoney(naira(amountKobo), "NGN", { decimals: true });

/** The day a loan stopped being one, whichever way it did. */
const endedAt = (loan: ApiLoan): string | null =>
  loan.completedAt ??
  loan.cancelledAt ??
  loan.consolidatedAt ??
  loan.decidedAt ??
  null;

/**
 * What approving it would take, with whatever they already owe:
 * "₦50,000.00 a month for 5 months", or the whole of it when it is one month.
 */
function askLine(loan: ApiLoan, first: string): string {
  const priced = proposedLoan(loan, first);
  const months = priced?.lines.length ?? loan.termMonths;
  const monthlyKobo = priced?.instalmentKobo ?? loan.monthlyRepaymentKobo;
  const owedKobo = loan.combinesWith?.owedKobo ?? 0;
  const line =
    months === 1
      ? owedKobo > 0
        ? `${money(monthlyKobo)} in one month`
        : "all in one month"
      : `${money(monthlyKobo)} a month for ${String(months)} months`;
  return owedKobo > 0
    ? `${line}, with the ${money(owedKobo)} still owed`
    : line;
}

export function LoansScreen() {
  const { can, loading: permissionsLoading } = usePermissions();
  const [adding, setAdding] = useState(false);

  const seesBook = can("VIEW_SALARIES");
  const canDecide = can("APPROVE_LOANS");
  const forOthers = can("EDIT_RECORDS");
  const notOffered = useNotOffered("loans") && !forOthers;

  if (permissionsLoading) {
    return (
      <LedgerPage>
        <PageBody>
          <Skeleton className="h-72 w-full" />
          <span className="sr-only">Loading</span>
        </PageBody>
      </LedgerPage>
    );
  }

  const add = notOffered ? undefined : () => setAdding(true);
  return (
    <>
      {seesBook ? (
        <Book canDecide={canDecide} forOthers={forOthers} onAdd={add} />
      ) : (
        <OwnLoans canDecide={canDecide} onAdd={add} />
      )}
      {adding && (
        <ApplyLoanModal
          onClose={() => setAdding(false)}
          canApplyForOthers={forOthers}
        />
      )}
    </>
  );
}

/**
 * The page around either view. `add` is left out where the page already offers
 * it (an empty list says it in the middle) or where asking again makes no sense.
 */
function Frame({
  title,
  add,
  children,
}: {
  title: string;
  add?: { label: string; onClick: () => void } | undefined;
  children: ReactNode;
}) {
  const { isConnected } = useSession();
  return (
    <LedgerPage>
      <PageHeader
        title={title}
        meta={
          sourceNote(isConnected) && (
            <Badge tone="warning" size="sm" dot>
              {sourceNote(isConnected)}
            </Badge>
          )
        }
        action={
          add && (
            <Button variant="outline" size="sm" onClick={add.onClick}>
              <Plus aria-hidden="true" className="size-4" />
              {add.label}
            </Button>
          )
        }
      />
      <PageBody className="flex flex-col gap-8">
        <FeatureOffLine feature="loans" />
        {children}
      </PageBody>
    </LedgerPage>
  );
}

/* ---------------------------------------------------------------- the book */

function Book({
  canDecide,
  forOthers,
  onAdd,
}: {
  canDecide: boolean;
  forOthers: boolean;
  /** Left out where nobody may ask for one here. */
  onAdd: (() => void) | undefined;
}) {
  const today = useLoanToday();
  const [view, setView] = useState<View>("current");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  /* Whether the book outgrew one request, learned from an answer to the question
     asked without a search. Remembered, because a search the server narrowed to
     three would say the book is small and stop itself being sent. */
  const [larger, setLarger] = useState(false);
  const typed = search.trim();
  const settled = useDebounced(typed, 250);
  const sendSearch = larger && settled !== "";

  const list = useLoans({
    scope: "all",
    page,
    pageSize: BOOK_PAGE_SIZE,
    sort: "createdAt",
    order: "desc",
    ...(sendSearch ? { q: settled } : {}),
    keepPrevious: true,
  });

  if (!sendSearch && !list.loading && !list.error) {
    const now = list.total > list.loans.length;
    if (now !== larger) setLarger(now);
  }

  const { waiting, people, finished, counts } = useMemo(() => {
    const matching = list.loans.filter((loan) =>
      matchesLoanSearch(loan, search),
    );
    return {
      waiting: matching.filter((loan) => loan.status === "PENDING"),
      people: sortPeople(
        groupLoansByPerson(matching.filter(isRepaying), today),
      ),
      finished: matching
        .filter(isFinished)
        .sort((a, b) => (endedAt(b) ?? "").localeCompare(endedAt(a) ?? "")),
      counts: {
        current: new Set(list.loans.filter(isRepaying).map((l) => l.employeeId))
          .size,
        finished: list.loans.filter(isFinished).length,
      },
    };
  }, [list.loans, search, today]);

  const hasFinished = counts.finished > 0 || larger;
  const shown: View = hasFinished ? view : "current";
  const searchable = larger || typed !== "" || counts[shown] >= SEARCH_FROM;
  const rows = shown === "current" ? people.length : finished.length;
  const none =
    !list.loading && !list.error && list.loans.length === 0 && !typed;
  const label = forOthers ? "Add a loan" : "Ask for a loan";

  return (
    <Frame
      title="Staff loans"
      add={none || !onAdd ? undefined : { label, onClick: onAdd }}
    >
      {/* Outside the list, so what was just approved is still said while the
          list is asked for again. */}
      <Requests loans={waiting} canDecide={canDecide} />
      <LoadState
        loading={list.loading}
        error={list.error}
        subject="the loans"
        onRetry={list.reload}
        skeleton="table"
        hasData={list.loans.length > 0}
      >
        {none ? (
          <EmptyState
            mood="start"
            title="Nobody has a staff loan"
            action={
              onAdd && (
                <Button variant="accent" onClick={onAdd}>
                  {label}
                </Button>
              )
            }
          />
        ) : (
          <div className="flex flex-col gap-4">
            {hasFinished ? (
              <Tabs
                look="plain"
                items={[
                  {
                    id: "current",
                    label: "Being repaid",
                    ...(larger ? {} : { count: counts.current }),
                  },
                  {
                    id: "finished",
                    label: "Finished",
                    ...(larger ? {} : { count: counts.finished }),
                  },
                ]}
                value={shown}
                onChange={(id) => {
                  setView(id as View);
                  setPage(1);
                }}
              />
            ) : (
              <h2 className="text-body-md font-semibold text-ink">
                Being repaid
              </h2>
            )}

            {searchable && (
              <FilterBar
                search={search}
                onSearchChange={(value) => {
                  setSearch(value);
                  setPage(1);
                }}
                searchPlaceholder="Search by name or staff number"
                searchLabel="Search staff loans by name or staff number"
              />
            )}

            {list.total > list.loans.length && page === 1 && (
              <p className="text-meta text-muted">
                {typed
                  ? `Searching the first ${list.loans.length.toLocaleString("en-NG")} of ${list.total.toLocaleString("en-NG")} loans.`
                  : `Showing the first ${list.loans.length.toLocaleString("en-NG")} of ${list.total.toLocaleString("en-NG")} loans. Search to narrow it.`}
              </p>
            )}

            {rows > 0 ? (
              shown === "current" ? (
                <PeopleTable people={people} />
              ) : (
                <FinishedTable loans={finished} />
              )
            ) : typed ? (
              <EmptyState
                compact
                icon={<CreditCard aria-hidden="true" />}
                title="Nobody matches that"
                action={
                  <Button onClick={() => setSearch("")}>Clear search</Button>
                }
              />
            ) : shown === "current" ? (
              <p className="text-body-sm text-muted">
                Nobody is repaying a loan.
              </p>
            ) : (
              <p className="text-body-sm text-muted">No finished loans here.</p>
            )}

            {list.total > BOOK_PAGE_SIZE && (
              <Pagination
                className="border-t-0 px-0"
                page={page}
                pageSize={BOOK_PAGE_SIZE}
                total={list.total}
                onPageChange={setPage}
                noun={["loan", "loans"]}
                loading={list.loading}
              />
            )}
          </div>
        )}
      </LoadState>
    </Frame>
  );
}

/* ---------------------------------------------------------------- requests */

/** The queue for an approver who cannot open the book. */
function Queue() {
  const { loans } = useLoans({ scope: "pending", pageSize: 100 });
  return <Requests loans={loans} canDecide />;
}

/** Everybody waiting for an answer, the longest wait first. */
function Requests({
  loans,
  canDecide,
}: {
  loans: readonly ApiLoan[];
  canDecide: boolean;
}) {
  const { employeeId } = useSession();
  const { approve } = useLoanActions();
  const toast = useToast();
  const first = useLoanStartMonth();
  const [deciding, setDeciding] = useState<string | null>(null);
  const [declining, setDeclining] = useState<ApiLoan | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(
    null,
  );
  /* Answered here, so not offered again while the list is asked for afresh. */
  const [answered, setAnswered] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const answer = (id: string) => setAnswered((was) => new Set(was).add(id));

  async function decide(loan: ApiLoan) {
    setDeciding(loan.id);
    setRefused(null);
    try {
      const done = await approve(loan.id);
      answer(loan.id);
      /* It leaves the queue for the list below, so this is what says it went. */
      toast.push({ tone: "success", title: loanApprovedTitle({ loan: done }) });
    } catch (error) {
      setRefused({
        id: loan.id,
        why:
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setDeciding(null);
    }
  }

  const ordered = loans
    .filter((loan) => !answered.has(loan.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  /* Nobody approves their own, so their own never leads. */
  const mine = (loan: ApiLoan) => canDecide && loan.employeeId !== employeeId;
  const lead = ordered.find(mine);
  const rest = ordered.filter((loan) => loan !== lead);

  const buttons = (loan: ApiLoan, leads: boolean) => {
    const size = leads ? "md" : "sm";
    if (loan.employeeId === employeeId) {
      return (
        <Button
          size={size}
          variant="outline"
          onClick={() => setDeclining(loan)}
        >
          Withdraw
        </Button>
      );
    }
    if (!canDecide) return null;
    return (
      <>
        <Button
          size={size}
          variant="outline"
          onClick={() => setDeclining(loan)}
        >
          Decline
        </Button>
        <Button
          size={size}
          variant={leads ? "accent" : "outline"}
          loading={deciding === loan.id}
          onClick={() => void decide(loan)}
        >
          {leads ? "Approve loan" : "Approve"}
        </Button>
      </>
    );
  };
  const refusal = (loan: ApiLoan) =>
    refused?.id === loan.id && (
      <p role="alert" className="text-body-sm font-medium text-ink">
        {refused.why}
      </p>
    );

  return (
    <>
      {lead && (
        <div className="flex flex-col gap-3 border-b border-line pb-8">
          <LedgerHead
            key={lead.id}
            title={`${lead.employeeName}'s loan request`}
            figure={
              <Money
                amount={naira(lead.principalKobo)}
                decimals
                quietKobo
                size="figure"
              />
            }
            subline={
              <>
                <StatusLine tone="waiting" strong>
                  Waiting on you
                </StatusLine>
                <span>{askLine(lead, first)}</span>
                {lead.reason && (
                  <span className="line-clamp-1 min-w-0">{lead.reason}</span>
                )}
                <TextLink href={`/payroll/loans/${lead.id}`}>
                  See the request
                </TextLink>
              </>
            }
            action={buttons(lead, true)}
          />
          {refusal(lead)}
        </div>
      )}
      {rest.length > 0 && (
        <LedgerSection
          title={
            lead
              ? `${String(rest.length)} more waiting`
              : `${String(rest.length)} waiting for approval`
          }
        >
          <ul className="divide-y divide-line border-y border-line">
            {rest.map((loan) => (
              <li key={loan.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar
                      name={loan.employeeName}
                      employeeId={loan.employeeId}
                      size="sm"
                      tone="accent"
                    />
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-baseline gap-x-2 text-body-sm">
                        <TextLink
                          href={`/payroll/loans/${loan.id}`}
                          className="font-medium text-ink"
                        >
                          {loan.employeeName}
                        </TextLink>
                        <span className="tabular font-semibold text-ink">
                          {money(loan.principalKobo)}
                        </span>
                        <span className="text-body">
                          {askLine(loan, first)}
                        </span>
                      </p>
                      {loan.reason && (
                        <p className="mt-0.5 truncate text-meta text-muted">
                          {loan.reason}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2 empty:hidden max-sm:[&>*]:flex-1">
                    {buttons(loan, false)}
                  </div>
                </div>
                {refusal(loan)}
              </li>
            ))}
          </ul>
        </LedgerSection>
      )}
      {declining && (
        <DeclineLoanModal
          key={declining.id}
          loan={declining}
          own={declining.employeeId === employeeId}
          onDone={() => answer(declining.id)}
          onClose={() => setDeclining(null)}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------ being repaid */

/** How much of what is being repaid has come back, 0 to 100. */
function paidShare(loans: readonly ApiLoan[]): number {
  const total = loans.reduce((sum, loan) => sum + loan.totalRepayableKobo, 0);
  const left = loans.reduce((sum, loan) => sum + loan.outstandingKobo, 0);
  return total > 0 ? ((total - left) / total) * 100 : 0;
}

/** Left to pay, A month, Paid off, Ends: for a person, or one of their loans. */
function Figures({
  loans,
  figures,
}: {
  loans: readonly ApiLoan[];
  figures: LoanPerson["figures"];
}) {
  const share = paidShare(loans);
  const monthly =
    figures.monthlyKobo === null ? null : (
      <Money amount={naira(figures.monthlyKobo)} decimals />
    );
  const inMonth = figures.monthlyFor
    ? ` in ${shortMonthLabel(figures.monthlyFor)}`
    : " a month";
  return (
    <>
      <TD align="right">
        {figures.leftKobo !== null && (
          <Money amount={naira(figures.leftKobo)} decimals />
        )}
        {/* The columns after this one are not on a phone. */}
        {figures.monthlyKobo !== null && (
          <span className="block whitespace-nowrap text-meta text-muted sm:hidden">
            {money(figures.monthlyKobo)}
            {inMonth}
          </span>
        )}
      </TD>
      <TD align="right" className="max-sm:hidden">
        {monthly}
        {figures.monthlyFor && (
          <span className="block text-meta text-muted">
            in {monthLabel(figures.monthlyFor)}
          </span>
        )}
      </TD>
      <TD className="max-md:hidden">
        <span className="flex items-center gap-3">
          <ProgressMeter value={share} size="sm" className="w-28" />
          <span className="tabular text-meta text-muted">
            {Math.round(share)}%
          </span>
        </span>
      </TD>
      <TD className="max-sm:hidden">
        {figures.finishes && monthLabel(figures.finishes)}
      </TD>
    </>
  );
}

function PeopleTable({ people }: { people: readonly LoanPerson[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const someHaveSeveral = people.some((person) => person.count > 1);
  const toggle = (id: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <TableWrap
      caption="Everybody repaying a loan, and what is left"
      className={cn(
        LEDGER_TABLE,
        /* On a phone what is left is the last column, so it meets the edge. */
        !someHaveSeveral && "max-sm:[&_:is(th,td):nth-child(2)]:pr-0",
      )}
    >
      <THead>
        <TH>Person</TH>
        <TH align="right">Left to pay</TH>
        <TH align="right" className="max-sm:hidden">
          A month
        </TH>
        <TH className="max-md:hidden">Paid off</TH>
        <TH className="max-sm:hidden">Ends</TH>
        {someHaveSeveral && (
          <TH>
            <span className="sr-only">Loans</span>
          </TH>
        )}
      </THead>
      <TBody>
        {people.map((person) => {
          const only = person.count === 1 ? person.loans[0]! : null;
          const isOpen = open.has(person.employeeId);
          const go = only
            ? () => router.push(`/payroll/loans/${only.id}`)
            : () => toggle(person.employeeId);
          return (
            <Fragment key={person.employeeId}>
              {/* The row is for the mouse. The link, or the button, is the
                  keyboard's way in and the one a screen reader finds. */}
              <TR interactive onClick={rowClick(go)}>
                <TDPrimary
                  avatar={person.employeeName}
                  personId={person.employeeId}
                  avatarTone="accent"
                  title={
                    only ? (
                      <TextLink
                        href={`/payroll/loans/${only.id}`}
                        className="text-ink"
                      >
                        {person.employeeName}
                      </TextLink>
                    ) : (
                      person.employeeName
                    )
                  }
                  subtitle={person.jobTitle}
                />
                <Figures
                  loans={person.loans}
                  figures={only ? loanFigures(only) : person.figures}
                />
                {someHaveSeveral && (
                  <TD align="right">
                    {!only && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggle(person.employeeId)}
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? "Hide" : "Show"} ${person.employeeName}’s ${String(person.count)} loans`}
                      >
                        {person.count} loans
                        {isOpen ? (
                          <ChevronDown aria-hidden="true" className="size-4" />
                        ) : (
                          <ChevronRight aria-hidden="true" className="size-4" />
                        )}
                      </Button>
                    )}
                  </TD>
                )}
              </TR>
              {isOpen &&
                !only &&
                person.loans.map((loan) => (
                  <TR key={loan.id}>
                    <TDPrimary
                      className="pl-11!"
                      title={
                        <TextLink
                          href={`/payroll/loans/${loan.id}`}
                          className="block max-w-xs truncate text-ink"
                        >
                          {loan.reason ?? "Staff loan"}
                        </TextLink>
                      }
                    />
                    <Figures loans={[loan]} figures={loanFigures(loan)} />
                    <TD />
                  </TR>
                ))}
            </Fragment>
          );
        })}
      </TBody>
    </TableWrap>
  );
}

/* ---------------------------------------------------------------- finished */

function FinishedTable({
  loans,
  own = false,
}: {
  loans: readonly ApiLoan[];
  /** Somebody's own list: named by what each was for, not by whose it was. */
  own?: boolean;
}) {
  const router = useRouter();
  return (
    <TableWrap caption="Loans that are over" className={LEDGER_TABLE}>
      <THead>
        <TH>{own ? "Loan" : "Person"}</TH>
        <TH align="right">Amount</TH>
        <TH>How it ended</TH>
        <TH className="max-sm:hidden">When</TH>
      </THead>
      <TBody>
        {loans.map((loan) => {
          const href = `/payroll/loans/${loan.id}`;
          const ended = endedAt(loan);
          const outcome = OUTCOME[loan.status];
          return (
            <TR
              key={loan.id}
              interactive
              onClick={rowClick(() => router.push(href))}
            >
              <TDPrimary
                {...(own
                  ? {}
                  : { avatar: loan.employeeName, avatarTone: "accent" })}
                title={
                  <TextLink href={href} className="text-ink">
                    {own ? (loan.reason ?? "Staff loan") : loan.employeeName}
                  </TextLink>
                }
                {...(own || !loan.reason ? {} : { subtitle: loan.reason })}
              />
              <TD align="right">
                <Money amount={naira(borrowedOf(loan))} decimals />
              </TD>
              <TD>
                {outcome && (
                  <StatusLine tone={outcome[0]}>{outcome[1]}</StatusLine>
                )}
              </TD>
              <TD className="max-sm:hidden">
                {ended && shortDate(ended.slice(0, 10))}
              </TD>
            </TR>
          );
        })}
      </TBody>
    </TableWrap>
  );
}

/* ---------------------------------------------------------- somebody's own */

function OwnLoans({
  canDecide,
  onAdd,
}: {
  /** An approver who may not see salaries: the queue, then their own. */
  canDecide: boolean;
  /** Left out where the company does not offer loans. */
  onAdd: (() => void) | undefined;
}) {
  const [page, setPage] = useState(1);
  const list = useLoans({
    scope: "mine",
    page,
    pageSize: 50,
    sort: "createdAt",
    order: "desc",
  });
  const current = list.loans.filter((loan) => !isFinished(loan));
  const past = list.loans.filter(isFinished);
  const asked = current.some((loan) => loan.status === "PENDING");
  const none = !list.loading && !list.error && list.loans.length === 0;

  return (
    <Frame
      title={canDecide ? "Staff loans" : "Your loan"}
      add={
        none || asked || !onAdd
          ? undefined
          : { label: "Ask for a loan", onClick: onAdd }
      }
    >
      {canDecide && <Queue />}
      <LoadState
        loading={list.loading}
        error={list.error}
        subject="your loans"
        onRetry={list.reload}
        skeleton="table"
        hasData={list.loans.length > 0}
      >
        {none ? (
          /* Not on offer is the whole of it, and the line above has said so. */
          onAdd && (
            <EmptyState
              mood="start"
              title="You have no loan"
              action={
                <Button variant="accent" onClick={onAdd}>
                  Ask for a loan
                </Button>
              }
            />
          )
        ) : (
          <>
            {current.map((loan) => (
              <OwnLoan key={loan.id} loan={loan} />
            ))}
            {past.length > 0 && (
              <LedgerSection title="Earlier loans">
                <FinishedTable loans={past} own />
              </LedgerSection>
            )}
            {list.total > list.pageSize && (
              <Pagination
                className="border-t-0 px-0"
                page={list.page}
                pageSize={list.pageSize}
                total={list.total}
                onPageChange={setPage}
                noun={["loan", "loans"]}
                loading={list.loading}
              />
            )}
          </>
        )}
      </LoadState>
    </Frame>
  );
}
