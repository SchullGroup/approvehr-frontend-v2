import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey } from "@/lib/permission-keys";

/**
 * The leave screen in demo mode, where the local store has one approval step.
 *
 * `awaitingHr` never appears there, so what this guards is that widening the
 * rule from `pending` to "open" changed nothing for it: waiting requests still
 * get Approve and Decline in the request, decided ones still get Undo in the
 * row's menu, and approving still says "approved": the store answers `null`,
 * which is a final decision.
 * Rendered with no session, the way `hr-corrects-a-past-day.test.tsx` does.
 */

let held = new Set<PermissionKey>();

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: PermissionKey) => held.has(permission),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/portal/shell", () => ({
  LedgerPage: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  PageHeader: () => null,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

const { LeaveScreen } = await import("@/app/(app)/people/leave/leave-screen");

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  held = new Set<PermissionKey>(["APPROVE_LEAVE_ALL"]);
  window.localStorage?.clear?.();
});

/** Every request with this status, by the button that opens it. */
const openers = (status: string) =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .filter((row) => within(row).queryByText(status))
    .map((row) => within(row).getByRole("button", { name: /^Open / }));

const menuItems = () => {
  const found: string[] = [];
  for (const trigger of screen.queryAllByRole("button", {
    name: /^Actions for /,
  })) {
    fireEvent.click(trigger);
    found.push(
      ...screen
        .queryAllByRole("menuitem")
        .map((item) => item.textContent ?? ""),
    );
    fireEvent.click(trigger);
  }
  return found;
};

describe("the leave screen offline", () => {
  it("offers Approve on a waiting request and Undo on a decided one, and never shows With HR", async () => {
    render(<LeaveScreen />);

    expect(menuItems()).toContain("Undo the decision");
    expect(screen.queryByText("With HR")).toBeNull();

    fireEvent.click(openers("Waiting")[0]!);
    const panel = await screen.findByRole("dialog");
    expect(
      within(panel).getByRole("button", { name: "Approve" }),
    ).toBeVisible();
    expect(
      within(panel).getByRole("button", { name: "Decline" }),
    ).toBeVisible();
  });

  it("says approved when a waiting request is approved", async () => {
    render(<LeaveScreen />);

    fireEvent.click(openers("Waiting")[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    fireEvent.click(
      within(screen.getAllByRole("dialog").at(-1)!).getByRole("button", {
        name: "Approve",
      }),
    );

    expect(
      await screen.findByText(/'s .+ leave is approved$/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/has your approval/)).toBeNull();
  });

  it("offers nothing to somebody who cannot decide", () => {
    held = new Set();
    render(<LeaveScreen />);

    expect(
      screen.queryByRole("button", { name: /^(Approve|Decline|Undo)/ }),
    ).toBeNull();
    expect(menuItems()).not.toContain("Undo the decision");
  });
});
