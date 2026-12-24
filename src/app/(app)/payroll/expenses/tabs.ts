/** The tabs of Expenses. No `"use client"`: `page.tsx` reads them on the server. */
export const EXPENSE_TABS = ["waiting", "owed", "claims", "types"] as const;
export type ExpenseTab = (typeof EXPENSE_TABS)[number];
