import type { Metadata } from "next";
import { tabFromQuery } from "@/lib/url-tab";
import { RatingScaleForm } from "./scale-form";
import { SCORING_TABS } from "./tabs";
import { ScoringWeightsForm } from "./weights-form";

export const metadata: Metadata = {
  title: "Appraisal scoring",
  description:
    "How an appraisal score is made, which sections and subsections an appraisal asks about and of whom, how an appraiser rule reaches people, what each rating is called, and what work is kept with a final rating.",
};

/**
 * Six tabs, one screen. Parts of the score and Rating names are two halves of the same question,
 * because the weights decide how a mark is *assembled* and the scale decides what the result is
 * *called*. Sections is the framework an appraisal asks about: its sections, and the subsections
 * under them while the company uses them, with who is asked about each and whether only people who
 * lead others are. The same editor opens in a dialog from Competency ratings.
 * Somebody arriving to change one almost always wants to see the other, and splitting them
 * across two pages would put "what is a 4" somewhere nobody looking at the appraisal settings
 * would find it — the same discoverability failure `Settings → Features` had.
 *
 * The switch for whether forms ask for an overall mark is on the second tab, ahead of the names,
 * because the names are what that page offers. It is not frozen onto a period the way the weights
 * and the names are: it is read when a form opens.
 *
 * Departments is the one place a department is given weights of its own: which departments follow the
 * company's and which do not, each department's set in the same editor as the company's, and the
 * switch for a person who changes department during a period. It is mounted only while it is open.
 *
 * Appraisers holds the two choices about how an appraiser rule reaches people: whether a department's rule
 * also covers the departments below it, and which rule wins when a team rule and a job role rule name
 * different appraisers. A rule itself is written on Who appraises whom. Mounted only while it is open.
 *
 * The last tab, Records, says how long the finished work behind a final rating is kept, and
 * whether people may use their own finished work in their review answers. Neither is about scoring
 * and nothing in either reaches a mark. They are here because they are a company's decisions about
 * the performance module, made once, and a tab on this page is where somebody looking at the
 * appraisal settings would look. See `work-record-card.tsx` and `work-in-answers-card.tsx`.
 *
 * `ScoringWeightsForm` owns the page header, because it owns the breadcrumb and the demo badge,
 * and the six are its tabs: it is handed the scale form to show on its own tab.
 */
export default async function PerformanceSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  return (
    <ScoringWeightsForm
      initialTab={tabFromQuery(tab, SCORING_TABS, "weights")}
      scale={<RatingScaleForm />}
    />
  );
}
