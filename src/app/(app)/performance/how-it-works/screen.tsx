"use client";

import { PageBody, PageHeader } from "@/components/portal/shell";
import { Card, CardBody } from "@/components/ui";
import { LoadState } from "@/components/ui/load-state";
import { HowItWorksExplanation } from "@/components/performance/how-it-works-explanation";
import { HOW_SUBJECT } from "@/lib/performance/advanced-settings-wording";
import { useHowItWorks } from "@/lib/store/advanced-settings";
import { FrameworkDisclosure, HowItWorksBody } from "../how-it-works";
import { SectionsAsked } from "./sections-asked";

/**
 * What this company's own settings mean, in the server's sentences. Where the server does not have
 * them (a server a deploy behind, or no server) the page keeps what it always had: who is asked what,
 * built from the sections. A read that failed says so with a retry and keeps those words too, so a
 * stumble is never read as the server having nothing to say. Once the server's explanation is in, it
 * is the one block: it already says who is asked, and two accounts of one thing would disagree.
 */
function CompanyExplained() {
  const { data, loading, error, absent, reload } = useHowItWorks(null);
  if (absent) return <SectionsAsked />;
  return (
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
          <Card>
            <CardBody>
              <HowItWorksExplanation data={data} />
            </CardBody>
          </Card>
        )}
      </LoadState>
      {error !== null && <SectionsAsked />}
    </>
  );
}

/**
 * The whole explanation, on a page somebody chooses to open.
 *
 * ## Why it moved off the performance screen
 *
 * It was a disclosure on `now.tsx` — the screen an employee opens to do their
 * own self-review — and it ran to seven sections, including the rules about
 * weights summing to exactly 100%, shares being frozen when a period opens, and
 * an unscored part being left out rather than counted as nought.
 *
 * Every one of those is true and none of them is an employee's business. They
 * cannot set the weights, cannot freeze them, and cannot do anything about an
 * unrecorded part. Put in front of somebody who came to write four sentences
 * about their own year, it reads as the product explaining its internals rather
 * than telling them what to do.
 *
 * So the screen keeps four lines — what a period is, what they do, what their
 * mark is made of, what happens at the end — and this page holds the rest, for
 * whoever runs a period and for anybody who wants it.
 */
export function HowAppraisalsWorkScreen() {
  return (
    <>
      <PageHeader
        title="How appraisals work"
        breadcrumb={[{ href: "/performance", label: "Performance" }]}
      />
      <PageBody className="flex flex-col gap-6">
        {/* First, because it is the part that is about this company and not about appraisals in
            general: who is asked what, from the settings it has saved. */}
        <CompanyExplained />
        <Card>
          <CardBody>
            <HowItWorksBody />
          </CardBody>
        </Card>

        {/* The four competency groups. It was a closed reveal on the
            performance landing, was taken off it, and then rendered
            **nowhere** — exported with no importers, so a real piece of
            reference had quietly left the product.

            Here rather than back there: it is a framework, it does not change
            between periods, and nobody has to act on it, which is the test for
            reference content. This is the page for that, and the landing page
            is for the one thing somebody came to do. */}
        <Card>
          <CardBody>
            <FrameworkDisclosure />
          </CardBody>
        </Card>
      </PageBody>
    </>
  );
}
