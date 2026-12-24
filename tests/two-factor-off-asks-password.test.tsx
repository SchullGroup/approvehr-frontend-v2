/**
 * Turning two-factor off asks for the password: one press on a computer left
 * unlocked used to be enough. A wrong one is said on the field, and the
 * protection stays on.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api/client";

const disableTwoFactor = vi.fn();
vi.mock("@/lib/api/endpoints", async (original) => ({
  ...(await original<typeof import("@/lib/api/endpoints")>()),
  auth: {
    twoFactorStatus: async () => ({
      enabled: true,
      enabledAt: "2026-12-01T10:00:00Z",
      recoveryCodesLeft: 10,
      emailWorks: true,
    }),
    disableTwoFactor: (...a: unknown[]) => disableTwoFactor(...a),
  },
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: true }),
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => true,
}));
vi.mock("@/lib/store/features", () => ({
  useFeatureSettings: () => ({
    flags: { twoFactor: false },
    loading: false,
    editable: true,
    setFeature: vi.fn(),
    setStepUpActions: vi.fn(),
    stepUpActions: [],
  }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { SecurityScreen } from "@/app/(app)/settings/security/security-screen";

beforeEach(() => {
  disableTwoFactor.mockReset();
});

async function open() {
  render(<SecurityScreen />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Turn off" }),
  );
  return within(await screen.findByRole("dialog"));
}

describe("turning two-factor off", () => {
  it("asks for the password first, and sends nothing without one", async () => {
    const dialog = await open();
    await userEvent.click(dialog.getByRole("button", { name: "Turn it off" }));
    expect(await dialog.findByText("Enter your password.")).toBeInTheDocument();
    expect(disableTwoFactor).not.toHaveBeenCalled();
  });

  it("says a wrong password on the field and keeps the dialog open", async () => {
    disableTwoFactor.mockRejectedValue(
      new ApiError(401, "unauthorized", "Your password is not correct."),
    );
    const dialog = await open();
    await userEvent.type(
      dialog.getByLabelText(/Your password/),
      "wrong{Enter}",
    );
    expect(
      await dialog.findByText("Your password is not correct."),
    ).toBeInTheDocument();
    expect(disableTwoFactor).toHaveBeenCalledWith("wrong");
  });

  it("closes once it is off", async () => {
    disableTwoFactor.mockResolvedValue({ enabled: false });
    const dialog = await open();
    await userEvent.type(
      dialog.getByLabelText(/Your password/),
      "right{Enter}",
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });
});
