/**
 * Money formatting, with no React in it.
 *
 * Split out of `money.tsx` because that file is a **client** component now — it
 * reads the show/hide preference through a hook — and a plain function exported
 * from a client module cannot be called by a server component: the import
 * becomes a client reference rather than the function. `formatMoney` has three
 * non-client callers (`lib/pay/flags.ts`, `lib/audit/language.ts` and the
 * requisition page), so it lives here and `money.tsx` re-exports it for the
 * barrel.
 */
/*
 * Contracts are denominated in USD. Settlement can be USD or NGN at a rate
 * locked when the invoice is issued, so every figure that a Nigerian payee
 * sees can show both. The locked rate travels with the record rather than
 * being looked up at render time, which is why it is passed in.
 */

export type Currency = "USD" | "NGN";

export const SYMBOLS: Record<Currency, string> = {
  USD: "$",
  NGN: "₦",
};

/*
 * ## The hide-amounts preference
 *
 * "Hide amounts" (Settings, Appearance) is a screen-privacy switch for showing
 * the platform to people who should not see pay: a demo to staff, a screen
 * share. Almost every figure on screen is made by `formatMoney` (directly, or
 * through `formatKobo` and the other money helpers), so it is masked here, once,
 * rather than in the forty screens that print one.
 *
 * It reads the preference when it is called, straight from `localStorage`, so
 * this file stays free of React and callable from a server component (where
 * there is no preference and the figure is shown). The writer is
 * `lib/store/money-privacy.ts`; the key and the `{ v, data }` envelope below
 * must match it. `Money` reads the preference reactively through its own hook
 * and calls `formatMoneyRaw`, so its `alwaysShow` exemption still works.
 *
 * It hides, it does not protect. What decides who may know a salary is
 * `VIEW_SALARIES` on the server.
 */
const PRIVACY_KEY = "approvehr.money.privacy";
const PRIVACY_VERSION = 1;

/** Six dots for every amount, so the mask never leaks a figure's size. */
export const MONEY_MASK = "\u2022".repeat(6);

/** True when the person has chosen to hide amounts on this device. */
export function moneyHiddenNow(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(PRIVACY_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as {
      v?: number;
      data?: { hidden?: boolean };
    };
    return parsed.v === PRIVACY_VERSION && parsed.data?.hidden === true;
  } catch {
    return false;
  }
}

/** A figure as text, masked when the person has hidden amounts. */
export function formatMoney(
  amount: number,
  currency: Currency = "NGN",
  options: { compact?: boolean; decimals?: boolean } = {},
): string {
  return moneyHiddenNow()
    ? MONEY_MASK
    : formatMoneyRaw(amount, currency, options);
}

/** A figure as text, ignoring the preference. `Money` decides for itself. */
export function formatMoneyRaw(
  amount: number,
  currency: Currency = "NGN",
  options: { compact?: boolean; decimals?: boolean } = {},
): string {
  const { compact = false, decimals = false } = options;
  /* A minus goes before the naira sign, as a true minus: "−₦80,000", never
     "₦-80,000" (UAT 23 Nov, L16: NC-32). */
  const sign = amount < 0 ? "−" : "";
  const size = Math.abs(amount);

  if (compact && size >= 1000) {
    const units = [
      { limit: 1_000_000_000, suffix: "b" },
      { limit: 1_000_000, suffix: "m" },
      { limit: 1_000, suffix: "k" },
    ];
    for (const { limit, suffix } of units) {
      if (size >= limit) {
        const scaled = size / limit;
        const text = scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1);
        return `${sign}${SYMBOLS[currency]}${text.replace(/\.0$/, "")}${suffix}`;
      }
    }
  }

  return `${sign}${SYMBOLS[currency]}${size.toLocaleString("en-NG", {
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
  })}`;
}
