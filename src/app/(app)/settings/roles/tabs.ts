/**
 * The tab ids for Access, and nothing else, so `page.tsx` can read `?tab=` on
 * the server (see `lib/url-tab.ts`). Labels are in the screen.
 */
export const ROLES_TABS = ["people", "roles"] as const;

export type RolesTabId = (typeof ROLES_TABS)[number];
