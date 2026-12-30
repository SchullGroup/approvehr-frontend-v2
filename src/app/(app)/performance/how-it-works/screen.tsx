"use client";

import { PageBody, PageHeader } from "@/components/portal/shell";
import { TextLink } from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { LoadState } from "@/components/ui/load-state";
import { HowItWorksExplanation } from "@/components/performance/how-it-works-explanation";
import { HOW_SUBJECT } from "@/lib/performance/advanced-settings-wording";
import { useHowItWorks } from "@/lib/store/advanced-settings";
import { useCan } from "@/lib/permissions";
import { useSections } from "@/lib/store/performance";
import {
  FrameworkDisclosure,
  FromStartToFinish,
  HowItWorksBody,
} from "../how-it-works";
import { SectionsAsked } from "./sections-asked";

/**
 * What the score is made of, for this company.
 *
 * The server's explanation is the one account of it. Where the server has none (a deploy behind, or no
 * server) the page builds its own from the shares and sections it does hold. The two are never drawn
 * together: they come from different settings and disagreed on the same page. A read that failed says
 * so with a retry and keeps the page's own account, so a stumble is never read as the server having
 * nothing to say.
 */
function MadeOf() {
  const { data, loading, error, absent, reload } = useHowItWorks(null);
  const { sections } = useSections();
  const mayChange = useCan("MANAGE_SETTINGS");
  return (
    <>
      <LedgerSection
        title="What a score is made of"
        action={
          mayChange && <TextLink href="/settings/performance">Change</TextLink>
        }
      >
        {absent ? (
          <HowItWorksBody />
        ) : (
          <>
            <LoadState
              loading={loading}
              error={error}
              hasData={data !== null}
              subject={HOW_SUBJECT}
              onRetry={reload}
              skeleton="list"
            >
              {data && (
                <HowItWorksExplanation
                  data={data}
                  managersOnly={
                    new Set(
                      sections
                        .filter((one) => one.managersOnly === true)
                        .map((one) => one.id),
                    )
                  }
                />
              )}
            </LoadState>
            {error !== null && <HowItWorksBody />}
          </>
        )}
      </LedgerSection>
      {(absent || error !== null) && (
        <>
          <SectionsAsked />
          <FrameworkDisclosure />
        </>
      )}
    </>
  );
}

/** What happens in an appraisal, and what its score is made of. Nobody has to act on any of it. */
export function HowAppraisalsWorkScreen() {
  return (
    <>
      <PageHeader
        title="How appraisals work"
        breadcrumb={[{ href: "/performance", label: "Performance" }]}
      />
      <PageBody>
        <div className="flex max-w-3xl flex-col gap-10">
          <LedgerSection title="From start to finish">
            <FromStartToFinish />
          </LedgerSection>
          <MadeOf />
        </div>
      </PageBody>
    </>
  );
}
