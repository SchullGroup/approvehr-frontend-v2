"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui";
import { account, passwordAccepted } from "@/lib/api/account";
import { markSignedIn } from "@/lib/store/session";
import { AuthRefusal, AuthTitle } from "@/components/portal/auth-parts";
import { PasswordField } from "@/components/portal/password-field";
import {
  COLLABORATOR_HOME,
  isCollaboratorUser,
} from "@/lib/hiring/access/collaborator";

/**
 * Turning an invitation into an account.
 *
 * Same shape as `ResetPasswordScreen` — the link is the credential, so there
 * is no email field — with one difference in what happens on success.
 * Resetting a password ends every session and sends somebody to sign in
 * again, because the point of that flow is proving you still control an
 * account you already had. Accepting an invitation is opening one for the
 * first time, so it lands signed in immediately, the same way `register`
 * does: `markSignedIn(result.user)` is the same non-hook escape hatch
 * `register-screen.tsx` uses, for the same reason documented there — nothing
 * in this route group may call `useSession()`.
 *
 * Every failure — wrong token, expired, already used, the record archived
 * since it was sent — comes back as one 422 with one sentence, and this
 * screen does not try to tell them apart. Whoever holds a stolen link should
 * learn nothing from the failure beyond "ask for a new one".
 */
export function AcceptInviteScreen({ token }: { token: string | null }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  /** Pressed before the password was long enough. */
  const [missing, setMissing] = useState(false);

  async function submit() {
    if (!token || busy) return;
    if (!passwordAccepted(password)) {
      setMissing(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await account.acceptInvite(token, password);
      markSignedIn(result.user);
      /* Somebody invited to help hire has one room, and it is the one they land in. */
      router.replace(
        isCollaboratorUser(result.user) ? COLLABORATOR_HOME : "/dashboard",
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught
          : new ApiError(0, "unknown", "Something went wrong. Try again."),
      );
      setBusy(false);
    }
  }

  /* No token at all: truncated by a mail client, or somebody typed the
     address. There is no "send me a new one" here the way reset-password has
     — asking for a fresh invitation is whoever sent this one's job, not a
     self-service form, because sending one is a privileged act. */
  if (!token) {
    return (
      <>
        <AuthTitle lead="Ask whoever invited you to send it again.">
          This link is incomplete
        </AuthTitle>
      </>
    );
  }

  const deadLink =
    error && error.status === 422 && !error.messageFor("newPassword")
      ? error
      : null;

  if (deadLink) {
    return (
      <AuthTitle lead={deadLink.message}>This link no longer works</AuthTitle>
    );
  }

  return (
    <>
      <AuthTitle lead="One more step and you are in.">
        Set your password
      </AuthTitle>

      <form
        noValidate
        className="mt-8 flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <PasswordField
          label="Password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          error={
            error?.messageFor("newPassword") ??
            (missing && !passwordAccepted(password)
              ? "Use at least 8 characters."
              : undefined)
          }
        />
        <AuthRefusal
          error={error && error.fieldErrors.length === 0 ? error : null}
        />
        <Button type="submit" variant="accent" loading={busy}>
          Create my account
        </Button>
      </form>
    </>
  );
}
