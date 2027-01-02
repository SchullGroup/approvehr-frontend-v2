"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import type { PendingInvite, ResentExpired } from "@/lib/api/invites";
import { refusalText } from "../setting-rows";

const invitations = (count: number) =>
  `${String(count)} ${count === 1 ? "invitation" : "invitations"}`;

/** What came of sending them, by what an email actually went out for. */
export function resentWords({ sent, notDelivered, left }: ResentExpired) {
  if (sent === 0 && notDelivered === 0)
    return "Nobody to send to. The expired invitations are for people who have left.";
  return [
    sent > 0 && `Sent ${invitations(sent)} again.`,
    notDelivered > 0 && `${invitations(notDelivered)} could not be emailed.`,
    left > 0 && `${invitations(left)} still to send.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Every expired invitation, sent again with one button. Nothing when there are none. */
export function ExpiredInvites({
  invites,
  onResend,
  onSaid,
}: {
  invites: readonly PendingInvite[];
  onResend: () => Promise<ResentExpired>;
  /** What happened, said beside the list. */
  onSaid: (words: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const expired = invites.filter((invite) => invite.expired).length;
  if (expired === 0) return null;

  async function press() {
    setBusy(true);
    onSaid(null);
    try {
      onSaid(resentWords(await onResend()));
    } catch (caught) {
      onSaid(refusalText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
      {expired === 1
        ? "1 invitation has expired."
        : `${String(expired)} invitations have expired.`}
      <Button
        size="sm"
        variant="outline"
        loading={busy}
        onClick={() => void press()}
      >
        {expired === 1 ? "Send it again" : "Send them all again"}
      </Button>
    </p>
  );
}
