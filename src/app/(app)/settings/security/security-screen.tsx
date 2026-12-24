"use client";

import { useEffect, useState } from "react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  LoadState,
  Modal,
  StatusLine,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { auth } from "@/lib/api/endpoints";
import { STEP_UP_ACTIONS, type StepUpAction } from "@/lib/api/setup";
import { useCan } from "@/lib/permissions";
import { useFeatureSettings } from "@/lib/store/features";
import { useSession } from "@/lib/store/session";
import { SettingRows, SwitchRow, refusalText } from "../setting-rows";
import { CopyButton } from "../webhooks";

/**
 * Two-factor: the company's switch, and this person's own.
 *
 * ## Two switches, and the screen says why
 *
 * The company decides whether anybody is **asked**. Each person decides whether
 * they have anything to be asked for. Both have to be true before a sign-in is
 * challenged — which is what makes the company switch safe to turn on before
 * everybody has enrolled. A single org-level flag would lock out every employee
 * who had not set themselves up yet, and on a payroll product that is a company
 * that cannot pay anybody.
 *
 * Both are off by default. A five-person shop signing in from one office does
 * not need a code to look at a payslip, and a security control nobody chose is
 * one they turn off the first time it is inconvenient — which teaches them to
 * turn the next one off too.
 *
 * ## The recovery codes are shown once and the screen behaves like it
 *
 * They come back from the enrol call and are never retrievable again. So the
 * dialog cannot be dismissed by clicking away, the acknowledgement is a real
 * checkbox rather than a Close button, and the copy says plainly that this is
 * the only time they will be visible.
 *
 * That is not ceremony. On a deployment with **no mail transport** the emailed
 * code never arrives, and these ten strings are the only way into the account.
 * `emailWorks` is read from the API precisely so this screen can say that
 * before somebody commits to it rather than after.
 */

const ACTIONS: Record<StepUpAction, { label: string; help: string }> = {
  PAYROLL_APPROVE: {
    label: "Approving a payroll",
    help: "This is what releases the money. A code is asked for once for each payroll, not at every press.",
  },
  PAYMENT_SUBMIT: {
    label: "Sending a payment batch",
    help: "This is where money leaves the account.",
  },
  ROLE_CHANGE: {
    label: "Changing who can do what",
    help: "Creating a role, changing what it can do, or putting somebody into one.",
  },
  BANK_DETAILS: {
    label: "Changing bank details",
    help: "Adding or editing an account money is paid from.",
  },
};

type TwoFactor = {
  enabled: boolean;
  recoveryCodesLeft: number;
  emailWorks: boolean;
};

export function SecurityScreen() {
  const { isConnected } = useSession();
  const canManage = useCan("MANAGE_SETTINGS");
  const [status, setStatus] = useState<TwoFactor | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    void (async () => {
      try {
        const result = await auth.twoFactorStatus();
        if (cancelled) return;
        setStatus(result);
        setFailed(null);
      } catch (caught) {
        if (!cancelled) setFailed(refusalText(caught));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isConnected, revision]);

  const reload = () => setRevision((n) => n + 1);

  return (
    <>
      <PageHeader
        title="Sign-in security"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
      />
      <PageBody>
        {/* Worded for what is true in a production build, where there is no demo
            mode: the server simply cannot be reached. */}
        {!isConnected ? (
          <p className="text-body-sm text-muted">
            Cannot reach the server, so there is nothing to set up here yet.
          </p>
        ) : (
          <div className="flex max-w-3xl flex-col gap-10">
            <LedgerSection title="Your sign-in">
              <LoadState
                loading={status === null && failed === null}
                error={failed}
                subject="your sign-in security"
                onRetry={reload}
                hasData={status !== null}
                skeleton="list"
              >
                {status && <YourTwoFactor status={status} onChanged={reload} />}
              </LoadState>
            </LedgerSection>
            {canManage && (
              <CompanyCodes noEmail={status !== null && !status.emailWorks} />
            )}
          </div>
        )}
      </PageBody>
    </>
  );
}

/* ---------------------------------------------------------- the person's own */

function YourTwoFactor({
  status,
  onChanged,
}: {
  status: TwoFactor;
  onChanged: () => void;
}) {
  /* Turning it on is two steps (U10): a code is emailed, and two-factor is
     switched on only once that code is typed here. */
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const turnOff = useOpened<true>();
  const codes = useOpened<string[]>();

  const sendCode = async () => {
    setBusy(true);
    setRefused(null);
    setCodeError(null);
    try {
      const sent = await auth.sendTwoFactorEnrolCode();
      setChallenge(sent.challengeId);
      setCode("");
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  const enrol = async () => {
    if (!challenge) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setCodeError("Type the six digits from the email.");
      return;
    }
    setBusy(true);
    setCodeError(null);
    try {
      const result = await auth.enrolTwoFactor(challenge, code.trim());
      /* Shown at once. There is no second chance to fetch these: the API keeps
         only their hashes. */
      codes.show(result.recoveryCodes);
      setChallenge(null);
      onChanged();
    } catch (caught) {
      setCodeError(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  const left = status.recoveryCodesLeft;

  return (
    <div className="flex flex-col gap-3 border-y border-line py-4 text-body-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium text-ink">Two-factor</p>
          <p className="mt-0.5 text-muted">
            {status.enabled
              ? `A code is asked for when you sign in. ${String(left)} of your ten recovery codes ${left === 1 ? "is" : "are"} unused.`
              : "A code from your email, asked for when you sign in."}
          </p>
        </div>
        {status.enabled ? (
          <span className="flex items-center gap-4">
            <StatusLine tone="good">On</StatusLine>
            <Button
              variant="outline"
              onClick={() => {
                setRefused(null);
                turnOff.show(true);
              }}
            >
              Turn off
            </Button>
          </span>
        ) : (
          challenge === null && (
            <Button
              variant="accent"
              loading={busy}
              onClick={() => void sendCode()}
            >
              Turn on two-factor
            </Button>
          )
        )}
      </div>

      {status.enabled && left <= 2 && (
        <p className="text-ink">
          Turn it off and on again for ten new codes. The old ones stop working.
        </p>
      )}

      {/* Said before they commit, not after. With no mail the recovery codes are
          the only way in, and somebody who closes that window without saving
          them is locked out. */}
      {!status.enabled && !status.emailWorks && (
        <p className="text-ink">
          This server cannot send email. The ten recovery codes you are shown
          would be your only way to sign in, so save them before you close that
          window.
        </p>
      )}

      {!status.enabled && challenge !== null && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void enrol();
          }}
        >
          <Field
            label="Code from the email"
            required
            className="max-w-xs"
            error={codeError ?? undefined}
          >
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </Field>
          <p className="text-muted">
            You then get ten recovery codes, shown once.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="accent" loading={busy}>
              Turn it on
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void sendCode()}
            >
              Send a new code
            </Button>
          </div>
        </form>
      )}

      {refused && (
        <p role="alert" className="text-ink">
          {refused}
        </p>
      )}

      {codes.about && (
        <RecoveryCodesDialog
          key={codes.key}
          open={codes.open}
          codes={codes.about}
          onDone={codes.close}
        />
      )}

      {turnOff.about && (
        <TurnOffDialog
          key={turnOff.key}
          open={turnOff.open}
          onClose={turnOff.close}
          onDone={() => {
            turnOff.close();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

/** The password, because a computer left unlocked is already signed in. */
function TurnOffDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const turnOff = async () => {
    if (password === "") {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await auth.disableTwoFactor(password);
      onDone();
    } catch (caught) {
      setError(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Turn two-factor off?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="two-factor-off"
            variant="danger"
            loading={busy}
          >
            Turn it off
          </Button>
        </>
      }
    >
      <form
        id="two-factor-off"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void turnOff();
        }}
      >
        <p className="text-body-md text-body">
          You will sign in with your password alone, and your recovery codes
          stop working.
        </p>
        <Field label="Your password" required error={error ?? undefined}>
          <Input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setError(null);
            }}
          />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------ the company's */

function CompanyCodes({ noEmail }: { noEmail: boolean }) {
  /* The settings hook, not the read-only one: this writes. It also carries
     `editable`, which is `MANAGE_SETTINGS` on the connected path. */
  const features = useFeatureSettings();
  const locked = features.loading || !features.editable;

  return (
    <LedgerSection title="Important actions">
      <SettingRows>
        <SwitchRow
          label="Ask for a code before important actions"
          help="Signing in is not affected: anybody with two-factor on is always asked for a code there."
          checked={features.flags.twoFactor}
          disabled={locked}
          onChange={(next) => features.setFeature("twoFactor", next)}
        />
        {/* Absent rather than disabled while the switch is off: a list of grey
            actions invites somebody to press them and wonder why nothing
            happens. */}
        {features.flags.twoFactor &&
          STEP_UP_ACTIONS.map((action) => (
            <SwitchRow
              key={action}
              label={ACTIONS[action].label}
              help={ACTIONS[action].help}
              checked={features.stepUpActions.includes(action)}
              disabled={locked}
              /* The whole set, because the API takes the whole set: taking one
                 out cannot be said as a patch. */
              onChange={(next) =>
                features.setStepUpActions(
                  next
                    ? [...features.stepUpActions, action]
                    : features.stepUpActions.filter(
                        (existing: StepUpAction) => existing !== action,
                      ),
                )
              }
            />
          ))}
      </SettingRows>
      {/* It bites harder here than at sign-in. An action does not check whether
          somebody set two-factor up, its code arrives by email only and there are
          no recovery codes for it, so on a server that cannot send mail this
          makes the act impossible for everybody, the person pressing it
          included. */}
      {features.flags.twoFactor && noEmail && (
        <p className="mt-3 text-body-sm text-ink">
          This server cannot send email, and these codes only arrive by email.
          Nobody could do an action you switch on here, including you. Leave
          them off until email is working.
        </p>
      )}
    </LedgerSection>
  );
}

/* ------------------------------------------------------------ recovery codes */

/**
 * The one time these are ever visible.
 *
 * No close button in the corner and no click-away: the only way out is the
 * acknowledgement, because the alternative is somebody dismissing this by
 * reflex and losing the only way into their account. That is a deliberate
 * exception to how every other dialog in this product behaves, and the reason
 * is that every other dialog can be reopened.
 */
function RecoveryCodesDialog({
  codes,
  open,
  onDone,
}: {
  codes: string[];
  open: boolean;
  onDone: () => void;
}) {
  const [saved, setSaved] = useState(false);

  return (
    <Modal
      open={open}
      /* Deliberately a no-op. See the header: dismissing this by reflex is the
         failure the whole dialog exists to prevent. */
      onClose={() => undefined}
      title="Save these recovery codes"
      size="sm"
      footer={
        <Button variant="accent" disabled={!saved} onClick={onDone}>
          Done
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-sm text-body">
          Each one works once, in place of the emailed code. This is the only
          time they are shown, and they cannot be looked up again.
        </p>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-y border-line py-3">
          {codes.map((code) => (
            <li key={code} className="font-mono text-body-sm text-ink">
              {code}
            </li>
          ))}
        </ul>
        <CopyButton value={codes.join("\n")} label="Copy all ten" />
        <Checkbox
          label="I have saved these somewhere safe"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
        />
      </div>
    </Modal>
  );
}
