/**
 * The tab ids, and nothing else.
 *
 * Deliberately its own module with **no `"use client"`**: the tab is validated
 * on the server in `page.tsx` and rendered on the client in
 * `pay-setup-screen.tsx`, and a function exported from a client module cannot be
 * called from a server component — Next throws "Attempted to call
 * isPaySetupTab() from the server". That error was real here, and it only
 * appeared in the browser: `tsc` and `lint` both pass either way.
 *
 * So the ids and the guard live here, and the labels and icons — which are JSX,
 * and therefore client-only — stay in the screen. The order of the tabs comes
 * from this array in both places, so they cannot drift apart.
 */
export const PAY_SETUP_TABS = [
  "allowances",
  /** The bonuses offered on a payroll, and whether there are any at all. */
  "bonuses",
  "deductions",
  /**
   * Payroll settings: the one home for them (U80). The rates, the salary split,
   * the checks, the bonus and wallet switches and who is in the pension scheme.
   * It used to be "Extras" and repeat /settings/payroll beside it; that page now
   * leads here.
   */
  "settings",
  "grades",
  /**
   * Benefits. Last, and the one tab not gated on `VIEW_SALARIES`.
   *
   * A benefit plan is a definition of what pay is made of, like the three
   * above it, which is why it stopped being a route of its own. It is also the
   * one somebody can work on without being allowed to see what anybody earns
   * — `benefits-panel.tsx` withholds only the cost figures — so the screen
   * asks per tab rather than once for the whole page. See `pay-setup-screen`.
   */
  "benefits",
] as const;

export type PaySetupTab = (typeof PAY_SETUP_TABS)[number];

export function isPaySetupTab(value: string | undefined): value is PaySetupTab {
  return PAY_SETUP_TABS.some((tab) => tab === value);
}

/**
 * The tab a `?tab=` asks for. `extras` was this tab's old name and is still in
 * people's links and bookmarks, so it opens Settings; anything unknown opens
 * the first tab.
 */
export function paySetupTabFrom(value: string | undefined): PaySetupTab {
  if (value === "extras") return "settings";
  return isPaySetupTab(value) ? value : "allowances";
}
