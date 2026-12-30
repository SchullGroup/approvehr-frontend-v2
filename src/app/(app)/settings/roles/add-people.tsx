"use client";

import { useMemo, useState } from "react";
import { Checkbox, FilterBar, LoadState, Modal } from "@/components/ui";
import {
  useAssignableAccounts,
  useRoleMembers,
  type RoleView,
} from "@/lib/store/permissions";
import { DialogActions, refusalText } from "../setting-rows";
import { nameSome } from "./role-editor";

/**
 * Put people into a role.
 *
 * ## The list is the accounts the API will name, and it says so
 *
 * There is no `GET /users` on the backend, and adding somebody to a role needs a
 * *user* id — which `/employees` does not carry. So the candidates come from the
 * membership of every existing role, which is genuinely everything the API will
 * disclose today. Somebody holding no role at all cannot appear, and the line
 * under the list says that plainly rather than implying the list is the company.
 *
 * The fix is one endpoint on the backend. Until it lands, an honest list beats a
 * complete-looking one.
 *
 * ## Why there is no free-text id field
 *
 * The obvious workaround is a box to paste a user id into. That would work, and
 * it would also be the only place in this product where the interface asks a
 * business owner for a UUID. A picker that is missing somebody is a gap; a UUID
 * field is a different product.
 *
 * ## Granting `MANAGE_ROLES` to somebody with no personnel record
 *
 * A real, reported case: an owner's own sign-in had no `Employee` behind it,
 * and every action that reads "who is this" through that link — replying to a
 * help desk ticket among them — refused with a sentence about a staff record
 * nobody had thought to create. Loosening those checks was considered and
 * rejected: `employeeId` is how the product knows whose leave, whose payslip
 * and whose reply something is, and an owner is exactly the account most
 * likely to need that trail later, not less.
 *
 * So the fix is discoverability, not a weaker guard, and this is where it has
 * to live: this dialog already knows which candidates carry `employeeId:
 * null` — that is on every `RoleMember` — and it already knows whether the
 * role grants `MANAGE_ROLES`. Nothing here is blocked; `Owner` and any role
 * like it work perfectly well with no linked record. The line below just says
 * so, and says where to fix it if the person actually is staff: their row on
 * People, whose menu links or creates the record.
 */
export function AddPeopleDialog({
  role,
  roleIds,
  open,
  onClose,
  onAdd,
}: {
  role: RoleView;
  /** Every role's id. The union of their members is the account list. */
  roleIds: string[];
  open: boolean;
  onClose: () => void;
  /** Rejects with the reason, which is said beside Add. */
  onAdd: (userIds: string[]) => Promise<unknown>;
}) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* Every role's membership, unioned. In demo mode this is the seeded directory
     and the argument is ignored. */
  const { accounts, loading, note } = useAssignableAccounts(roleIds);

  /* Who is in it already, so they are not offered twice. This reads the first
     page only, so a role with more than 25 people can still show somebody who
     is already in — which is exactly why the API answers `added` and
     `alreadyIn` separately and re-adding is a no-op rather than an error. */
  const existing = useRoleMembers(role.id);

  const alreadyIn = useMemo(
    () => new Set(existing.members.map((member) => member.userId)),
    [existing.members],
  );

  const candidates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return accounts
      .filter((account) => !alreadyIn.has(account.userId))
      .filter(
        (account) =>
          !needle ||
          account.name.toLowerCase().includes(needle) ||
          account.email.toLowerCase().includes(needle),
      );
  }, [accounts, alreadyIn, query]);

  /* See the header: who is about to be granted access to manage roles while
     having nobody to attribute their own actions to. Recomputed as `chosen`
     changes, so ticking or unticking a name updates the callout live. */
  const managesRoles = role.permissions.includes("MANAGE_ROLES");
  const chosenUnlinked = useMemo(
    () =>
      managesRoles
        ? accounts.filter(
            (account) =>
              chosen.includes(account.userId) && account.employeeId === null,
          )
        : [],
    [accounts, chosen, managesRoles],
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Add people to ${role.name}`}
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          disabled={chosen.length === 0}
          label={chosen.length > 0 ? `Add ${chosen.length}` : "Add"}
          onCancel={onClose}
          onSave={() => {
            setBusy(true);
            setRefused(null);
            onAdd(chosen)
              .catch((caught: unknown) => setRefused(refusalText(caught)))
              .finally(() => setBusy(false));
          }}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <FilterBar
          search={query}
          onSearchChange={setQuery}
          searchPlaceholder="Name or email"
          searchLabel="Search people"
        />
        <LoadState
          loading={loading}
          error={null}
          subject="people"
          hasData={accounts.length > 0}
          skeleton="list"
        >
          {candidates.length === 0 ? (
            <p className="text-body-sm text-muted">
              {query
                ? "Nobody matches that."
                : "Everybody who can sign in is already in this role."}
            </p>
          ) : (
            <ul className="flex max-h-80 flex-col divide-y divide-line overflow-y-auto border-y border-line">
              {candidates.map((account) => (
                <li key={account.userId} className="py-2.5">
                  <Checkbox
                    checked={chosen.includes(account.userId)}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setChosen((current) =>
                        on
                          ? [...current, account.userId]
                          : current.filter((id) => id !== account.userId),
                      );
                    }}
                    label={account.name}
                    description={account.email}
                  />
                </li>
              ))}
            </ul>
          )}
        </LoadState>

        {chosenUnlinked.length > 0 && (
          <p role="status" className="text-body-sm text-muted">
            {nameSome(chosenUnlinked.map((account) => account.name))}{" "}
            {chosenUnlinked.length === 1 ? "has" : "have"} no staff record. That
            is fine here. If they are staff, link one from their row on People.
          </p>
        )}
        {note && (
          <p className="text-body-sm text-muted">
            Somebody missing? Only people who already have a sign-in are listed.
          </p>
        )}
      </div>
    </Modal>
  );
}
