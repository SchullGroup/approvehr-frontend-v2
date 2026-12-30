"use client";

import { useEffect, useState } from "react";
import {
  LoadState,
  Skeleton,
  Switch,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import { company } from "@/lib/api/endpoints";
import { performanceNoticeLabel } from "@/lib/performance/notice-labels";
import { usePermissions } from "@/lib/permissions";
import { useCompanySettings } from "@/lib/store/company";
import { useSession } from "@/lib/store/session";
import { refusalText } from "../setting-rows";
import { PushPanel } from "./push-panel";

/**
 * Notifications.
 *
 * Every rule here is one somebody would actually want, and two of them are ones
 * you should not turn off:
 *
 * - **Bank details changed** is a fraud control. An employee quietly changing
 *   their account before a run is the classic payroll diversion, and the only
 *   thing standing in front of it is somebody being told. Switching it off is
 *   allowed, because it is the company's decision, but the page argues against
 *   it rather than staying neutral.
 * - **A statutory filing is due** is a penalty control. Missing a remittance
 *   deadline costs money that no amount of inbox tidiness is worth.
 *
 * ## Connected, this is `GET`/`PATCH /company/notifications`
 *
 * The demo's eight rules are hand-written English sentences; the API's rules are
 * event codes (`"leave.requested"`, `"payroll.approved"`) with no separate
 * description field, so a connected read is prettified rather than looked up in
 * a copy table that would go stale the day a company adds its own rule. Which
 * rules exist genuinely differs between the two modes — connected is whatever
 * the organisation's own rows are, not a translation of the demo's eight.
 *
 * `isControlEvent` mirrors `isControl` in `company/service.ts` character for
 * character, so the line under a control that has gone silent means the same thing
 * connected as it does here. The API also names the same control in the `warning` a
 * `PATCH` returns; that sentence is shown as it came rather than reconstructed,
 * because paraphrasing a server message here is how the two stop agreeing.
 */
const PROTECTED = ["n-record-change", "n-statutory-due"];

/** `company/service.ts#isControl`, copied rather than imported — this is the
    browser, and the two must keep saying the same thing on purpose, not by
    sharing code across a network boundary. */
const isControlEvent = (event: string): boolean =>
  event.includes("bank") || event.includes("statutory");

/** `"leave.requested"` → `"Leave requested"`. No copy table for most of it: a company's own
    event names arrive this way too. Performance's notices are the exception, because their keys
    read as a developer's and the product owner wanted plain words (`notice-labels.ts`). */
function humanizeEvent(event: string): string {
  const named = performanceNoticeLabel(event);
  if (named !== null) return named;
  const spaced = event.replace(/[._]/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Under a control nobody is told about: it is there to catch something. */
const SILENT_CONTROL =
  "Nobody is told about this now. It is there to catch fraud and missed deadlines.";

/** The one shape both sources render through. */
type Rule = {
  id: string;
  event: string;
  detail: string | null;
  email: boolean;
  inApp: boolean;
  recipients: string;
  isProtected: boolean;
};

export function NotificationSettings() {
  const { can, loading } = usePermissions();

  if (loading) {
    return (
      <>
        <Header />
        <PageBody>
          <Skeleton className="h-40 w-full" />
          <span className="sr-only">Loading notification settings</span>
        </PageBody>
      </>
    );
  }

  if (!can("MANAGE_SETTINGS")) {
    return (
      <>
        <Header />
        <PageBody>
          <NoAccess
            title="Notifications are not part of your access"
            what="Choosing what the company sends"
            permission="MANAGE_SETTINGS"
          />
        </PageBody>
      </>
    );
  }

  return <Rules />;
}

function Header() {
  return (
    <PageHeader
      title="Notifications"
      breadcrumb={[{ href: "/settings", label: "Settings" }]}
    />
  );
}

function Rules() {
  const { isConnected } = useSession();
  const { settings, setNotification } = useCompanySettings();
  /* What the last press on a row said back, under that row. */
  const [said, setSaid] = useState<Record<string, string>>({});

  const [fetched, setFetched] = useState<{
    rows: Rule[];
    error: ApiError | null;
  } | null>(null);

  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    void (async () => {
      try {
        const rows = await company.notifications();
        if (!cancelled) {
          setFetched({
            rows: rows.map((rule) => ({
              id: rule.id,
              event: humanizeEvent(rule.event),
              detail: null,
              email: rule.email,
              inApp: rule.inApp,
              recipients: rule.recipients ?? "Whoever it concerns",
              isProtected: isControlEvent(rule.event),
            })),
            error: null,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setFetched({
            rows: [],
            error: error instanceof ApiError ? error : null,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isConnected]);

  const demoRules: Rule[] = settings.notifications.map((rule) => ({
    id: rule.id,
    event: rule.event,
    detail: rule.detail,
    email: rule.email,
    inApp: rule.inApp,
    recipients: rule.recipients,
    isProtected: PROTECTED.includes(rule.id),
  }));

  const rules = isConnected ? (fetched?.rows ?? []) : demoRules;
  const rulesLoading = isConnected && fetched === null;

  async function toggle(
    rule: Rule,
    patch: { email?: boolean; inApp?: boolean },
  ) {
    if (!isConnected) {
      setNotification(rule.id, patch);
      return;
    }

    const before = rule;
    const say = (text: string | null) =>
      setSaid((was) => {
        const next = { ...was };
        if (text === null) delete next[rule.id];
        else next[rule.id] = text;
        return next;
      });
    say(null);
    setFetched(
      (s) =>
        s && {
          ...s,
          rows: s.rows.map((r) => (r.id === rule.id ? { ...r, ...patch } : r)),
        },
    );
    try {
      const result = await company.updateNotification(rule.id, patch);
      setFetched(
        (s) =>
          s && {
            ...s,
            rows: s.rows.map((r) =>
              r.id === rule.id
                ? { ...r, email: result.email, inApp: result.inApp }
                : r,
            ),
          },
      );
      say(result.warning ?? null);
    } catch (error) {
      /* Revert. A switch that stays flipped after the save failed is a lie
         about what is actually configured. */
      setFetched(
        (s) =>
          s && {
            ...s,
            rows: s.rows.map((r) => (r.id === rule.id ? before : r)),
          },
      );
      say(refusalText(error));
    }
  }

  return (
    <>
      <Header />
      <PageBody className="flex flex-col gap-10">
        <PushPanel />

        <LedgerSection title="What the company sends">
          <LoadState
            loading={rulesLoading}
            error={isConnected ? (fetched?.error ?? null) : null}
            subject="your notification settings"
            hasData={rules.length > 0}
            skeleton="table"
          >
            {rules.length === 0 ? (
              <p className="text-body-sm text-muted">Nothing is set up yet.</p>
            ) : (
              <TableWrap caption="What the company sends, and how">
                <THead>
                  <TH>When</TH>
                  <TH className="max-sm:hidden">Who is told</TH>
                  <TH align="center">Email</TH>
                  <TH align="center">In app</TH>
                </THead>
                <TBody>
                  {rules.map((rule) => {
                    const line =
                      said[rule.id] ??
                      (rule.isProtected && !rule.email && !rule.inApp
                        ? SILENT_CONTROL
                        : null);
                    return (
                      <TR key={rule.id}>
                        <TDPrimary
                          title={rule.event}
                          subtitle={
                            <>
                              {rule.detail}
                              <span className="block sm:hidden">
                                {rule.recipients}
                              </span>
                              {line && (
                                <span role="status" className="block text-ink">
                                  {line}
                                </span>
                              )}
                            </>
                          }
                        />
                        <TD className="max-sm:hidden">{rule.recipients}</TD>
                        <TD align="center" className="w-px">
                          <Switch
                            checked={rule.email}
                            label=""
                            aria-label={`Email for ${rule.event}`}
                            className="justify-center"
                            onChange={(e) =>
                              void toggle(rule, { email: e.target.checked })
                            }
                          />
                        </TD>
                        <TD align="center" className="w-px whitespace-nowrap">
                          <Switch
                            checked={rule.inApp}
                            label=""
                            aria-label={`In-app notification for ${rule.event}`}
                            className="justify-center"
                            onChange={(e) =>
                              void toggle(rule, { inApp: e.target.checked })
                            }
                          />
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </TableWrap>
            )}
          </LoadState>
          {/* The alert that tells somebody their account was taken cannot be one
              they can switch off, and the Nigeria Data Protection Act requires a
              breach notice within 72 hours. */}
          <p className="mt-3 max-w-3xl text-body-sm text-muted">
            A new sign-in, a changed password and a data breach are always sent.
            Somebody with no work email is told in the app only.
          </p>
        </LedgerSection>
      </PageBody>
    </>
  );
}
