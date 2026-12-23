import type { Metadata } from "next";
import { tabFromQuery } from "@/lib/url-tab";
import { RolesScreen } from "./roles-screen";
import { ROLES_TABS } from "./tabs";

export const metadata: Metadata = {
  title: "Access",
  description:
    "Who can see salaries, approve payroll, or export employee data.",
};

/**
 * `?open=<roleId>` is read here, server-side, and handed down as a prop, the same
 * way `ShiftsPage` reads `?tab=`: `useSearchParams` in the client screen would
 * force the whole page into a Suspense boundary for one string. It is what lets
 * the header search open a role directly instead of landing on the bare list.
 *
 * An old link to a tab that is gone (`?tab=invitations`) lands on People, which
 * is where invitations are now.
 */
export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string | string[]; tab?: string | string[] }>;
}) {
  const { open, tab } = await searchParams;
  const single = Array.isArray(open) ? open[0] : open;
  const openId = single?.trim() ? single.trim() : null;
  return (
    <RolesScreen
      initialOpenId={openId}
      initialTab={tabFromQuery(tab, ROLES_TABS, openId ? "roles" : "people")}
    />
  );
}
