"use client";

import { Button, Modal } from "@/components/ui";
import { CodeInline, CopyButton } from "@/app/(app)/settings/webhooks";
import type { ApiDeviceSecret } from "@/lib/api/attendance";

/**
 * The one moment a terminal's signing secret is readable.
 *
 * The plaintext comes back from exactly two calls, adding and renewing, and from
 * no route ever again. So it is a dialog somebody has to dismiss, the button
 * says "I have copied it", and the copy control is the main thing on it.
 *
 * `CopyButton` and the monospace are the webhook screen's, imported: somebody
 * pastes this into an agent's config and compares it character by character when
 * the agent is refused.
 *
 * Demo mode has no secret, and says so. One made up in a browser would look
 * exactly like a real credential.
 */
export function SecretPanel({
  result,
  rotated,
  open,
  onClose,
}: {
  result: ApiDeviceSecret;
  /** Whether this replaced a working secret. */
  rotated: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const issued = result.secret !== "";

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={
        rotated ? `New secret for ${result.label}` : `${result.label} is added`
      }
      footer={
        <Button variant="accent" onClick={onClose}>
          {issued ? "I have copied it" : "Close"}
        </Button>
      }
    >
      {issued ? (
        <div className="flex flex-col gap-5 text-body-sm">
          {/* The API's own sentence: what stops working, and what to do. */}
          <p className="text-body">
            {rotated && "This is the only time it is shown. "}
            {result.secretNote}
          </p>
          <div className="flex flex-col gap-2 border-t border-line pt-4">
            <span className="font-medium text-ink">Signing secret</span>
            <CodeInline>{result.secret}</CodeInline>
            <CopyButton value={result.secret} label="Copy the secret" />
          </div>
          <div className="flex flex-col gap-2 border-t border-line pt-4">
            <span className="font-medium text-ink">Serial number</span>
            <CodeInline>{result.serialNumber}</CodeInline>
            <span className="text-muted">
              Both go into the agent beside the terminal.
            </span>
          </div>
        </div>
      ) : (
        <p className="text-body-sm text-body">{result.secretNote}</p>
      )}
    </Modal>
  );
}
