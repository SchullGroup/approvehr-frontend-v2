/** The tabs of Integrations. No `"use client"`: `page.tsx` reads them on the server. */
export const INTEGRATION_TABS = ["trackers", "upcoming"] as const;
export type IntegrationTab = (typeof INTEGRATION_TABS)[number];
