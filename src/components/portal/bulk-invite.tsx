"use client";

import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { Button, useToast, type ButtonVariant } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  employees as employeesApi,
  isFullEmployeeRow,
  type ApiEmployee,
  type ApiEmployeeLookup,
} from "@/lib/api/endpoints";
import { invitesApi, type BulkInviteResult } from "@/lib/api/invites";
import { permissionsApi } from "@/lib/api/permissions";
import { useCan } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import {
  InviteStaffDialog,
  type InviteCandidate,
  type InviteRoleOption,
} from "@/app/(app)/people/attendance/invite-staff-dialog";

/**
 * "Invite staff", wherever somebody looks for it.
 *
 * ## Why this is a component and not a second copy
 *
 * The bulk invite lived entirely inside `attendance-screen.tsx` — eighty lines
 * of orchestration around `InviteStaffDialog`, reachable only from Attendance.
 * That is a defensible place to *discover* it, since clocking in is what makes
 * a shop-floor login necessary, and a poor place to be the **only** door: the
 * question "why has nobody got a login" is asked on the Directory, which is
 * where the people are.
 *
 * So the orchestration moved here and both screens mount it. One copy of "load
 * everybody who cannot sign in, load the roles, default to Employee, send" —
 * because two copies drift until one of them stops defaulting to the right role
 * or stops leaving out people who already have an account.
 *
 * ## The question this answers for a company on day one
 *
 * Adding an employee creates a **record**, not an account. That is deliberate —
 * most of a payroll never signs in, and minting an account for a cleaner who
 * will never open the product is an unused credential and an unnecessary
 * mailbox. The importer sends an invitation only for a row that carries a
 * `role`.
 *
 * The consequence, which nothing used to say out loud: a company that imports
 * three hundred people with their emails and no `role` column gets three
 * hundred records and no logins, and the fix is this button.
 */
/**
 * Who the dialog offers: everybody still employed who has no account.
 *
 * It used to filter on `canLogin`, which the add-employee form sets to true
 * whenever a work email is given, before any invitation exists. So a person
 * added that way and never invited vanished from this list (U15). `access` is
 * the API's own answer to "is there an account"; `canLogin` is only the
 * fallback for a server that does not send it. A starter still onboarding is
 * offered; a leaver is not.
 */
export function inviteCandidatesFrom(
  rows: readonly (ApiEmployee | ApiEmployeeLookup)[],
): InviteCandidate[] {
  return rows
    .filter(isFullEmployeeRow)
    .filter((person) => person.status !== "EXITED")
    .filter((person) =>
      person.access ? person.access.state === "NONE" : !person.canLogin,
    )
    .map((person) => ({
      employeeId: person.id,
      name: `${person.firstName} ${person.lastName}`,
      jobTitle: person.jobTitle,
      /* The address already on their record. Ticking somebody fills the box
         rather than asking for an email the import already stored. */
      email: person.email,
    }));
}

export function BulkInviteButton({
  label = "Send invitations",
  variant = "secondary",
  onDone,
}: {
  label?: string;
  variant?: ButtonVariant;
  /** Fired after a send, so a caller can refresh whatever it is showing. */
  onDone?: () => void;
}) {
  const invite = useBulkInvite(onDone);
  if (!invite.offered) return null;
  return (
    <>
      <Button variant={variant} size="sm" onClick={invite.start}>
        <KeyRound aria-hidden="true" className="size-3.5" />
        {label}
        {invite.waiting ? ` (${invite.waiting})` : ""}
      </Button>
      {invite.dialog}
    </>
  );
}

/**
 * The same thing without its button, for a page that lists it in a menu:
 * whether to offer it, how many are waiting, and the dialog to render.
 */
export function useBulkInvite(onDone?: () => void): {
  offered: boolean;
  waiting: number | null;
  start: () => void;
  dialog: React.ReactNode;
} {
  const session = useSession();
  const canInvite = useCan("INVITE_STAFF");
  const toast = useToast();

  const [open, setOpen] = useState(false);
  /** `null` means "the dialog is open and still loading". */
  const [candidates, setCandidates] = useState<InviteCandidate[] | null>(null);
  const [roles, setRoles] = useState<InviteRoleOption[]>([]);
  const [defaultRoleId, setDefaultRoleId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BulkInviteResult | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  /** How many people could be invited right now; `null` until counted. */
  const [waiting, setWaiting] = useState<number | null>(null);

  /* Counted up front so the button says how many are waiting, and goes away
     when nobody is. Adding someone with an email, or saving an email on a
     record, invites them on its own now; this is the catch-up for everybody
     added before that, or added without an address. */
  useEffect(() => {
    if (!canInvite || !session.isConnected) return;
    let live = true;
    employeesApi
      .list({ pageSize: 200 })
      .then((directory) => {
        if (live) setWaiting(inviteCandidatesFrom(directory.data).length);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [canInvite, session.isConnected, result]);

  /* Absent, not disabled. Somebody who cannot invite has no use for a button
     the API would refuse — the rule the nav and the dashboard tiles follow. */
  const offered = canInvite && (waiting !== 0 || open);

  async function openDialog() {
    /* An invitation creates a real account and sends a real email — the same
       category as a payment provider, not a demo write that never leaves this
       browser. Refusing here beats opening a form that can only ever fail. */
    if (!session.isConnected) {
      toast.push({
        title: "This needs the API",
        tone: "info",
        detail:
          "Demo mode cannot create a real account or send a real invitation email.",
      });
      return;
    }
    setOpen(true);
    setCandidates(null);
    setResult(null);
    setBanner(null);
    try {
      const [directory, roleList] = await Promise.all([
        employeesApi.list({ pageSize: 200 }),
        permissionsApi.roles(),
      ]);
      setCandidates(inviteCandidatesFrom(directory.data));
      setRoles(
        roleList.roles.map((role) => ({ id: role.id, name: role.name })),
      );
      /* "Employee" carries no permissions at all, which is exactly right for
         somebody being set up for nothing but their own payslips and their own
         requests. */
      setDefaultRoleId(
        roleList.roles.find((role) => role.name === "Employee")?.id ??
          roleList.roles[0]?.id ??
          null,
      );
    } catch (error) {
      setBanner(
        error instanceof ApiError
          ? error.message
          : "Could not load your staff list.",
      );
      setCandidates([]);
    }
  }

  async function send(
    people: { employeeId: string; email: string }[],
    roleId: string,
  ) {
    setBusy(true);
    setBanner(null);
    try {
      setResult(await invitesApi.bulkSend(people, [roleId]));
      onDone?.();
    } catch (error) {
      setBanner(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return {
    offered,
    waiting,
    start: () => void openDialog(),
    dialog: offered && (
      <InviteStaffDialog
        open={open}
        candidates={candidates}
        roles={roles}
        defaultRoleId={defaultRoleId}
        busy={busy}
        result={result}
        banner={banner}
        /* Content is not reset here: it stays as it was — the sent report, or
           the form — while the dialog animates closed, and `openDialog`
           already resets all three of these to null before the *next* open,
           so nothing stale survives into a second use. */
        onClose={() => setOpen(false)}
        onSend={(people, roleId) => void send(people, roleId)}
      />
    ),
  };
}
