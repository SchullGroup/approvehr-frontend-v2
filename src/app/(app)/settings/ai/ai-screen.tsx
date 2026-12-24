"use client";

import Link from "next/link";
import {
  Button,
  Disclosure,
  Modal,
  Skeleton,
  StatusLine,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  SettingRow,
  SettingRows,
  SettingSwitchRow,
} from "@/components/settings/setting-rows";
import { useCan } from "@/lib/permissions";
import { refreshAssistantStatus, useAssistantAvailable } from "@/lib/store/ai";
import { useAi2Usage } from "@/lib/store/ai2-usage";
import { FEATURE_COPY, useFeatureSettings } from "@/lib/store/features";
import { formatDateShort } from "@/lib/time";

/**
 * AI: what this company lets it do, and what each choice sends.
 *
 * Three switches and no master, because each one sends something different and a company
 * may want one without another. All start off, for every company. The key itself is not
 * here: it is an environment variable read at boot, so a field could only look like it
 * saves one.
 */

const SWITCHES = [
  { key: "aiSuggestions", use: "suggestions" },
  { key: "aiAssistant", use: "assistant" },
  { key: "aiAppraisals", use: "appraisals" },
] as const;

export function AiScreen() {
  const { connected, uses, loading, assistant } = useAssistantAvailable();
  const features = useFeatureSettings();
  const canManage = useCan("MANAGE_SETTINGS");
  const usage = useAi2Usage();
  const how = useOpened<true>();
  const on = uses ? SWITCHES.filter(({ use }) => uses[use]).length : 0;

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        title="AI"
        subline={
          loading ? undefined : (
            <StatusLine tone={on > 0 ? "good" : "quiet"}>
              {on > 0 ? "On" : "Off"}
            </StatusLine>
          )
        }
      />

      <PageBody className="flex flex-col gap-10">
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : connected && uses ? (
          <div className="flex flex-col gap-3">
            <SettingRows>
              {SWITCHES.map(({ key }) => (
                <SettingSwitchRow
                  key={key}
                  label={FEATURE_COPY[key].label}
                  description={FEATURE_COPY[key].line}
                  checked={features.flags[key]}
                  busy={
                    !features.editable ||
                    features.loading ||
                    features.saving !== null
                  }
                  save={async (next) => {
                    await features.setFeature(key, next);
                    await refreshAssistantStatus();
                  }}
                />
              ))}
            </SettingRows>
            <p className="text-body-sm text-muted">
              {features.editable
                ? "AI only suggests. It never scores, saves or sends anything itself."
                : "Changing this needs the “Change company settings” permission."}
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-prose min-w-0 text-body-sm text-body">
              No AI provider is connected.
              {!canManage && " Whoever manages your settings can connect one."}
            </p>
            {canManage && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => how.show(true)}
              >
                How to connect one
              </Button>
            )}
          </div>
        )}

        {connected && (assistant || usage) && (
          <SettingRows>
            {assistant && <SettingRow label="Provider" value={assistant} />}
            {usage && (
              <>
                <SettingRow
                  label="Used today"
                  note="Starts again at midnight UTC"
                  value={`${String(usage.day.usedPercent)}%`}
                />
                {/* The month resets at UTC midnight too, so its date is
                    written in UTC: the company's own zone would round it to
                    the wrong day on either side. */}
                <SettingRow
                  label="Used this month"
                  note={`Starts again on ${formatDateShort(usage.month.periodEnd, "UTC")}`}
                  value={`${String(usage.month.usedPercent)}%`}
                />
              </>
            )}
          </SettingRows>
        )}

        <Disclosure title="What is sent, and what is not" level={2}>
          <WhatIsSent />
        </Disclosure>
      </PageBody>

      {how.about && (
        <Modal
          open={how.open}
          onClose={how.close}
          size="sm"
          title="Connect an AI provider"
          footer={
            <Button variant="accent" onClick={how.close}>
              Done
            </Button>
          }
        >
          <ol className="flex list-decimal flex-col gap-3 pl-5 text-body-sm text-body">
            <li>
              Whoever runs your server sets{" "}
              <code className="text-ink">GEMINI_API_KEY</code> or{" "}
              <code className="text-ink">ANTHROPIC_API_KEY</code> on the API.
              With both set, Claude answers.
            </li>
            <li>
              They restart the API. The switches then appear here, all off.
            </li>
          </ol>
        </Modal>
      )}
    </>
  );
}

/** Privacy, use by use. Cut the words here, never a fact: `modules/ai` in the API is what
 *  each line has to match, and the data processing agreement says the same in its rows. */
function WhatIsSent() {
  return (
    <div className="flex max-w-prose flex-col gap-6 text-body-sm text-body">
      <Part title="Writing suggestions">
        <p>
          The goal and its measures, the headline or paragraph you type, what is
          already open on the project, and for a new period your department
          names and headcount. No pay, and no names unless you type one.
        </p>
      </Part>
      <Part title="Assistant">
        <p>
          Your question, the last few messages, your published policies and help
          articles, and the records it looks up to answer. Those can include
          names, contact details, dates of birth, pay, leave and loans, but only
          what the person asking may already see.
        </p>
        <p>
          Never sent: account numbers, pension PINs, TINs, the reason somebody
          gave for leave, a loan or leaving, and what a help desk ticket says.
          We keep no copy of the conversation.
        </p>
      </Part>
      <Part title="Appraisal help">
        <p>
          The scores, the evidence beside them, and what the manager and the
          person wrote. Everybody&rsquo;s names are taken out first. An answer
          the form asks for in the person&rsquo;s own words is never sent.
        </p>
      </Part>
      <p className="text-muted">
        Who receives it is in the{" "}
        {/* Not prefetched: `/dpa` is served by the landing site and the proxy
            answers it with a redirect there, which a prefetch would turn into
            a blocked cross-origin request. */}
        <Link
          href="/dpa"
          prefetch={false}
          className="text-accent-text underline underline-offset-2 hover:text-ink"
        >
          data processing agreement
        </Link>
        .
      </p>
    </div>
  );
}

function Part({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}
