import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * The pieces of a page about one record of money: a payroll, a loan.
 *
 * Kene picked this look on 23 Dec 2026 ("Ledger"): a white page, the figure on
 * its own at the top, a line saying where it stands, the few facts that explain
 * it between two hairlines, and what happens next down the side. No tinted slab
 * and no cards round things that are not separate objects.
 *
 * `PageHeader` carries the top (`figure`, `subline`, `action`) and `LedgerPage`
 * in `components/portal/shell.tsx` paints the page. These are the rest.
 */

/* ----------------------------------------------------------------- the figure */

/**
 * The same top as a `PageHeader` with a `figure`, for a page that is about more
 * than one record and leads with the one that needs somebody.
 */
export function LedgerHead({
  title,
  figure,
  subline,
  action,
}: {
  title: string;
  figure?: React.ReactNode;
  subline?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5"
    >
      <div className="min-w-0">
        <h2 className="text-body-sm font-medium text-muted">{title}</h2>
        {figure && <div className="mt-1">{figure}</div>}
        {subline && (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-muted">
            {subline}
          </div>
        )}
      </div>
      {action && (
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
          {action}
        </div>
      )}
    </section>
  );
}

/** A titled part of the page, set apart by space and a rule rather than a box. */
export function LedgerSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="mb-2 flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h2 className="text-body-md font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * For `TableWrap`: rows between hairlines, flush with the page's own edges, and
 * no box or tinted head round them.
 */
export const LEDGER_TABLE =
  "rounded-none border-0 bg-transparent [&_thead]:bg-transparent " +
  "[&_tbody]:border-b [&_tbody]:border-line " +
  "[&_:is(th,td):first-child]:pl-0 [&_:is(th,td):last-child]:pr-0 " +
  /* The sort arrows sit outside the heading's own width, and only while it is
     sorted or pointed at: six of them were an inch of the table. */
  "[&_th>button]:relative [&_th>button>svg]:absolute [&_th>button>svg]:right-full [&_th>button>svg]:mr-1 " +
  "[&_th:first-child>button>svg]:right-auto [&_th:first-child>button>svg]:left-full [&_th:first-child>button>svg]:ml-1 " +
  "[&_th[aria-sort=none]>button:not(:hover,:focus-visible)>svg]:opacity-0";

/* ------------------------------------------------------------ where it stands */

const DOT = {
  /** Somebody has to act. */
  waiting: "bg-warning",
  /** Somebody has to act, and it is already late. */
  overdue: "bg-danger",
  /** It is moving, and nobody has to. */
  moving: "bg-accent",
  good: "bg-check",
  quiet: "bg-line-strong",
} as const;

export type StatusTone = keyof typeof DOT;

/**
 * Where something stands: a dot and the words. The words carry it, the dot is
 * for finding it. Never a filled pill.
 */
export function StatusLine({
  tone,
  strong = false,
  className,
  children,
}: {
  tone: StatusTone;
  /** At the top of the record itself, where it is the second thing read. */
  strong?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 whitespace-nowrap",
        strong ? "text-body-sm font-medium text-ink" : "text-body-sm text-body",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-2 shrink-0 rounded-full", DOT[tone])}
      />
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ the facts */

export type LedgerFact = { label: string; value: React.ReactNode };

/** The few figures that explain the one at the top, between two hairlines. */
export function FactStrip({
  facts,
  className,
}: {
  facts: readonly (LedgerFact | null | false)[];
  className?: string;
}) {
  const shown = facts.filter((fact): fact is LedgerFact => Boolean(fact));
  if (shown.length === 0) return null;
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-5 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:gap-x-0",
        className,
      )}
    >
      {shown.map((fact) => (
        <div
          key={fact.label}
          className="min-w-0 lg:border-l lg:border-line lg:px-6 lg:first:border-l-0 lg:first:pl-0"
        >
          <dt className="text-meta text-muted">{fact.label}</dt>
          <dd className="tabular mt-0.5 text-body-md font-semibold text-ink sm:text-body-lg">
            {fact.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The same facts one under another, label left and answer right. */
export function Facts({ children }: { children: React.ReactNode }) {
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
  children: React.ReactNode;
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

/* ------------------------------------------------------------ what comes next */

export type LedgerStep = {
  label: string;
  /** Who, or when. */
  detail?: string | undefined;
  state: "done" | "now" | "next";
  /** Where this step is done, when that is another page the reader may use. */
  href?: string | undefined;
  /** Go back to this step, when the steps are all on this one page. */
  onSelect?: (() => void) | undefined;
};

const STATE_WORD = { done: "Done", now: "Now", next: "Next" } as const;

/**
 * Every step this takes, with the one it is on.
 *
 * One list drawn three ways by the room it has: down the side of a wide page,
 * across a laptop, and on a phone as a bar with the current step named under
 * it. Needs an `@container` round it, which `LedgerColumns` is.
 */
export function StepRail({
  title,
  steps,
}: {
  /** "Where this is". Drawn beside the page, and always read out. */
  title: string;
  steps: readonly LedgerStep[];
}) {
  const at = steps.findIndex((step) => step.state === "now");
  const current = steps[at];
  return (
    <section aria-label={title}>
      <h2 className="mb-5 hidden text-body-sm font-semibold text-ink @min-[68rem]:block">
        {title}
      </h2>
      <ol className="flex gap-1 @2xl:gap-0 @min-[68rem]:flex-col">
        {steps.map((step, i) => {
          const last = i === steps.length - 1;
          return (
            <li
              key={step.label}
              {...(step.state === "now" ? { "aria-current": "step" } : {})}
              className="relative min-w-0 flex-1 @2xl:pr-4 @min-[68rem]:flex @min-[68rem]:flex-none @min-[68rem]:gap-3.5 @min-[68rem]:pr-0"
            >
              {!last && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute hidden @2xl:top-[8.5px] @2xl:right-1 @2xl:left-6 @2xl:block @2xl:h-px",
                    "@min-[68rem]:top-6 @min-[68rem]:right-auto @min-[68rem]:bottom-1 @min-[68rem]:left-[8.5px] @min-[68rem]:h-auto @min-[68rem]:w-px",
                    step.state === "done" ? "bg-check" : "bg-line-strong",
                  )}
                />
              )}
              <span
                aria-hidden="true"
                className={cn(
                  "block h-1 w-full rounded-full @2xl:relative @2xl:flex @2xl:size-[1.125rem] @2xl:items-center @2xl:justify-center @min-[68rem]:mt-0.5 @min-[68rem]:shrink-0",
                  step.state === "done" && "bg-check text-well-ink",
                  step.state === "now" && "bg-accent",
                  step.state === "next" &&
                    "bg-line @2xl:border-[1.5px] @2xl:border-line-strong @2xl:bg-surface",
                )}
              >
                {step.state === "done" && (
                  <Check
                    className="hidden size-3 @2xl:block"
                    strokeWidth={2.5}
                  />
                )}
                {step.state === "now" && (
                  <span className="hidden size-1.5 rounded-full bg-white @2xl:block" />
                )}
              </span>
              <span className="sr-only @2xl:not-sr-only @2xl:mt-2 @2xl:block @min-[68rem]:mt-0 @min-[68rem]:min-w-0 @min-[68rem]:pb-6">
                <span
                  className={cn(
                    "block text-body-sm font-medium",
                    step.state === "next" ? "text-body" : "text-ink",
                  )}
                >
                  {step.href ? (
                    <>
                      {/* Only the drawn list can be pressed. On a phone the
                          list is a bar and the line under it has the link. */}
                      <span className="@2xl:hidden">{step.label}</span>
                      <Link
                        href={step.href}
                        className="hidden underline-offset-4 hover:underline @2xl:inline"
                      >
                        {step.label}
                      </Link>
                    </>
                  ) : step.onSelect ? (
                    <>
                      <span className="@2xl:hidden">{step.label}</span>
                      <button
                        type="button"
                        onClick={step.onSelect}
                        className="hidden cursor-pointer text-left underline-offset-4 hover:underline @2xl:inline"
                      >
                        {step.label}
                      </button>
                    </>
                  ) : (
                    step.label
                  )}
                  <span className="sr-only">: {STATE_WORD[step.state]}</span>
                </span>
                {step.detail && (
                  <span className="block text-meta text-muted">
                    {step.detail}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {current && (
        <p className="mt-2 text-meta text-muted @2xl:hidden">
          {`Step ${String(at + 1)} of ${String(steps.length)}: `}
          {current.href ? (
            <Link
              href={current.href}
              className="font-medium text-accent-text underline-offset-4 hover:underline"
            >
              {current.label}
            </Link>
          ) : (
            current.label
          )}
        </p>
      )}
    </section>
  );
}

/** The work on the left, what happens next on the right when there is room. */
export function LedgerColumns({
  rail,
  children,
}: {
  rail: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="@container">
      <div className="grid gap-x-12 gap-y-8 @min-[68rem]:grid-cols-[minmax(0,1fr)_14.5rem]">
        <div className="min-w-0 @min-[68rem]:order-2">
          <div className="@min-[68rem]:sticky @min-[68rem]:top-22">{rail}</div>
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
