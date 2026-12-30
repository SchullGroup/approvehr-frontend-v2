"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { ButtonLink, Input } from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useMoneyPrivacy } from "@/lib/store/money-privacy";
import { useSession } from "@/lib/store/session";
import { useSettingsSearchHistory } from "@/lib/store/settings-search-history";
import { useSetupChecklist } from "@/lib/store/setup-checklist";
import { useFeatures } from "@/lib/store/features";
import { useAssistantAvailable } from "@/lib/store/ai";
import { useSmsStatus } from "@/lib/store/sms";
import { useThemeChoice } from "@/lib/store/theme";
import { useWorkTrackerProviders } from "@/lib/store/work-trackers";
import { SETUP_ANSWERED, featuresAnswer, setupAnswers } from "./answers";
import { BillingRow, useBillingStatus } from "./billing-card";
import { checklistRows } from "./checklist";
import {
  BILLING,
  PAGE_WORDS,
  SETTINGS_GROUPS,
  SETTINGS_PAGES,
  matches,
  termsOf,
  type SettingsNeeds,
  type SettingsPage,
} from "./filter";
import { SettingRow, SettingRows, type SettingAnswer } from "./setting-rows";

/**
 * Settings: every page once, in six groups, each with what it is set to now
 * where that is already known (`answers.ts`).
 *
 * A page that cannot be used yet on this server (the assistant, text messages,
 * integrations) is not listed until it can (U52).
 */

/**
 * Which of the pages that need something on the server have it.
 *
 * Each answer is `false` until it is known, so a page appears a moment late
 * rather than appearing and then going.
 */
function useServerHas(): Record<SettingsNeeds, boolean> {
  /* The server's answer, not the company's: a page with switches on it has to be found
     while they are all off. */
  const { connected: assistant } = useAssistantAvailable();
  const sms = useSmsStatus();
  const trackers = useWorkTrackerProviders();
  return {
    assistant,
    sms: sms.data?.transport.sends === true,
    integrations: trackers.providers.some(
      (provider) =>
        (provider.available && provider.configured) ||
        provider.connections.length > 0,
    ),
  };
}

/** The pages this company can use, before any search. */
export function listedPages(
  pages: readonly SettingsPage[],
  features: Partial<Record<"departments" | "appraisals", boolean>>,
  has: Record<SettingsNeeds, boolean>,
): SettingsPage[] {
  return pages.filter(
    (page) =>
      (page.feature === undefined || features[page.feature] !== false) &&
      (page.needs === undefined || has[page.needs]),
  );
}

export function SettingsScreen() {
  /* No year argument. Connected, the API answers from its own clock and says
     which year it used; offline the hook uses the demo's fixed date. */
  const { facts, loading, error, reload } = useSetupChecklist();
  /* One next step, never a list: the first row that still needs doing. */
  const next =
    facts === null
      ? undefined
      : checklistRows(facts).find(
          (row) => row.status === "todo" || row.status === "attention",
        );

  const { user } = useSession();
  const features = useFeatures();
  const theme = useThemeChoice();
  const amounts = useMoneyPrivacy();
  const listed = listedPages(SETTINGS_PAGES, features, useServerHas());
  const answers: Record<string, SettingAnswer | null> = {
    ...(facts
      ? setupAnswers(
          facts,
          user?.organization?.tradingName ??
            user?.organization?.legalName ??
            null,
        )
      : {}),
    "/settings/features": featuresAnswer(features),
    "/settings/appearance": {
      text: `${theme.choice === "dark" ? "Dark" : "Light"}${amounts.hidden ? ", pay hidden" : ""}`,
    },
  };

  /* The search narrows what is already on the page and changes nothing about
     what the page reads. Held in state and not in the address because there is
     nothing to share or come back to, and nothing is stored. */
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const history = useSettingsSearchHistory();
  const terms = termsOf(query);
  const filtering = terms.length > 0;
  const hasBilling = useBillingStatus() !== null;

  const shown = listed.filter((page) =>
    matches(terms, {
      title: page.title,
      description: page.description,
      words: PAGE_WORDS[page.href] ?? [],
    }),
  );
  /* Not one of the settings pages, so it answers only to its own words, and only
     where it is on this person's screen at all. */
  const showBilling = hasBilling && matches(terms, BILLING);
  const matchCount = shown.length + (showBilling ? 1 : 0);

  return (
    <>
      <PageHeader title="Settings" />

      <PageBody className="flex flex-col gap-8">
        <div role="search" className="flex flex-col gap-2">
          <div className="relative w-full max-w-md">
            <Input
              type="search"
              value={query}
              placeholder="Search settings"
              aria-label="Search settings"
              icon={<Search aria-hidden="true" />}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => {
                setFocused(false);
                if (matchCount > 0) history.add(query);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") history.add(query);
              }}
            />
            {/* Offered when the box is clicked into and still empty. A press
                on the list must not take focus from the box, or the list would
                close before the press landed. */}
            {focused && !filtering && history.recent.length > 0 && (
              <div
                className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-line bg-surface p-1 shadow-lg"
                onMouseDown={(e) => e.preventDefault()}
              >
                <div className="flex items-center justify-between px-3 py-1.5">
                  <span className="text-meta text-muted">Recent searches</span>
                  <button
                    type="button"
                    onClick={history.clear}
                    className="text-meta text-muted hover:text-ink hover:underline"
                  >
                    Clear history
                  </button>
                </div>
                <ul>
                  {history.recent.map((item) => (
                    <li key={item}>
                      <button
                        type="button"
                        onClick={() => setQuery(item)}
                        className="w-full rounded-md px-3 py-2 text-left text-body-sm text-ink hover:bg-canvas"
                      >
                        {item}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          {filtering && (
            <p role="status" className="text-body-sm text-muted">
              {matchCount === 0 ? (
                <>
                  Nothing in settings matches &ldquo;{query.trim()}&rdquo;.{" "}
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="font-medium text-accent-text hover:underline"
                  >
                    Clear the search
                  </button>
                </>
              ) : (
                `${matchCount} ${matchCount === 1 ? "match" : "matches"}`
              )}
            </p>
          )}
        </div>

        {error && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
            What some of these are set to did not load.
            <button
              type="button"
              onClick={reload}
              className="font-medium text-accent-text hover:underline"
            >
              Try again
            </button>
          </p>
        )}

        {!filtering && !loading && next && (
          <section
            aria-label="Next step"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted"
          >
            <p>{next.detail}</p>
            <ButtonLink href={next.href} variant="outline" size="sm">
              {next.linkLabel}
            </ButtonLink>
          </section>
        )}

        {/* Two columns that fill evenly, whatever a search leaves in them. */}
        <div className="gap-x-16 lg:columns-2">
          {SETTINGS_GROUPS.map((group) => {
            const pages = shown.filter((page) => page.group === group.id);
            const billing = group.id === "pay" && showBilling;
            if (pages.length === 0 && !billing) return null;
            return (
              <div key={group.id} className="mb-10 break-inside-avoid">
                <LedgerSection title={group.title}>
                  <SettingRows>
                    {pages.map((page) => (
                      <SettingRow
                        key={page.href}
                        label={page.title}
                        href={page.href}
                        answer={answers[page.href]}
                        loading={loading && SETUP_ANSWERED.has(page.href)}
                      />
                    ))}
                    {billing && <BillingRow />}
                  </SettingRows>
                </LedgerSection>
              </div>
            );
          })}
        </div>
      </PageBody>
    </>
  );
}
