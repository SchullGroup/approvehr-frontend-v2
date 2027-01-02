import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ExpiredInvites,
  resentWords,
} from "@/app/(app)/settings/roles/expired-invites";
import { ApiError } from "@/lib/api/client";
import type { PendingInvite } from "@/lib/api/invites";

const invite = (userId: string, expired: boolean): PendingInvite => ({
  userId,
  email: `${userId}@example.test`,
  name: userId,
  employeeId: null,
  roles: [],
  invitedAt: "2026-01-01T00:00:00.000Z",
  expiresAt: null,
  expired,
});

describe("sending every expired invitation again", () => {
  it("is not offered when none has expired", () => {
    render(
      <ExpiredInvites
        invites={[invite("a", false)]}
        onResend={vi.fn()}
        onSaid={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("counts the expired ones, sends them, and says how many went", async () => {
    const onResend = vi
      .fn()
      .mockResolvedValue({ sent: 2, notDelivered: 0, left: 0 });
    const onSaid = vi.fn();
    render(
      <ExpiredInvites
        invites={[invite("a", true), invite("b", false), invite("c", true)]}
        onResend={onResend}
        onSaid={onSaid}
      />,
    );
    expect(screen.getByText("2 invitations have expired.")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Send them all again" }),
    );
    expect(onResend).toHaveBeenCalledOnce();
    expect(onSaid).toHaveBeenLastCalledWith("Sent 2 invitations again.");
  });

  it("says why when it is refused", async () => {
    const onSaid = vi.fn();
    render(
      <ExpiredInvites
        invites={[invite("a", true)]}
        onResend={() =>
          Promise.reject(new ApiError(409, "conflict", "Not just now."))
        }
        onSaid={onSaid}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Send it again" }),
    );
    expect(onSaid).toHaveBeenLastCalledWith("Not just now.");
  });

  it("does not call one that never left sent", () => {
    expect(resentWords({ sent: 1, notDelivered: 2, left: 0 })).toBe(
      "Sent 1 invitation again. 2 invitations could not be emailed.",
    );
    expect(resentWords({ sent: 0, notDelivered: 0, left: 0 })).toMatch(
      /^Nobody to send to/,
    );
  });
});
