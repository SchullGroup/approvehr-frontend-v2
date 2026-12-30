import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { tabFromQuery } from "@/lib/url-tab";
import { ScoringOverview } from "./overview";
import { SCORING_TABS, scoringTabHref } from "./places";

export const metadata: Metadata = {
  title: "Appraisal scoring",
  description:
    "How an appraisal score is made, how an appraiser rule reaches people, what each rating is called, and what work is kept with a final rating.",
};

/**
 * The first tab, or the one a link asked for. Parts of the score, Sections and
 * Departments are pages of their own behind their tab.
 */
export default async function PerformanceSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  const at = tabFromQuery(tab, SCORING_TABS, "weights");
  if (at === "weights" || at === "sections" || at === "departments")
    redirect(scoringTabHref(at));
  return <ScoringOverview tab={at} />;
}
