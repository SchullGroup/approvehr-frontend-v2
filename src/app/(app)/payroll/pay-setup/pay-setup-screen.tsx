"use client";

import {
  Coins,
  Gift,
  HeartPulse,
  Layers,
  Scissors,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { EmptyState, Tabs } from "@/components/ui";
import { BackHome } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useCan } from "@/lib/permissions";
import { useFeatures } from "@/lib/store/features";
import { useUrlTab } from "@/hooks/use-url-tab";
import { BenefitsPanel } from "./benefits-panel";
import { ComponentsPanel } from "./components-panel";
import { GradesPanel } from "./grades-panel";
import { LineTypesPanel } from "./line-types-panel";
import { SettingsPanel } from "./settings-panel";
import { PAY_SETUP_TABS, type PaySetupTab } from "./tabs";

const META: Record<PaySetupTab, { label: string; icon: React.ReactNode }> = {
  allowances: { label: "Allowances", icon: <Coins aria-hidden="true" /> },
  bonuses: { label: "Bonuses", icon: <Gift aria-hidden="true" /> },
  deductions: { label: "Deductions", icon: <Scissors aria-hidden="true" /> },
  settings: {
    label: "Settings",
    icon: <SlidersHorizontal aria-hidden="true" />,
  },
  grades: { label: "Grades", icon: <Layers aria-hidden="true" /> },
  benefits: { label: "Benefits", icon: <HeartPulse aria-hidden="true" /> },
};

/**
 * Pay setup: one page, six tabs, each a card with one job.
 *
 * The tabs are the owner's design. They were folded into one long page once and
 * asked for back: a tab says where a thing lives, a list has to be read.
 *
 * ## Who may see which tab
 *
 * What pay is made of is read with `VIEW_SALARIES` on the API, so that gates
 * everything but Benefits. Benefits withholds its cost figures on that same
 * permission and lets somebody who enrols people carry on working, so it asks
 * the two permissions the API reads plans for (L5): View salaries alone was
 * shown it only to be refused by it. Somebody holding only `EDIT_RECORDS` gets
 * Benefits and nothing else, which is the honest answer rather than a locked
 * door.
 */
export function PaySetupScreen({ initialTab }: { initialTab: PaySetupTab }) {
  const canView = useCan("VIEW_SALARIES");
  const canPrice = useCan("MANAGE_PAY_STRUCTURE");
  const canEnrol = useCan("EDIT_RECORDS");
  const { grades } = useFeatures();
  const [tab, change] = useUrlTab(initialTab, PAY_SETUP_TABS);

  const visible = PAY_SETUP_TABS.filter((id) =>
    id === "benefits"
      ? canPrice || canEnrol
      : canView && (id !== "grades" || grades),
  );
  /* A link to something this reader may not see opens the first they may. */
  const shown = visible.includes(tab) ? tab : visible[0];

  return (
    <>
      <PageHeader title="Pay setup" />
      <PageBody>
        {!shown ? (
          <EmptyState
            plain
            icon={<ShieldAlert aria-hidden="true" />}
            title="Pay setup is not part of your access"
            description="It is for people who can see salaries."
            action={<BackHome />}
          />
        ) : (
          <Tabs
            items={visible.map((id) => ({ id, ...META[id] }))}
            value={shown}
            onChange={change}
          >
            {shown === "allowances" && <ComponentsPanel kind="ALLOWANCE" />}
            {shown === "bonuses" && <LineTypesPanel kind="bonus" />}
            {shown === "deductions" && (
              <div className="flex flex-col gap-5">
                <ComponentsPanel kind="DEDUCTION" />
                <LineTypesPanel kind="deduction" />
              </div>
            )}
            {shown === "settings" && <SettingsPanel />}
            {shown === "grades" && <GradesPanel />}
            {shown === "benefits" && <BenefitsPanel />}
          </Tabs>
        )}
      </PageBody>
    </>
  );
}
