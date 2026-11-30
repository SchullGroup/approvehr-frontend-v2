/**
 * The tab ids, and nothing else. Deliberately its own module with **no
 * `"use client"`**: the tab is validated on the server in `page.tsx` and
 * rendered on the client in `lending-screen.tsx`, and a function exported from a
 * client module cannot be called from a server component. See
 * `payroll/pay-setup/tabs.ts`, where that error was real.
 */
export const LENDING_TABS = ["remittances", "setup", "review"] as const;

export type LendingTab = (typeof LENDING_TABS)[number];

/** A `?tab=` that names a tab, or nothing: the screen then opens the first one the person may see. */
export function lendingTabFrom(value: string | undefined): LendingTab | null {
  return LENDING_TABS.find((tab) => tab === value) ?? null;
}
