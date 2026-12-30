import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Catalogue } from "@/lib/api/permissions";
import type { PermissionKey } from "@/lib/permissions";
import type { RoleView } from "@/lib/store/permissions";
import { grantedWords } from "@/app/(app)/settings/roles/granted";
import { PermissionMatrix } from "@/app/(app)/settings/roles/permission-matrix";
import { PersonRolesDialog } from "@/app/(app)/settings/roles/person-roles";

/**
 * What a role can do is read in words, changed in one list, and given to a person
 * in one step. What must hold: a role that stores several tiers reads as the widest
 * it really has, nobody can give out what they do not hold, taking away is never
 * blocked, and giving up your own access is said before it happens.
 */

const scope = (
  key: string,
  title: string,
  permission: PermissionKey,
  label: string,
) => ({
  scope: key,
  title,
  permission,
  label,
  description: "",
  sensitive: false,
});
/* The API has a branch tier the web's own list of keys does not name yet. */
const BRANCH = "VIEW_EQUIPMENT_BRANCH" as PermissionKey;
const view = [
  scope("own", "Their own", "VIEW_EQUIPMENT_OWN", "See their own equipment"),
  scope(
    "department",
    "Their department",
    "VIEW_EQUIPMENT_DEPARTMENT",
    "See their department's equipment",
  ),
  scope("branch", "Their branch", BRANCH, "See their branch's equipment"),
  scope("all", "Everyone", "VIEW_EQUIPMENT_ALL", "See all equipment"),
];
const one = (permission: PermissionKey, label: string) => ({
  kind: "one" as const,
  permission,
  label,
  description: `About ${label}`,
  sensitive: false,
});
const entries = [
  ...view.map((tier) => ({ key: tier.permission, label: tier.label })),
  { key: "APPROVE_PAYROLL" as const, label: "Approve payroll" },
];
const catalogue = {
  matrix: {
    columns: [
      { key: "view", title: "View" },
      { key: "approve", title: "Approve" },
    ],
    rows: [
      {
        key: "equipment",
        title: "Equipment",
        section: "people",
        cells: { view: { kind: "scoped", scopes: view } },
      },
      {
        key: "payroll",
        title: "Payroll",
        section: "people",
        cells: { approve: one("APPROVE_PAYROLL", "Approve payroll") },
      },
    ],
  },
  sections: [{ key: "people", title: "People", permissions: entries }],
  permissions: entries,
  separationOfDuties: [],
} as unknown as Catalogue;

const says = (held: PermissionKey[]) =>
  grantedWords(catalogue, held).flatMap((section) => section.does);

describe("what a role can do, in words", () => {
  it("says the widest tier once, not every tier under it", () => {
    expect(says(view.map((tier) => tier.permission))).toEqual([
      "See all equipment",
    ]);
    expect(says(["VIEW_EQUIPMENT_OWN", "VIEW_EQUIPMENT_DEPARTMENT"])).toEqual([
      "See their department's equipment",
    ]);
  });

  it("keeps department and branch apart, because neither contains the other", () => {
    expect(says(["VIEW_EQUIPMENT_DEPARTMENT", BRANCH])).toEqual([
      "See their department's equipment",
      "See their branch's equipment",
    ]);
  });
});

const matrix = (
  draft: PermissionKey[],
  held: PermissionKey[],
  setDraft = vi.fn(),
) => {
  render(
    <PermissionMatrix
      catalogue={catalogue}
      draft={draft}
      setDraft={setDraft}
      held={new Set(held)}
      readOnly={false}
    />,
  );
  return setDraft;
};

describe("changing what a role can do", () => {
  it("shows a role that stores every tier as the widest", () => {
    const all = view.map((tier) => tier.permission);
    matrix(all, all);
    expect(screen.getByLabelText<HTMLSelectElement>("View").value).toBe(
      "VIEW_EQUIPMENT_ALL",
    );
  });

  it("will not give out what the reader does not hold", async () => {
    const setDraft = matrix([], ["VIEW_EQUIPMENT_OWN"]);
    expect(
      screen.getByRole("checkbox", { name: "Approve payroll" }),
    ).toBeDisabled();
    expect(screen.getByRole("option", { name: "Everyone" })).toBeDisabled();
    expect(screen.getByRole("option", { name: "Their own" })).toBeEnabled();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Approve payroll" }),
    );
    expect(setDraft).not.toHaveBeenCalled();
  });

  it("always lets something be taken away, held or not", async () => {
    const setDraft = matrix(["APPROVE_PAYROLL"], []);
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Approve payroll" }),
    );
    expect(setDraft).toHaveBeenCalledWith([]);
  });
});

const role = (
  id: string,
  name: string,
  permissions: PermissionKey[],
): RoleView => ({
  id,
  name,
  description: null,
  permissions,
  labels: [],
  isSystem: false,
  memberCount: 1,
  warnings: [],
  createdAt: "2026-01-01T00:00:00Z",
});
const ROLES = [
  role("r-admin", "Administrator", ["MANAGE_ROLES", "APPROVE_PAYROLL"]),
  role("r-staff", "Employee", []),
  role("r-pay", "Payroll officer", ["APPROVE_PAYROLL"]),
];
const dialog = (over: {
  you?: boolean;
  current: string[];
  held: PermissionKey[];
}) => {
  const onSave = vi.fn(() => Promise.resolve());
  render(
    <PersonRolesDialog
      open
      name="Ngozi Eze"
      you={over.you ?? false}
      current={over.current}
      roles={ROLES}
      held={new Set(over.held)}
      onClose={() => {}}
      onSave={onSave}
    />,
  );
  return onSave;
};
const box = (name: string) => screen.getByRole("checkbox", { name });

describe("one person's roles", () => {
  it("saves only what changed, given and taken", async () => {
    const onSave = dialog({
      current: ["r-staff"],
      held: ["MANAGE_ROLES", "APPROVE_PAYROLL"],
    });
    await userEvent.click(box("Payroll officer"));
    await userEvent.click(box("Employee"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ give: ["r-pay"], take: ["r-staff"] });
  });

  it("cannot give a role that does more than the reader can, and can take it", async () => {
    dialog({ current: ["r-pay"], held: ["MANAGE_ROLES"] });
    expect(box("Administrator")).toBeDisabled();
    expect(box("Payroll officer")).toBeEnabled();
    await userEvent.click(box("Payroll officer"));
    /* Put back before saving: they already had it, so nothing is given out. */
    expect(box("Payroll officer")).toBeEnabled();
  });

  it("says so before you give up managing access yourself", async () => {
    dialog({
      you: true,
      current: ["r-admin", "r-staff"],
      held: ["MANAGE_ROLES", "APPROVE_PAYROLL"],
    });
    expect(screen.queryByText(/not be able to manage access/)).toBeNull();
    await userEvent.click(box("Administrator"));
    expect(
      screen.getByText(/not be able to manage access any more/),
    ).toBeInTheDocument();
  });

  it("does not say it about somebody else", async () => {
    dialog({
      current: ["r-admin", "r-staff"],
      held: ["MANAGE_ROLES", "APPROVE_PAYROLL"],
    });
    await userEvent.click(box("Administrator"));
    expect(screen.queryByText(/not be able to manage access/)).toBeNull();
  });
});
