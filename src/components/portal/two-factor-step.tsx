"use client";

import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { AuthRefusal, AuthTitle } from "@/components/portal/auth-parts";
import { AuthShell } from "@/components/portal/auth-shell";
import { ApiError } from "@/lib/api/client";
import type { TwoFactorChallengeState } from "@/lib/store/session";

/**
 * The second step of a sign-in: the code.
 *
 * ## The recovery path is not hidden behind a link nobody finds
 *
 * It is one click away and it says how many codes are left, because on a
 * deployment with **no mail transport** the emailed code is never arriving and
 * the recovery code is the only way in. A product that buried that would have
 * locked somebody out of their own payroll and told them to check their email.
 *
 * `delivery` carries the code itself where the server could not send it — the
 * same seam the invitation screens use, `null` in production. Shown rather than
 * hidden for exactly the reason `DeliveryNote` gives: a screen that silently
 * dropped it would be a dead end wearing a form.
 *
 * ## What is deliberately not here
 *
 * No "remember this device". It would need a device token, a way to revoke one,
 * and a screen listing them — and a half-built version is a second credential
 * nobody can see or withdraw. Better absent than present and unmanageable.
 */
export function TwoFactorStep({
  challenge,
  onCancel,
  onVerify,
}: {
  challenge: TwoFactorChallengeState;
  onCancel: () => void;
  onVerify: (input: {
    challengeId: string;
    code?: string;
    recoveryCode?: string;
  }) => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onVerify({
        challengeId: challenge.challengeId,
        ...(useRecovery
          ? { recoveryCode: recovery.trim() }
          : { code: code.trim() }),
      });
    } catch (caught) {
      /* The API's own sentence. It deliberately says the same thing for a wrong
         code, an expired one and a used one — telling them apart tells somebody
         guessing which half they got right. */
      setError(
        caught instanceof ApiError
          ? caught.message
          : "That did not work. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const ready = useRecovery
    ? recovery.trim().length >= 4
    : code.trim().length === 6;

  return (
    <AuthShell>
      <AuthTitle
        lead={
          useRecovery
            ? "Use one of the recovery codes you saved."
            : "We sent a six-digit code to your email."
        }
      >
        One more step
      </AuthTitle>
      <form
        noValidate
        className="mt-8 flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        {/* The code, where the server could not send it. Same seam as the
            invitation screens, and null in production. */}
        {challenge.delivery && !useRecovery && (
          <p className="text-body-sm text-muted">
            No email was sent. Your code is{" "}
            <span className="font-mono font-medium text-ink">
              {challenge.delivery.token}
            </span>
          </p>
        )}

        {useRecovery ? (
          <Field
            label="Recovery code"
            help={`${String(challenge.recoveryCodesLeft)} of your recovery codes ${challenge.recoveryCodesLeft === 1 ? "is" : "are"} still unused. Each one works once.`}
          >
            <Input
              value={recovery}
              autoFocus
              autoComplete="one-time-code"
              placeholder="ABCDE-FGHJK"
              className="font-mono"
              onChange={(event) => setRecovery(event.target.value)}
            />
          </Field>
        ) : (
          <Field label="Code">
            <Input
              value={code}
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              className="font-mono"
              onChange={(event) =>
                /* Digits only, so a pasted "123 456" still works rather than
                   failing a six-digit check on the space. */
                setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
            />
          </Field>
        )}

        <AuthRefusal error={error === null ? null : { message: error }} />
        <Button
          type="submit"
          variant="accent"
          block
          loading={busy}
          disabled={!ready}
        >
          Sign in
        </Button>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setUseRecovery((now) => !now);
              setError(null);
            }}
          >
            {useRecovery ? "Use the emailed code" : "Use a recovery code"}
          </Button>
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Start again
          </Button>
        </div>

        {challenge.recoveryCodesLeft === 0 && !useRecovery && (
          <p className="text-body-sm text-muted">
            No code? An administrator can turn this step off for you.
          </p>
        )}
      </form>
    </AuthShell>
  );
}
