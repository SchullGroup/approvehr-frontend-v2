"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Button, ButtonLink, Money } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { QueueItem } from "@/lib/workflows/queue";

/**
 * What every request on the right is made of: a heading, rows, and the bar with
 * the decision. Payroll and loans add their own rows between the two.
 */

export type DetailProps = {
  item: QueueItem;
  /** Phones only: back to the list. */
  onBack: () => void;
  /** Whether somebody opened this one, so the keyboard should land on it. Once. */
  claimFocus: () => boolean;
};

/** Puts the reader at the top of what has just appeared, if they asked for it. */
export function useArrival(claimFocus: DetailProps["claimFocus"]) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!claimFocus()) return;
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
    ref.current?.focus({ preventScroll: true });
  }, [claimFocus]);
  return ref;
}

export function DetailFrame({
  what,
  who,
  amount,
  line,
  onBack,
  claimFocus,
  bar,
  children,
}: Omit<DetailProps, "item"> & {
  /** Small, above: "Loan for Halima Sani, Operations Lead", or "Promotion". */
  what: string;
  /** The heading itself, when there is no amount to lead with. */
  who?: string;
  /** Naira. It leads when there is one. */
  amount?: number | undefined;
  /** When it was raised. */
  line?: ReactNode;
  bar: ReactNode;
  children?: ReactNode;
}) {
  const heading = useArrival(claimFocus);
  return (
    <>
      <div
        data-queue-detail
        className="motion-swap-in w-full max-w-[45rem] flex-1 px-5 pt-5 pb-10 sm:px-10 lg:pt-7"
      >
        <button
          type="button"
          onClick={onBack}
          className="-ml-1 mb-3 inline-flex min-h-11 items-center gap-1 rounded-md pr-2 text-body-sm font-medium text-muted lg:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Back
        </button>
        <h2 ref={heading} tabIndex={-1} className="outline-none">
          <span className="block text-body-sm font-semibold text-muted">
            {what}
          </span>
          {who && amount === undefined && (
            <span className="mt-0.5 block text-h3 text-balance text-ink">
              {who}
            </span>
          )}
        </h2>
        {amount !== undefined && (
          <Money amount={amount} decimals quietKobo size="figure" />
        )}
        {line && <p className="mt-1.5 text-body-sm text-muted">{line}</p>}
        <div className="mt-6 flex flex-col gap-8">{children}</div>
      </div>
      {bar}
    </>
  );
}

/** Label on the left, value on the right, a hairline between. */
export function Facts({ children }: { children: ReactNode }) {
  return (
    <dl className="border-t border-line [&>div]:border-b [&>div]:border-line">
      {children}
    </dl>
  );
}

export function Fact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-2.5">
      <dt className="shrink-0 text-body-sm text-muted">{label}</dt>
      <dd className="tabular min-w-0 text-right text-body-sm font-semibold break-words text-ink">
        {children}
      </dd>
    </div>
  );
}

/** A figure in a `Fact`, from naira. */
export const FactMoney = ({
  amount,
  signed = false,
}: {
  amount: number;
  signed?: boolean;
}) => (
  <Money amount={amount} decimals quietKobo signed={signed} size="inherit" />
);

/* ------------------------------------------------------------- the decision */

function Bar({
  refused,
  children,
}: {
  /** Why the server said no, beside the button that was pressed. */
  refused?: string | null | undefined;
  children: ReactNode;
}) {
  /* Small messages sit above the bar while there is one. See `toast.tsx`. */
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--message-lift", "5rem");
    return () => {
      root.removeProperty("--message-lift");
    };
  }, []);
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-x-6 gap-y-3 border-t border-line bg-surface px-5 py-4 sm:px-10">
      {refused && (
        <p
          role="alert"
          className="min-w-0 flex-1 basis-60 text-body-sm text-ink"
        >
          {refused}
        </p>
      )}
      <div className="flex gap-2.5 max-sm:w-full max-sm:[&>*]:flex-1">
        {children}
      </div>
    </div>
  );
}

/** The letter that presses the button, for somebody at a keyboard. */
function Key({ letter, onFill }: { letter: string; onFill?: boolean }) {
  return (
    <kbd
      aria-hidden="true"
      className={cn(
        "-mr-1 hidden size-5.5 items-center justify-center rounded-xs text-meta font-medium lg:pointer-fine:inline-flex",
        onFill ? "bg-white/20 text-white" : "border border-line text-muted",
      )}
    >
      {letter}
    </kbd>
  );
}

/**
 * Approve and Decline. `data-decision` is how the A and D keys find them; see
 * `useDecisionKeys`.
 */
export function DecisionBar({
  busy,
  refused,
  onApprove,
  onDecline,
}: {
  busy: boolean;
  refused?: string | null;
  onApprove: () => void;
  /** Left out where the module has no way to say no: a payroll. */
  onDecline?: () => void;
}) {
  return (
    <Bar refused={refused}>
      {onDecline && (
        <Button
          variant="outline"
          data-decision="decline"
          disabled={busy}
          onClick={onDecline}
        >
          Decline
          <Key letter="D" />
        </Button>
      )}
      <Button
        variant="accent"
        data-decision="approve"
        loading={busy}
        onClick={(event) => {
          /* The next request opens under the pointer, so the second half of a
             double click would approve that one too. */
          if (event.detail > 1) return;
          onApprove();
        }}
      >
        Approve
        <Key letter="A" onFill />
      </Button>
    </Bar>
  );
}

/** Where the decision is made, when it is not made here. */
export function OpenBar({
  href,
  label,
  why,
}: {
  href: string;
  label: string;
  why?: ReactNode;
}) {
  return (
    <Bar>
      {why && (
        <span className="flex min-w-0 flex-1 items-center text-body-sm text-body">
          {why}
        </span>
      )}
      <ButtonLink href={href} variant="accent">
        {label}
      </ButtonLink>
    </Bar>
  );
}

/* ----------------------------------------------------------------- the keys */

const TYPING = "input, textarea, select, [contenteditable='true']";

/**
 * A approves and D declines, for the request that is open.
 *
 * Only while the keyboard is on that request or on its row: never from a dialog,
 * a field, another row or the rest of the page, and never for a key held down.
 */
export function onDecisionKey(event: React.KeyboardEvent<HTMLElement>) {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key !== "a" && key !== "d") return;

  const root = event.currentTarget;
  const target = event.target;
  /* React passes on what happens in a dialog opened from here, which is in
     another part of the page. */
  if (!(target instanceof HTMLElement) || !root.contains(target)) return;
  if (target.closest(TYPING)) return;
  if (document.querySelector('[role="dialog"]')) return;
  if (!target.closest("[data-queue-pane], [data-queue-row][aria-current]")) {
    return;
  }

  const button = root.querySelector<HTMLButtonElement>(
    `[data-decision="${key === "a" ? "approve" : "decline"}"]`,
  );
  if (!button || button.disabled) return;
  event.preventDefault();
  button.click();
}
