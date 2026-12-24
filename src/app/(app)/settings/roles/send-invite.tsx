"use client";

import { useState } from "react";
import { Checkbox, Field, FieldSet, Modal, Picker } from "@/components/ui";
import type { PendingInvite } from "@/lib/api/invites";
import { hasPermission, type PermissionSet } from "@/lib/permissions";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import type { RoleView } from "@/lib/store/permissions";
import { fullName } from "@/lib/types";
import { DialogActions, refusalText } from "../setting-rows";

/**
 * Invite somebody to sign in.
 *
 * The picker's candidates are `canLogin !== false` employees with a work email and
 * no account, who are not already in the pending list — a courtesy filter, not the real guard. The
 * real one is the API's: somebody who already holds an account, or is
 * recorded as not needing one, is refused there with a specific reason, and
 * that refusal is what surfaces if this filter ever falls out of date with
 * the backend rather than a second copy of the rule living here.
 */
export function SendInviteDialog({
  roles,
  held,
  pending,
  open,
  onClose,
  onSend,
}: {
  roles: RoleView[];
  /** What the person inviting holds: nobody may invite into a role beyond it. */
  held: PermissionSet;
  pending: PendingInvite[];
  open: boolean;
  onClose: () => void;
  /** Rejects with the reason, which is said beside the button. */
  onSend: (employeeId: string, roleIds: string[]) => Promise<unknown>;
}) {
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const [employeeId, setEmployeeId] = useState("");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const pendingIds = new Set(pending.map((p) => p.employeeId));
  const candidates = directory.employees.filter(
    (e) =>
      e.canLogin !== false &&
      (e.access === undefined || e.access.state === "NONE") &&
      Boolean(e.email?.trim()) &&
      !pendingIds.has(e.id),
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Invite somebody to sign in"
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          disabled={!employeeId || roleIds.length === 0}
          label="Send invitation"
          onCancel={onClose}
          onSave={() => {
            setBusy(true);
            setRefused(null);
            onSend(employeeId, roleIds)
              .catch((caught: unknown) => setRefused(refusalText(caught)))
              .finally(() => setBusy(false));
          }}
        />
      }
    >
      <div className="flex flex-col gap-5">
        <Field
          label="Who"
          required
          help="Somebody missing? Their record needs a work email, and Login access switched on."
        >
          <Picker
            value={employeeId}
            onChange={setEmployeeId}
            placeholder={directory.loading ? "Loading…" : "Choose somebody"}
            loading={directory.loading}
            options={candidates.map((e) => ({
              value: e.id,
              label: fullName(e),
              hint: e.jobTitle,
            }))}
          />
        </Field>
        <FieldSet legend="Roles">
          <RoleChoices
            roles={roles}
            held={held}
            chosen={roleIds}
            onChange={setRoleIds}
          />
        </FieldSet>
      </div>
    </Modal>
  );
}

/**
 * Which roles somebody is in. A role that can do more than the reader can is
 * shown and cannot be given; one somebody already holds can always be taken away.
 */
export function RoleChoices({
  roles,
  held,
  chosen,
  had = [],
  onChange,
}: {
  roles: RoleView[];
  held: PermissionSet;
  chosen: string[];
  had?: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      {roles.map((role) => {
        const on = chosen.includes(role.id);
        const beyondYou =
          !on &&
          !had.includes(role.id) &&
          !role.permissions.every((key) => hasPermission(held, key));
        return (
          <Checkbox
            key={role.id}
            checked={on}
            disabled={beyondYou}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...chosen, role.id]
                  : chosen.filter((id) => id !== role.id),
              )
            }
            label={role.name}
            {...(beyondYou
              ? { description: "It can do things you cannot." }
              : {})}
          />
        );
      })}
    </div>
  );
}
