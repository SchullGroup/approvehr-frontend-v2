"use client";

import { useEffect, useState } from "react";
import { Check, Copy, CreditCard } from "lucide-react";
import {
  Button,
  ButtonLink,
  EmptyState,
  SegmentedControl,
  SkeletonText,
  SuccessMoment,
  formatMoney,
  useToast,
} from "@/components/ui";
import { Fact, Facts, StatusLine } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { usePermissions } from "@/lib/permissions";
import { refreshSession, useOrgTimezone } from "@/lib/store/session";
import { formatDate } from "@/lib/time";
import { CHECKOUT_MONTHS, nairaOf, useBilling } from "@/lib/billing";
import { billingApi, type ApiCheckout, type ApiPlan } from "@/lib/api/billing";
import { ApiError } from "@/lib/api/client";
import type { ApiBilling } from "@/lib/api/endpoints";

/**
 * Subscribe / Pay — choose a plan and length, see the exact amount and the
 * company's own account, then watch it clear on its own.
 *
 * ## The success signal (binding), and why it is a baseline, not a latch
 *
 * The screen switches to `done` when `billing.order === null && billing.entitled
 * === true` — never `status === "ACTIVE"` alone. A company renewing early is
 * already `ACTIVE` before it has paid, and `status` flips long before `order`
 * is cleared; only `order` going `null` says the money has actually been
 * matched to this charge. See `constraints.md` and the polling suite in
 * `tests/billing-pay-screen.test.tsx`.
 *
 * That raw condition is not enough on its own: `billing` comes from the
 * *last* `/auth/me`, which for a `TRIALING`, `ACTIVE` or `GRACE` company
 * already reads `order: null, entitled: true` — before this screen's order
 * ever existed. The instant `continueToTransfer` (or a resume) moves to
 * `transfer`, that stale snapshot satisfies the raw condition with no money
 * having moved.
 *
 * An earlier version guarded this by requiring a render to have *witnessed*
 * `billing.order !== null` first — proof the session knew about this order —
 * before trusting a later `null`. That has a race no amount of eager
 * refreshing closes: if the transfer is matched before the component's first
 * post-checkout read of `billing` (plausible against a fast-settling
 * provider, and the one this screen is first exercised against is a fake one
 * that confirms near-instantly), the order is already `null` on the very
 * first read — never witnessed open — and the witness-flag then never arms,
 * ever, because there is no later transition left to observe. The screen
 * would show transfer instructions forever to a company that had already
 * paid.
 *
 * `periodEndBaseline` instead records what `billing.currentPeriodEnd` *was*
 * the moment this order began (a fresh checkout, or a resumed one) — a
 * value, not an event, so there is nothing to race: however fast or slow
 * settlement is, by the time anything is read, `currentPeriodEnd` either
 * still equals the baseline (nothing has been applied yet — including the
 * renewing-early company's pre-existing stale snapshot, which has the *same*
 * `currentPeriodEnd` as the baseline, since nothing new has extended it) or
 * it has moved to a later value (`applyToSubscription` on the API always
 * advances it past `now`, never leaves it standing — see
 * `approvehr-backend/src/modules/billing/service.ts`). `paid` requires both:
 * the period end has moved, *and* `order` has gone `null`. Captured in
 * `continueToTransfer` and the resume branch below from whatever `billing`
 * already was at that moment (a plain `setState`, not render-phase — there is
 * nothing here answerable from the render in progress, unlike the derived
 * `paid` below). Both call sites also call `refresh()` once, eagerly, purely
 * so the poll does not have to wait a full `pollMs` for the first fresh
 * read — `refreshSession` swallows its own errors, and a dropped eager call
 * loses nothing: the ordinary poll tries again on its own next tick.
 *
 * ## Why `billing` comes from the real `useBilling()`, not a prop
 *
 * `api`, `refresh` and `pollMs` are injectable for testability (the
 * `export-button.test.tsx` idiom), but the done-signal has to react to
 * whatever the *session* believes right now, which is exactly what
 * `useBilling()` reads — the same hook every other billing surface
 * (`BillingGate`, `BillingBanner`) already trusts. Re-deriving it from a prop
 * would be a second source of truth for the one fact this screen exists to
 * get right.
 *
 * ## Why a forced re-render accompanies every poll tick
 *
 * In production `refresh` (`refreshSession`) writes the session store, which
 * notifies every `useSyncExternalStore` subscriber — `useBilling()` included
 * — on its own. But `refresh` is swapped for a plain mock in tests, which
 * does not touch any store, so nothing would otherwise prompt this component
 * to read `useBilling()` again after a tick. `setPollTick` is a value nobody
 * reads; its only job is to force that re-render in both environments alike,
 * so the polling effect's own behaviour does not depend on which `refresh`
 * happens to be wired in.
 */

type Step = "choose" | "transfer" | "done";

type BillingApi = Pick<
  typeof billingApi,
  "plans" | "checkout" | "currentCheckout"
>;

const NOT_SET_UP_MESSAGE = "Payments are not set up on this server yet.";

const MODULE_LABEL: Record<string, string> = {
  CORE_HR: "Core HR",
  PAYROLL: "Payroll",
  TIME_AND_LEAVE: "Time & Leave",
  RECRUITMENT: "Recruitment",
  PERFORMANCE: "Performance",
  HELPDESK: "Employee Support",
};

export function PayScreen({
  api = billingApi,
  refresh = refreshSession,
  pollMs = 10_000,
}: {
  api?: BillingApi;
  refresh?: () => Promise<void>;
  pollMs?: number;
} = {}) {
  const { can } = usePermissions();
  const billing = useBilling();
  const timeZone = useOrgTimezone();
  const canPay = can("MANAGE_SETTINGS");

  const [step, setStep] = useState<Step>("choose");
  const [plans, setPlans] = useState<ApiPlan[] | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [months, setMonths] = useState<(typeof CHECKOUT_MONTHS)[number]>(1);
  const [checkout, setCheckout] = useState<ApiCheckout | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [notSetUp, setNotSetUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [, setPollTick] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);
  /**
   * What `billing.currentPeriodEnd` was the moment the order this screen is
   * showing began. `undefined` means no order is in progress; `null` is a
   * real, comparable value (a company with no subscription yet has never
   * had one). See the header comment for why a baseline rather than a
   * witnessed transition.
   */
  const [periodEndBaseline, setPeriodEndBaseline] = useState<
    string | null | undefined
  >(undefined);

  /* On mount, and again on "Try again": the administrator-only screens fetch
     nothing at all. Otherwise load the open order and the price list
     independently — `Promise.allSettled`, not `Promise.all`, because a
     failed `currentCheckout()` must not discard a successful `plans()` (or
     the reverse) — and resume straight into `transfer` if there already is
     an order. `setLoadError(null)` lives inside the async callback below,
     not the effect's own synchronous top level, so it only fires once the
     effect actually has something to report — an unconditional call at the
     top would flash the error state away and straight back on every
     `reloadToken` bump, even while the new request is still in flight. */
  useEffect(() => {
    if (!canPay) return;
    let cancelled = false;
    (async () => {
      setLoadError(null);
      const [currentResult, plansResult] = await Promise.allSettled([
        api.currentCheckout(),
        api.plans(),
      ]);
      if (cancelled) return;

      if (plansResult.status === "fulfilled") {
        setPlans(plansResult.value);
        if (currentResult.status === "rejected") {
          setLoadError(
            currentResult.reason instanceof ApiError
              ? currentResult.reason.message
              : "Could not check for an existing order just now.",
          );
        }
      } else {
        setLoadError(
          plansResult.reason instanceof ApiError
            ? plansResult.reason.message
            : "Could not load plans just now.",
        );
      }

      if (currentResult.status === "fulfilled" && currentResult.value) {
        setPeriodEndBaseline(billing?.currentPeriodEnd ?? null);
        setCheckout(currentResult.value);
        setStep("transfer");
        try {
          /* Eager, so the first poll does not have to wait a full `pollMs`
             for a fresh read — see the header comment. Swallowed:
             `refreshSession` already swallows its own errors, and a test
             double standing in for it might not. */
          await refresh();
        } catch {
          // See above.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // `billing` deliberately omitted: this must read whatever it already was
    // at the moment the effect ran, not re-run every time billing changes
    // elsewhere in the app (every poll tick on this very screen included).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, canPay, refresh, reloadToken]);

  const paid =
    step === "transfer" &&
    periodEndBaseline !== undefined &&
    !!billing &&
    billing.order === null &&
    billing.entitled === true &&
    billing.currentPeriodEnd !== periodEndBaseline;

  /* `done` is derived, never written: a store a render away from an effect
     that writes it back is exactly the cascading-render shape
     `react-hooks/set-state-in-effect` flags, and there is nothing for an
     effect to own here that render can't already answer from `paid` —
     `step` itself only ever moves between `choose` and `transfer`, both set
     directly from a click, not from a dependency watcher. */
  const effectiveStep: Step = paid ? "done" : step;

  /* Polls while — and only while — a payment is actually being waited on, so
     it tears down itself the same render `paid` flips, with no separate
     "stop" step to forget. Cleared on every dependency change (leaving
     `transfer`, a new `refresh` or `pollMs`) and on unmount; `cancelled`
     guards the one in-flight `refresh()` a clear cannot cancel from landing
     after either. */
  useEffect(() => {
    if (effectiveStep !== "transfer") return;
    let cancelled = false;
    const id = setInterval(() => {
      void refresh().then(() => {
        if (!cancelled) setPollTick((t) => t + 1);
      });
    }, pollMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [effectiveStep, refresh, pollMs]);

  const continueToTransfer = async () => {
    const selectedPlan = plans?.find((p) => p.id === selectedPlanId);
    if (!selectedPlan) return;
    setSubmitting(true);
    setCheckoutError(null);
    try {
      const result = await api.checkout({
        planId: selectedPlan.id,
        months,
      });
      setPeriodEndBaseline(billing?.currentPeriodEnd ?? null);
      setCheckout(result);
      setStep("transfer");
      try {
        /* Eager, for the same reason the resume branch above calls it —
           so the first poll does not have to wait a full `pollMs` for a
           fresh read. Swallowed for the same reason: a dropped call must
           not block the ordinary poll from catching up on its own next
           tick. */
        await refresh();
      } catch {
        // See above.
      }
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 422 &&
        error.message === NOT_SET_UP_MESSAGE
      ) {
        setNotSetUp(true);
      } else if (error instanceof ApiError) {
        setCheckoutError(error.message);
      } else {
        setCheckoutError("Could not start checkout just now.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  let body: React.ReactNode;
  if (!canPay) {
    body = (
      <EmptyState
        plain
        icon={<CreditCard aria-hidden="true" />}
        title="Ask your administrator to subscribe."
      />
    );
  } else if (notSetUp) {
    body = (
      <EmptyState
        plain
        icon={<CreditCard aria-hidden="true" />}
        title="Online payment isn't available yet, contact support to subscribe."
        action={
          <Button variant="outline" onClick={() => setNotSetUp(false)}>
            Back to plans
          </Button>
        }
      />
    );
  } else if (effectiveStep === "done" && billing) {
    body = <DoneStep billing={billing} timeZone={timeZone} />;
  } else if (effectiveStep === "transfer" && checkout) {
    body = (
      <TransferStep
        checkout={checkout}
        unappliedKobo={billing?.unappliedKobo ?? 0}
        onChangePlan={() => {
          setPeriodEndBaseline(undefined);
          setStep("choose");
        }}
      />
    );
  } else {
    body = (
      <ChooseStep
        plans={plans}
        selectedPlanId={selectedPlanId}
        onSelectPlan={setSelectedPlanId}
        months={months}
        onSelectMonths={setMonths}
        onContinue={() => void continueToTransfer()}
        onRetry={() => setReloadToken((t) => t + 1)}
        submitting={submitting}
        loadError={loadError}
        checkoutError={checkoutError}
      />
    );
  }

  return (
    <>
      <PageHeader title="Subscribe" />
      <PageBody>{body}</PageBody>
    </>
  );
}

function ChooseStep({
  plans,
  selectedPlanId,
  onSelectPlan,
  months,
  onSelectMonths,
  onContinue,
  onRetry,
  submitting,
  loadError,
  checkoutError,
}: {
  plans: ApiPlan[] | null;
  selectedPlanId: string | null;
  onSelectPlan: (id: string) => void;
  months: (typeof CHECKOUT_MONTHS)[number];
  onSelectMonths: (months: (typeof CHECKOUT_MONTHS)[number]) => void;
  onContinue: () => void;
  onRetry: () => void;
  submitting: boolean;
  loadError: string | null;
  checkoutError: string | null;
}) {
  /* Nothing to configure without a price list, so a failed or still-loading
     `plans` gets its own, smaller screen rather than a length picker and a
     Continue button with nothing to act on. A successful `plans` with a
     `loadError` (the open-order check failed, independently — see
     `Promise.allSettled` in `PayScreen`) still shows the ordinary form, with
     the error said quietly above it. */
  if (!plans) {
    return loadError ? (
      <div className="flex flex-col items-start gap-4">
        <p role="alert" className="text-body text-ink">
          {loadError}
        </p>
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </div>
    ) : (
      <div className="max-w-2xl" role="status" aria-label="Loading plans…">
        <SkeletonText lines={6} />
      </div>
    );
  }

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const length = `${String(months)} month${months === 1 ? "" : "s"}`;

  return (
    <div className="flex max-w-2xl flex-col gap-10">
      {loadError && (
        <p role="alert" className="text-body-sm text-ink">
          {loadError}
        </p>
      )}

      <fieldset>
        <legend className="text-body font-semibold text-ink">
          Choose a plan
        </legend>
        <div className="mt-3 divide-y divide-line border-y border-line">
          {plans.map((plan) => (
            <label
              key={plan.id}
              className="group flex cursor-pointer items-start gap-3.5 py-4"
            >
              <input
                type="radio"
                name="plan"
                value={plan.id}
                checked={plan.id === selectedPlanId}
                onChange={() => onSelectPlan(plan.id)}
                className="mt-1 size-4 shrink-0 accent-accent"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{plan.name}</span>
                <span className="mt-0.5 block text-body-sm text-muted">
                  {plan.modules.map((m) => MODULE_LABEL[m] ?? m).join(", ")}
                </span>
              </span>
              <span className="tabular shrink-0 text-right font-medium text-ink">
                {formatMoney(nairaOf(plan.priceKobo))}
                <span className="block text-body-sm font-normal text-muted">
                  a month
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <p className="mb-3 font-semibold text-ink">For how long</p>
        <SegmentedControl
          label="For how long"
          value={String(months)}
          onChange={(value) =>
            onSelectMonths(Number(value) as (typeof CHECKOUT_MONTHS)[number])
          }
          options={CHECKOUT_MONTHS.map((m) => ({
            value: String(m),
            label: `${m} month${m === 1 ? "" : "s"}`,
          }))}
        />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-t border-line pt-5">
        <div aria-live="polite">
          {selectedPlan && (
            <>
              <p className="tabular text-h3 text-ink">
                {formatMoney(nairaOf(selectedPlan.priceKobo * months))}
              </p>
              <p className="text-body-sm text-muted">
                {`${formatMoney(nairaOf(selectedPlan.priceKobo))} × ${length}`}
              </p>
            </>
          )}
        </div>
        <div className="flex flex-col items-end gap-2">
          <Button
            variant="accent"
            disabled={!selectedPlan}
            loading={submitting}
            onClick={onContinue}
          >
            Continue
          </Button>
          {checkoutError && (
            <p role="alert" className="text-body-sm text-ink">
              {checkoutError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function TransferStep({
  checkout,
  unappliedKobo,
  onChangePlan,
}: {
  checkout: ApiCheckout;
  unappliedKobo: number;
  onChangePlan: () => void;
}) {
  const amount = formatMoney(nairaOf(checkout.order.amountKobo));

  return (
    <div className="flex max-w-md flex-col gap-6">
      <div>
        <p className="text-body-sm text-muted">Transfer exactly</p>
        <p className="tabular mt-1 text-h1 text-ink">{amount}</p>
      </div>

      <Facts>
        <Fact label="Bank">{checkout.account.bankName}</Fact>
        <Fact label="Account number">
          <CopyAccountNumber accountNumber={checkout.account.accountNumber} />
        </Fact>
        <Fact label="Account name">{checkout.account.accountName}</Fact>
      </Facts>

      {unappliedKobo > 0 ? (
        <p className="text-body-sm text-ink">
          {`We've received ${formatMoney(
            nairaOf(unappliedKobo),
          )} so far, which doesn't cover this order. Our team will be in touch.`}
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <StatusLine tone="moving" strong>
            Waiting for your transfer
          </StatusLine>
          <p className="text-body-sm text-muted">
            Usually within a minute. Paid a different amount? Contact support.
          </p>
        </div>
      )}

      <div>
        <Button variant="outline" size="sm" onClick={onChangePlan}>
          Change plan
        </Button>
      </div>
    </div>
  );
}

/** Copy the account number, following the clipboard-plus-toast pattern at
 * `src/components/portal/invite-link.tsx:108-116`. */
function CopyAccountNumber({ accountNumber }: { accountNumber: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopied(true);
    } catch {
      /* Clipboard access can be refused — see invite-link.tsx's own note.
         The number is on screen and selectable either way. */
      toast.push({
        title: "Could not reach the clipboard",
        detail: "Select the number and copy it.",
        tone: "danger",
      });
    }
  };

  return (
    <span className="inline-flex items-center gap-2">
      <span>{accountNumber}</span>
      <Button
        variant="ghost"
        size="sm"
        aria-label="Copy account number"
        onClick={() => void copy()}
      >
        {copied ? (
          <Check aria-hidden="true" className="size-3.5" />
        ) : (
          <Copy aria-hidden="true" className="size-3.5" />
        )}
        {copied ? "Copied" : "Copy"}
      </Button>
    </span>
  );
}

function DoneStep({
  billing,
  timeZone,
}: {
  billing: ApiBilling;
  timeZone: string;
}) {
  const planName = billing.plan?.name ?? "your plan";
  return (
    <SuccessMoment
      title="Payment received"
      headingLevel={2}
      lead={`You're on ${planName} until ${formatDate(
        billing.currentPeriodEnd,
        timeZone,
      )}.`}
      actions={
        <ButtonLink href="/dashboard" variant="accent">
          Go to Home
        </ButtonLink>
      }
    />
  );
}
