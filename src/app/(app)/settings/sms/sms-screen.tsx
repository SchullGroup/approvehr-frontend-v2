"use client";

import { useState } from "react";
import { MessageSquare } from "lucide-react";
import {
  Button,
  Disclosure,
  EmptyState,
  LoadState,
  Tabs,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  SettingRow,
  SettingRows,
  SettingSwitchRow,
} from "@/components/settings/setting-rows";
import { providerName, sentThisWeek, statusHeadline } from "@/lib/api/sms";
import { FEATURE_COPY, useFeatureSettings } from "@/lib/store/features";
import { useSession } from "@/lib/store/session";
import { useSmsStatus } from "@/lib/store/sms";
import type { ConsentTarget } from "./consent-dialog";
import { PeopleTab } from "./people-tab";

/**
 * Text messages, for whoever manages settings.
 *
 * **Overview** answers "is this working", with the switch first. **People**
 * answers "who has agreed, and how".
 *
 * Whenever no text provider is connected, the overview says first that nothing
 * is sent, whatever the switch says: a switch that is on while nothing can leave
 * must not read as working. The API's own account is behind the icon beside it.
 *
 * Offline there is nothing to show. A subscription this browser made up would be
 * a claim that somebody agreed to be texted.
 */
type SmsTab = "overview" | "people";

const HEADING = {
  title: "Text messages",
  breadcrumb: [{ href: "/settings", label: "Settings" }],
};

export function SmsScreen() {
  const { isConnected } = useSession();
  if (isConnected) return <TextMessages />;
  return (
    <>
      <PageHeader {...HEADING} />
      <PageBody>
        <EmptyState
          plain
          icon={<MessageSquare aria-hidden="true" />}
          title="Not available offline"
          description="Text messages need a signed-in company account."
        />
      </PageBody>
    </>
  );
}

function TextMessages() {
  const [tab, setTab] = useState<SmsTab>("overview");
  const status = useSmsStatus();
  /* `"choose"` is HR picking a person, an object is a row's own. */
  const consenting = useOpened<ConsentTarget | "choose">();

  return (
    <>
      <PageHeader
        {...HEADING}
        action={
          tab === "people" ? (
            <Button variant="accent" onClick={() => consenting.show("choose")}>
              Record written consent
            </Button>
          ) : undefined
        }
        tabs={
          <Tabs
            look="plain"
            items={[
              { id: "overview", label: "Overview" },
              { id: "people", label: "People" },
            ]}
            value={tab}
            onChange={(next) => setTab(next as SmsTab)}
          />
        }
      />
      <PageBody>
        {tab === "overview" ? (
          <Overview status={status} />
        ) : (
          <PeopleTab consenting={consenting} onChanged={status.reload} />
        )}
      </PageBody>
    </>
  );
}

function Overview({ status }: { status: ReturnType<typeof useSmsStatus> }) {
  const features = useFeatureSettings();
  const now = status.data;
  const headline = now ? statusHeadline(now) : null;
  const sent = now ? sentThisWeek(now) : 0;
  const segments = now?.thisWeek.segments ?? 0;

  return (
    <LoadState
      loading={status.loading}
      error={status.error}
      subject="the text message status"
      onRetry={status.reload}
      missingMeans="module"
    >
      {now && (
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-4">
            {/* The quiet ones, off and nobody yet, are already the answers below. */}
            {headline?.attention && (
              <p className="flex items-center gap-1.5 text-body-sm text-ink">
                {headline.text}
                {now.notes.length > 0 && (
                  <InfoTooltip
                    label="More about this"
                    text={now.notes.join(" ")}
                  />
                )}
              </p>
            )}
            {!features.editable && (
              <p className="text-body-sm text-muted">
                Changing this needs the “Change company settings” permission.
              </p>
            )}
            <SettingRows>
              <SettingSwitchRow
                label={FEATURE_COPY.smsDigest.label}
                description={FEATURE_COPY.smsDigest.line}
                checked={features.flags.smsDigest}
                busy={
                  !features.editable ||
                  features.loading ||
                  features.saving === "smsDigest"
                }
                save={async (next) => {
                  await features.setFeature("smsDigest", next);
                  status.reload();
                }}
              />
              <SettingRow
                label="Text provider"
                value={now.transport.sends ? "Connected" : "Not connected"}
                note={now.transport.sends ? providerName(now) : undefined}
              />
              <SettingRow
                label="Opted in"
                value={now.subscribers.optedIn || "Nobody"}
                note={
                  now.subscribers.optedOut > 0
                    ? `${String(now.subscribers.optedOut)} opted out`
                    : undefined
                }
              />
              <SettingRow
                label="Sent this week"
                value={sent || "None"}
                note={
                  segments > 0
                    ? `${String(segments)} ${segments === 1 ? "segment" : "segments"} used`
                    : undefined
                }
              />
            </SettingRows>
          </div>
          <Rules />
        </div>
      )}
    </LoadState>
  );
}

/**
 * The rules, behind a click. The two that matter in the moment (nothing is sent
 * without a provider, HR cannot undo a person's own opt-out) are also said where
 * they apply.
 */
function Rules() {
  return (
    <Disclosure title="What gets sent, and to whom" level={2}>
      <ul className="flex flex-col gap-2 text-body-sm text-body">
        <li>Only people who opted in are texted, one by one.</li>
        <li>
          They opt in themselves in the app, or you record a signed form for
          them.
        </li>
        <li>The text has counts and a link, never pay or health details.</li>
        <li>
          They can stop it from the link in the text or in the app. HR cannot
          undo that.
        </li>
        <li>Nothing is sent until a text provider is connected.</li>
      </ul>
    </Disclosure>
  );
}
