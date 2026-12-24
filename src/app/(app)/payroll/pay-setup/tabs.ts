import { tabFromQuery } from "@/lib/url-tab";

/**
 * The tab ids of Pay setup, and nothing else.
 *
 * Deliberately its own module with **no `"use client"`**: the address is read
 * on the server in `page.tsx` and drawn on the client in `pay-setup-screen.tsx`,
 * and a function exported from a client module cannot be called from a server
 * component. `tsc` and `lint` both pass either way; it only fails in a browser.
 */
export const PAY_SETUP_TABS = [
  "allowances",
  /** The names picked for a bonus on a payroll, and whether there are any. */
  "bonuses",
  "deductions",
  /** Tax, pension, the salary split, checks: the one home for them (U80). */
  "settings",
  "grades",
  /** The one tab not gated on `VIEW_SALARIES`: see `pay-setup-screen`. */
  "benefits",
] as const;

export type PaySetupTab = (typeof PAY_SETUP_TABS)[number];

/**
 * The tab a `?tab=` asks for. "extras" and "pension" are old names for what is
 * on Settings, still in people's bookmarks; anything unknown opens the first.
 */
export const paySetupTabFrom = (
  value: string | string[] | undefined,
): PaySetupTab =>
  value === "extras" || value === "pension"
    ? "settings"
    : tabFromQuery(value, PAY_SETUP_TABS, "allowances");
