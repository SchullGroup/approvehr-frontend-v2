"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api/client";
import { account, type DeliveryHint } from "@/lib/api/account";
import { DeliveryNote } from "@/components/portal/delivery-note";

/**
 * "Confirm your email", shown above the setup wizard right after
 * registering. A nudge, not a gate — the API has no mail transport yet
 * (`src/modules/auth/delivery.ts`), so nothing in the product blocks on
 * `emailVerifiedAt`, and this doesn't either. Setup works either way; this
 * only exists so the confirmation link isn't silently lost.
 *
 * `hint` is the `DeliveryHint` the register call already returned — present
 * only outside production, where there is no transport to deliver it. In
 * production it is `null` and this renders the plain "check your inbox"
 * copy instead, same as every other screen that touches `DeliveryHint`.
 */
export function VerificationNudge({
  email,
  hint,
  onDismiss,
}: {
  email: string;
  hint: DeliveryHint;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [currentHint, setCurrentHint] = useState(hint);
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function resend() {
    setBusy(true);
    setError(null);
    try {
      const result = await account.requestEmailVerification();
      if (result.alreadyVerified) {
        onDismiss();
        return;
      }
      setCurrentHint(result.emailVerification);
      setResent(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught
          : new ApiError(0, "unknown", "Something went wrong. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-10 border-b border-line pb-5 text-body-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <p className="min-w-0">
          {resent ? "We sent another link to " : "Confirm your email: "}
          <span className="font-medium text-ink">{email}</span>
        </p>
        <span className="flex gap-5">
          {!resent && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void resend()}
              className="cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline disabled:opacity-60"
            >
              Send the link again
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="cursor-pointer text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Dismiss
          </button>
        </span>
      </div>
      {currentHint && (
        <DeliveryNote
          hint={currentHint}
          href={(token) => `/verify-email?token=${encodeURIComponent(token)}`}
          action="Confirm my email"
        />
      )}
      {error && (
        <p role="alert" className="mt-2 text-ink">
          {error.message}
        </p>
      )}
    </div>
  );
}
