/**
 * L5 (PAY-30): the payroll analyst, who holds View salaries but neither Set up
 * pay nor Edit people, was shown the Benefits tab only to be told in red that
 * she could not see it, with two 403s behind it. The API reads plans for those
 * two permissions alone, so Benefits is offered only to somebody holding one.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { PermissionKey } from "@/lib/permission-keys";

let held = new Set<PermissionKey>();
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: PermissionKey) => held.has(permission),
}));
vi.mock("@/app/(app)/payroll/pay-setup/components-panel", () => ({
  ComponentsPanel: ({ lead }: { lead?: React.ReactNode }) => (
    <table>
      <tbody>{lead}</tbody>
    </table>
  ),
  keepUnit: (text: string) => text,
}));
vi.mock("@/app/(app)/payroll/pay-setup/grades-panel", () => ({
  GradesPanel: () => <p>grades</p>,
}));
vi.mock("@/app/(app)/payroll/pay-setup/benefits-panel", () => ({
  BenefitsPanel: ({ back }: { back?: unknown }) => (
    <p>benefits{back ? " with a way back" : ""}</p>
  ),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  LedgerPage: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { ToastProvider } from "@/components/ui";
import { PaySetupScreen } from "@/app/(app)/payroll/pay-setup/pay-setup-screen";
import type { PaySetupTab } from "@/app/(app)/payroll/pay-setup/tabs";

const page = (tab: PaySetupTab) =>
  render(
    <ToastProvider>
      <PaySetupScreen initialTab={tab} />
    </ToastProvider>,
  );
const wayIn = () => screen.queryByRole("tab", { name: "Benefits" });

describe("Benefits", () => {
  it("is not offered to somebody who can see salaries but not read plans", () => {
    held = new Set<PermissionKey>(["VIEW_SALARIES"]);
    page("allowances");
    expect(screen.getByRole("heading", { name: "Pay setup" })).toBeVisible();
    expect(wayIn()).toBeNull();
  });

  it("does not open for them from a link either", () => {
    held = new Set<PermissionKey>(["VIEW_SALARIES"]);
    page("benefits");
    expect(screen.queryByText(/^benefits/)).toBeNull();
    expect(screen.getByRole("heading", { name: "Pay setup" })).toBeVisible();
  });

  it("is offered to somebody who sets up pay", () => {
    held = new Set<PermissionKey>(["VIEW_SALARIES", "MANAGE_PAY_STRUCTURE"]);
    page("allowances");
    expect(wayIn()).toBeVisible();
  });

  it("is all that somebody who only edits people is given, with no way to the rest", () => {
    held = new Set<PermissionKey>(["EDIT_RECORDS"]);
    page("allowances");
    expect(screen.getByText("benefits")).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });
});

describe("somebody who may see salaries and not change them", () => {
  it("reads every rule and is offered no way to change one", () => {
    held = new Set<PermissionKey>(["VIEW_SALARIES"]);
    page("settings");
    for (const rule of [
      "Salary structure",
      "PAYE",
      "Pension",
      "National Housing Fund",
    ]) {
      expect(screen.getByText(rule)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: new RegExp(`^${rule}`) }),
      ).toBeNull();
    }
    expect(
      screen.queryByRole("button", { name: /Working month|Checks before/ }),
    ).toBeNull();
    expect(
      screen.getByRole("switch", { name: "Pay payroll from the wallet" }),
    ).toBeDisabled();
  });

  it("is told so in one line when they may not see salaries either", () => {
    held = new Set<PermissionKey>();
    page("allowances");
    expect(
      screen.getByText("Pay setup is not part of your access"),
    ).toBeInTheDocument();
  });
});
