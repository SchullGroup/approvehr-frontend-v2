"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api/client";
import {
  Button,
  ButtonLink,
  Field,
  Input,
  SuccessMoment,
  TextLink,
} from "@/components/ui";
import {
  account,
  passwordAccepted,
  type ForgotPasswordResult,
} from "@/lib/api/account";
import {
  AuthFoot,
  AuthRefusal,
  AuthTitle,
} from "@/components/portal/auth-parts";
import { signedOutLine } from "@/lib/signed-out-line";
import { DeliveryNote } from "@/components/portal/delivery-note";
import { PasswordField } from "@/components/portal/password-field";

/**
 * Asking for a reset link.
 *
 * ## The answer is the same either way, and this screen must not spoil that
 *
 * The API returns an identical status, an identical set of fields and an
 * identical sentence whether or not the address has an account — otherwise this
 * endpoint tells an attacker which staff at a known company have accounts here.
 * So the success state **renders the API's own `message`** rather than composing
 * a warmer one from the address that was typed, and there is no branch anywhere
 * below on whether the account was found. There is nothing on this side that
 * knows.
 */
export function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<ForgotPasswordResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  /** Pressed with the box empty. */
  const [missing, setMissing] = useState(false);
  const [changed, setChanged] = useState<number | null>(null);

  async function submit() {
    if (busy) return;
    if (email.trim() === "") {
      setMissing(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setSent(await account.forgotPassword(email));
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

  if (changed !== null) {
    return (
      <SuccessMoment
        headingLevel={1}
        focusHeading
        title="Password changed"
        lead={signedOutLine(changed)}
        actions={
          <ButtonLink href="/dashboard" variant="accent">
            Sign in
          </ButtonLink>
        }
      />
    );
  }

  if (sent) {
    return (
      <>
        {/* Only one of these is ever true, and saying both would contradict
            itself: the note appears exactly when no email went out. */}
        {sent.passwordReset ? (
          <>
            <AuthTitle>Reset your password</AuthTitle>
            <DeliveryNote
              hint={sent.passwordReset}
              href={(token) =>
                `/reset-password?token=${encodeURIComponent(token)}`
              }
              action="Set a new password"
            />
          </>
        ) : (
          <>
            <AuthTitle lead={sent.message}>Check your email</AuthTitle>
            <ResetWithCode email={email} onChanged={setChanged} />
          </>
        )}

        <AuthFoot>
          Wrong address?{" "}
          <button
            type="button"
            className="cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline"
            onClick={() => {
              setSent(null);
              setEmail("");
              setMissing(false);
            }}
          >
            Try another email
          </button>
        </AuthFoot>
      </>
    );
  }

  return (
    <>
      <AuthTitle>Reset your password</AuthTitle>

      <form
        noValidate
        className="mt-8 flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field
          label="Work email"
          error={
            error?.messageFor("email") ??
            (missing && email.trim() === ""
              ? "Enter your work email."
              : undefined)
          }
        >
          <Input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => {
              const next = e.target.value;
              setEmail(next);
            }}
          />
        </Field>
        <AuthRefusal
          error={error && error.fieldErrors.length === 0 ? error : null}
        />
        <Button type="submit" variant="accent" loading={busy}>
          Email me a link
        </Button>
      </form>

      <AuthFoot>
        Remembered it? <TextLink href="/dashboard">Sign in</TextLink>
      </AuthFoot>
    </>
  );
}

/** The six digits from the same email, for somebody whose inbox is on another device. */
function ResetWithCode({
  email,
  onChanged,
}: {
  email: string;
  onChanged: (sessionsRevoked: number) => void;
}) {
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const digits = code.replace(/\s/g, "");
  const ready = /^\d{6}$/.test(digits) && passwordAccepted(password);

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const done = await account.resetPasswordWithCode(email, digits, password);
      onChanged(done.sessionsRevoked);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.status === 404
            ? new ApiError(
                404,
                "not_found",
                "This site cannot take a code yet. Use the link in the email instead.",
              )
            : caught
          : new ApiError(0, "unknown", "Something went wrong. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  const passwordError = error?.messageFor("newPassword");
  return (
    <form
      noValidate
      className="mt-8 flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Field label="Code from the email">
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => {
            const next = e.target.value;
            setCode(next);
          }}
        />
      </Field>
      <PasswordField
        label="New password"
        autoComplete="new-password"
        value={password}
        onChange={setPassword}
        error={passwordError}
      />
      <AuthRefusal error={error && !passwordError ? error : null} />
      <Button type="submit" variant="accent" disabled={!ready} loading={busy}>
        Set new password
      </Button>
    </form>
  );
}
