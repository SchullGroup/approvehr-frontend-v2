"use client";

import { useState } from "react";
import { ButtonLink, LoadState, Select, Tabs } from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  ADVANCED_FEATURE_KEYS,
  FEATURE_KEYS,
  MODULE_FEATURE_KEYS,
  RECORD_FIELD_KEYS,
  type FeatureKey,
  type HeadcountBand,
} from "@/lib/api/setup";
import { sourceNote } from "@/lib/demo";
import {
  FEATURE_COPY,
  HEADCOUNT_LABELS,
  useFeatureSettings,
} from "@/lib/store/features";
import { useUrlTab } from "@/hooks/use-url-tab";
import { SettingRows, SwitchRow, refusalText } from "../setting-rows";
import { FEATURE_TABS, type FeatureTab } from "./tabs";

/**
 * What a switch depends on, and the sentence for when it is not met. A lookup
 * rather than an `if` in the row, so the next dependent flag cannot be added
 * without a sentence explaining itself. The API refuses the same thing.
 */
const REQUIRES: Partial<Record<FeatureKey, { key: FeatureKey; why: string }>> =
  {
    multiAppraiser: { key: "appraisals", why: "Needs Appraisals on." },
  };

/**
 * What a switch does on the server and nowhere else. One that saved locally and
 * moved nothing would read as on while nobody was emailed, so with no API the row
 * says why it cannot be switched, and stays off.
 */
const NEEDS_SERVER: Partial<Record<FeatureKey, string>> = {
  birthdayGreetings:
    "Email is sent by the server, so this can only be switched on for a live company.",
};

/** What everybody in the company should be able to count on is said in full. */
const SAID_IN_FULL: readonly FeatureKey[] = [
  "appOpenTracking",
  "birthdayGreetings",
];

const TABS: Record<
  FeatureTab,
  { label: string; keys: readonly FeatureKey[]; note?: string }
> = {
  modules: {
    label: "Modules",
    keys: MODULE_FEATURE_KEYS,
    note: "Switching one off hides it. Nothing in it is deleted.",
  },
  record: {
    label: "Staff record",
    keys: RECORD_FIELD_KEYS,
    note: "Off only stops asking on new records. What is already there stays, and nobody\u2019s pay changes.",
  },
  advanced: { label: "More detail", keys: ADVANCED_FEATURE_KEYS },
};

/**
 * Every part of the product that can be switched on, in one place.
 *
 * Setup hides most of the product on day one, which is only defensible if there
 * is one obvious place that shows everything hidden and turns it on in a click.
 *
 * ## The headcount answer is not a switch
 *
 * It moves two of them: below ten people, departments and grades go off. The API
 * applies that rule, and this page **reports what actually changed** rather than
 * predicting it, because two copies of a rule is how a page starts lying.
 *
 * ## Three tabs, because three different things are being switched
 *
 * The first decides which **screens** exist. The second decides which **fields** a
 * staff record asks for, and the headcount rule deliberately does not touch it:
 * PAYE and pension are statutory for four people as much as for four hundred. The
 * third is depth inside something already on, and the only group whose switches can
 * be unavailable rather than merely off; the row says why, because hiding it would
 * make it impossible to discover.
 */
export function FeaturesScreen({
  initialTab = "modules",
}: {
  initialTab?: FeatureTab;
}) {
  const [tab, changeTab] = useUrlTab(initialTab, FEATURE_TABS);
  const features = useFeatureSettings();
  const connected = features.source === "api";
  const [savingBand, setSavingBand] = useState(false);
  const [bandSaid, setBandSaid] = useState<string | null>(null);

  const changeBand = async (band: HeadcountBand) => {
    const before = features.flags;
    setSavingBand(true);
    setBandSaid(null);
    try {
      const after = await features.setHeadcountBand(band);
      /* From the response, never from a guess at the rule. */
      const off = FEATURE_KEYS.filter((key) => before[key] && !after[key]);
      if (off.length > 0)
        setBandSaid(
          /* "Switched off:" rather than a joined sentence: two of these names
             contain the word "and". */
          `Switched off: ${off.map((key) => FEATURE_COPY[key].label).join(", ")}. You can turn ${off.length > 1 ? "them" : "it"} back on.`,
        );
    } catch (caught) {
      setBandSaid(refusalText(caught));
    } finally {
      setSavingBand(false);
    }
  };

  const row = (key: FeatureKey) => {
    const copy = FEATURE_COPY[key];
    const needs = REQUIRES[key];
    const blocked = needs !== undefined && !features.flags[needs.key];
    const offline = connected ? undefined : NEEDS_SERVER[key];
    const full = SAID_IN_FULL.includes(key);
    const detail = [
      full ? copy.line : null,
      blocked ? needs.why : null,
      offline,
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <SwitchRow
        key={key}
        label={copy.soon ? `${copy.label} (coming soon)` : copy.label}
        detail={detail || undefined}
        help={full ? undefined : copy.line}
        checked={features.flags[key]}
        disabled={!features.editable || blocked || offline !== undefined}
        onChange={(next) => features.setFeature(key, next)}
      />
    );
  };

  return (
    <>
      <PageHeader
        title="Features"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        {...(sourceNote(connected) ? { subline: sourceNote(connected) } : {})}
        tabs={
          <Tabs
            look="plain"
            items={FEATURE_TABS.map((id) => ({ id, label: TABS[id].label }))}
            value={tab}
            onChange={changeTab}
          />
        }
      />

      <PageBody>
        <LoadState
          loading={features.loading}
          error={features.error}
          subject="your features"
          skeleton="list"
        >
          <div className="flex max-w-3xl flex-col gap-6">
            {!features.editable && (
              <p className="text-body-sm text-muted">
                Ask whoever manages settings if one of these should change.
              </p>
            )}
            {features.setupRequired && features.editable && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
                Setup is not finished. It sets these for you.
                <ButtonLink href="/setup" size="sm" variant="outline">
                  Finish setup
                </ButtonLink>
              </p>
            )}

            {tab === "modules" && (
              <div className="flex flex-col gap-2 border-y border-line py-3">
                <label className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-body-sm font-medium text-ink">
                  How many people do you pay?
                  <Select
                    value={features.headcountBand}
                    disabled={!features.editable || savingBand}
                    onChange={(event) =>
                      void changeBand(event.target.value as HeadcountBand)
                    }
                    className="w-auto min-w-44 font-normal"
                  >
                    {(Object.keys(HEADCOUNT_LABELS) as HeadcountBand[]).map(
                      (band) => (
                        <option key={band} value={band}>
                          {HEADCOUNT_LABELS[band]}
                        </option>
                      ),
                    )}
                  </Select>
                </label>
                {bandSaid && (
                  <p role="status" className="text-body-sm text-ink">
                    {bandSaid}
                  </p>
                )}
              </div>
            )}

            <div>
              <SettingRows>{TABS[tab].keys.map(row)}</SettingRows>
              {TABS[tab].note && (
                <p className="mt-3 text-body-sm text-muted">{TABS[tab].note}</p>
              )}
            </div>
          </div>
        </LoadState>
      </PageBody>
    </>
  );
}
