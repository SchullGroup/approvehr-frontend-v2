"use client";

import { useState } from "react";
import { Banknote, Info, TriangleAlert, Wallet } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  Money,
  Spinner,
  Stat,
  StatGrid,
  SuccessMoment,
  Textarea,
  useToast,
  Tabs,
  type TabItem,
  LoadState,
  Illustration,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { formatMoney, moneyHiddenNow } from "@/components/ui/money-format";
import { DecidedCard } from "@/components/payroll/decided-card";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import {
  STATUS_LABELS,
  type ApiAdvance,
  type ApiAdvanceStatus,
} from "@/lib/api/advances";
import {
  useAdvanceMutations,
  useAdvancePolicy,
  useAdvances,
  useMyAdvance,
} from "@/lib/store/advances";
import { useCan } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import {
  advanceApprovedCopy,
  advanceDeclinedToast,
  advanceRequestedCopy,
  policySavedToast,
  type MomentCopy,
} from "./advance-moments-copy";

/**
 * Earned wage access: drawing pay you have already earned.
 *
 * ## Three sentences from the API that must reach the screen
 *
 * The earned figure is an **estimate** worked out from days at work — it knows
 * nothing about a bonus or leave taken later. The money comes out of the
 * **company's own wallet** before payday. And a **fee** may bring this under
 * lending rules. All three are the API's own words, rendered where the decision
 * is made rather than in a settings page nobody opens.
 *
 * ## Null is not zero
 *
 * Somebody with no salary on their record has `earnedKobo: null`. That renders
 * as the API's own refusal — "there is no salary on your record yet" — never as
 * ₦0.00, which would tell them they had earned nothing when the truth is that
 * nobody has recorded what they earn.
 *
 * ## Approved is not paid, and the screen says which
 *
 * `APPROVED` means somebody signed it off; the money has not moved. Marking it
 * paid is a separate press, and it exists precisely so nobody can mistake a
 * signature for a transfer.
 */

const TONE: Record<
  ApiAdvanceStatus,
  "warning" | "info" | "success" | "danger" | "neutral"
> = {
  REQUESTED: "warning",
  APPROVED: "info",
  PAID: "success",
  DECLINED: "danger",
  CANCELLED: "neutral",
  RECOVERED: "neutral",
};

type AdvanceTab = "earned" | "waiting" | "history";

export function AdvancesScreen() {
  const canDecide = useCan("APPROVE_LOANS");
  const canSetPolicy = useCan("MANAGE_PAY_STRUCTURE");

  const mine = useMyAdvance();
  const waiting = useAdvances("REQUESTED");
  const all = useAdvances();
  const policy = useAdvancePolicy();
  const [asking, setAsking] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  /* The advance just approved, kept above the queue until the next decision
     replaces it or it is closed. It lives here and not in `Waiting`, which
     returns nothing while the queue reloads and would take the card with it. */
  const [approved, setApproved] = useState<{
    advance: ApiAdvance;
    n: number;
  } | null>(null);

  const [tab, setTab] = useState<AdvanceTab>("earned");
  const tabItems: TabItem[] = [
    { id: "earned", label: "Earned" },
    ...(canDecide
      ? [
          {
            id: "waiting",
            label: "Waiting on you",
            ...(waiting.data && waiting.data.length > 0
              ? { count: waiting.data.length }
              : {}),
          },
        ]
      : []),
    { id: "history", label: "Advances" },
  ];

  const reloadAll = () => {
    mine.reload();
    waiting.reload();
    all.reload();
  };

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/payroll", label: "Payroll" }]}
        title="Pay early"
        meta={
          <span className="text-meta text-faint">
            Draw pay you have already earned, before payday.
          </span>
        }
        action={
          canSetPolicy && policy.available ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setPolicyOpen(true)}
            >
              How it works here
            </Button>
          ) : undefined
        }
      />
      <PageBody>
        {!mine.available ? (
          <Callout tone="info" title="This needs the API">
            {mine.refusal}
          </Callout>
        ) : (
          <Tabs
            items={tabItems}
            value={tab}
            onChange={(next) => setTab(next as AdvanceTab)}
          >
            {tab === "earned" && (
              <Mine read={mine} onAsk={() => setAsking(true)} />
            )}
            {tab === "waiting" && canDecide && (
              <div className="flex flex-col gap-6">
                {approved && (
                  <DecidedCard
                    key={approved.n}
                    {...advanceApprovedCopy(approved.advance)}
                    onDismiss={() => setApproved(null)}
                  />
                )}
                <Waiting
                  read={waiting}
                  onChanged={reloadAll}
                  onApproved={(advance) =>
                    setApproved((current) => ({
                      advance,
                      n: (current?.n ?? 0) + 1,
                    }))
                  }
                />
              </div>
            )}
            {tab === "history" && <History read={all} />}
          </Tabs>
        )}
      </PageBody>
      {/* `mine.data` is a data-readiness guard, not an open/close one: the
          button that sets `asking` only ever renders once `mine.data` exists.
          `open` is the real, independent open/close signal, so `AskDialog`
          stays mounted (able to play its own exit animation) across an
          open/close cycle instead of being torn down with the rest of the
          subtree the instant `asking` goes false. */}
      {mine.data && (
        <AskDialog
          availableKobo={mine.data.eligibility.availableKobo ?? 0}
          minKobo={mine.data.eligibility.minAmountKobo}
          feeKobo={mine.data.eligibility.feeKobo}
          open={asking}
          onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            reloadAll();
          }}
        />
      )}
      <PolicyDialog
        open={policyOpen}
        onClose={() => setPolicyOpen(false)}
        onDone={() => {
          setPolicyOpen(false);
          policy.reload();
          reloadAll();
        }}
      />
    </>
  );
}

function Mine({
  read,
  onAsk,
}: {
  read: ReturnType<typeof useMyAdvance>;
  onAsk: () => void;
}) {
  /* The one loading and failure rule, as a gate: skeleton while it asks, the
     failure card after it could not, and only a read that has answered goes on
     to say what has been earned. */
  if (read.error || read.loading || !read.data) {
    return (
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="what you have earned"
        onRetry={read.reload}
        skeleton="detail"
      >
        {null}
      </LoadState>
    );
  }

  const { earned, eligibility } = read.data;

  return (
    <Card>
      <CardHeader
        level={2}
        title="What you have earned this month"
        description={`${String(earned.daysEarned)} of ${String(earned.workingDaysInMonth)} working days, to ${earned.asOf}.`}
        action={
          /* Absent, not present-and-refusing. `refusal` is the API's own
             sentence and it is rendered below either way. */
          eligibility.refusal === null ? (
            <Button size="sm" variant="accent" onClick={onAsk}>
              <Banknote aria-hidden="true" className="size-4" />
              Draw some of it
            </Button>
          ) : (
            /* The API's own sentence says why not, one hover away. */
            <InfoTooltip
              id="advance-refusal"
              label="Why pay early is not available"
              text={eligibility.refusal}
            />
          )
        }
      />
      <CardBody className="flex flex-col gap-4">
        <StatGrid columns={3}>
          <Stat
            label="Earned so far"
            value={
              /* Null is not zero. No salary on file is a missing fact about the
                 company's data, not a person who has earned nothing. */
              earned.earnedKobo === null ? (
                <span className="text-faint">—</span>
              ) : (
                <Money amount={earned.earnedKobo / 100} decimals size="xl" />
              )
            }
            hint={
              earned.unpaidDaysSoFar > 0
                ? `${String(earned.unpaidDaysSoFar)} unpaid ${earned.unpaidDaysSoFar === 1 ? "day" : "days"} taken off`
                : undefined
            }
          />
          <Stat
            label="You can draw up to"
            value={
              eligibility.capKobo === null ? (
                <span className="text-faint">—</span>
              ) : (
                <Money amount={eligibility.capKobo / 100} decimals size="xl" />
              )
            }
          />
          <Stat
            label="Available now"
            value={
              eligibility.availableKobo === null ? (
                <span className="text-faint">—</span>
              ) : (
                <Money
                  amount={eligibility.availableKobo / 100}
                  decimals
                  size="xl"
                />
              )
            }
            hint={
              eligibility.outstandingKobo > 0
                ? "after what you have already drawn"
                : undefined
            }
          />
        </StatGrid>

        <Callout
          tone="info"
          title="This is an estimate"
          icon={<Info aria-hidden="true" />}
        >
          {eligibility.estimateNotice}
        </Callout>
      </CardBody>
    </Card>
  );
}

function Waiting({
  read,
  onChanged,
  onApproved,
}: {
  read: ReturnType<typeof useAdvances>;
  onChanged: () => void;
  /** Told the advance as approved, so the screen can say what was approved. */
  onApproved: (advance: ApiAdvance) => void;
}) {
  const mutations = useAdvanceMutations();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState<ApiAdvance | null>(null);

  /* Was `return null` for all three of these, so a failed read drew nothing at
     all: no card, no reason, no retry. */
  if (read.error || read.loading || !read.data) {
    return (
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="the advances waiting on you"
        onRetry={read.reload}
        skeleton="list"
      >
        {null}
      </LoadState>
    );
  }
  if (read.data.length === 0) {
    return (
      <Callout tone="success" title="Nothing waiting on you">
        No advance is waiting for a decision.
      </Callout>
    );
  }

  /* No toast on success: the card above this one says what was approved. */
  const approve = async (advance: ApiAdvance) => {
    setBusy(true);
    try {
      const approved = await mutations.approve(advance.id);
      onApproved(approved);
      onChanged();
    } catch (error) {
      toast.push({
        tone: "danger",
        title:
          error instanceof ApiError ? error.message : "Something went wrong.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        level={2}
        title="Waiting on you"
        description="Approving one moves the company's money before payday. It comes back off their payslip."
      />
      <CardBody className="flex flex-col gap-3">
        {read.data.map((advance) => (
          <div
            key={advance.id}
            className="flex flex-wrap items-center gap-3 border-b border-line pb-3 last:border-0"
          >
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-medium text-body">
                {advance.employeeName}
              </p>
              <p className="text-meta text-faint">
                Had earned{" "}
                <Money amount={advance.earnedAtRequestKobo / 100} decimals />{" "}
                when they asked · cap was{" "}
                <Money amount={advance.capAtRequestKobo / 100} decimals />
              </p>
            </div>
            <Money amount={advance.amountKobo / 100} decimals size="lg" />
            <Button
              variant="approve"
              size="sm"
              loading={busy}
              onClick={() => void approve(advance)}
            >
              Approve
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => setDeclining(advance)}
            >
              Decline
            </Button>
          </div>
        ))}
      </CardBody>
      <DeclineDialog
        advance={declining}
        onClose={() => setDeclining(null)}
        onDone={() => {
          setDeclining(null);
          onChanged();
        }}
      />
    </Card>
  );
}

function History({ read }: { read: ReturnType<typeof useAdvances> }) {
  const mutations = useAdvanceMutations();
  const canDecide = useCan("APPROVE_LOANS");
  const { employeeId } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  /* Your own request, while nobody has decided it, can be taken back (L3). The
     API allows exactly that and nothing more, so the button is offered on
     exactly those rows. */
  const [withdrawing, setWithdrawing] = useState<ApiAdvance | null>(null);
  const [withdrawBusy, setWithdrawBusy] = useState(false);

  async function withdraw() {
    if (!withdrawing) return;
    setWithdrawBusy(true);
    try {
      await mutations.cancel(withdrawing.id);
      toast.push({ tone: "success", title: "Request withdrawn" });
      setWithdrawing(null);
      read.reload();
    } catch (error) {
      toast.push({
        tone: "danger",
        title:
          error instanceof ApiError ? error.message : "Could not withdraw it.",
      });
    } finally {
      setWithdrawBusy(false);
    }
  }

  if (read.error || read.loading || !read.data) {
    return (
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="the advances"
        onRetry={read.reload}
        skeleton="list"
      >
        {null}
      </LoadState>
    );
  }
  if (read.data.length === 0) {
    return (
      <EmptyState
        icon={<Banknote aria-hidden="true" />}
        title="Nothing drawn yet"
        description="An advance taken here appears with what is still to come off a payslip."
      />
    );
  }

  return (
    <Card>
      <CardHeader level={2} title="Advances" description="Newest first." />
      <CardBody className="flex flex-col gap-3">
        {read.data.map((advance) => (
          <div
            key={advance.id}
            className="flex flex-wrap items-center gap-3 border-b border-line pb-3 last:border-0"
          >
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-medium text-body">
                {advance.employeeName}
                <span className="ml-2 text-meta text-faint">
                  {advance.period.slice(0, 7)}
                </span>
              </p>
              {advance.declineReason && (
                <p className="text-meta text-faint">{advance.declineReason}</p>
              )}
              {advance.outstandingKobo > 0 &&
                advance.status !== "REQUESTED" &&
                advance.status !== "DECLINED" &&
                advance.status !== "CANCELLED" && (
                  <p className="text-meta text-faint">
                    <Money amount={advance.outstandingKobo / 100} decimals />{" "}
                    still to come off a payslip
                  </p>
                )}
            </div>
            <Money amount={advance.amountKobo / 100} decimals />
            <Badge tone={TONE[advance.status]} size="sm" dot>
              {STATUS_LABELS[advance.status]}
            </Badge>
            {advance.status === "REQUESTED" &&
              employeeId !== null &&
              advance.employeeId === employeeId && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setWithdrawing(advance)}
                >
                  Withdraw
                </Button>
              )}
            {/* Approved is not paid. Marking it paid is its own press, so a
                signature cannot be mistaken for a transfer. */}
            {canDecide && advance.status === "APPROVED" && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    try {
                      await mutations.markPaid(advance.id);
                      toast.push({
                        tone: "success",
                        title: "Recorded as paid",
                      });
                      read.reload();
                    } catch (error) {
                      toast.push({
                        tone: "danger",
                        title:
                          error instanceof ApiError
                            ? error.message
                            : "Could not record it.",
                      });
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                The money has gone
              </Button>
            )}
          </div>
        ))}
      </CardBody>
      <ConfirmDialog
        open={withdrawing !== null}
        onClose={() => setWithdrawing(null)}
        onConfirm={() => void withdraw()}
        tone="danger"
        confirmLabel="Withdraw request"
        loading={withdrawBusy}
        title="Withdraw this request?"
        body={
          <p>
            Nobody will decide it and nothing is paid early. You can ask again
            while there is pay you have earned.
          </p>
        }
      />
    </Card>
  );
}

/**
 * Asking for pay early.
 *
 * ## It says what it sent before it closes
 *
 * This used to toast "Asked for" — a fragment — and shut. The dialog stays now
 * and turns into a statement of what was asked and what has to happen next,
 * which is the thing somebody about to rely on this money wants to read. The
 * figures come from the advance the API answered with.
 *
 * The screen is told only when the dialog is closed (`onDone`), not when the
 * request lands: telling it reloads what is behind the dialog, and `AskDialog`
 * is mounted only while that data is present, so doing it early would take the
 * statement away the moment it appeared.
 */
function AskDialog({
  availableKobo,
  minKobo,
  feeKobo,
  open,
  onClose,
  onDone,
}: {
  availableKobo: number;
  minKobo: number;
  feeKobo: number;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useAdvanceMutations();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /* What was just asked for. While it is set the dialog shows it in place of
     the form. */
  const [sent, setSent] = useState<MomentCopy | null>(null);

  /* Opening it again after a request went in starts a clean form, because the
     old answer belongs to a request that exists now. */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && sent) {
      setSent(null);
      setAmount("");
    }
  }

  const kobo = Math.round((Number(amount.replace(/,/g, "")) || 0) * 100);

  return (
    <Modal
      open={open}
      /* Once it has gone in, every way out means "done": the request exists
         whichever one they use, and the screen behind needs to hear. */
      onClose={sent ? onDone : onClose}
      title="Draw pay early"
      description={sent ? undefined : "It comes off your next payslip."}
      footer={
        sent ? undefined : (
          <div className="flex items-center gap-2">
            <Button
              variant="accent"
              loading={busy}
              disabled={kobo <= 0}
              onClick={() => {
                void (async () => {
                  setBusy(true);
                  setFailure(null);
                  try {
                    const advance = await mutations.request(kobo);
                    setSent(advanceRequestedCopy(advance));
                  } catch (error) {
                    setFailure(
                      error instanceof ApiError
                        ? error.message
                        : "Something went wrong. Try again.",
                    );
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              Ask for it
            </Button>
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
          </div>
        )
      }
    >
      {sent ? (
        <SuccessMoment
          /* Under the dialog's own `h2`, not beside it. */
          headingLevel={3}
          align="center"
          art={<Illustration name="on-phone" height={128} />}
          /* The button that was just pressed has left with the footer, so
             focus goes to what replaced it. */
          focusHeading
          title={sent.title}
          lead={sent.lead}
          details={sent.details}
          actions={
            <Button variant="accent" onClick={onDone}>
              Done
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <Field
            label="How much"
            help={`Between ${formatMoney(minKobo / 100)} and ${formatMoney(availableKobo / 100)}.`}
          >
            <Input
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder={
                moneyHiddenNow() ? "" : String(Math.floor(availableKobo / 100))
              }
            />
          </Field>

          {kobo > 0 && (
            <p className="text-body-sm text-body">
              Your next payslip will be{" "}
              <Money amount={(kobo + feeKobo) / 100} decimals /> lighter
              {feeKobo > 0 ? ", that includes the fee." : "."}
            </p>
          )}

          {/* Only when there is one. A fee of zero needs no sentence. */}
          {feeKobo > 0 && (
            <Callout
              tone="warning"
              title="There is a fee on this"
              icon={<TriangleAlert aria-hidden="true" />}
            >
              <Money amount={feeKobo / 100} decimals /> is added to what comes
              off your payslip.
            </Callout>
          )}

          {failure && (
            <Callout tone="danger" title="That was refused">
              {failure}
            </Callout>
          )}
        </div>
      )}
    </Modal>
  );
}

function DeclineDialog({
  advance,
  onClose,
  onDone,
}: {
  /* Nullable: the caller renders this unconditionally now (see
     `AdvancesScreen`) and passes whichever advance is being declined, or
     `null` when none is. */
  advance: ApiAdvance | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useAdvanceMutations();
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  return (
    <Modal
      open={advance !== null}
      onClose={onClose}
      title={advance ? `Decline, ${advance.employeeName}` : "Decline"}
      description="They see your reason."
      footer={
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            loading={busy}
            disabled={reason.trim() === "" || !advance}
            onClick={() => {
              if (!advance) return;
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.decline(advance.id, reason);
                  toast.push({
                    tone: "success",
                    ...advanceDeclinedToast(advance),
                  });
                  onDone();
                } catch (error) {
                  setFailure(
                    error instanceof ApiError
                      ? error.message
                      : "Something went wrong.",
                  );
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Decline it
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Why" help="Required, it is the only thing they get.">
          <Textarea
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        {failure && (
          <Callout tone="danger" title="That was refused">
            {failure}
          </Callout>
        )}
      </div>
    </Modal>
  );
}

/**
 * How drawing early works here.
 *
 * The two notices the API sends are rendered in full: where the money comes
 * from, and what charging a fee means. Neither is a tooltip — one is a working
 * capital commitment and the other may change what licence the company needs.
 */
function PolicyDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const read = useAdvancePolicy();
  const mutations = useAdvanceMutations();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [draft, setDraft] = useState<{
    enabled: boolean;
    percent: string;
    min: string;
    fee: string;
  } | null>(null);

  const policy = read.data;
  const state =
    draft ??
    (policy
      ? {
          enabled: policy.enabled,
          percent: String(policy.maxPercentBp / 100),
          min: String(policy.minAmountKobo / 100),
          fee: String(policy.feeKobo / 100),
        }
      : null);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="How drawing early works here"
      footer={
        <div className="flex items-center gap-2">
          <Button
            variant="accent"
            loading={busy}
            disabled={state === null}
            onClick={() => {
              if (!state) return;
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.setPolicy({
                    enabled: state.enabled,
                    maxPercentBp: Math.round(Number(state.percent) * 100),
                    minAmountKobo: Math.round(Number(state.min) * 100),
                    feeKobo: Math.round(Number(state.fee) * 100),
                  });
                  toast.push({
                    tone: "success",
                    ...policySavedToast({
                      enabled: state.enabled,
                      maxPercent: Number(state.percent),
                      minNaira: Number(state.min),
                      feeNaira: Number(state.fee),
                    }),
                  });
                  onDone();
                } catch (error) {
                  setFailure(
                    error instanceof ApiError
                      ? error.message
                      : "Something went wrong.",
                  );
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Save it
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      }
    >
      {!policy || !state ? (
        <Spinner label="Loading" />
      ) : (
        <div className="flex flex-col gap-4">
          <Checkbox
            label="Staff can draw pay they have already earned"
            checked={state.enabled}
            onChange={(event) =>
              setDraft({ ...state, enabled: event.target.checked })
            }
          />
          <Callout
            tone="info"
            title="Where the money comes from"
            icon={<Wallet aria-hidden="true" />}
          >
            {policy.fundingNotice}
          </Callout>

          <Field
            label="Most they can draw"
            help="As a share of what they have earned so far. It cannot be all of it, a payslip has tax and pension on it."
          >
            <Input
              inputMode="decimal"
              value={state.percent}
              onChange={(event) =>
                setDraft({ ...state, percent: event.target.value })
              }
            />
          </Field>
          <Field label="Least they can draw" help="In naira.">
            <Input
              inputMode="decimal"
              value={state.min}
              onChange={(event) =>
                setDraft({ ...state, min: event.target.value })
              }
            />
          </Field>

          <div className="flex flex-col gap-2 border-t border-line pt-4">
            <Field label="Fee per advance" help="In naira. Zero by default.">
              <Input
                inputMode="decimal"
                value={state.fee}
                onChange={(event) =>
                  setDraft({ ...state, fee: event.target.value })
                }
              />
            </Field>
            {/* In full whenever a fee is set, and as information when it is
                not. Charging one is the decision, not a number. */}
            <Callout
              tone={Number(state.fee) > 0 ? "warning" : "info"}
              title="A fee is a decision, not a setting"
            >
              {policy.feeNotice}
            </Callout>
          </div>

          {failure && (
            <Callout tone="danger" title="That was refused">
              {failure}
            </Callout>
          )}
        </div>
      )}
    </Modal>
  );
}
