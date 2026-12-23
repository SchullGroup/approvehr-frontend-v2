"use client";

import { usePermissions } from "@/lib/permissions";
import { useBilling } from "@/lib/billing";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDate } from "@/lib/time";
import type { ApiBilling } from "@/lib/api/endpoints";
import { SettingRow, type SettingAnswer } from "./setting-rows";

/**
 * Billing's line on the Settings page: where the subscription stands, and the
 * way to pay for it.
 *
 * Only for somebody who may manage settings. Everybody else, and a company whose
 * billing could not be read, sees nothing rather than a line they cannot act on.
 */

function answerFor(billing: ApiBilling, timeZone: string): SettingAnswer {
  if (billing.status === "TRIALING")
    return {
      text: `Free trial ends ${formatDate(billing.trialEndsAt, timeZone)}`,
    };
  if (billing.status === "ACTIVE")
    return {
      text: `${billing.plan?.name ?? "Your plan"}, paid until ${formatDate(billing.currentPeriodEnd, timeZone)}`,
    };
  /* Before billing is switched on a late or ended subscription locks nothing,
     and "Locked" would be untrue. */
  if (!billing.enforced) return { text: "Not switched on yet" };
  return {
    text:
      billing.status === "GRACE"
        ? "Grace period"
        : billing.status === "LOCKED"
          ? "Locked"
          : "Cancelled",
    waiting: true,
  };
}

/**
 * The status the line would show, or null when there is no line: no permission,
 * or no status to show. The Settings search asks this too, so the two cannot
 * disagree about whether it is there.
 */
export function useBillingStatus(): ApiBilling | null {
  const { can } = usePermissions();
  const billing = useBilling();
  return can("MANAGE_SETTINGS") ? billing : null;
}

export function BillingRow() {
  const billing = useBillingStatus();
  const timeZone = useOrgTimezone();
  if (!billing) return null;
  return (
    <SettingRow
      label="Billing"
      answer={answerFor(billing, timeZone)}
      href="/billing/pay"
    />
  );
}
