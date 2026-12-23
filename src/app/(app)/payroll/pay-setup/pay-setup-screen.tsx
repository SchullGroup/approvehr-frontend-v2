"use client";

import { ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { BackHome } from "@/components/portal/require-permission";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { useCan } from "@/lib/permissions";
import { useFeatures } from "@/lib/store/features";
import { BenefitsPanel } from "./benefits-panel";
import { GradesPanel } from "./grades-panel";
import { LineTypesPanel } from "./line-types-panel";
import { PayHome } from "./pay-home";
import { PensionSchemePanel } from "./pension-scheme-panel";
import {
  PAY_SETUP_VIEWS,
  VIEW_TITLE,
  type Back,
  type PaySetupView,
} from "./tabs";

/**
 * Pay setup: one address, one page, and four parts one press below it.
 *
 * ## Who may see which part
 *
 * What pay is made of is read with `VIEW_SALARIES` on the API, so that gates
 * everything but Benefits. Benefits withholds its cost figures on that same
 * permission and lets somebody who enrols people carry on working, so it asks
 * the two permissions the API reads plans for (L5): View salaries alone was
 * shown it only to be refused by it. Somebody holding only `EDIT_RECORDS` gets
 * Benefits and nothing else, which is the honest answer rather than a locked
 * door.
 */
export function PaySetupScreen({ view }: { view: PaySetupView }) {
  const canView = useCan("VIEW_SALARIES");
  const canPrice = useCan("MANAGE_PAY_STRUCTURE");
  const canEnrol = useCan("EDIT_RECORDS");
  const { grades } = useFeatures();

  const views = PAY_SETUP_VIEWS.filter((one) =>
    one === "benefits"
      ? canPrice || canEnrol
      : canView && (one !== "grades" || grades),
  );
  /* A link to something this reader may not see opens the first they may. */
  const shown = views.includes(view) ? view : views[0];

  if (!shown) {
    return (
      <LedgerPage>
        <PageHeader title={VIEW_TITLE.home} />
        <PageBody>
          <EmptyState
            plain
            icon={<ShieldAlert aria-hidden="true" />}
            title="Pay setup is not part of your access"
            description="It is for people who can see salaries."
            action={<BackHome />}
          />
        </PageBody>
      </LedgerPage>
    );
  }

  if (shown === "home") return <PayHome views={views} />;

  /* Only somebody who can see the first page is offered a way back to it. */
  const back: Back = views.includes("home")
    ? [{ href: "/payroll/pay-setup", label: VIEW_TITLE.home }]
    : undefined;
  return (
    <LedgerPage>
      {shown === "bonuses" && <LineTypesPanel back={back} />}
      {shown === "pension" && <PensionSchemePanel back={back} />}
      {shown === "grades" && <GradesPanel back={back} />}
      {shown === "benefits" && <BenefitsPanel back={back} />}
    </LedgerPage>
  );
}
