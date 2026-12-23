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
  LoadState,
  Money,
  Pagination,
  ProgressMeter,
  rowClick,
  Spinner,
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
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { FeatureOffLine } from "@/components/portal/feature-off-line";
import { ApiError } from "@/lib/api/client";
import { naira, type ApiLoan, type LoanStatus } from "@/lib/api/loans";
import { sourceNote } from "@/lib/demo";
import {
  groupLoansByPerson,
  loanFigures,
  matchesLoanSearch,
  sortPeople,
  type LoanPerson,
} from "@/lib/loans/group";
import { monthLabel } from "@/lib/loans/schedule";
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
import { ApprovedLoanCard } from "./approved-loan-card";
import { DeclineLoanModal } from "./decisions";
import { OwnLoanCard } from "./own-loan-card";

/**
 * Staff loans: one address, and what is on it depends on who is looking.
 *
 * - **Whoever keeps the book** (`VIEW_SALARIES`) gets the requests waiting for
 *   an answer, then everybody repaying, one row a person. Loans that are over
 *   are a second tab, there only once there are some.
 * - **An approver who may not see salaries** gets the requests and their own.
 * - **Everybody else** gets their own loan as a card, and asks for one here.
 *
 * ## Requests are answered where they are read
 *
 * A request carries what deciding needs: how much, what it takes a month and
 * what for. Approve is one press. A refusal is said under that request.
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

const OUTCOME: Partial<Record<LoanStatus, string>> = {
  SETTLED: "Fully repaid",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  CONSOLIDATED: "Moved to another loan",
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

/** "₦50,000.00 a month for 5 months", or the whole of it when it is one month. */
/** What approving it would take each month, with whatever they already owe. */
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

  if (permissionsLoading) {
    return (
      <PageBody className="flex items-center justify-center py-24">
        <Spinner />
        <span className="sr-only">Loading</span>
      </PageBody>
    );
  }

  const add = () => setAdding(true);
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
    <>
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
            <Button variant="accent" size="sm" onClick={add.onClick}>
              <Plus aria-hidden="true" className="size-4" />
              {add.label}
            </Button>
          )
        }
      />
      <PageBody className="flex flex-col gap-6">
        <FeatureOffLine feature="loans" />
        {children}
      </PageBody>
    </>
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
  onAdd: () => void;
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
      add={none ? undefined : { label, onClick: onAdd }}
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
            description="When you lend somebody money, put it here."
            action={
              <Button variant="accent" onClick={onAdd}>
                {label}
              </Button>
            }
          />
        ) : (
          <>
            <div className="flex flex-col gap-4">
              {hasFinished && (
                <Tabs
                  items={[
                    { id: "current", label: "Being repaid" },
                    { id: "finished", label: "Finished" },
                  ]}
                  value={shown}
                  onChange={(id) => {
                    setView(id as View);
                    setPage(1);
                  }}
                />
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
                  description="Try part of a name, or a staff number."
                  action={
                    <Button onClick={() => setSearch("")}>Clear search</Button>
                  }
                />
              ) : shown === "current" ? (
                <p className="text-body-sm text-muted">
                  Nobody is repaying a loan.
                </p>
              ) : (
                <p className="text-body-sm text-muted">
                  No finished loans here.
                </p>
              )}

              {list.total > BOOK_PAGE_SIZE && (
                <Pagination
                  className="rounded-lg border border-line border-t bg-surface"
                  page={page}
                  pageSize={BOOK_PAGE_SIZE}
                  total={list.total}
                  onPageChange={setPage}
                  noun={["loan", "loans"]}
                  loading={list.loading}
                />
              )}
            </div>
          </>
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
  /* `n` makes each approval a new moment in the same place. */
  const [approved, setApproved] = useState<{ loan: ApiLoan; n: number } | null>(
    null,
  );

  async function decide(loan: ApiLoan) {
    setDeciding(loan.id);
    setRefused(null);
    try {
      const done = await approve(loan.id);
      answer(loan.id);
      setApproved((was) => ({ loan: done, n: (was?.n ?? 0) + 1 }));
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

  return (
    <>
      {approved && (
        <ApprovedLoanCard
          key={approved.n}
          loan={approved.loan}
          onDismiss={() => setApproved(null)}
        />
      )}
      {ordered.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold text-ink">
            {ordered.length === 1
              ? "1 request waiting"
              : `${String(ordered.length)} requests waiting`}
          </h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {ordered.map((loan) => {
              const own = loan.employeeId === employeeId;
              return (
                <li key={loan.id} className="flex flex-col gap-3 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={loan.employeeName} size="md" />
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-baseline gap-x-2 text-body-sm">
                          <TextLink href={`/payroll/loans/${loan.id}`}>
                            {loan.employeeName}
                          </TextLink>
                          <span className="font-semibold text-ink">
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
                    {/* Nobody approves their own; taking it back is allowed. */}
                    {own ? (
                      <Button size="sm" onClick={() => setDeclining(loan)}>
                        Withdraw
                      </Button>
                    ) : canDecide ? (
                      <div className="flex gap-2 max-sm:[&>*]:flex-1">
                        <Button
                          size="sm"
                          variant="accent"
                          loading={deciding === loan.id}
                          onClick={() => void decide(loan)}
                        >
                          Approve
                        </Button>
                        <Button size="sm" onClick={() => setDeclining(loan)}>
                          Decline
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  {refused?.id === loan.id && (
                    <p role="alert" className="text-body-sm text-danger">
                      {refused.why}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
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
    ? ` in ${monthLabel(figures.monthlyFor)}`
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
    <TableWrap caption="Everybody repaying a loan, and what is left">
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
                  title={
                    only ? (
                      <TextLink href={`/payroll/loans/${only.id}`}>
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
                  <TR key={loan.id} className="bg-canvas">
                    <TDPrimary
                      className="pl-15"
                      title={
                        <TextLink
                          href={`/payroll/loans/${loan.id}`}
                          className="block max-w-xs truncate"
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
    <TableWrap caption="Loans that are over">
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
          return (
            <TR
              key={loan.id}
              interactive
              onClick={rowClick(() => router.push(href))}
            >
              <TDPrimary
                {...(own ? {} : { avatar: loan.employeeName })}
                title={
                  <TextLink href={href}>
                    {own ? (loan.reason ?? "Staff loan") : loan.employeeName}
                  </TextLink>
                }
                {...(own || !loan.reason ? {} : { subtitle: loan.reason })}
              />
              <TD align="right">
                <Money amount={naira(loan.principalKobo)} decimals />
              </TD>
              <TD>
                <Badge size="sm">{OUTCOME[loan.status]}</Badge>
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
  onAdd: () => void;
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
        none || asked ? undefined : { label: "Ask for a loan", onClick: onAdd }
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
          <EmptyState
            mood="start"
            title="You have no loan"
            action={
              <Button variant="accent" onClick={onAdd}>
                Ask for a loan
              </Button>
            }
          />
        ) : (
          <>
            {current.map((loan) => (
              <OwnLoanCard key={loan.id} loan={loan} />
            ))}
            {past.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="font-semibold text-ink">Earlier loans</h2>
                <FinishedTable loans={past} own />
              </section>
            )}
            {list.total > list.pageSize && (
              <Pagination
                className="rounded-lg border border-line border-t bg-surface"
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
