"use client";

import { SegmentedControl } from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useMoneyPrivacy } from "@/lib/store/money-privacy";
import { type ThemeChoice, useThemeChoice } from "@/lib/store/theme";

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

type AmountsChoice = "show" | "hide";

const AMOUNT_OPTIONS: { value: AmountsChoice; label: string }[] = [
  { value: "show", label: "Show" },
  { value: "hide", label: "Hide" },
];

/**
 * Personal, not company-wide — deliberately no permission gate. Nothing here
 * is org-visible, so unlike every other page of Settings, nobody needs to
 * let you change it.
 */
export function AppearanceScreen() {
  const { choice, setChoice } = useThemeChoice();
  const { hidden, setHidden } = useMoneyPrivacy();

  return (
    <>
      <PageHeader
        title="Appearance"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        subline="Only for you, on this device."
      />
      <PageBody>
        <div className="max-w-3xl divide-y divide-line border-y border-line">
          <Choice title="Theme">
            <SegmentedControl<ThemeChoice>
              label="Theme"
              options={OPTIONS}
              value={choice}
              onChange={setChoice}
            />
          </Choice>
          <Choice
            title="Pay figures"
            detail="Hide turns every amount into dots, for when you share your screen."
          >
            <SegmentedControl<AmountsChoice>
              label="Pay figures"
              options={AMOUNT_OPTIONS}
              value={hidden ? "hide" : "show"}
              onChange={(next) => setHidden(next === "hide")}
            />
          </Choice>
        </div>
      </PageBody>
    </>
  );
}

function Choice({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
      <div className="min-w-0">
        <h2 className="text-body-sm font-medium text-ink">{title}</h2>
        {detail && <p className="mt-0.5 text-body-sm text-muted">{detail}</p>}
      </div>
      {children}
    </section>
  );
}
