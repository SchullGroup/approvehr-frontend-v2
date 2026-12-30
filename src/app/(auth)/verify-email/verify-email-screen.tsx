"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, onAuthChange, tokens } from "@/lib/api/client";
import {
  Button,
  ButtonLink,
  SuccessMoment,
  TextLink,
  Working,
} from "@/components/ui";
import { account, type DeliveryHint } from "@/lib/api/account";
import {
  AuthFoot,
  AuthRefusal,
  AuthTitle,
} from "@/components/portal/auth-parts";
import { DeliveryNote } from "@/components/portal/delivery-note";
import { auth } from "@/lib/api/endpoints";

/**
 * Confirming an email address.
 *
 * Two arrivals, one screen.
 *
 * **With a token** — somebody opened the link, quite possibly on a phone where
 * they have never signed in. So this runs unauthenticated and confirms on
 * arrival: there is no "click here to confirm" button, because the click already
 * happened, in the mail app.
 *
 * **Without one** — somebody followed a prompt from inside the product. All that
 * is on offer here is a fresh link, and asking for one is authenticated (the
 * caller already holds a token for the account, so no address has to be looked
 * up and there is no way to use the route to discover who has an account).
 * Without a session there is nothing to offer but sign-in.
 *
 * ## The `started` ref is not optional
 *
 * A token is single-use, enforced server-side by compare-and-set. React runs
 * effects twice in development, so without the guard the second call would spend
 * an already-spent token and this screen would report failure on every
 * successful confirmation — in development only, which is the worst place for a
 * bug to live.
 */

/**
 * Whether this browser holds a session, without a hydration mismatch.
 *
 * The naive version — `useState(false)` plus a `setState` in an effect — reads
 * correctly but re-renders on every mount and is what the
 * `react-hooks/set-state-in-effect` rule exists to catch.
 * `useSyncExternalStore` is the primitive for this: the server snapshot is
 * `false`, the client reads localStorage after hydration, and `onAuthChange`
 * means a sign-out in another tab is reflected here rather than leaving a button
 * on screen that can no longer work. Same rule the stores in `lib/store` follow.
 */
function useHasSession(): boolean {
  return useSyncExternalStore(
    onAuthChange,
    () => tokens.has(),
    () => false,
  );
}

type Phase =
  | { kind: "confirming" }
  | { kind: "confirmed"; email: string }
  | { kind: "dead"; message: string }
  /** No token in the URL: offer a new link. */
  | { kind: "idle" }
  | { kind: "sent"; hint: DeliveryHint }
  | { kind: "already" };

export function VerifyEmailScreen({ token }: { token: string | null }) {
  const [phase, setPhase] = useState<Phase>(
    token ? { kind: "confirming" } : { kind: "idle" },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const signedIn = useHasSession();
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void (async () => {
      try {
        const result = await account.confirmEmail(token);
        setPhase({ kind: "confirmed", email: result.email });
      } catch (caught) {
        /* A spent link opened by somebody already confirmed, the second
           click on the email, is not a failure (L32). Asked of the account
           this browser is signed in to; anybody else gets the refusal. */
        if (tokens.has()) {
          try {
            const me = await auth.me();
            if (typeof me.emailVerifiedAt === "string") {
              setPhase({ kind: "already" });
              return;
            }
          } catch {
            /* Not signed in after all, or offline: say the link is spent. */
          }
        }
        setPhase({
          kind: "dead",
          message:
            caught instanceof ApiError
              ? caught.message
              : "Something went wrong. Try again.",
        });
      }
    })();
  }, [token]);

  async function resend() {
    setBusy(true);
    setError(null);
    try {
      const result = await account.requestEmailVerification();
      setPhase(
        result.alreadyVerified
          ? { kind: "already" }
          : { kind: "sent", hint: result.emailVerification },
      );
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

  if (phase.kind === "confirming") {
    return <Working title="Confirming your email" />;
  }

  if (phase.kind === "confirmed" || phase.kind === "already") {
    return (
      <SuccessMoment
        headingLevel={1}
        title={
          phase.kind === "confirmed" ? "Email confirmed" : "Already confirmed"
        }
        {...(phase.kind === "confirmed" ? { lead: phase.email } : {})}
        actions={
          <ButtonLink href="/dashboard" variant="accent">
            Open ApproveHR
          </ButtonLink>
        }
      />
    );
  }

  if (phase.kind === "sent") {
    return (
      <>
        {phase.hint ? (
          <>
            <AuthTitle>Confirm your email</AuthTitle>
            <DeliveryNote
              hint={phase.hint}
              href={(fresh) =>
                `/verify-email?token=${encodeURIComponent(fresh)}`
              }
              action="Confirm my email"
            />
          </>
        ) : (
          <AuthTitle lead="Open the link we sent. It lasts a day.">
            Check your email
          </AuthTitle>
        )}
        <AuthFoot>
          <TextLink href="/dashboard">Back to ApproveHR</TextLink>
        </AuthFoot>
      </>
    );
  }

  /* `idle` and `dead` differ only in what is said: in both the one thing that
     helps is a new link, and the one question is whether this browser is
     signed in and can ask for it. */
  return (
    <>
      {phase.kind === "dead" ? (
        <AuthTitle lead={phase.message}>This link no longer works</AuthTitle>
      ) : (
        <AuthTitle>Confirm your email</AuthTitle>
      )}
      <div className="mt-8 flex flex-col items-start gap-4">
        <AuthRefusal error={error} />
        {signedIn ? (
          <Button variant="accent" loading={busy} onClick={() => void resend()}>
            Send me a new link
          </Button>
        ) : (
          <ButtonLink href="/dashboard" variant="accent">
            Sign in to get a new link
          </ButtonLink>
        )}
      </div>
    </>
  );
}
