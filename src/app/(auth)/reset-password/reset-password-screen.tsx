"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api/client";
import { Button, ButtonLink, SuccessMoment } from "@/components/ui";
import { account, passwordAccepted } from "@/lib/api/account";
import { AuthRefusal, AuthTitle } from "@/components/portal/auth-parts";
import { signedOutLine } from "@/lib/signed-out-line";
import { PasswordField } from "@/components/portal/password-field";

/**
 * Setting a new password from the emailed link.
 *
 * ## The link is the credential, so there is no email field
 *
 * Asking for the address again would prove nothing — whoever holds the token has
 * already proved they read mail at that address. One field, and it is the new
 * password.
 *
 * ## Every failure reads the same, and that is the API's design
 *
 * Wrong token, expired token, already-used token, right token but the wrong kind:
 * all of them come back as one 422 with one sentence. A screen that
 * distinguished them would tell somebody holding a stolen token which of those
 * it was, which is the one thing worth knowing. So there is no branch on the
 * failure mode here, only "ask for a new link".
 *
 * The 422 also matters mechanically: a 401 would make `client.ts` refresh and
 * retry, and a refresh in the middle of a reset revokes every session on the
 * account. `account.resetPassword` sends the request anonymously for the same
 * reason.
 */
export function ResetPasswordScreen({ token }: { token: string | null }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sessionsRevoked: number } | null>(null);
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
      setDone(await account.resetPassword(token, password));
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

  /* No token at all: the link was truncated by a mail client, or somebody typed
     the address. Nothing to do here but get them a working one. */
  if (!token) {
    return (
      <>
        <AuthTitle>This link is incomplete</AuthTitle>
        <ButtonLink
          href="/forgot-password"
          variant="accent"
          className="mt-6 self-start"
        >
          Send me a new link
        </ButtonLink>
      </>
    );
  }

  if (done) {
    return (
      <SuccessMoment
        headingLevel={1}
        focusHeading
        title="Password changed"
        lead={signedOutLine(done.sessionsRevoked)}
        actions={
          <ButtonLink href="/dashboard" variant="accent">
            Sign in
          </ButtonLink>
        }
      />
    );
  }

  /* A dead link is not a form error — there is nothing to correct in the box —
     so it replaces the banner and brings its own way out. */
  const deadLink =
    error && error.status === 422 && !error.messageFor("newPassword")
      ? error
      : null;

  if (deadLink) {
    return (
      <>
        <AuthTitle lead={deadLink.message}>This link no longer works</AuthTitle>
        <ButtonLink
          href="/forgot-password"
          variant="accent"
          className="mt-6 self-start"
        >
          Send me a new link
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <AuthTitle>Choose a new password</AuthTitle>

      <form
        noValidate
        className="mt-8 flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <PasswordField
          label="New password"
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
          Save new password
        </Button>
      </form>
    </>
  );
}
