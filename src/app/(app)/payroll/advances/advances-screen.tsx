"use client";

import { useState } from "react";
import { Banknote, Settings2 } from "lucide-react";
import {
  ApprovalMark,
  Avatar,
  Button,
  EmptyState,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  Money,
  RowActions,
  Skeleton,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  Tabs,
  rowClick,
  useToast,
} from "@/components/ui";
import { RequestQueue } from "@/components/payroll/request-queue";
import { useOpened } from "@/components/payroll/use-opened";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import type { ApiAdvance } from "@/lib/api/advances";
import {
  useAdvanceMutations,
  useAdvancePolicy,
  useAdvances,
  useMyAdvance,
  type Read,
} from "@/lib/store/advances";
import { useUrlTab } from "@/hooks/use-url-tab";
import { useCan } from "@/lib/permissions";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { dayIn, formatDay } from "@/lib/time";
import {
  ADVANCE_STATUS,
  advanceApprovedTitle,
  money,
} from "./advance-moments-copy";
import { AdvanceDrawer } from "./advance-drawer";
import { AskForm } from "./ask-form";
import { ConfirmAdvance, DeclineAdvanceModal } from "./decisions";
import { OwnPay, isOpen } from "./own-pay";
import { PayEarlySettings } from "./settings-dialog";
import { PAY_EARLY_TABS, type PayEarlyTab } from "./tabs";

/**
 * Drawing pay already earned, before payday.
 *
 * - **Earned**: one figure, what they can draw, or where the last one they
 *   asked for has got to.
 * - **Waiting on you**, for an approver (`APPROVE_LOANS`): the request that has
 *   waited longest, then what is approved and still to be sent. It opens first
 *   when something is there.
 * - **All requests**, or your own.
 *
 * ## Approved is not paid
 *
 * Approving signs it off; no money has moved. "Mark as paid" is a separate
 * press, for once somebody has sent it, and payroll takes back only what has
 * been marked as paid.
 */
export function AdvancesScreen({
  asked = null,
}: {
  /** The tab a link asked for. */
  asked?: PayEarlyTab | null;
}) {
  const canDecide = useCan("APPROVE_LOANS");
  const canSetPolicy = useCan("MANAGE_PAY_STRUCTURE");
  const { employeeId } = useSession();

  const mine = useKept(useMyAdvance());
  const waiting = useKept(useAdvances("REQUESTED"));
  const all = useKept(useAdvances());
  const policy = useAdvancePolicy();
  const mutations = useAdvanceMutations();
  const toast = useToast();

  const [tab, changeTab] = useUrlTab<PayEarlyTab | "auto">(
    asked ?? "auto",
    PAY_EARLY_TABS,
  );
  const [opensOn, setOpensOn] = useState<PayEarlyTab | null>(null);

  const asking = useOpened<true>();
  const settings = useOpened<{ switchOn: boolean }>();
  const reading = useOpened<ApiAdvance>();
  const withdrawing = useOpened<ApiAdvance>();
  const paying = useOpened<ApiAdvance>();

  const reloadAll = () => {
    mine.reload();
    waiting.reload();
    all.reload();
  };

  if (!mine.available) {
    return (
      <LedgerPage>
        <PageHeader title="Pay early" />
        <PageBody>
          <EmptyState
            plain
            icon={<Banknote aria-hidden="true" />}
            title="Pay early is not in the demo"
          />
        </PageBody>
      </LedgerPage>
    );
  }

  const isOwn = (advance: ApiAdvance) =>
    employeeId !== null && advance.employeeId === employeeId;
  const canPay = (advance: ApiAdvance) =>
    canDecide && advance.status === "APPROVED";
  const canWithdraw = (advance: ApiAdvance) =>
    advance.status === "REQUESTED" && isOwn(advance);

  const requests = canDecide ? (waiting.data ?? []) : [];
  const leads = requests.some((advance) => !isOwn(advance));
  const toSend = (all.data ?? []).filter(canPay);
  const current = (all.data ?? []).find(
    (advance) => isOwn(advance) && isOpen(advance),
  );
  /* The one that leads somebody's own page is not listed again under it. */
  const cannotDraw = mine.data?.eligibility.refusal != null;
  const listed = (all.data ?? []).filter(
    (advance) => canDecide || !cannotDraw || advance !== current,
  );

  /* Opened with no tab asked for, an approver lands on what waits for them. It
     is settled once, so answering the last one does not move them away. */
  const settled =
    !canDecide ||
    ((waiting.data !== null || waiting.error !== null) &&
      (all.data !== null || all.error !== null));
  if (opensOn === null && settled)
    setOpensOn(leads || toSend.length > 0 ? "waiting" : "earned");
  const items = [
    { id: "earned", label: "Earned" },
    ...(canDecide
      ? [
          {
            id: "waiting",
            label: "Waiting on you",
            ...(requests.length + toSend.length > 0
              ? { count: requests.length + toSend.length }
              : {}),
          },
        ]
      : []),
    ...(canDecide || listed.length > 0
      ? [{ id: "all", label: canDecide ? "All requests" : "Your requests" }]
      : []),
  ];
  const wanted = tab === "auto" ? opensOn : tab;
  const shown =
    wanted === null || items.some((item) => item.id === wanted)
      ? wanted
      : "earned";

  const read = reading.about;
  const swap = (to: { show: (advance: ApiAdvance) => void }) => () => {
    if (!read) return;
    reading.close();
    to.show(read);
  };

  return (
    <LedgerPage>
      <PageHeader
        title="Pay early"
        action={
          canSetPolicy && (
            <RowActions
              label="More for pay early"
              items={[
                {
                  label: "Pay early settings",
                  icon: <Settings2 aria-hidden="true" />,
                  onSelect: () => settings.show({ switchOn: false }),
                },
              ]}
            />
          )
        }
        tabs={
          items.length > 1 && (
            <Tabs
              look="plain"
              items={items}
              value={shown ?? "earned"}
              onChange={changeTab}
            />
          )
        }
      />
      <PageBody className="flex flex-col gap-10">
        {shown === null && <Skeleton className="h-40 w-full" />}
        {shown === "waiting" && (
          <LoadState
            loading={waiting.loading}
            error={waiting.error}
            subject="the requests waiting for you"
            onRetry={waiting.reload}
            hasData={waiting.data !== null}
            skeleton="list"
          >
            {requests.length === 0 && toSend.length === 0 && (
              <EmptyState
                art={<ApprovalMark state="resting" size={104} />}
                title="Nothing is waiting for you"
              />
            )}
            <RequestQueue
              approveLabel="Approve request"
              requests={[...requests]
                .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt))
                .map((advance) => ({
                  id: advance.id,
                  item: advance,
                  name: advance.employeeName,
                  employeeId: advance.employeeId,
                  amount: advance.amountKobo / 100,
                  title: `${advance.employeeName} asked for pay early`,
                  facts: [
                    `${money(advance.earnedAtRequestKobo)} earned when they asked`,
                    `could draw up to ${money(advance.capAtRequestKobo)}`,
                  ],
                  own: isOwn(advance),
                }))}
              onApprove={async (advance) => {
                await mutations.approve(advance.id);
                reloadAll();
                toast.push({
                  tone: "success",
                  title: advanceApprovedTitle(advance),
                });
              }}
              onOpen={reading.show}
              decline={({ item, own, open, onDone, onClose }) =>
                own ? (
                  <Withdraw
                    open={open}
                    advance={item}
                    onDone={() => {
                      onDone();
                      reloadAll();
                    }}
                    onClose={onClose}
                  />
                ) : (
                  <DeclineAdvanceModal
                    open={open}
                    advance={item}
                    onDecline={async (reason) => {
                      await mutations.decline(item.id, reason);
                      onDone();
                      reloadAll();
                    }}
                    onClose={onClose}
                  />
                )
              }
            />
          </LoadState>
        )}

        {shown === "waiting" && toSend.length > 0 && (
          <LedgerSection title="Approved, not sent yet">
            <ul className="divide-y divide-line border-y border-line">
              {toSend.map((advance) => (
                <li
                  key={advance.id}
                  className="flex items-center gap-x-5 gap-y-2 py-3"
                >
                  <Avatar
                    name={advance.employeeName}
                    employeeId={advance.employeeId}
                    size="sm"
                    tone="accent"
                  />
                  <div className="flex min-w-0 flex-1 gap-x-5 max-sm:flex-col sm:items-center">
                    <button
                      type="button"
                      onClick={() => reading.show(advance)}
                      className="min-w-0 flex-1 text-left text-body-sm font-medium text-ink underline-offset-4 hover:underline"
                    >
                      {advance.employeeName}
                    </button>
                    <Money amount={advance.amountKobo / 100} decimals />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => paying.show(advance)}
                  >
                    Mark as paid
                  </Button>
                </li>
              ))}
            </ul>
          </LedgerSection>
        )}

        {shown === "earned" && (
          <LoadState
            loading={mine.loading}
            error={mine.error}
            subject="what you have earned"
            onRetry={mine.reload}
            hasData={mine.data !== null}
            skeleton="detail"
          >
            {mine.data && (
              <OwnPay
                earned={mine.data.earned}
                eligibility={mine.data.eligibility}
                current={current}
                compact={false}
                onAsk={() => asking.show(true)}
                onSwitchOn={
                  canSetPolicy &&
                  !mine.data.eligibility.enabled &&
                  policy.data?.allowedByPlatform !== false
                    ? () => settings.show({ switchOn: true })
                    : undefined
                }
                onWithdraw={withdrawing.show}
              />
            )}
          </LoadState>
        )}

        {shown === "all" && (
          <LoadState
            loading={all.loading}
            error={all.error}
            subject="the requests"
            onRetry={all.reload}
            hasData={all.data !== null}
            skeleton="table"
          >
            {listed.length > 0 ? (
              <Register
                title={canDecide ? "All requests" : "Your requests"}
                rows={listed}
                showWho={canDecide}
                onOpen={reading.show}
              />
            ) : (
              canDecide && (
                <EmptyState
                  art={<ApprovalMark state="resting" size={104} />}
                  title="Nobody has asked for pay early"
                />
              )
            )}
          </LoadState>
        )}
      </PageBody>

      {asking.about && mine.data && (
        <AskForm
          key={`ask-${String(asking.key)}`}
          open={asking.open}
          eligibility={mine.data.eligibility}
          onClose={asking.close}
          onDone={() => {
            asking.close();
            reloadAll();
          }}
        />
      )}
      {read && (
        <AdvanceDrawer
          key={`read-${String(reading.key)}`}
          open={reading.open}
          advance={read}
          own={isOwn(read)}
          onWithdraw={canWithdraw(read) ? swap(withdrawing) : undefined}
          onMarkPaid={canPay(read) ? swap(paying) : undefined}
          onClose={reading.close}
        />
      )}
      {withdrawing.about && (
        <Withdraw
          key={`withdraw-${String(withdrawing.key)}`}
          open={withdrawing.open}
          advance={withdrawing.about}
          onDone={reloadAll}
          onClose={withdrawing.close}
        />
      )}
      {paying.about && (
        <ConfirmAdvance
          key={`pay-${String(paying.key)}`}
          open={paying.open}
          title={`Has ${paying.about.employeeName} been paid?`}
          body={`Mark ${money(paying.about.amountKobo)} as paid once it has been sent. ${money(paying.about.outstandingKobo)} then comes off their next payslip.`}
          confirmLabel="Mark as paid"
          onConfirm={async () => {
            if (paying.about) await mutations.markPaid(paying.about.id);
            reloadAll();
          }}
          onClose={paying.close}
        />
      )}
      {settings.about && (
        <PayEarlySettings
          key={`settings-${String(settings.key)}`}
          open={settings.open}
          switchOn={settings.about.switchOn}
          onClose={settings.close}
          onSaved={() => {
            settings.close();
            policy.reload();
            reloadAll();
          }}
        />
      )}
    </LedgerPage>
  );
}

/**
 * Keeps the last answer while the next one is on its way, so a decision does
 * not blank the page it was made on. A failure still replaces it.
 */
function useKept<T>(read: Read<T>): Read<T> {
  const [last, setLast] = useState<T | null>(read.data);
  if (read.data !== null && read.data !== last) setLast(read.data);
  return { ...read, data: read.error ? null : (read.data ?? last) };
}

/** Only your own, and only while nobody has decided it. */
function Withdraw({
  open,
  advance,
  onDone,
  onClose,
}: {
  open: boolean;
  advance: ApiAdvance;
  onDone: () => void;
  onClose: () => void;
}) {
  const mutations = useAdvanceMutations();
  return (
    <ConfirmAdvance
      open={open}
      title="Withdraw your request?"
      body="Nobody will decide it. You can ask again."
      confirmLabel="Withdraw"
      onConfirm={async () => {
        await mutations.cancel(advance.id);
        onDone();
      }}
      onClose={onClose}
    />
  );
}

function Register({
  title,
  rows,
  showWho,
  onOpen,
}: {
  title: string;
  rows: readonly ApiAdvance[];
  showWho: boolean;
  onOpen: (advance: ApiAdvance) => void;
}) {
  const timeZone = useOrgTimezone();
  return (
    <TableWrap caption={title} className={LEDGER_TABLE}>
      <THead>
        <TH>{showWho ? "Person" : "Asked"}</TH>
        {showWho && <TH className="max-sm:hidden">Asked</TH>}
        <TH align="right" className="max-sm:pr-0">
          Amount
        </TH>
        <TH className="max-sm:hidden">Status</TH>
      </THead>
      <TBody>
        {rows.map((advance) => {
          const asked = formatDay(dayIn(advance.requestedAt, timeZone));
          const [tone, label] = ADVANCE_STATUS[advance.status];
          return (
            <TR
              key={advance.id}
              interactive
              onClick={rowClick(() => onOpen(advance))}
            >
              <TDPrimary
                {...(showWho
                  ? {
                      avatar: advance.employeeName,
                      avatarTone: "accent" as const,
                    }
                  : {})}
                title={
                  <button
                    type="button"
                    onClick={() => onOpen(advance)}
                    className="text-left font-medium text-ink underline-offset-4 hover:underline"
                  >
                    {showWho ? advance.employeeName : asked}
                  </button>
                }
              />
              {showWho && <TD className="max-sm:hidden">{asked}</TD>}
              <TD align="right" className="max-sm:pr-0">
                <Money amount={advance.amountKobo / 100} decimals />
                <span className="block sm:hidden">
                  <StatusLine tone={tone}>{label}</StatusLine>
                </span>
              </TD>
              <TD className="max-sm:hidden">
                <StatusLine tone={tone}>{label}</StatusLine>
              </TD>
            </TR>
          );
        })}
      </TBody>
    </TableWrap>
  );
}
