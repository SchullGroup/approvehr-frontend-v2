"use client";

import { useState } from "react";
import { Modal } from "@/components/ui";
import type { PermissionSet } from "@/lib/permissions";
import type { RoleView } from "@/lib/store/permissions";
import { DialogActions, refusalText } from "../setting-rows";
import { RoleChoices } from "./send-invite";

/**
 * Which roles one person is in.
 *
 * Saved as the differences, given first and taken second, so somebody moving from
 * one role to another is never left with neither. The API checks every one of
 * them, and refuses to take the last person who can manage access out.
 */
export function PersonRolesDialog({
  name,
  you,
  current,
  roles,
  held,
  open,
  onClose,
  onSave,
}: {
  name: string;
  /** This is the reader's own account. */
  you: boolean;
  current: string[];
  roles: RoleView[];
  held: PermissionSet;
  open: boolean;
  onClose: () => void;
  /** Rejects with the reason, which is said beside Save. */
  onSave: (change: { give: string[]; take: string[] }) => Promise<unknown>;
}) {
  const [chosen, setChosen] = useState(current);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const give = chosen.filter((id) => !current.includes(id));
  const take = current.filter((id) => !chosen.includes(id));
  const manages = (ids: string[]) =>
    roles.some(
      (role) =>
        ids.includes(role.id) && role.permissions.includes("MANAGE_ROLES"),
    );
  const warning =
    you && manages(current) && !manages(chosen)
      ? "You will not be able to manage access any more, and somebody else would have to give it back to you."
      : chosen.length === 0 && current.length > 0
        ? "With no role they can still sign in, but they will not be listed here."
        : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={`Roles for ${name}`}
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          disabled={give.length + take.length === 0}
          onCancel={onClose}
          onSave={() => {
            setBusy(true);
            setRefused(null);
            onSave({ give, take })
              .catch((caught: unknown) => setRefused(refusalText(caught)))
              .finally(() => setBusy(false));
          }}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <RoleChoices
          roles={roles}
          held={held}
          chosen={chosen}
          had={current}
          onChange={setChosen}
        />
        {warning && (
          <p role="status" className="text-body-sm text-ink">
            {warning}
          </p>
        )}
      </div>
    </Modal>
  );
}
