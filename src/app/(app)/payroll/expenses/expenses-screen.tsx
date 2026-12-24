"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import {
  ApprovalMark,
  Avatar,
  Badge,
  Button,
  EmptyState,
  Field,
  FilterBar,
  Input,
  LedgerHead,
  LedgerSection,
  LoadState,
  Money,
  RowActions,
  Select,
  Skeleton,
  loadPhase,
  StatusLine,
  type AppliedFilter,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { FeatureOffLine } from "@/components/portal/feature-off-line";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { sourceNote } from "@/lib/demo";
import { usePermissions } from "@/lib/permissions";
import {
  useExpenseClaim,
  useExpenseClaims,
  useExpenseSummary,
  useExpenseTypes,
  type Claim,
  type ClaimStatus,
} from "@/lib/store/reimbursements";
import { useSession } from "@/lib/store/session";
import { formatDay } from "@/lib/time";
import { useListQuery } from "@/lib/use-list-query";
import { ClaimDrawer } from "./claim-drawer";
import { ClaimForm } from "./claim-form";
import { ClaimsRegister } from "./claims-register";
import { DeclineClaimModal, MarkPaidModal } from "./decisions";
import { ExpenseTypes } from "./expense-types";
import { claimCount, claimLine } from "./expense-moments-copy";
import { OwnFigure } from "./own-figure";
import { Requests } from "./requests";

/**
 * Expenses: one address, and what is on it depends on who is looking.
 *
 * - **An approver** gets the claim that has waited longest, then what the
 *   company owes staff, then every claim.
 * - **Everybody else** gets what they are owed and their own claims. HR, who can
 *   see everybody's without deciding them, gets the whole list.
 *
 * What is owed is approved and unpaid. It is never added to what is waiting:
 * half of that may never be owed at all.
 */

type StatusFilter = "ALL" | ClaimStatus;

const STATE_LABEL: Record<ClaimStatus, string> = {
  SUBMITTED: "Waiting",
  APPROVED: "Owed",
  PAID: "Paid",
  DECLINED: "Declined",
};

/** Below this a list is read, not searched. */
const SEARCH_FROM = 9;

/** Owed claims shown before the rest are only counted. */
const OWED_SHOWN = 5;

export function ExpensesScreen({ view }: { view: "claims" | "types" }) {
  const { loading } = usePermissions();
  if (loading) {
    return (
      <LedgerPage>
        <PageBody>
          <Skeleton className="h-72 w-full" />
          <span className="sr-only">Loading</span>
        </PageBody>
      </LedgerPage>
    );
  }
  return view === "types" ? <ExpenseTypes /> : <Claims />;
}

function Claims() {
  const { isConnected } = useSession();
  const { can } = usePermissions();
  const canApprove = can("APPROVE_EXPENSES");
  const canFileForOthers = can("EDIT_RECORDS");
  const seesEverybody = canApprove || canFileForOthers || can("VIEW_SALARIES");

  const form = useOpened<Claim | "new">();
  const reading = useOpened<Claim>();
  const paying = useOpened<Claim>();
  const withdrawing = useOpened<Claim>();

  /* The dates are when the money went out, not when it was claimed: a receipt
     sent in April for a March taxi belongs to March. */
  const list = useListQuery<{
    status: StatusFilter;
    typeId: string;
    from: string;
    to: string;
  }>({
    filters: { status: "ALL", typeId: "", from: "", to: "" },
    sort: "incurredOn",
    order: "desc",
    pageSize: 25,
  });
  const { status, typeId, from, to } = list.filters;

  /* Archived kinds too: a claim can be on one that was retired since. */
  const { types } = useExpenseTypes(true);
  const register = useExpenseClaims("all", {
    page: list.page,
    pageSize: list.pageSize,
    ...(status === "ALL" ? {} : { status }),
    ...(typeId ? { typeId } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(list.params.q ? { q: list.params.q } : {}),
    ...(list.sort
      ? { sort: list.sort as "incurredOn" | "amount" | "createdAt" | "status" }
      : {}),
    order: list.order,
  });
  const queue = useExpenseClaims("pending", {}, canApprove);
  /* `?claim=<id>` is where My approvals sends somebody. One still waiting leads
     the page with its answers beside it; one already answered opens to be read. */
  const linkedId = useSearchParams().get("claim");
  const linked = useExpenseClaim(linkedId);
  const [linkClosed, setLinkClosed] = useState(false);
  const linkedWaits = linked?.status === "SUBMITTED" && canApprove;
  const waiting =
    linked && linkedWaits && !queue.claims.some(({ id }) => id === linked.id)
      ? [linked, ...queue.claims]
      : queue.claims;
  const owedList = useExpenseClaims(
    "all",
    { status: "APPROVED", pageSize: 50, sort: "incurredOn", order: "asc" },
    canApprove,
  );
  const summary = useExpenseSummary(canApprove);
  /* Unfiltered, so what somebody is owed does not move when they search. */
  const own = useExpenseClaims("mine", {}, !canApprove);

  const mine = (claim: Claim) => claim.employeeId === register.myEmployeeId;
  const needsReceipt = (claim: Claim) =>
    types.find((type) => type.id === claim.typeId)?.requiresReceipt === true;

  const applied: AppliedFilter[] = [
    ...(status !== "ALL"
      ? [
          {
            label: "Status",
            value: STATE_LABEL[status],
            onClear: () => list.setFilter("status", "ALL" as StatusFilter),
          },
        ]
      : []),
    ...(typeId
      ? [
          {
            label: "Kind",
            value: types.find((type) => type.id === typeId)?.name ?? "Selected",
            onClear: () => list.setFilter("typeId", ""),
          },
        ]
      : []),
    ...(from || to
      ? [
          {
            label: "Spent",
            value:
              from && to
                ? `${formatDay(from)} to ${formatDay(to)}`
                : from
                  ? `from ${formatDay(from)}`
                  : `to ${formatDay(to)}`,
            onClear: () => {
              list.setFilter("from", "");
              list.setFilter("to", "");
            },
          },
        ]
      : []),
  ];
  const narrowed = applied.length > 0 || list.params.q !== undefined;
  const nothingAtAll =
    !narrowed &&
    register.claims.length === 0 &&
    loadPhase({ loading: register.loading, error: register.error }) === "ready";
  const searchable =
    narrowed || list.search !== "" || (register.total ?? 0) >= SEARCH_FROM;

  const claimButton = (variant: "accent" | "outline") => (
    <Button
      variant={variant}
      {...(variant === "outline" ? { size: "sm" as const } : {})}
      onClick={() => form.show("new")}
    >
      {variant === "outline" && (
        <Plus aria-hidden="true" className="size-4 max-sm:hidden" />
      )}
      Claim an expense
    </Button>
  );

  /* From reading a claim to doing something with it. */
  const fromLink = linked && !linkedWaits && !linkClosed ? linked : null;
  const read = reading.about ?? fromLink;
  const closeRead = () => {
    setLinkClosed(true);
    reading.close();
  };
  const swap = (to: { show: (claim: Claim) => void }) => () => {
    if (!read) return;
    closeRead();
    to.show(read);
  };

  return (
    <LedgerPage>
      <PageHeader
        title="Expenses"
        meta={
          sourceNote(isConnected) && (
            <Badge tone="warning" size="sm" dot>
              {sourceNote(isConnected)}
            </Badge>
          )
        }
        action={
          <div className="flex items-center gap-2">
            {/* An empty list says it in the middle instead. */}
            {!nothingAtAll && claimButton(canApprove ? "outline" : "accent")}
            <RowActions
              label="More for expenses"
              items={[
                {
                  label: can("MANAGE_SETTINGS")
                    ? "Kinds of expense"
                    : "What you can claim",
                  href: "/payroll/expenses?view=types",
                },
              ]}
            />
          </div>
        }
      />
      <PageBody className="flex flex-col gap-10">
        <FeatureOffLine feature="expenses" />

        {canApprove ? (
          <>
            <LoadState
              loading={queue.loading}
              error={queue.error}
              subject="the claims waiting for you"
              onRetry={queue.reload}
              hasData={queue.claims.length > 0}
            >
              <Requests
                claims={waiting}
                firstId={linkedId}
                myEmployeeId={queue.myEmployeeId}
                needsReceipt={needsReceipt}
                onApprove={(claim) => queue.approve(claim.id)}
                onDecline={(claim, reason) => queue.decline(claim.id, reason)}
                onOpen={reading.show}
              />
            </LoadState>
            <Owed
              claims={owedList.claims}
              total={summary.outstanding}
              leads={
                !queue.loading &&
                !queue.claims.some((claim) => !mine(claim)) &&
                !queue.error
              }
              onPay={paying.show}
              onOpen={reading.show}
              onSeeAll={() => {
                list.clearFilters();
                list.setFilter("status", "APPROVED");
              }}
            />
          </>
        ) : (
          <OwnFigure own={own} />
        )}

        {nothingAtAll ? (
          <EmptyState
            art={<ApprovalMark state="resting" size={104} />}
            title={
              seesEverybody ? "Nobody has claimed anything" : "No claims yet"
            }
            action={claimButton("accent")}
          />
        ) : (
          <LedgerSection title={seesEverybody ? "All claims" : "Your claims"}>
            <div className="flex flex-col gap-4">
              {searchable && (
                <FilterBar
                  search={list.search}
                  onSearchChange={list.setSearch}
                  searchPlaceholder="Search what it was for"
                  searchLabel="Search claims by what they were for"
                  applied={applied}
                  onClearAll={list.clearFilters}
                >
                  <Field label="Status">
                    <Select
                      value={status}
                      onChange={(event) =>
                        list.setFilter(
                          "status",
                          event.target.value as StatusFilter,
                        )
                      }
                    >
                      <option value="ALL">Any</option>
                      {Object.entries(STATE_LABEL).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Kind of expense">
                    <Select
                      value={typeId}
                      onChange={(event) =>
                        list.setFilter("typeId", event.target.value)
                      }
                    >
                      <option value="">Every kind</option>
                      {types.map((type) => (
                        <option key={type.id} value={type.id}>
                          {type.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Spent from">
                    <Input
                      type="date"
                      value={from}
                      max={to || undefined}
                      onChange={(event) =>
                        list.setFilter("from", event.target.value)
                      }
                    />
                  </Field>
                  <Field label="Spent to">
                    <Input
                      type="date"
                      value={to}
                      min={from || undefined}
                      onChange={(event) =>
                        list.setFilter("to", event.target.value)
                      }
                    />
                  </Field>
                </FilterBar>
              )}
              <ClaimsRegister
                claims={register.claims}
                loading={register.loading}
                error={register.error}
                onRetry={register.reload}
                showWho={seesEverybody}
                onOpen={reading.show}
                paging={{
                  sort: list.sort,
                  order: list.order,
                  onSort: list.toggleSort,
                  page: list.page,
                  pageSize: list.pageSize,
                  total: register.total,
                  onPageChange: list.setPage,
                }}
                empty={
                  <EmptyState
                    compact
                    title="Nothing matches that"
                    action={
                      <Button
                        onClick={() => {
                          list.clearFilters();
                          list.setSearch("");
                        }}
                      >
                        Clear search
                      </Button>
                    }
                  />
                }
              />
            </div>
          </LedgerSection>
        )}
      </PageBody>

      {form.about && (
        <ClaimForm
          key={`form-${String(form.key)}`}
          open={form.open}
          types={types}
          claim={form.about === "new" ? undefined : form.about}
          canFileForOthers={canFileForOthers}
          onClose={form.close}
          onSubmit={async (input) => {
            await register.submit(input);
          }}
          onEdit={async (id, input) => {
            await register.edit(id, input);
          }}
        />
      )}
      {read && (
        <ClaimDrawer
          key={`claim-${String(reading.key)}`}
          open={reading.about ? reading.open : true}
          claim={read}
          own={mine(read)}
          needsReceipt={needsReceipt(read)}
          onClose={closeRead}
          onChange={read.editable && mine(read) ? swap(form) : undefined}
          onWithdraw={
            read.editable && mine(read) && canApprove
              ? swap(withdrawing)
              : undefined
          }
          onMarkPaid={read.outstanding && canApprove ? swap(paying) : undefined}
        />
      )}
      {paying.about && (
        <MarkPaidModal
          key={`pay-${String(paying.key)}`}
          open={paying.open}
          claim={paying.about}
          onMarkPaid={async (paidOn) => {
            if (paying.about) await register.markPaid(paying.about.id, paidOn);
          }}
          onClose={paying.close}
        />
      )}
      {withdrawing.about && (
        <DeclineClaimModal
          key={`withdraw-${String(withdrawing.key)}`}
          open={withdrawing.open}
          claim={withdrawing.about}
          own
          onDecline={async (reason) => {
            if (withdrawing.about) {
              await register.decline(withdrawing.about.id, reason);
            }
          }}
          onClose={withdrawing.close}
        />
      )}
    </LedgerPage>
  );
}

/* ------------------------------------------------------------ owed to staff */

/** Approved and not paid: money the company owes, and to whom. */
function Owed({
  claims,
  total,
  leads,
  onPay,
  onOpen,
  onSeeAll,
}: {
  claims: readonly Claim[];
  /** The API's own total, which is not added up from the rows here. */
  total: { claimCount: number; amount: number };
  /** Nothing is waiting for a decision, so this is what the page is about. */
  leads: boolean;
  onPay: (claim: Claim) => void;
  onOpen: (claim: Claim) => void;
  onSeeAll: () => void;
}) {
  if (total.claimCount === 0 || claims.length === 0) return null;
  const shown = claims.slice(0, OWED_SHOWN);
  const rows = (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {shown.map((claim) => (
          <li
            key={claim.id}
            className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3"
          >
            <Avatar
              name={claim.employeeName}
              employeeId={claim.employeeId}
              size="sm"
              tone="accent"
            />
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onOpen(claim)}
                className="text-left text-body-sm font-medium text-ink underline-offset-4 hover:underline"
              >
                {claim.employeeName}
              </button>
              <p className="truncate text-meta text-muted">
                {claimLine(claim)}
              </p>
              <Money
                amount={claim.amount}
                decimals
                className="text-body-sm sm:hidden"
              />
            </div>
            <Money amount={claim.amount} decimals className="max-sm:hidden" />
            <Button variant="outline" size="sm" onClick={() => onPay(claim)}>
              Mark as paid
            </Button>
          </li>
        ))}
      </ul>
      {total.claimCount > shown.length && (
        <Button variant="ghost" size="sm" className="mt-3" onClick={onSeeAll}>
          See all {total.claimCount}
        </Button>
      )}
    </>
  );
  const when = <span>Goes out with the next payroll</span>;

  if (leads) {
    return (
      <div className="flex flex-col gap-6">
        <LedgerHead
          title="Owed to staff"
          figure={
            <Money amount={total.amount} decimals quietKobo size="figure" />
          }
          subline={
            <>
              <StatusLine tone="moving" strong>
                {claimCount(total.claimCount)} approved
              </StatusLine>
              {when}
            </>
          }
        />
        {rows}
      </div>
    );
  }
  return (
    <LedgerSection
      title="Owed to staff"
      action={
        <p className="flex flex-wrap items-baseline gap-x-3 text-body-sm text-muted">
          {when}
          <Money amount={total.amount} decimals size="inherit" />
        </p>
      }
    >
      {rows}
    </LedgerSection>
  );
}
