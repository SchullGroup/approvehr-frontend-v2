"use client";

import { useState } from "react";
import {
  IdCard,
  Link2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  Button,
  FilterBar,
  LoadState,
  RowActions,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import type { PendingInvite, UnlinkedUser } from "@/lib/api/invites";
import type { PersonAccess, RoleView } from "@/lib/store/permissions";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDate } from "@/lib/time";

/** One line of People: an account, and where it stands. */
export type AccessPerson = {
  userId: string;
  name: string;
  email: string;
  roleIds: string[];
  roleNames: string[];
  lastSignInAt: string | null;
  invite: PendingInvite | null;
  /** Nobody has said whose staff record this sign-in belongs to. */
  noRecord: boolean;
};

/**
 * Everybody who can sign in, everybody invited, and everybody with a sign-in and
 * no staff record: the same people, so one list.
 */
export function joinPeople(
  members: PersonAccess[],
  roles: RoleView[],
  invites: PendingInvite[],
  unlinked: UnlinkedUser[],
): AccessPerson[] {
  const roleName = new Map(roles.map((role) => [role.id, role.name]));
  const pending = new Map(invites.map((invite) => [invite.userId, invite]));
  const loose = new Set(unlinked.map((account) => account.userId));
  const known = new Set(members.map((member) => member.userId));
  const rows: AccessPerson[] = members.map((member) => ({
    userId: member.userId,
    name: member.name,
    email: member.email,
    roleIds: member.roleIds,
    roleNames: member.roleIds.map((id) => roleName.get(id) ?? ""),
    lastSignInAt: member.lastSignInAt,
    invite: pending.get(member.userId) ?? null,
    noRecord: loose.has(member.userId),
  }));
  for (const invite of invites) {
    if (known.has(invite.userId)) continue;
    known.add(invite.userId);
    rows.push({
      userId: invite.userId,
      name: invite.name,
      email: invite.email,
      roleIds: roles
        .filter((role) => invite.roles.includes(role.name))
        .map((role) => role.id),
      roleNames: invite.roles,
      lastSignInAt: null,
      invite,
      noRecord: loose.has(invite.userId),
    });
  }
  /* Holds no role at all, so no role's membership names them. */
  for (const account of unlinked) {
    if (known.has(account.userId)) continue;
    rows.push({
      ...account,
      roleIds: [],
      roleNames: [],
      invite: null,
      noRecord: true,
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export function PeopleTab({
  people,
  loading,
  error,
  onRetry,
  canManage,
  canInvite,
  onRoles,
  onResend,
  onLink,
  onRevoke,
  onRecord,
}: {
  people: AccessPerson[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  canManage: boolean;
  /** Its own permission on the API, so its actions follow it and not the other. */
  canInvite: boolean;
  onRoles: (person: AccessPerson) => void;
  onResend: (person: AccessPerson) => void;
  onLink: (invite: PendingInvite) => void;
  onRevoke: (invite: PendingInvite) => void;
  onRecord: (person: AccessPerson, how: "link" | "create") => void;
}) {
  const [query, setQuery] = useState("");
  const [onlyLoose, setOnlyLoose] = useState(false);

  const loose = people.filter((person) => person.noRecord);
  const showLoose = onlyLoose && loose.length > 0;
  const needle = query.trim().toLowerCase();
  const shown = (showLoose ? loose : people).filter(
    (person) =>
      !needle ||
      [person.name, person.email, ...person.roleNames].some((text) =>
        text.toLowerCase().includes(needle),
      ),
  );

  return (
    <div className="flex flex-col gap-4">
      {loose.length > 0 && canManage && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
          {loose.length === 1
            ? "1 sign-in has no staff record."
            : `${loose.length} sign-ins have no staff record.`}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setOnlyLoose((was) => !was)}
          >
            {showLoose ? "Show everybody" : "Show them"}
          </Button>
        </p>
      )}
      <LoadState
        loading={loading}
        error={error}
        subject="the people who can sign in"
        onRetry={onRetry}
        hasData={people.length > 0}
        skeleton="table"
      >
        {people.length > 8 && (
          <FilterBar
            search={query}
            onSearchChange={setQuery}
            searchPlaceholder="Name, email or role"
            searchLabel="Search people"
          />
        )}
        {shown.length === 0 ? (
          <p className="text-body-sm text-muted">
            {needle ? "Nobody matches that." : "Nobody can sign in yet."}
          </p>
        ) : (
          <TableWrap caption="People who can sign in">
            <THead>
              <TH>Person</TH>
              <TH className="max-sm:hidden">Roles</TH>
              <TH className="max-sm:hidden">Last signed in</TH>
              <TH align="right">
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {shown.map((person) => {
                const change = () => onRoles(person);
                const roles = person.roleNames.join(", ") || "No role";
                const { invite } = person;
                return (
                  <TR
                    key={person.userId}
                    {...(canManage
                      ? { interactive: true, onClick: rowClick(change) }
                      : {})}
                  >
                    <TDPrimary
                      title={
                        canManage ? (
                          <button
                            type="button"
                            onClick={change}
                            className="text-left font-medium text-ink underline-offset-4 hover:underline"
                          >
                            {person.name}
                          </button>
                        ) : (
                          person.name
                        )
                      }
                      subtitle={
                        <>
                          <span className="break-all">{person.email}</span>
                          {person.noRecord && (
                            <span className="block">No staff record</span>
                          )}
                          <span className="mt-1 flex flex-col gap-0.5 sm:hidden">
                            <span>{roles}</span>
                            <Standing person={person} spelled />
                          </span>
                        </>
                      }
                    />
                    <TD className="max-sm:hidden">{roles}</TD>
                    <TD className="max-sm:hidden">
                      <Standing person={person} />
                    </TD>
                    <TD align="right" className="w-px">
                      <RowActions
                        label={`More actions for ${person.name}`}
                        items={[
                          {
                            label: "Change roles",
                            icon: <ShieldCheck aria-hidden="true" />,
                            available: canManage,
                            onSelect: change,
                          },
                          {
                            label: "Send the invitation again",
                            icon: <RefreshCw aria-hidden="true" />,
                            available: canInvite && invite !== null,
                            onSelect: () => onResend(person),
                          },
                          /* For "they say it never arrived": sending it again
                             goes to the same address that swallowed the first. */
                          {
                            label: "Get a link to send them",
                            icon: <Link2 aria-hidden="true" />,
                            available: canInvite && invite !== null,
                            onSelect: () => invite && onLink(invite),
                          },
                          {
                            label: "Link to a staff record",
                            icon: <IdCard aria-hidden="true" />,
                            available: canManage && person.noRecord,
                            onSelect: () => onRecord(person, "link"),
                          },
                          {
                            label: "Create a staff record",
                            icon: <UserPlus aria-hidden="true" />,
                            available: canManage && person.noRecord,
                            onSelect: () => onRecord(person, "create"),
                          },
                          {
                            label: "Cancel the invitation",
                            icon: <Trash2 aria-hidden="true" />,
                            tone: "danger",
                            available: canInvite && invite !== null,
                            onSelect: () => invite && onRevoke(invite),
                          },
                        ]}
                      />
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </TableWrap>
        )}
      </LoadState>
    </div>
  );
}

/** Where a sign-in stands: used, invited, or never opened. */
function Standing({
  person,
  spelled = false,
}: {
  person: AccessPerson;
  /** Where no column heading says what the date is. */
  spelled?: boolean;
}) {
  const timeZone = useOrgTimezone();
  if (person.invite)
    return (
      <StatusLine tone={person.invite.expired ? "waiting" : "moving"}>
        {person.invite.expired ? "Invitation expired" : "Invited"}
      </StatusLine>
    );
  if (person.lastSignInAt === null)
    return <StatusLine tone="waiting">Never signed in</StatusLine>;
  const day = formatDate(person.lastSignInAt, timeZone);
  return <>{spelled ? `Signed in ${day}` : day}</>;
}
