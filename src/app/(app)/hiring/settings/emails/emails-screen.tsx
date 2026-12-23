"use client";

import { useState } from "react";
import {
  Button,
  Disclosure,
  RowActions,
  Skeleton,
  StatusLine,
  Switch,
  Tabs,
  TextLink,
  useToast,
} from "@/components/ui";
import type { TabItem } from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import { EmailTemplateEditor } from "@/components/hiring/email-template-editor";
import type {
  EmailDraft,
  EmailKind,
  EmailTemplate,
} from "@/lib/hiring/comms/model";
import { whyNotSent } from "@/lib/hiring/comms/why-not-sent";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import {
  useEmailCatalog,
  useEmailReadiness,
} from "@/lib/hiring/pipeline/use-comms";
import { usePipelineGateway } from "@/lib/hiring/pipeline/use-pipeline";
import { useUrlTab } from "@/hooks/use-url-tab";
import { HiringSettingsShell } from "../settings-shell";
import { EMAIL_TABS, type EmailTabId } from "./tabs";

/**
 * The company's emails to candidates.
 *
 * ## Nothing here sends anything
 *
 * This is the wording and the settings. An email goes only when a person asks: by
 * moving somebody into a stage that has one, by ticking "send a decline email" when
 * they reject, or by choosing to invite or to tell somebody about an offer.
 *
 * ## Whose name it is
 *
 * The sender line is shown, not edited: it is the company's registered name, and the
 * reply-to address is set with the careers page. While the switch is on and email still
 * cannot leave, one line under it says why.
 */

/**
 * Thirteen kinds of email on one page was a 4,000px column. They split by who
 * receives them and when: the applicant on their own, the applicant around an
 * interview, and the panel. A kind the API adds that is not named here lands on
 * the first tab, so nothing it sends can go missing from the list.
 */
const GROUP_OF: Record<string, EmailTabId> = {
  ACKNOWLEDGE: "candidates",
  DECLINE: "candidates",
  STAGE_UPDATE: "candidates",
  OFFER_SENT: "candidates",
  INVITE: "interviews",
  INTERVIEW_UPDATE: "interviews",
  INTERVIEW_CANCELLED: "interviews",
  INTERVIEW_REMINDER_CANDIDATE: "interviews",
  PANELIST_INVITE: "panel",
  PANELIST_UPDATE: "panel",
  PANELIST_CANCELLED: "panel",
  INTERVIEW_REMINDER_PANELIST: "panel",
  SCORECARD_NUDGE: "panel",
};

const groupOf = (kind: string): EmailTabId => GROUP_OF[kind] ?? "candidates";

const TAB_ITEMS: TabItem[] = [
  { id: "candidates", label: "Applications and offers" },
  { id: "interviews", label: "Interviews" },
  { id: "panel", label: "Interview panel" },
];

export function EmailsScreen({
  initialTab = "candidates",
}: {
  initialTab?: EmailTabId;
}) {
  const [tab, changeTab] = useUrlTab<EmailTabId>(initialTab, EMAIL_TABS);
  const gateway = usePipelineGateway();
  const catalog = useEmailCatalog();
  const readiness = useEmailReadiness();
  const toast = useToast();
  const [editing, setEditing] = useState<{
    template: EmailTemplate | null;
    kind: EmailKind;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(
    null,
  );

  /** `done` is said only where the page does not already show it. */
  async function act(id: string, what: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setRefused(null);
    try {
      await what();
      catalog.reload();
      readiness.reload();
      if (done) toast.push({ title: done, tone: "success" });
    } catch (error) {
      setRefused({ id, text: sentenceOf(error) });
    } finally {
      setBusy(false);
    }
  }

  const refusalFor = (id: string) =>
    refused?.id === id && (
      <p role="alert" className="mt-1 text-body-sm font-medium text-ink">
        {refused.text}
      </p>
    );

  const state = readiness.data;
  const data = catalog.data;
  const why =
    state?.enabled === true
      ? whyNotSent({ blockedBy: state.blockedBy, sender: data?.sender ?? null })
      : null;

  return (
    <HiringSettingsShell title="Emails to candidates">
      {catalog.loading ? (
        <>
          <Skeleton className="h-40 w-full" />
          <span className="sr-only-focusable">Loading the emails</span>
        </>
      ) : catalog.error || !data ? (
        <LoadFailure
          subject="email to candidates"
          error={catalog.error}
          onRetry={catalog.reload}
          missingMeans="module"
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 text-body-sm text-body">
            {state ? (
              <Switch
                label="Send emails to candidates"
                {...(state.enabled
                  ? {}
                  : {
                      description:
                        "An email somebody asks for is recorded as not sent.",
                    })}
                checked={state.enabled}
                disabled={busy}
                onChange={(event) => {
                  const on = event.target.checked;
                  void act("switch", () => gateway.emails.setEnabled(on));
                }}
              />
            ) : (
              <Skeleton className="h-10 w-full" />
            )}
            {refusalFor("switch")}
            {why && (
              <p>
                For now nothing is emailed. {why.text}{" "}
                {why.fix && (
                  <>
                    <TextLink href={why.fix.href}>{why.fix.label}</TextLink>.
                  </>
                )}
              </p>
            )}
            {data.sender?.replyTo && (
              <p>
                Sent as {data.sender.name}. Replies go to{" "}
                <span className="wrap-anywhere">{data.sender.replyTo}</span>.{" "}
                <TextLink href="/hiring/postings/settings">Change</TextLink>
              </p>
            )}
          </div>

          <Tabs items={TAB_ITEMS} value={tab} onChange={changeTab} look="plain">
            <ul className="divide-y divide-line">
              {data.kinds
                .filter((kind) => groupOf(kind.kind) === tab)
                .map((kind) => {
                  const rows = data.templates.filter(
                    (t) => t.kind === kind.kind,
                  );
                  const live = rows.filter((t) => !t.archived);
                  const archived = rows.filter((t) => t.archived);
                  const hasDefault = live.some((t) => t.isDefault);
                  return (
                    <li
                      key={kind.kind}
                      className="flex flex-col gap-3 py-5 text-body-sm first:pt-1"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className="font-medium text-ink">{kind.label}</h3>
                          <p className="mt-0.5 text-muted">{kind.when}</p>
                          {!hasDefault && (
                            <p className="mt-0.5 text-muted">
                              Uses our wording.
                            </p>
                          )}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="shrink-0"
                          disabled={busy}
                          aria-label={`Write your own: ${kind.label}`}
                          onClick={() =>
                            setEditing({ template: null, kind: kind.kind })
                          }
                        >
                          Write your own
                        </Button>
                      </div>

                      {live.length > 0 && (
                        <ul className="ml-4 divide-y divide-line border-t border-line">
                          {live.map((template) => (
                            <li
                              key={template.id}
                              className="flex items-start justify-between gap-4 py-3"
                            >
                              <div className="min-w-0">
                                <p className="font-medium text-ink">
                                  {template.name}
                                </p>
                                {template.isDefault && (
                                  <StatusLine tone="good">In use</StatusLine>
                                )}
                                {template.usedByStages > 0 && (
                                  <p className="text-muted">
                                    Sent by {template.usedByStages}{" "}
                                    {template.usedByStages === 1
                                      ? "stage"
                                      : "stages"}
                                  </p>
                                )}
                                {refusalFor(template.id)}
                              </div>
                              <span className="flex shrink-0 items-center gap-1">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busy}
                                  aria-label={`Edit ${template.name}`}
                                  onClick={() =>
                                    setEditing({
                                      template,
                                      kind: template.kind,
                                    })
                                  }
                                >
                                  Edit
                                </Button>
                                <RowActions
                                  label={`More for ${template.name}`}
                                  items={[
                                    {
                                      label: "Use this one",
                                      available: !template.isDefault,
                                      disabled: busy,
                                      onSelect: () =>
                                        void act(template.id, () =>
                                          gateway.emails.update(template.id, {
                                            isDefault: true,
                                          }),
                                        ),
                                    },
                                    {
                                      label: "Archive",
                                      disabled: busy,
                                      onSelect: () =>
                                        void act(
                                          template.id,
                                          () =>
                                            gateway.emails.archive(template.id),
                                          `${template.name} archived`,
                                        ),
                                    },
                                  ]}
                                />
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {archived.length > 0 && (
                        <Disclosure
                          title={`Archived (${String(archived.length)})`}
                          chevron="start"
                        >
                          <ul className="divide-y divide-line">
                            {archived.map((template) => (
                              <li
                                key={template.id}
                                className="flex items-center justify-between gap-4 py-2"
                              >
                                <span className="min-w-0 text-muted">
                                  {template.name}
                                  {refusalFor(template.id)}
                                </span>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() =>
                                    void act(
                                      template.id,
                                      () => gateway.emails.restore(template.id),
                                      `${template.name} restored`,
                                    )
                                  }
                                >
                                  Restore
                                </Button>
                              </li>
                            ))}
                          </ul>
                        </Disclosure>
                      )}
                    </li>
                  );
                })}
            </ul>
          </Tabs>

          <EmailTemplateEditor
            open={editing !== null}
            onClose={() => setEditing(null)}
            template={editing?.template ?? null}
            kind={editing?.kind ?? "STAGE_UPDATE"}
            catalog={data}
            onSave={async (draft: EmailDraft, existing) => {
              const saved = existing
                ? await gateway.emails.update(existing.id, {
                    name: draft.name,
                    subject: draft.subject,
                    body: draft.body,
                    isDefault: draft.isDefault,
                  })
                : await gateway.emails.create(draft);
              catalog.reload();
              setEditing(null);
              toast.push({ title: `${saved.name} saved`, tone: "success" });
            }}
          />
        </>
      )}
    </HiringSettingsShell>
  );
}
