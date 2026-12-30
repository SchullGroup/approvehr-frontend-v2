/** The tabs of Pay early. No `"use client"`: `page.tsx` reads them on the server. */
export const PAY_EARLY_TABS = ["earned", "waiting", "all"] as const;
export type PayEarlyTab = (typeof PAY_EARLY_TABS)[number];
