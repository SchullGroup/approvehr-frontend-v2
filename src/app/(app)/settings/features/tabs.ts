/** The tabs of Features. No `"use client"`: `page.tsx` reads them on the server. */
export const FEATURE_TABS = ["modules", "record", "advanced"] as const;
export type FeatureTab = (typeof FEATURE_TABS)[number];
