"use client";

import { useMemo, useState } from "react";
import { UserMinus, UserPlus } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  Drawer,
  Field,
  FilterBar,
  Input,
  LoadState,
  RowActions,
  StatusLine,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { useOpened } from "@/components/payroll/use-opened";
import type { Catalogue } from "@/lib/api/permissions";
import type { PermissionKey, PermissionSet } from "@/lib/permissions";
import { hasPermission } from "@/lib/permissions";
import { useRoleMembers, type RoleView } from "@/lib/store/permissions";
import { DialogActions, refusalText } from "../setting-rows";
import { AddPeopleDialog } from "./add-people";
import { GrantedWords } from "./granted";
import { PermissionMatrix } from "./permission-matrix";

type RoleEditorProps = {
  /** `null` while closed: the parent clears it the instant it closes this. */
  role: RoleView | null;
  catalogue: Catalogue;
  /** What the person editing holds. Drives the escalation guard. */
  held: PermissionSet;
  /** Whose account this is, to say what taking yourself out would cost. */
  you?: { userId: string; roleIds: string[] } | undefined;
  /** Every role that can manage access, for the same sentence. */
  managingRoleIds?: string[];
  canManage: boolean;
  /** Every role's id, for the add-people picker. See its header. */
  roleIds: string[];
  open: boolean;
  /** Open on the form rather than on the answer. */
  startEditing?: boolean;
  /** Something the last step has to say, such as invitations refused. */
  notice?: string | null;
  onClose: () => void;
  /** Rejects with the reason, which is said beside Save. */
  onSave: (patch: {
    name?: string;
    description?: string | null;
    permissions?: PermissionKey[];
  }) => Promise<unknown>;
  onDuplicate: () => void;
  onAddPeople: (userIds: string[]) => Promise<unknown>;
  onRemovePerson: (userId: string) => Promise<unknown>;
};

/**
 * One role: what it can do and who is in it, read first and changed second.
 *
 * ## A built-in role's name is fixed; what it can do is not
 *
 * **The name stays fixed** because it is the role's identity: `seedSystemRoles`
 * upserts on `(organizationId, name)`, so renaming "HR manager" would make the
 * next seed create a second one beside it.
 *
 * **What it can do is editable**, for every built-in role except `Owner`. Owner is
 * "everything, by construction", which is the guarantee that a newly added
 * permission is held by somebody on the day it ships; an owner who can untick
 * their own "Manage access" leaves an organisation nobody can administer, and
 * that lockout cannot be repaired from inside the product. So Owner offers a copy
 * instead of an edit.
 *
 * ## The escalation guard is on the control, not only in the error
 *
 * Nobody may hand out a permission they do not hold themselves. A control for
 * something the reader cannot give out is disabled and says so. Turning one
 * **off** is never blocked, which matches the API: HR has to be able to take a
 * departing payroll officer's access away without being able to approve payroll.
 *
 * ## Seeded each time a role is opened, not once
 *
 * The screen keeps this mounted all the time — `Drawer` has to see `open` go
 * false to run its own exit animation — so the first render happens with
 * **no role at all**. The form's fields used to take their starting values from
 * `useState(role?.name ?? "")` in that render and never again, so opening any
 * role showed a blank Name and nothing ticked, whatever the role held. A custom
 * role could not be saved until its name was typed again, and ticking one box
 * on a built-in role and saving would have replaced every permission it had
 * with that one box.
 *
 * So the form is its own component, and this wrapper hands it a new `key`
 * whenever a role is opened: when the drawer goes from closed to open, when a
 * different role arrives, and when the first role ever arrives. That reseeds
 * the fields from the role as it is then, and also drops anything typed into a
 * session that was cancelled. A role that is refreshed *while* it is open (the
 * list reloads on window focus) keeps what has been typed: only the baseline
 * the changes are measured against moves.
 */
export function RoleEditor(props: RoleEditorProps) {
  const { role: roleProp, open } = props;
  /* The last real role: the parent clears its prop to null the instant it
     closes this, but the drawer has to stay mounted — with real content — so
     `Drawer` can see `open` go false and animate its own close, rather than
     this whole thing (and everything it renders, down to `AddPeopleDialog`)
     being torn out from under it. */
  const [seen, setSeen] = useState({
    role: roleProp,
    open,
    session: 0,
  });
  let next = seen;
  if (roleProp && roleProp !== next.role) next = { ...next, role: roleProp };
  const opened =
    (open && !seen.open) ||
    (roleProp !== null && (seen.role === null || roleProp.id !== seen.role.id));
  if (opened) next = { ...next, session: next.session + 1 };
  if (open !== next.open) next = { ...next, open };
  if (next !== seen) setSeen(next);

  if (!next.role) return null;
  return <RoleEditorForm key={next.session} {...props} role={next.role} />;
}

function RoleEditorForm({
  role,
  catalogue,
  held,
  you,
  managingRoleIds = [],
  canManage,
  roleIds,
  open,
  startEditing = false,
  notice,
  onClose,
  onSave,
  onDuplicate,
  onAddPeople,
  onRemovePerson,
}: Omit<RoleEditorProps, "role"> & { role: RoleView }) {
  /* Two locks, not one. See the header: the name is identity, the permission
     set is a decision, and only Owner's is ours to make rather than the
     company's. This matches on the name the seed writes; if a tenant has no role
     by that name then nothing here is locked, and the server's own last-holder
     guard is what stops a lockout. */
  const nameLocked = role.isSystem;
  const grantsLocked = role.isSystem && role.name === "Owner";

  const [editing, setEditing] = useState(
    startEditing && canManage && !grantsLocked,
  );
  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description ?? "");
  const [draft, setDraft] = useState<PermissionKey[]>(role.permissions);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* What changed, so Save can say so and stay off when nothing did. */
  const changes = useMemo(() => {
    const list: string[] = [];
    if (!nameLocked && name.trim() !== role.name) list.push("name");
    if (description.trim() !== (role.description ?? ""))
      list.push("description");
    const added = draft.filter((key) => !role.permissions.includes(key));
    const removed = role.permissions.filter((key) => !draft.includes(key));
    if (added.length > 0) list.push(`${added.length} added`);
    if (removed.length > 0) list.push(`${removed.length} removed`);
    return { list, added, removed };
  }, [name, description, draft, role, nameLocked]);

  const dirty = changes.list.length > 0;
  const said = changes.list.join(", ");

  function edit() {
    setName(role.name);
    setDescription(role.description ?? "");
    setDraft(role.permissions);
    setRefused(null);
    setEditing(true);
  }

  async function save() {
    setSaving(true);
    setRefused(null);
    const patch: {
      name?: string;
      description?: string | null;
      permissions?: PermissionKey[];
    } = {};
    if (!nameLocked && name.trim() !== role.name) patch.name = name.trim();
    if (description.trim() !== (role.description ?? "")) {
      patch.description = description.trim() === "" ? null : description.trim();
    }
    if (
      !grantsLocked &&
      (changes.added.length > 0 || changes.removed.length > 0)
    ) {
      patch.permissions = draft;
    }
    try {
      await onSave(patch);
      setEditing(false);
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={role.name}
      size="xl"
      {...(!editing && role.description
        ? { description: role.description }
        : {})}
      footer={
        editing ? (
          <>
            <p
              role="status"
              className="mr-auto text-body-sm text-muted first-letter:uppercase"
            >
              {dirty ? said : "No changes"}
            </p>
            <DialogActions
              refused={refused}
              busy={saving}
              disabled={!dirty || !canManage || name.trim() === ""}
              label="Save changes"
              onCancel={() => setEditing(false)}
              onSave={() => void save()}
            />
          </>
        ) : canManage ? (
          <>
            <Button variant="outline" onClick={onDuplicate}>
              {grantsLocked ? "Duplicate to edit" : "Duplicate"}
            </Button>
            {!grantsLocked && (
              <Button variant="accent" onClick={edit}>
                Edit
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {editing ? (
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-5">
            <Field
              label="Name"
              required
              {...(nameLocked
                ? { help: "The name of a built-in role is fixed." }
                : {})}
            >
              <Input
                value={name}
                disabled={nameLocked}
                onChange={(e) => {
                  const value = e.target.value;
                  setName(value);
                }}
              />
            </Field>
            <Field label="Description" optional>
              <Input
                value={description}
                onChange={(e) => {
                  const value = e.target.value;
                  setDescription(value);
                }}
              />
            </Field>
          </div>
          <PermissionMatrix
            catalogue={catalogue}
            draft={draft}
            setDraft={setDraft}
            held={held}
            readOnly={!canManage}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-10">
          {notice && (
            <p role="alert" className="text-body-sm text-ink">
              {notice}
            </p>
          )}
          <LedgerSection title="What they can do">
            <GrantedWords catalogue={catalogue} held={role.permissions} />
          </LedgerSection>
          <People
            role={role}
            held={held}
            you={you}
            managingRoleIds={managingRoleIds}
            canManage={canManage}
            roleIds={roleIds}
            onAddPeople={onAddPeople}
            onRemovePerson={onRemovePerson}
          />
        </div>
      )}
    </Drawer>
  );
}

/**
 * Names up to three and counts the rest.
 *
 * The same shape the API's own refusals use ("names up to three of them"). A
 * seven-item list inside a sentence stops being a sentence, and the reader only
 * needs enough of it to recognise the shape of what they are missing.
 */
export function nameSome(labels: string[]): string {
  if (labels.length <= 3) return labels.join(", ");
  return `${labels.slice(0, 3).join(", ")} and ${labels.length - 3} more`;
}

function People({
  role,
  held,
  you,
  managingRoleIds,
  canManage,
  roleIds,
  onAddPeople,
  onRemovePerson,
}: {
  role: RoleView;
  held: PermissionSet;
  you: { userId: string; roleIds: string[] } | undefined;
  managingRoleIds: string[];
  canManage: boolean;
  roleIds: string[];
  onAddPeople: (userIds: string[]) => Promise<unknown>;
  onRemovePerson: (userId: string) => Promise<unknown>;
}) {
  const [query, setQuery] = useState("");
  const adding = useOpened<true>();
  const removing = useOpened<{ userId: string; name: string }>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const { members, total, loading, error, reload } = useRoleMembers(
    role.id,
    query,
  );

  /* Joining a role grants everything it holds, so the guard is the role's whole
     set rather than a difference, the same check the API makes. `labels` is
     parallel to `permissions`, so they zip. */
  const missing = role.permissions
    .map((key, index) => ({ key, label: role.labels[index] ?? key }))
    .filter((entry) => !hasPermission(held, entry.key));

  /* Taking yourself out of the last role you hold that manages access: the API
     only refuses this for the last person in the company, so it is said here. */
  const target = removing.about;
  const endsYourOwn =
    target !== null &&
    you !== undefined &&
    target.userId === you.userId &&
    managingRoleIds.includes(role.id) &&
    !you.roleIds.some((id) => id !== role.id && managingRoleIds.includes(id));

  return (
    <LedgerSection
      title="People"
      action={
        canManage &&
        missing.length === 0 && (
          <Button size="sm" variant="outline" onClick={() => adding.show(true)}>
            <UserPlus aria-hidden="true" className="size-4" />
            Add people
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {missing.length > 0 && canManage && (
          <p className="text-body-sm text-muted">
            You cannot add people to {role.name}, because it can do things you
            cannot: {nameSome(missing.map((entry) => entry.label))}.
          </p>
        )}
        {(role.memberCount > 8 || query !== "") && (
          <FilterBar
            search={query}
            onSearchChange={setQuery}
            searchPlaceholder="Name or email"
            searchLabel={`Search the people in ${role.name}`}
          />
        )}
        <LoadState
          loading={loading}
          error={error}
          subject="the people in this role"
          onRetry={reload}
          hasData={members.length > 0}
          skeleton="list"
        >
          {members.length === 0 ? (
            <p className="border-t border-line pt-3 text-body-sm text-muted">
              {query ? "Nobody matches that." : "Nobody yet."}
            </p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {members.map((member) => (
                <li
                  key={member.userId}
                  className="flex min-h-14 items-center gap-4 py-2 text-body-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ink">
                      {member.name}
                    </p>
                    <p className="truncate text-muted">{member.email}</p>
                  </div>
                  {member.lastSignInAt === null && (
                    <StatusLine tone="waiting" className="max-sm:hidden">
                      Never signed in
                    </StatusLine>
                  )}
                  {canManage && (
                    <RowActions
                      label={`More actions for ${member.name}`}
                      items={[
                        {
                          label: "Take out of this role",
                          icon: <UserMinus aria-hidden="true" />,
                          tone: "danger",
                          onSelect: () => {
                            setRefused(null);
                            removing.show(member);
                          },
                        },
                      ]}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </LoadState>
        {total > members.length && (
          <p className="text-body-sm text-muted">
            Showing {members.length} of {total}. Search to find somebody.
          </p>
        )}
      </div>

      {adding.about && (
        <AddPeopleDialog
          key={adding.key}
          open={adding.open}
          role={role}
          roleIds={roleIds}
          onClose={adding.close}
          onAdd={async (userIds) => {
            await onAddPeople(userIds);
            reload();
            adding.close();
          }}
        />
      )}

      <ConfirmDialog
        open={removing.open}
        onClose={removing.close}
        title={`Take ${target?.name ?? "them"} out of ${role.name}?`}
        confirmLabel="Take out"
        loading={busy}
        notice={refused}
        body={
          endsYourOwn
            ? "You will not be able to manage access any more, and somebody else would have to give it back to you."
            : "They lose what this role lets them do. Any other role they hold stays."
        }
        onConfirm={() => {
          if (!target) return;
          setBusy(true);
          setRefused(null);
          onRemovePerson(target.userId)
            .then(() => {
              reload();
              removing.close();
            })
            .catch((caught: unknown) => setRefused(refusalText(caught)))
            .finally(() => setBusy(false));
        }}
      />
    </LedgerSection>
  );
}
