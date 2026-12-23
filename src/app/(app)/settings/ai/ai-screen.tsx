"use client";

import Link from "next/link";
import {
  Button,
  Disclosure,
  LedgerSection,
  Modal,
  Skeleton,
  StatusLine,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { SettingRow, SettingRows } from "@/components/settings/setting-rows";
import { useCan } from "@/lib/permissions";
import { useAssistantAvailable } from "@/lib/store/ai";
import { useAi2Usage } from "@/lib/store/ai2-usage";
import { formatDateShort } from "@/lib/time";

/**
 * The assistant: whether it is on, how much of it is used, and where it is.
 *
 * No form here: the credential is an environment variable read at boot, so a
 * field could only look like it saves a key and not. This page exists so the
 * feature can be found at all. Other screens draw nothing when no assistant is
 * wired, which left nowhere saying it existed.
 */

/** Everywhere it appears, and what each one is built from. */
const USES = [
  {
    title: "Ask about your own records",
    where: "Assistant, in the sidebar",
    from: "Whatever the lookups it runs return. They run as you, with your permissions.",
    href: "/assistant",
  },
  {
    title: "Suggest objectives under a company goal",
    where: "Objectives, on a company objective",
    from: "The goal's own title and description, and nothing else.",
    href: "/performance/kpis",
  },
  {
    title: "Write a progress note from a headline",
    where: "Objectives, when recording progress",
    from: "The headline you type. Fewer than ten characters is refused.",
    href: "/performance/kpis",
  },
  {
    title: "Suggest development areas on an appraisal",
    where: "The appraisal form, beside the competency scores",
    from: "Only the competencies scored below target, and the targets.",
    href: "/performance",
  },
];

export function AiScreen() {
  const { available, loading, assistant, reason } = useAssistantAvailable();
  const canManage = useCan("MANAGE_SETTINGS");
  const usage = useAi2Usage();
  const how = useOpened<true>();

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        title="Assistant"
        subline={
          loading ? undefined : (
            <StatusLine tone={available ? "good" : "quiet"}>
              {available ? "On" : "Off"}
            </StatusLine>
          )
        }
      />

      <PageBody className="flex flex-col gap-10">
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : available ? (
          (assistant || usage) && (
            <SettingRows>
              {assistant && (
                <SettingRow label="Answered by" value={assistant} />
              )}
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
          )
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-prose min-w-0 text-body-sm text-body">
              {reason ??
                "No assistant is connected. Everything below still works; you write it yourself."}
              {!canManage && " Whoever manages your settings can turn it on."}
            </p>
            {canManage && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => how.show(true)}
              >
                How to switch it on
              </Button>
            )}
          </div>
        )}

        <LedgerSection title="Where it helps">
          <SettingRows>
            {USES.map((use) => (
              <SettingRow
                key={use.title}
                label={use.title}
                note={use.where}
                href={use.href}
              />
            ))}
          </SettingRows>
          <p className="mt-3 text-body-sm text-muted">
            Every suggestion is a draft. Nothing is submitted, scored or
            recorded without somebody reading it first.
          </p>
        </LedgerSection>

        <Disclosure title="What is sent, and what is not" level={2}>
          <WhatIsSent />
        </Disclosure>
      </PageBody>

      {how.about && (
        <Modal
          open={how.open}
          onClose={how.close}
          size="sm"
          title="Switch the assistant on"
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
              With both set, Gemini answers.
            </li>
            <li>They restart the API. This page then says On.</li>
          </ol>
        </Modal>
      )}
    </>
  );
}

/** Privacy, use by use. Cut the words here, never a fact. */
function WhatIsSent() {
  return (
    <div className="flex max-w-prose flex-col gap-6 text-body-sm text-body">
      <Part title="A suggestion">
        <dl className="flex flex-col gap-3">
          {USES.slice(1).map((use) => (
            <div key={use.title}>
              <dt className="text-ink">{use.title}</dt>
              <dd>{use.from}</dd>
            </div>
          ))}
        </dl>
        <p>
          No name, no pay, no written comment, and nothing about anybody else.
          The sentence that names the person is put together here, shown to you
          beside the suggestion, and never sent.
        </p>
        <p>
          A suggestion is never saved on its own. It lands in a field, somebody
          edits it, and Save writes it under their name.
        </p>
      </Part>
      <Part title="A question sends more">
        <p>
          To answer &ldquo;who has no bank account&rdquo; it is sent the names
          it found. To answer a question about pay, it is sent the figures. Only
          ever what the person asking could already see: the lookups run as
          them, with their permissions, and a salary is withheld from somebody
          who may not view salaries.
        </p>
        <p>
          Account numbers, pension PINs and TINs are never sent. It is told only
          whether each one is on file. Every answer names the records it came
          from.
        </p>
      </Part>
      <Part title="A change is only ever offered">
        <p>
          It may offer to decide a leave request, start an appraisal period or
          post an announcement. The details beside the button are read from your
          own records, not written by the assistant, and nothing happens until
          you press Confirm. It can only offer what you could have done
          yourself.
        </p>
      </Part>
      <Part title="Conversations are not kept">
        <p>
          The whole exchange is sent again on every turn, so no transcript is
          stored. Closing the page ends it.
        </p>
      </Part>
      <p className="text-muted">
        Who is answering, and what reaches them, is in the{" "}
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
