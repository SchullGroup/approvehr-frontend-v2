import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";

/**
 * A notice about bank details or a filing deadline is a control: with it off, an
 * account can be changed before a payday and nobody is told. Switching it off is
 * the company's decision, so it is allowed, and the row says what it means for as
 * long as it stays off. A switch whose save was refused goes back to what is
 * really set.
 */

const api = vi.hoisted(() => ({
  notifications: vi.fn(),
  updateNotification: vi.fn(),
}));
vi.mock("@/lib/api/endpoints", async (actual) => ({
  ...(await actual<typeof import("@/lib/api/endpoints")>()),
  company: api,
}));
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => true, loading: false }),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true }),
}));
vi.mock("@/lib/store/company", () => ({
  useCompanySettings: () => ({
    settings: { notifications: [] },
    setNotification: () => {},
  }),
}));
vi.mock("@/components/portal/require-permission", () => ({
  NoAccess: () => null,
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/app/(app)/settings/notifications/push-panel", () => ({
  PushPanel: () => null,
}));

const { NotificationSettings } =
  await import("@/app/(app)/settings/notifications/settings");

const rule = (event: string, on: boolean) => ({
  id: event,
  event,
  email: on,
  inApp: on,
  recipients: null,
});

beforeEach(() => {
  api.notifications.mockResolvedValue([
    rule("employee.bank_changed", false),
    rule("leave.requested", false),
  ]);
  api.updateNotification.mockReset();
});

describe("a notice that is a control", () => {
  it("says so while nobody is told, and an ordinary one does not", async () => {
    render(<NotificationSettings />);
    const bank = await screen.findByRole("row", { name: /bank changed/i });
    expect(within(bank).getByText(/Nobody is told about this/)).toBeVisible();
    const leave = screen.getByRole("row", { name: /Leave requested/ });
    expect(within(leave).queryByText(/Nobody is told/)).toBeNull();
  });

  it("shows the server's own warning as it came", async () => {
    api.notifications.mockResolvedValue([rule("employee.bank_changed", true)]);
    api.updateNotification.mockResolvedValue({
      email: false,
      inApp: true,
      warning: "This is a fraud control.",
    });
    render(<NotificationSettings />);
    await userEvent.click(
      await screen.findByRole("switch", { name: /^Email for/ }),
    );
    expect(await screen.findByText("This is a fraud control.")).toBeVisible();
  });
});

describe("a save that was refused", () => {
  it("puts the switch back and says why on that row", async () => {
    api.updateNotification.mockRejectedValue(
      new ApiError(500, "internal", "That did not save."),
    );
    render(<NotificationSettings />);
    const toggle = await screen.findByRole("switch", {
      name: "Email for Leave requested",
    });
    await userEvent.click(toggle);
    expect(await screen.findByText("That did not save.")).toBeVisible();
    expect(toggle).not.toBeChecked();
  });
});
