"use client";

import { useState } from "react";
import { Button, Drawer, LoadState } from "@/components/ui";
import { usePolicyText } from "@/lib/store/conduct";
import { refusalText } from "../setting-rows";

/**
 * One handbook section, open and readable, and the Accept button when it is
 * waiting on the person reading it.
 *
 * Accepting is only offered here, under the words themselves, and not on the list:
 * what is recorded is that somebody accepted this text.
 *
 * ## What a click is worth
 *
 * A click plus an IP address is not a signature, and nothing here implies
 * otherwise. If a customer ever needs a real one, `acknowledgePolicy` on the API is
 * the single adapter point and nothing here changes.
 */
export function PolicyDrawer({
  policyId,
  title,
  subtitle,
  open,
  onClose,
  onAccept,
}: {
  policyId: string;
  title: string;
  subtitle?: string | undefined;
  open: boolean;
  onClose: () => void;
  /** Given only while this person still has to accept it. */
  onAccept?: (() => Promise<unknown>) | undefined;
}) {
  const detail = usePolicyText(policyId);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const accept = async () => {
    if (!onAccept) return;
    setBusy(true);
    setRefused(null);
    try {
      await onAccept();
      onClose();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      size="xl"
      {...(subtitle ? { description: subtitle } : {})}
      {...(onAccept && detail.policy
        ? {
            footer: (
              <>
                <p
                  role={refused ? "alert" : undefined}
                  className={`mr-auto min-w-48 flex-1 text-body-sm ${refused ? "text-ink" : "text-muted"}`}
                >
                  {refused ?? "The date is kept with your name."}
                </p>
                <Button
                  variant="accent"
                  loading={busy}
                  onClick={() => void accept()}
                >
                  Accept
                </Button>
              </>
            ),
          }
        : {})}
    >
      <LoadState
        loading={detail.loading}
        error={detail.error}
        subject="this section"
        skeleton="list"
      >
        <p className="whitespace-pre-wrap text-body leading-relaxed">
          {detail.policy?.body ?? "This section has no text."}
        </p>
      </LoadState>
    </Drawer>
  );
}
