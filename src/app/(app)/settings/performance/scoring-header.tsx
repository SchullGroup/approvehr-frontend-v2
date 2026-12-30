"use client";

import type { ReactNode } from "react";
import { LinkTabs } from "@/components/ui";
import { PageHeader } from "@/components/portal/shell";
import { APPRAISERS_TAB } from "@/lib/performance/appraiser-rule-options";
import { SCORING_TABS, scoringTabHref, type ScoringTabId } from "./places";

const LABEL: Record<ScoringTabId, string> = {
  weights: "Parts of the score",
  sections: "Sections",
  departments: "Departments",
  appraisers: APPRAISERS_TAB,
  marks: "Rating names",
  records: "Records",
};

/** The heading and tabs every part of Appraisal scoring shares. */
export function ScoringHeader({
  tab,
  action,
  meta,
}: {
  tab: ScoringTabId;
  action?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <PageHeader
      title="Appraisal scoring"
      breadcrumb={[{ href: "/settings", label: "Settings" }]}
      {...(meta ? { meta } : {})}
      {...(action ? { action } : {})}
      tabs={
        <LinkTabs
          look="plain"
          label="Appraisal scoring"
          items={SCORING_TABS.map((id) => ({
            href: scoringTabHref(id),
            label: LABEL[id],
          }))}
          activeHref={scoringTabHref(tab)}
        />
      }
    />
  );
}
