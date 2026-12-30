"use client";

import { cn } from "@/lib/cn";
import { useMoneyHidden } from "@/lib/store/money-privacy";
import { Tag } from "./badge";
import {
  formatMoney,
  formatMoneyRaw,
  SYMBOLS,
  type Currency,
} from "./money-format";

export { formatMoney, SYMBOLS };
export type { Currency };

export function Money({
  amount,
  currency = "NGN",
  /** Locked naira rate. When present the naira equivalent is shown beneath. */
  ngnRate,
  compact = false,
  decimals = false,
  per,
  className,
  size = "md",
  absent = "Not set yet",
  /**
   * Ignore the hide-figures preference for this one. Use sparingly: the value
   * of the control is that one click covers everything, and every exception is
   * a figure somebody thought was hidden.
   */
  alwaysShow = false,
  onDark = false,
  quietKobo = false,
  signed = false,
}: {
  /**
   * The figure, or **null** where there is not one.
   *
   * Null is not zero. `Employee.grossMonthly` is nullable — somebody can be on
   * the staff list before their pay is agreed — and "₦0" for that person is a
   * wrong claim about what they earn, not a formatting detail. Rendering the
   * absence here rather than at each call site is what makes it consistent
   * across the forty-odd screens that show a salary.
   */
  amount: number | null;
  currency?: Currency;
  ngnRate?: number;
  compact?: boolean;
  decimals?: boolean;
  /** Rate basis, for example day or month. */
  per?: string;
  /**
   * What to say when `amount` is null. "Not set yet" by default.
   *
   * Overridden where the reason for the absence is specific and worth naming —
   * "No pay agreed" on a payroll exception list reads better than the generic
   * form. Never override it with a zero or a dash: a dash tells the reader
   * nothing about whether somebody looked.
   */
  absent?: string;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl" | "hero" | "figure" | "inherit";
  /** Exempt this figure from the hide-figures preference. See above. */
  alwaysShow?: boolean;
  /**
   * Drawn in white, for a figure sitting on the blue gradient (`HeroBackdrop`). The ink colour is set on the
   * inner span, so a parent's `text-white` cannot reach it; this is the one way to ask.
   */
  onDark?: boolean;
  /**
   * The kobo in a softer ink than the naira. For a figure that is read before
   * it is checked: the one at the top of a page, and the few under it.
   */
  quietKobo?: boolean;
  /** A plus in front of a rise. For a difference, never for an amount. */
  signed?: boolean;
}) {
  /*
   * The size lands on the inner span, not the outer one `className` reaches —
   * so passing `className="text-h3"` from a caller does nothing: the inner
   * element's own size class wins over anything inherited. `xl` exists because
   * of that: a `Stat` card's value slot is `text-h3`, and a Money passed into it
   * rendered 9px smaller than the plain strings in the cards beside it.
   */
  const sizes = {
    sm: "text-body-sm",
    md: "text-body-sm",
    lg: "text-h4",
    xl: "text-h3",
    /** The one figure a page is about, on a gradient card. Smaller on a phone so a seven-digit balance fits. */
    hero: "text-h2 sm:text-[2.5rem] sm:leading-none",
    /** The same figure on a plain page, where its size is all it has. */
    figure:
      "text-h2 font-semibold tracking-[-0.03em] sm:text-[2.75rem] sm:leading-[1.15]",
    /** Whatever it is sitting in: a fact strip, a table cell. */
    inherit: "font-[inherit]",
  } as const;
  const strong = onDark ? "text-white" : "text-ink";
  const soft = onDark ? "text-white/80" : "text-muted";

  /* Before either early return: a hook cannot sit behind one. */
  const hidden = useMoneyHidden() && !alwaysShow;

  /* Deliberately not `!amount`: zero is a real figure and formats normally. */
  if (amount === null) {
    return (
      <span className={cn("inline-flex flex-col", className)}>
        <span className={cn(soft, sizes[size])}>{absent}</span>
      </span>
    );
  }

  /*
   * Masked with fixed-width dots rather than a blank or a dash.
   *
   * Six dots for every amount, so ₦18,000 and ₦1,450,000 are indistinguishable
   * — a mask whose width followed the figure would leak its magnitude, which is
   * most of what somebody reading over a shoulder wants. `tabular` keeps the
   * column from reflowing when the preference changes.
   */
  if (hidden) {
    return (
      <span className={cn("inline-flex flex-col", className)}>
        <span
          aria-label="Hidden"
          className={cn("tabular font-medium", soft, sizes[size])}
        >
          {"\u2022".repeat(6)}
        </span>
      </span>
    );
  }

  return (
    <span className={cn("inline-flex flex-col", className)}>
      <span className={cn("tabular font-medium", strong, sizes[size])}>
        {signed && amount > 0 && "+"}
        {quietKobo && decimals ? (
          <Quiet
            text={formatMoneyRaw(amount, currency, { compact, decimals })}
            soft={soft}
          />
        ) : (
          formatMoneyRaw(amount, currency, { compact, decimals })
        )}
        {per && <span className={cn("font-normal", soft)}> per {per}</span>}
      </span>
      {ngnRate !== undefined && currency === "USD" && (
        <span className={cn("tabular text-meta", soft)}>
          {formatMoneyRaw(amount * ngnRate, "NGN", { compact: true })} at locked
          rate
        </span>
      )}
    </span>
  );
}

/** The same characters in the same order, with everything from the point softer. */
function Quiet({ text, soft }: { text: string; soft: string }) {
  const at = text.lastIndexOf(".");
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className={soft}>{text.slice(at)}</span>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/** Masked figure, shown where a viewer's role should not see the number. */
export function MoneyHidden({ reason }: { reason?: string }) {
  return (
    <Tag className="bg-sunken text-muted" title={reason}>
      Hidden
    </Tag>
  );
}
