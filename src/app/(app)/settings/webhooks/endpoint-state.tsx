"use client";

import { StatusLine } from "@/components/ui";
import type { ApiWebhook } from "@/lib/api/webhooks";

/**
 * Switched itself off, rather than somebody switching it off.
 *
 * The API records the reason either way, and the wording it uses for a manual
 * switch-off is the sentence "Switched off in Settings."
 */
export const gaveUp = (webhook: ApiWebhook): boolean =>
  !webhook.active &&
  webhook.disabledReason !== null &&
  webhook.disabledReason !== "Switched off in Settings.";

/**
 * How an endpoint stands, in words. Off and failing are both "not delivering", and
 * which one it is decides what you do next.
 */
export function EndpointState({ webhook }: { webhook: ApiWebhook }) {
  if (gaveUp(webhook))
    return <StatusLine tone="waiting">Switched itself off</StatusLine>;
  if (!webhook.active) return <StatusLine tone="quiet">Off</StatusLine>;
  if (webhook.health.pending > 0) {
    return (
      <StatusLine tone="moving">
        {webhook.health.pending} waiting to retry
      </StatusLine>
    );
  }
  return <StatusLine tone="good">On</StatusLine>;
}

/** What switching one off or on does, for the dialog both screens ask with. */
export const switchQuestion = (host: string, on: boolean) =>
  on
    ? {
        title: `Turn ${host} back on?`,
        confirmLabel: "Turn it on",
        body: "Events from now on are sent to it. Send a test event to check it before the next real one.",
      }
    : {
        title: `Turn ${host} off?`,
        confirmLabel: "Turn it off",
        body: "Events from now on are not sent to it, and are not kept for later.",
      };
