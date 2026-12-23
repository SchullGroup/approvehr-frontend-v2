"use client";

import { useEffect, useState } from "react";
import { Button, Field, Modal, Select, Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { invitesApi } from "@/lib/api/invites";
import { permissionsApi } from "@/lib/api/permissions";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDate } from "@/lib/time";
import { DeliveryNote } from "@/components/portal/delivery-note";
import { InviteLinkButton } from "@/components/portal/invite-link";
import type { PendingInvite, SentInvite } from "@/lib/api/invites";

/**
 * Inviting one person to sign in, from their own record.
 *
 * ## The door this closes
 *
 * `POST /invites` — one person, one role — was built, tested and had **no
 * caller anywhere in the frontend**. Every other way into the invite system is
 * bulk: the directory and attendance screens invite a batch at once, and the
 * importer now sends one per row that carries a role. Neither answers "this
 * person, now", which is the shape the question takes on a record page, and it
 * is the last of the four moments a company needs to bring somebody's email
 * in.
 *
 * ## Why the address is not a field here
 *
 * The API refuses one. `sendInviteSchema` takes an `employeeId` and no email,
 * on the grounds that accepting an address in the request would let somebody
 * invite themselves to a colleague's account — the invitation goes to the
 * address **on the record**, so the record is the only thing that decides
 * where it lands. So this dialog states the address rather than offering it,
 * and a record without one is sent to the editor instead.
 *
 * ## Somebody already invited gets the two buttons, not a refusal
 *
 * The first version of this dialog only sent. Press it for somebody with an
 * invitation already outstanding and the API answers *"They have already been
 * invited. Resend or revoke that invitation instead."* — a correct refusal
 * naming two actions the dialog did not offer, leaving nothing to do but press
 * the same button again.
 *
 * That is the failure this codebase already has a rule about: a button that
 * returns "that is refused" was a design failure two clicks earlier. So the
 * dialog reads the pending invitations **as it opens**, beside the roles it was
 * already fetching, and renders whichever of the two states is true. Resend and
 * revoke are the actions the API named; now they are the actions on screen.
 *
 * Reading up front rather than reacting to the refusal is the deliberate half.
 * It costs one request the dialog was already parallelising, and it means the
 * screen is never briefly wrong about what pressing the button will do.
 */
/**
 * The role ids an invitation's role names stand for, among the roles this
 * reader can give out; the chosen role when none matches. A corrected
 * invitation carries the same access as the one it replaces (L37).
 */
export function roleIdsByName(
  names: readonly string[],
  roles: readonly { id: string; name: string }[],
  fallback: string,
): string[] {
  const ids = roles
    .filter((role) => names.includes(role.name))
    .map((role) => role.id);
  return ids.length > 0 ? ids : fallback ? [fallback] : [];
}

export function InviteToSignIn({
  open,
  employeeId,
  name,
  email,
  onClose,
}: {
  /* Controlled by the record page. This dialog stays mounted at all
     times so its own exit animation can run when `open` goes false, rather
     than the button unmounting the whole subtree the instant it does. */
  open: boolean;
  employeeId: string;
  name: string;
  /** From the record. Null sends them to the editor rather than a text box. */
  email: string | null;
  /** `changed` once an invitation has gone or been cancelled here. */
  onClose: (changed: boolean) => void;
}) {
  const [roles, setRoles] = useState<{ id: string; name: string }[] | null>(
    null,
  );
  const [roleId, setRoleId] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [sent, setSent] = useState<SentInvite | null>(null);
  const timeZone = useOrgTimezone();
  /**
   * The invitation already outstanding for this person.
   *
   * `undefined` while the list is still being read, `null` once it is known
   * there is none. The distinction is the whole reason it is not a boolean:
   * rendering "Send the invitation" during the read and swapping it for
   * "Resend" a moment later is a button that changes meaning under the cursor.
   */
  const [pending, setPending] = useState<PendingInvite | null | undefined>(
    undefined,
  );
  const [revoked, setRevoked] = useState(false);
  const close = () => onClose(sent !== null || revoked);
  /**
   * Whether this server can send email at all.
   *
   * `undefined` while unknown, `null` when the check itself failed. Only an
   * explicit `email: false` makes the dialog say an invitation will not arrive
   * — claiming it in either of the other two states would be guessing about
   * somebody's deployment.
   */
  const [delivery, setDelivery] = useState<
    { email: boolean; note: string | null } | null | undefined
  >(undefined);
  const noEmail = delivery?.email === false;

  useEffect(() => {
    /* This component now stays mounted (see `open` above) so its exit
       animation can run, so the fetch has to be told to wait for somebody to
       actually open it rather than firing the moment the record page loads. */
    if (!open) return;
    const controller = new AbortController();
    void (async () => {
      /* Both reads together — the dialog cannot render until it knows the roles
         anyway, so the invitation costs no extra wait. `allSettled` because a
         failed invitation read must not cost somebody the ability to send one:
         the API still refuses a duplicate, and that refusal is still shown. */
      const [roleResult, inviteResult, deliveryResult] =
        await Promise.allSettled([
          permissionsApi.roles(controller.signal),
          invitesApi.list({ pageSize: 200 }, controller.signal),
          invitesApi.delivery(controller.signal),
        ]);
      if (controller.signal.aborted) return;

      /* Undefined until known. Assuming email works and being wrong is the
         failure this whole change is about, so an unanswered check says
         nothing rather than promising delivery. */
      setDelivery(
        deliveryResult.status === "fulfilled" ? deliveryResult.value : null,
      );

      if (roleResult.status === "fulfilled") {
        const list = roleResult.value;
        setRoles(list.roles.map((role) => ({ id: role.id, name: role.name })));
        /* Employee is the answer for almost everybody being given a login for
           the first time, so it is offered rather than a blank picker. */
        const staff = list.roles.find((role) => role.name === "Employee");
        setRoleId(staff?.id ?? list.roles[0]?.id ?? "");
      } else {
        setRoles([]);
      }

      setPending(
        inviteResult.status === "fulfilled"
          ? (inviteResult.value.data.find(
              (row) => row.employeeId === employeeId,
            ) ?? null)
          : null,
      );
    })();
    return () => controller.abort();
  }, [open, employeeId]);

  const send = async () => {
    setBusy(true);
    setFailed(null);
    try {
      setSent(await invitesApi.send(employeeId, [roleId]));
    } catch (caught) {
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "That did not send. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!pending) return;
    setBusy(true);
    setFailed(null);
    try {
      setSent(await invitesApi.resend(pending.userId));
    } catch (caught) {
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "That did not send. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  /**
   * Cancel the outstanding invitation.
   *
   * Leaves the dialog on the ordinary send form rather than closing, because
   * revoking is almost never the end of the job — it is what somebody does
   * when the address was wrong, and the next thing they want is to fix the
   * record and invite again. `revoked` is what says so on screen.
   */
  const revoke = async () => {
    if (!pending) return;
    setBusy(true);
    setFailed(null);
    try {
      await invitesApi.revoke(pending.userId);
      setPending(null);
      setRevoked(true);
    } catch (caught) {
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "That did not cancel. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  /**
   * Cancel the invitation and send one to the address on the record, with the
   * same access, in one press. Correcting a typo used to take a cancel and a
   * re-send, five clicks, with the login on the wrong address meanwhile (L37).
   */
  const sendToRecordAddress = async () => {
    if (!pending) return;
    setBusy(true);
    setFailed(null);
    try {
      await invitesApi.revoke(pending.userId);
      setPending(null);
      setRevoked(true);
      setSent(
        await invitesApi.send(
          employeeId,
          roleIdsByName(pending.roles, roles ?? [], roleId),
        ),
      );
    } catch (caught) {
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "That did not send. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  /* Once it has gone, the dialog stops being a form and becomes a receipt —
     the same shape the bulk invite uses, and where the link is offered whether
     or not a mail transport carried it. */
  if (sent) {
    return (
      <Modal
        open={open}
        onClose={close}
        title="Invitation sent"
        footer={<Button onClick={close}>Done</Button>}
      >
        <div className="flex flex-col gap-4">
          {/* Two different facts, and the old copy asserted the wrong one
              whenever no transport was wired: it promised an email that was
              never sent. */}
          <p className="text-body-sm text-body">
            {noEmail
              ? `${name}'s account is ready, but no email was sent: this server cannot send any. Pass the link on yourself.`
              : `${name} can set a password from the link in the email.`}
          </p>

          {/* Offered on both branches. Where no transport is wired this is the
              only way in; where one is, it is the way in when the email does
              not arrive — and "the server sent it" is not the same fact as
              "they received it". */}
          <InviteLinkButton
            userId={sent.userId}
            name={name}
            replacesEmail={!noEmail}
            {...(noEmail
              ? {}
              : {
                  hint: "If the email does not reach them, send them this.",
                })}
          />

          <DeliveryNote
            hint={sent.delivery}
            href={(token) =>
              `/accept-invite?token=${encodeURIComponent(token)}`
            }
            action="Set their password"
          />
        </div>
      </Modal>
    );
  }

  if (!email) {
    return (
      <Modal
        open={open}
        onClose={close}
        title="They have no work email"
        footer={<Button onClick={close}>Close</Button>}
      >
        <p className="text-body-sm leading-relaxed text-body">
          Add a work email to {name} under Personal, then invite them.
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={pending ? `${name} has been invited` : `Invite ${name} to sign in`}
      footer={
        /* Revoke sits on the left, away from the action somebody came to
           perform. It is the destructive half of this dialog and the two must
           not be adjacent. */
        <div className="flex flex-wrap items-center justify-between gap-2">
          {pending ? (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => void revoke()}
            >
              Cancel the invitation
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={close} disabled={busy}>
              Close
            </Button>
            {pending === undefined ? null : pending ? (
              <Button
                variant="accent"
                loading={busy}
                disabled={busy}
                onClick={() => void resend()}
              >
                Send it again
              </Button>
            ) : (
              <Button
                variant="accent"
                loading={busy}
                disabled={busy || !roleId}
                onClick={() => void send()}
              >
                Send the invitation
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {failed && (
          <p role="alert" className="text-body-sm text-ink">
            {failed}
          </p>
        )}

        {/* Said before the click, not after it. A dialog that takes the action
            and then explains that nothing happened is the shape of failure this
            whole change is about. */}
        {noEmail && delivery?.note && (
          <p className="text-body-sm text-body">{delivery.note}</p>
        )}

        {revoked && (
          <p role="status" className="text-body-sm text-body">
            Cancelled. The old link no longer works.
          </p>
        )}

        {pending === undefined ? (
          <span className="flex items-center gap-2 text-body-sm text-muted">
            <Spinner size="sm" />
            Checking whether they have already been invited
          </span>
        ) : pending ? (
          /* The state that used to arrive as a refusal after a failed click.
             It names the address the invitation actually went to — which is
             the one on the record at the time, and may no longer be the one
             shown on the record now. */
          <div className="flex flex-col gap-2">
            <p className="text-body-sm leading-relaxed text-body">
              An invitation went to{" "}
              <span className="font-medium text-ink">{pending.email}</span> on{" "}
              {formatDate(pending.invitedAt, timeZone)}, and they have not set a
              password yet.
            </p>
            {pending.expired && (
              <p className="text-body-sm text-body">
                That link has expired.{" "}
                {noEmail ? "Take a new one below." : "Send it again."}
              </p>
            )}
            {/* This is the state somebody is looking at when they have been
                told the email never arrived: the account exists, the person
                cannot get in, and until this came out from behind `noEmail`
                the only offer on screen was to send the same email again to
                the same address that already swallowed one. */}
            <InviteLinkButton
              userId={pending.userId}
              name={name}
              replacesEmail={!noEmail}
              hint={
                noEmail
                  ? "Send them this to set a password."
                  : "If the email never reached them, send them this."
              }
            />
            {pending.email !== email && email && (
              /* The record has moved on since the invitation went out. This is
                 exactly the case somebody hits when they came here to correct
                 an address, so it says which button does what rather than
                 leaving them to guess. */
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-body-sm text-body">
                <p>
                  Their record now says{" "}
                  <span className="font-medium text-ink">{email}</span>.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={busy}
                  disabled={busy}
                  onClick={() => void sendToRecordAddress()}
                >
                  Send to {email} instead
                </Button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-body-sm leading-relaxed text-body">
            Goes to <span className="font-medium text-ink">{email}</span>.
          </p>
        )}

        {pending ? null : roles === null ? (
          <span className="flex items-center gap-2 text-body-sm text-muted">
            <Spinner size="sm" />
            Reading the roles
          </span>
        ) : (
          <Field label="Sign in as" help="What they can see and do.">
            <Select
              value={roleId}
              disabled={busy}
              onChange={(event) => setRoleId(event.target.value)}
            >
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
    </Modal>
  );
}
