/**
 * What `?tab=` opens in Pay setup, and nothing else.
 *
 * Deliberately its own module with **no `"use client"`**: the address is read
 * on the server in `page.tsx` and drawn on the client in `pay-setup-screen.tsx`,
 * and a function exported from a client module cannot be called from a server
 * component. `tsc` and `lint` both pass either way; it only fails in a browser.
 */
export const PAY_SETUP_VIEWS = [
  /** What people are paid, what comes off, and the way in to the rest. */
  "home",
  /** The names picked for a bonus or a one-off deduction on a payroll. */
  "bonuses",
  /** Who is in the pension scheme. */
  "pension",
  "grades",
  /** The one view not gated on `VIEW_SALARIES`: see `pay-setup-screen`. */
  "benefits",
] as const;

export type PaySetupView = (typeof PAY_SETUP_VIEWS)[number];

export const VIEW_TITLE: Record<PaySetupView, string> = {
  home: "Pay setup",
  bonuses: "Bonuses and one-off deductions",
  pension: "Who is in the pension scheme",
  grades: "Salary grades",
  benefits: "Benefits",
};

/**
 * The view a `?tab=` asks for. Allowances, deductions and settings were tabs of
 * their own and are all on the first page now, so their old links, and anything
 * unknown, open that.
 */
export function paySetupViewFrom(value: string | undefined): PaySetupView {
  return PAY_SETUP_VIEWS.find((view) => view === value) ?? "home";
}

/** The way back to the first page, for the ones who may open it. */
export type Back = { href: string; label: string }[] | undefined;
