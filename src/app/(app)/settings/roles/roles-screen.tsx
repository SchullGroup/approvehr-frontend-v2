"use client";

import { useMemo, useState } from "react";
import {
  Copy,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  Button,
  ConfirmDialog,
  Drawer,
  EmptyState,
  Field,
  LoadState,
  Modal,
  RowActions,
  Select,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  Tabs,
  rowClick,
} from "@/components/ui";
import type { TabItem } from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { InviteLinkButton } from "@/components/portal/invite-link";
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useUrlTab } from "@/hooks/use-url-tab";
import { ApiError } from "@/lib/api/client";
import { invitesApi } from "@/lib/api/invites";
import { sourceNote } from "@/lib/demo";
import { usePermissions } from "@/lib/permissions";
import {
  useInviteDelivery,
  useInvites,
  useUnlinkedAccounts,
} from "@/lib/store/invites";
import {
  usePeopleWithAccess,
  useRolePreview,
  useRoles,
  type RoleView,
} from "@/lib/store/permissions";
import { useSession } from "@/lib/store/session";
import { refusalText } from "../setting-rows";
import { AddPeopleDialog } from "./add-people";
import { CreateRoleDialog } from "./create-role";
import { ExpiredInvites } from "./expired-invites";
import { GrantedWords } from "./granted";
import { CreateRecordDialog, LinkRecordDialog } from "./link-record";
import { PeopleTab, joinPeople, type AccessPerson } from "./people-tab";
import { PersonRolesDialog } from "./person-roles";
import { RoleEditor } from "./role-editor";
import { SendInviteDialog } from "./send-invite";
import { ROLES_TABS, type RolesTabId } from "./tabs";

const TAB_ITEMS: TabItem[] = [
  { id: "people", label: "People" },
  { id: "roles", label: "Roles" },
];

/** What a link needs to know about whoever it is for. */
type Invitee = { userId: string; name: string; email: string };

/**
 * Access: who can sign in, and what each role lets them do.
 *
 * Two lists of the same facts. People answers "who can do this, and has she signed
 * in"; Roles answers "what can Payroll officer do, and who is in it". An
 * invitation is a person who has not arrived yet, so it is a line of People rather
 * than a list of its own.
 *
 * ## The guards are visible, not just enforced
 *
 * A permission or a role beyond the reader's own is disabled with its reason; a
 * role with people in it says so where Delete is; and one person alone being able
 * to manage access is said on the page, because zero cannot be repaired from
 * inside the product. The API makes every one of these checks itself.
 *
 * ## The access map is not a public register
 *
 * `GET /permissions/roles` is deliberately ungated on the API, and this screen once
 * read that as licence to draw the whole administrative surface to anybody who
 * typed the address: which role carries `APPROVE_PAYROLL`, how many people hold it,
 * and that only one person can manage access. That is the reconnaissance half of
 * the fraud `modules/permissions` exists to prevent, so without `MANAGE_ROLES`
 * nothing of it is drawn.
 */
export function RolesScreen({
  initialOpenId = null,
  initialTab = "people",
}: {
  /** From `?open=<roleId>`, see `RolesPage`. */
  initialOpenId?: string | null;
  initialTab?: RolesTabId;
}) {
  const [tab, changeTab] = useUrlTab<RolesTabId>(initialTab, ROLES_TABS);
  const access = usePermissions();
  const session = useSession();
  const held = useMemo(() => [...access.permissions], [access.permissions]);
  const roles = useRoles(held);
  const preview = useRolePreview();
  const invites = useInvites();
  const delivery = useInviteDelivery();

  const canManage = access.can("MANAGE_ROLES");
  /* Its own permission, split from `MANAGE_ROLES`: see the header of
     `modules/invites/router.ts` on the API. Somebody who can edit roles cannot
     necessarily hand one out, and the reverse. */
  const canInvite = access.can("INVITE_STAFF");
  const allowed = !roles.connected || canManage;

  const roleIds = roles.roles.map((role) => role.id);
  const members = usePeopleWithAccess(allowed ? roleIds : []);
  const unlinked = useUnlinkedAccounts(canManage);

  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const [openAs, setOpenAs] = useState<{
    editing: boolean;
    notice: string | null;
  }>({ editing: false, notice: null });
  const creating = useOpened<{ from: RoleView | null }>();
  const deleting = useOpened<RoleView>();
  const inviting = useOpened<true>();
  const changing = useOpened<AccessPerson>();
  const recording = useOpened<{
    person: AccessPerson;
    how: "link" | "create";
  }>();
  const revoking = useOpened<Invitee>();
  const linking = useOpened<Invitee>();
  const mine = useOpened<true>();
  const adding = useOpened<RoleView>();

  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /* What a row's own action said back, beside the list it was pressed in. */
  const [said, setSaid] = useState<string | null>(null);

  const people = useMemo(
    () =>
      joinPeople(
        members.people,
        roles.roles,
        invites.invites,
        unlinked.accounts,
      ),
    [members.people, roles.roles, invites.invites, unlinked.accounts],
  );
  const open = roles.roles.find((role) => role.id === openId) ?? null;
  const managing = roles.roles.filter((role) =>
    role.permissions.includes("MANAGE_ROLES"),
  );
  const youId = session.user?.id ?? null;
  const you =
    youId === null
      ? undefined
      : { userId: youId, roleIds: access.roles.map((role) => role.id) };

  /* Only roles somebody can actually split: `Owner` holds everything by
     construction and always trips the rules, so a line about it is one with no
     action behind it. The note is still beside the choice inside the editor. */
  const conflicted = roles.roles.filter(
    (role) => role.warnings.length > 0 && !role.isSystem,
  );
  /* The role a second person could be put into. Owner has one seat, which the
     API holds to, so it is never offered here. */
  const canShare = managing.find(
    (role) =>
      !(role.isSystem && role.name === "Owner") &&
      role.permissions.every((key) => access.permissions.has(key)),
  );
  const alone =
    roles.roles.length > 0 && roles.counts.peopleWhoCanManageAccess < 2;

  const show = (role: RoleView, editing = false) => {
    setOpenAs({ editing, notice: null });
    setOpenId(role.id);
  };

  /** Everything here that names a person is read again after a change. */
  const readAgain = () => {
    members.reload();
    unlinked.reload();
  };

  async function confirmed(action: () => Promise<unknown>, done: () => void) {
    setBusy(true);
    setRefused(null);
    try {
      await action();
      readAgain();
      done();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  }

  async function addTo(role: RoleView, userIds: string[]) {
    const result = await roles.addMembers(role.id, userIds);
    if (result.added === 0) {
      throw new ApiError(409, "already_in", "They are already in this role.");
    }
    readAgain();
  }

  if (!allowed) {
    return (
      <>
        <PageHeader
          title="Access"
          breadcrumb={[{ href: "/settings", label: "Settings" }]}
        />
        <PageBody>
          {access.loading ? (
            <LoadState loading error={null} subject="access" skeleton="table">
              {null}
            </LoadState>
          ) : (
            <NoAccess
              title="Roles are not part of your access"
              what="Seeing who can do what"
              permission="MANAGE_ROLES"
            />
          )}
        </PageBody>
      </>
    );
  }

  const main =
    tab === "people"
      ? canInvite &&
        invites.connected && (
          <Button variant="accent" onClick={() => inviting.show(true)}>
            <UserPlus aria-hidden="true" className="size-4" />
            Invite somebody
          </Button>
        )
      : canManage && (
          <Button
            variant="accent"
            onClick={() => creating.show({ from: null })}
          >
            <Plus aria-hidden="true" className="size-4" />
            New role
          </Button>
        );

  return (
    <>
      <PageHeader
        title="Access"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        {...(sourceNote(roles.connected)
          ? { subline: sourceNote(roles.connected) }
          : {})}
        action={
          <>
            {main}
            <RowActions
              label="More for access"
              items={[
                {
                  label: "What you can do",
                  icon: <ShieldCheck aria-hidden="true" />,
                  onSelect: () => mine.show(true),
                },
              ]}
            />
          </>
        }
      />

      <PageBody className="flex flex-col gap-6">
        {preview.role && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
            You are seeing the app as {preview.role.name}.
            <Button
              variant="outline"
              size="sm"
              onClick={() => preview.set(null)}
            >
              Stop previewing
            </Button>
          </p>
        )}

        <Tabs items={TAB_ITEMS} value={tab} onChange={changeTab}>
          {/* The one loading and failure rule, over everything that reads the
              roles: a count printed before they loaded would be a claim about who
              can change access that the page did not know. */}
          <LoadState
            loading={roles.loading}
            error={roles.error}
            subject="your roles"
            onRetry={roles.reload}
            skeleton="table"
            hasData={roles.roles.length > 0}
          >
            {tab === "people" ? (
              <div className="flex flex-col gap-4">
                {alone && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
                    Only one person can manage access.
                    {canManage && canShare && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => adding.show(canShare)}
                      >
                        Add another
                      </Button>
                    )}
                  </p>
                )}
                {/* Not where the server cannot send email: there is nothing to
                    send again, only links to take one at a time. */}
                {canInvite && delivery?.email !== false && (
                  <ExpiredInvites
                    invites={invites.invites}
                    onResend={invites.resendExpired}
                    onSaid={setSaid}
                  />
                )}
                {said && (
                  <p role="status" className="text-body-sm text-ink">
                    {said}
                  </p>
                )}
                {invites.error && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
                    Invitations did not load.
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={invites.reload}
                    >
                      Try again
                    </Button>
                  </p>
                )}
                <PeopleTab
                  people={people}
                  loading={members.loading}
                  error={members.error}
                  onRetry={members.reload}
                  canManage={canManage}
                  canInvite={canInvite}
                  onRoles={changing.show}
                  onResend={(person) => {
                    setSaid(null);
                    invites
                      .resend(person.userId)
                      .then(() =>
                        /* A server with no email has sent nothing, so it does not
                           say it did: the link is the way in. */
                        delivery?.email === false
                          ? linking.show(person)
                          : setSaid(`Sent to ${person.email} again.`),
                      )
                      .catch((caught: unknown) => setSaid(refusalText(caught)));
                  }}
                  onLink={linking.show}
                  onRevoke={(invite) => {
                    setRefused(null);
                    revoking.show(invite);
                  }}
                  onRecord={(person, how) => recording.show({ person, how })}
                />
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {conflicted[0] && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
                    {conflicted.length === 1
                      ? `${conflicted[0].name}: ${conflicted[0].warnings[0]}`
                      : `${conflicted.length} roles hold duties usually kept apart.`}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => conflicted[0] && show(conflicted[0], true)}
                    >
                      Look at {conflicted[0].name}
                    </Button>
                  </p>
                )}
                {roles.roles.length === 0 ? (
                  <EmptyState plain title="No roles yet" />
                ) : (
                  <TableWrap caption="Roles in this company">
                    <THead>
                      <TH>Role</TH>
                      <TH align="right">People</TH>
                      <TH align="right">
                        <span className="sr-only">Actions</span>
                      </TH>
                    </THead>
                    <TBody>
                      {roles.roles.map((role) => (
                        <TR
                          key={role.id}
                          interactive
                          onClick={rowClick(() => show(role))}
                        >
                          <TDPrimary
                            title={
                              <button
                                type="button"
                                onClick={() => show(role)}
                                className="text-left font-medium text-ink underline-offset-4 hover:underline"
                              >
                                {role.name}
                              </button>
                            }
                            subtitle={role.description ?? undefined}
                          />
                          <TD align="right" className="tabular">
                            {role.memberCount}
                          </TD>
                          <TD align="right" className="w-px">
                            <RowActions
                              label={`More actions for ${role.name}`}
                              items={[
                                {
                                  label: "Edit",
                                  icon: <Pencil aria-hidden="true" />,
                                  available:
                                    canManage &&
                                    !(role.isSystem && role.name === "Owner"),
                                  onSelect: () => show(role, true),
                                },
                                {
                                  label: "Duplicate",
                                  icon: <Copy aria-hidden="true" />,
                                  available: canManage,
                                  onSelect: () => creating.show({ from: role }),
                                },
                                {
                                  label: "Delete",
                                  icon: <Trash2 aria-hidden="true" />,
                                  tone: "danger",
                                  available: canManage && !role.isSystem,
                                  onSelect: () => {
                                    setRefused(null);
                                    deleting.show(role);
                                  },
                                },
                              ]}
                            />
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </TableWrap>
                )}
              </div>
            )}
          </LoadState>
        </Tabs>
      </PageBody>

      <RoleEditor
        open={open !== null}
        role={open}
        catalogue={roles.catalogue}
        held={access.permissions}
        you={you}
        managingRoleIds={managing.map((role) => role.id)}
        canManage={canManage}
        roleIds={roleIds}
        startEditing={openAs.editing}
        notice={openAs.notice}
        onClose={() => setOpenId(null)}
        onSave={async (patch) => {
          if (open && Object.keys(patch).length > 0)
            await roles.update(open.id, patch);
        }}
        onDuplicate={() => {
          if (!open) return;
          setOpenId(null);
          creating.show({ from: open });
        }}
        onAddPeople={async (userIds) => {
          if (open) await addTo(open, userIds);
        }}
        onRemovePerson={async (userId) => {
          if (!open) return;
          await roles.removeMember(open.id, userId);
          readAgain();
        }}
      />

      {creating.about && (
        <CreateRoleDialog
          key={creating.key}
          open={creating.open}
          roles={roles.roles}
          catalogue={roles.catalogue}
          held={access.permissions}
          from={creating.about.from}
          onClose={creating.close}
          onCreate={async (body, invited) => {
            const made = await roles.create(body);
            /* Two requests, and the order matters: the role is the one that cannot
               be retried cleanly (a second attempt collides on the name), so it
               goes first and a refused address leaves it standing. Every refusal
               comes back named, on the role that is now open. */
            let notice: string | null = null;
            if (invited.length > 0) {
              try {
                const result = await invitesApi.sendByEmail(invited, [made.id]);
                notice =
                  result.failed.length > 0
                    ? `Not invited: ${result.failed
                        .map((one) => `${one.name}, ${one.message}`)
                        .join(" ")}`
                    : null;
              } catch (caught) {
                notice = `Nobody was invited. ${refusalText(caught)}`;
              }
              invites.reload();
              roles.reload();
            }
            readAgain();
            creating.close();
            changeTab("roles");
            setOpenAs({ editing: body.permissions.length === 0, notice });
            setOpenId(made.id);
          }}
        />
      )}

      <ConfirmDialog
        open={deleting.open}
        onClose={deleting.close}
        loading={busy}
        notice={refused}
        {...(deleting.about && deleting.about.memberCount > 0
          ? {
              /* It is refused while anybody is in it, so the way through is
                 offered instead of a button that cannot work. */
              title: `${deleting.about.name} still has ${deleting.about.memberCount === 1 ? "somebody" : `${deleting.about.memberCount} people`} in it`,
              body: "Take them out first. A role cannot be deleted while anybody is in it.",
              tone: "primary" as const,
              confirmLabel: "See who is in it",
            }
          : {
              title: `Delete ${deleting.about?.name ?? ""}?`,
              body: "The role and what it lets people do are deleted for good. Nobody is in it.",
              tone: "danger" as const,
              confirmLabel: "Delete role",
            })}
        onConfirm={() => {
          const target = deleting.about;
          if (!target) return;
          if (target.memberCount > 0) {
            deleting.close();
            show(target);
          } else {
            void confirmed(() => roles.remove(target.id), deleting.close);
          }
        }}
      />

      {inviting.about && (
        <SendInviteDialog
          key={inviting.key}
          open={inviting.open}
          roles={roles.roles}
          held={access.permissions}
          pending={invites.invites}
          onClose={inviting.close}
          onSend={async (employeeId, chosen) => {
            setSaid(null);
            const sent = await invites.send(employeeId, chosen);
            void roles.reload();
            readAgain();
            inviting.close();
            if (delivery?.email === false)
              linking.show({
                userId: sent.userId,
                name: `${sent.firstName} ${sent.lastName}`,
                email: sent.email,
              });
          }}
        />
      )}

      {changing.about && (
        <PersonRolesDialog
          key={changing.key}
          open={changing.open}
          name={changing.about.name}
          you={youId !== null && changing.about.userId === youId}
          current={changing.about.roleIds}
          roles={roles.roles}
          held={access.permissions}
          onClose={changing.close}
          onSave={async ({ give, take }) => {
            const person = changing.about;
            if (!person) return;
            /* Given first, so nobody is left with nothing on the way. Taking is
               refused only for the last person who can manage access, so those
               go first, and a refusal puts back what was just given: a save that
               was refused has changed nothing. */
            const managingIds = managing.map((role) => role.id);
            const lastFirst = [...take].sort(
              (a, b) =>
                Number(managingIds.includes(b)) -
                Number(managingIds.includes(a)),
            );
            const given: string[] = [];
            try {
              for (const id of give) {
                await roles.addMembers(id, [person.userId]);
                given.push(id);
              }
              for (const id of lastFirst)
                await roles.removeMember(id, person.userId);
              changing.close();
            } catch (caught) {
              for (const id of given)
                await roles.removeMember(id, person.userId).catch(() => {});
              throw caught;
            } finally {
              readAgain();
              invites.reload();
            }
          }}
        />
      )}

      {adding.about && (
        <AddPeopleDialog
          key={adding.key}
          open={adding.open}
          role={adding.about}
          roleIds={roleIds}
          onClose={adding.close}
          onAdd={async (userIds) => {
            if (adding.about) await addTo(adding.about, userIds);
            adding.close();
          }}
        />
      )}

      {recording.about?.how === "link" && (
        <LinkRecordDialog
          key={recording.key}
          open={recording.open}
          account={recording.about.person}
          state={unlinked}
          onClose={recording.close}
        />
      )}
      {recording.about?.how === "create" && (
        <CreateRecordDialog
          key={recording.key}
          open={recording.open}
          account={recording.about.person}
          state={unlinked}
          onClose={recording.close}
        />
      )}

      <ConfirmDialog
        open={revoking.open}
        onClose={revoking.close}
        title={`Cancel the invitation to ${revoking.about?.name ?? ""}?`}
        cancelLabel="Keep it"
        confirmLabel="Cancel the invitation"
        tone="danger"
        loading={busy}
        notice={refused}
        body="The link they were sent stops working. You can invite them again."
        onConfirm={() => {
          const target = revoking.about;
          if (target)
            void confirmed(() => invites.revoke(target.userId), revoking.close);
        }}
      />

      {/* Keyed on each opening so a link taken for one person is never still on
          screen for the next: its whole output is a credential. */}
      {linking.about && (
        <Modal
          open={linking.open}
          onClose={linking.close}
          title={`A link for ${linking.about.name}`}
          footer={
            <Button variant="outline" onClick={linking.close}>
              Done
            </Button>
          }
        >
          <InviteLinkButton
            key={linking.key}
            userId={linking.about.userId}
            name={linking.about.name}
            replacesEmail={delivery?.email === true}
            {...(delivery?.email === false
              ? { hint: "This server cannot send email, so send it yourself." }
              : {})}
          />
        </Modal>
      )}

      <Drawer
        open={mine.open}
        onClose={mine.close}
        title="What you can do"
        {...(access.roles.length > 0
          ? { description: access.roles.map((role) => role.name).join(", ") }
          : {})}
      >
        <div className="flex flex-col gap-6">
          <GrantedWords catalogue={roles.catalogue} held={held} />
          {/* The demo session holds every permission, which is right for showing
              the product and useless for showing what a role sees. */}
          {preview.available && (
            <Field label="See the app as somebody else">
              <Select
                value={preview.role?.id ?? ""}
                onChange={(event) => preview.set(event.target.value || null)}
              >
                <option value="">Yourself, with everything on</option>
                {roles.roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </Drawer>
    </>
  );
}
