import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { tabFromQuery } from "@/lib/url-tab";
import { ScoringOverview } from "./overview";
import { PAGE_OF_TAB, SCORING_TABS } from "./places";

export const metadata: Metadata = {
  title: "Appraisal scoring",
  description:
    "How an appraisal score is made, how an appraiser rule reaches people, what each rating is called, and what work is kept with a final rating.",
};

/**
 * One list of what is set now. What does not fit in a pop-up is a page of its own
 * behind it: the parts of the score, the sections and the departments.
 */
export default async function PerformanceSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  const at = tabFromQuery(tab, SCORING_TABS, "marks");
  const page = PAGE_OF_TAB[at];
  if (page) redirect(page);
  return <ScoringOverview at={at} />;
}
