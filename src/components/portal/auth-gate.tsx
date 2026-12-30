"use client";

import { useState } from "react";
import { Loader2, WifiOff } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Avatar,
  Badge,
  Button,
  Callout,
  Field,
  Input,
  Spinner,
  TextLink,
  ConnectionGlyph,
  HeroBackdrop,
} from "@/components/ui";
import { AuthFoot, AuthRefusal } from "@/components/portal/auth-parts";
import { AuthShell } from "@/components/portal/auth-shell";
import { PasswordField } from "@/components/portal/password-field";
import { RoleBadge } from "./role-badge";
import { ApiError } from "@/lib/api/client";
import { TwoFactorStep } from "./two-factor-step";
import {
  type TwoFactorChallengeState,
  retrySession,
  signInOptions,
  useApiReachable,
  useSession,
} from "@/lib/store/session";
import { fullName } from "@/lib/types";

/**
 * The gate in front of the signed-in app.
 *
 * Offers whichever sign-in the environment actually supports, and says which one
 * it is offering. When the API answers, that is a real password sign-in against
 * a real session. When it does not, a **development** build offers the demo path
 * — a seeded employee, no password — because this product gets shown on laptops
 * in rooms with no database.
 *
 * A production build has no such path. With no API there is nothing to sign in
 * to, and that is what the screen says: `Unreachable`, below, with a retry. The
 * alternative would be opening a session against invented local data and
 * labelling it, which is what the demo badges used to do — and the owner's call
 * was that no such artifact ships. So the mode went, and the badges with it.
 *
 * The one thing this screen must never do is look connected when it is not.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { isLoading, isSignedIn, isUnreachable } = useSession();

  /* Nothing at all while the session is being restored. Rendering the sign-in
     screen here would flash it at an already-signed-in user on every load,
     which reads as a bug even though it lasts one microtask. */
  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-surface">
        <Spinner />
        <span className="sr-only">Loading your session</span>
      </div>
    );
  }

  /* Not the sign-in page: they are signed in, and the app looks again by itself. */
  if (isUnreachable) {
    return (
      <AuthShell>
        <Unreachable
          text="ApproveHR is not answering right now. You are still signed in, and it will open by itself."
          onRetry={retrySession}
        />
      </AuthShell>
    );
  }

  if (!isSignedIn) return <SignIn />;

  return <>{children}</>;
}

/* -------------------------------------------------------------------------- */

function SignIn() {
  const reachable = useApiReachable();
  const { signIn, completeTwoFactor, signInOffline } = useSession();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  /** Pressed with a box still empty: the box says so. */
  const [missing, setMissing] = useState(false);
  /** Set when the password was right and a second factor is due. */
  const [challenge, setChallenge] = useState<TwoFactorChallengeState | null>(
    null,
  );

  async function submit() {
    if (busy) return;
    if (!email.trim() || !password) {
      setMissing(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const outcome = await signIn(email, password);
      /* A challenge is the next step, not a failure — the screen swaps to a
         code field. Nothing is signed in until the code is verified, which is
         why the store returns this rather than opening a half-signed session. */
      if (outcome.challenge) setChallenge(outcome.challenge);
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

  /* The password step is over. Rendering the form underneath as well would let
     somebody re-submit a password while a challenge is open, which mints a
     second challenge and quietly kills the code they are already typing. */
  if (challenge) {
    return (
      <TwoFactorStep
        challenge={challenge}
        onCancel={() => setChallenge(null)}
        onVerify={completeTwoFactor}
      />
    );
  }

  return (
    <AuthShell>
      <div className="flex items-center gap-2.5">
        <h1 className="text-h2 text-ink">Sign in</h1>
        <ConnectionBadge reachable={reachable} />
      </div>

      {/* Only where the answer changes what is offered.
          ------------------------------------------------------------------
          The probe exists so a **development** build can decide between a
          password sign-in and the demo path. A production build has no demo
          path, so the answer changes nothing a visitor can act on — and
          saying "Checking whether the API is running…" to a customer signing
          in tells them about our infrastructure while they wait. It is a
          development concern, and it now stays in development builds. */}
      {DEMO_ENABLED && reachable === null && (
        <p className="mt-4 flex items-center gap-2 text-body-sm text-muted">
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          Checking whether the API is running…
        </p>
      )}

      {/* `!== false`, not `=== true`, and the difference is a network round
          trip on every single sign-in.
          ------------------------------------------------------------------
          `useApiReachable` starts at `null` and resolves after a `ping()`, so
          gating on `=== true` meant nobody could start typing their email
          until that request came back. In production that wait buys nothing:
          there is no second path to choose between, and a sign-in against an
          API that is genuinely down fails on submit with the real reason
          rather than a guess made beforehand.
          The probe still runs, and `Unreachable` below still replaces the form
          if it comes back false — so an actual outage is still named. What

          What changed is that the ordinary case no longer pays for the
          exception.

          Split by build rather than applied to both: a **development** build
          genuinely has a second path, so it waits for the answer and shows
          either the password form or the demo picker — rendering the form
          first would flash one that is about to be replaced. Production has
          nothing to wait for. */}
      {(DEMO_ENABLED ? reachable === true : reachable !== false) && (
        <>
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
                (missing && !email.trim()
                  ? "Enter your work email."
                  : undefined)
              }
            >
              <Input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => {
                  const v = e.target.value;
                  setEmail(v);
                }}
              />
            </Field>
            <PasswordField
              label="Password"
              autoComplete="current-password"
              showRules={false}
              value={password}
              onChange={setPassword}
              error={
                error?.messageFor("password") ??
                (missing && !password ? "Enter your password." : undefined)
              }
            />

            {/* The way out of the one problem this screen exists to have.
                ---------------------------------------------------------
                `/forgot-password` and `/reset-password` were both built and
                nothing linked to either. The only references anywhere were
                from the reset screen back to the forgot screen — a loop you
                could only enter if you were already inside it — so somebody
                who could not remember their password had no route at all.

                Under the field rather than beside the label: this is the
                thing you look for *after* typing the wrong password, which
                is the moment your eye is at the bottom of the form. */}
            <TextLink
              href="/forgot-password"
              className="-mt-2 self-start text-body-sm"
            >
              Forgot your password?
            </TextLink>

            <AuthRefusal
              error={error && error.fieldErrors.length === 0 ? error : null}
            />
            <Button type="submit" variant="accent" loading={busy}>
              Sign in
            </Button>
          </form>

          {/* The seeded credentials, shown because this is a development
                build talking to a development database. It would be
                indefensible in production, which is why it is behind the build
                flag rather than behind a sentence saying so. */}
          {DEMO_ENABLED && (
            <p className="mt-8 text-body-sm text-muted">
              Development: <code>grace.effiong@schull.io</code> or{" "}
              <code>amara.nwachukwu@schull.io</code>, password{" "}
              <code>approvehr-dev-2026</code>.
            </p>
          )}
        </>
      )}

      {reachable === false && DEMO_ENABLED && (
        <>
          <p className="mt-2 text-body leading-relaxed">
            The API is not running, so this is the demo. Choose whose account to
            open: every screen then behaves as that person.
          </p>

          <Callout
            tone="warning"
            title="Demo mode: not connected to a server"
            className="mt-5"
          >
            There is no password and nothing is secured. Data you change stays
            in this browser and does not sync anywhere. To use the real thing,
            start the API and reload:{" "}
            <code className="text-ink">npm run dev</code> in{" "}
            <code className="text-ink">approvehr-api</code>.
          </Callout>

          <ul className="mt-7 flex flex-col gap-2">
            {signInOptions().map(({ employee, roles }) => {
              const active = selected === employee.id;
              return (
                <li key={employee.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(employee.id)}
                    aria-pressed={active}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                      active
                        ? "border-accent bg-accent-soft"
                        : "border-line bg-surface hover:border-line-strong hover:bg-canvas",
                    )}
                  >
                    <Avatar
                      name={fullName(employee)}
                      employeeId={employee.id}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body-sm font-medium text-ink">
                        {fullName(employee)}
                      </span>
                      <span className="block truncate text-body-sm text-muted">
                        {employee.jobTitle} · {employee.department}
                      </span>
                    </span>
                    {/* The persona's actual seeded role. This used to read
                          "Full access" for anybody in the People department,
                          which was a guess from the org chart: it was wrong for
                          the Payroll officer, who holds a deliberately narrower
                          set, and it said nothing at all about everybody else. */}
                    <RoleBadge roles={roles} className="shrink-0" />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button
              variant="accent"
              disabled={!selected}
              onClick={() => selected && signInOffline(selected)}
            >
              Open the demo
            </Button>
            <p className="text-body-sm text-muted">
              {selected
                ? "You can switch accounts any time from the top right."
                : "Pick an account to continue."}
            </p>
          </div>
        </>
      )}

      {reachable === false && !DEMO_ENABLED && <Unreachable />}

      {/* Same split, same reason. The demo build's rule is unchanged: it
          offered this even with the API down, and with no API there is
          nothing to register against either way. */}
      {(DEMO_ENABLED ? reachable !== null : reachable !== false) && (
        <AuthFoot>
          New company? <TextLink href="/register">Create an account</TextLink>
        </AuthFoot>
      )}
    </AuthShell>
  );
}

/**
 * Says nothing when the API is reachable — that is the ordinary case, and a
 * badge announcing it on every sign-in is a technical detail nobody asked
 * for. It still speaks up when it is *not* reachable, because that is the
 * one state that actually needs explaining, and which build this is changes
 * what to do about it: in development there is somewhere else to go, and in
 * production there is not.
 */
function ConnectionBadge({ reachable }: { reachable: boolean | null }) {
  if (reachable !== false) return null;
  return (
    <Badge tone="warning" size="sm">
      <WifiOff aria-hidden="true" className="size-3" />
      {DEMO_ENABLED ? "Demo mode" : "Cannot reach the server"}
    </Badge>
  );
}

/**
 * What a production build shows when the API does not answer.
 *
 * Not a blank screen and not a demo. There is nothing to sign in to, so the
 * screen says that, says whose problem it probably is, and offers the one
 * action that can change the answer. `useApiReachable` checks once per mount,
 * so reloading is the retry.
 */
function Unreachable({
  text = "We cannot reach ApproveHR. Check your connection and try again.",
  onRetry = () => window.location.reload(),
}: {
  text?: string;
  onRetry?: () => void;
}) {
  return (
    <>
      {/* The same blue mark as the offline page and the in-app No connection card. */}
      <span className="relative mt-3 inline-flex size-14 overflow-hidden rounded-full">
        <HeroBackdrop />
        <span className="relative">
          <ConnectionGlyph size={56} />
        </span>
      </span>
      <p role="status" className="mt-4">
        {text}
      </p>

      <div className="mt-7">
        <Button variant="accent" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </>
  );
}
