import {
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { NO_NOTICE_RULE } from "@/lib/api/offboarding";

/**
 * Reading the notice rule must never get in the way.
 *
 * An API that has not been deployed with the route answers 404, a flaky network
 * rejects, and either way the resignation form is the same form it was before
 * the rule existed: no line, no error, and a request that still goes in.
 */

const request = vi.fn();
const start = vi.fn();

vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  request: (...args: unknown[]) => request(...args),
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    isConnected: true,
    isLoading: false,
    employeeId: "e1",
    actingId: "e1",
  }),
}));
vi.mock("@/lib/store/offboarding", async (original) => ({
  ...(await original<typeof import("@/lib/store/offboarding")>()),
  useMyExit: () => ({ available: true, exit: null, start, reload: vi.fn() }),
}));

const { useExitPolicy } = await import("@/lib/store/offboarding");
const { Resign } = await import("@/app/(app)/people/offboarding/resign");

const notFound = () =>
  new ApiError(404, "not_found", "That route does not exist.");

beforeEach(() => {
  request.mockReset();
  start.mockReset();
});

describe("useExitPolicy", () => {
  it("answers with the policy the server gave", async () => {
    request.mockResolvedValue({
      resignationNoticeDays: 30,
      earliestLastDay: "2027-01-15",
    });
    const { result } = renderHook(() => useExitPolicy());
    await waitFor(() =>
      expect(result.current.policy.resignationNoticeDays).toBe(30),
    );
    expect(result.current.policy.earliestLastDay).toBe("2027-01-15");
    expect(request.mock.calls[0]?.[0]).toBe("/offboarding/policy");
  });

  it("reads a 404 as no rule, and does not throw", async () => {
    request.mockRejectedValue(notFound());
    const { result } = renderHook(() => useExitPolicy());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.policy).toEqual(NO_NOTICE_RULE);
    expect(result.current.error?.status).toBe(404);
  });

  it("reads a network failure as no rule too", async () => {
    request.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useExitPolicy());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.policy).toEqual(NO_NOTICE_RULE);
  });

  it("asks nothing while it is not wanted", () => {
    const { result } = renderHook(() => useExitPolicy(false));
    expect(request).not.toHaveBeenCalled();
    expect(result.current.policy).toEqual(NO_NOTICE_RULE);
    expect(result.current.loading).toBe(false);
  });
});

describe("the resignation form when the policy cannot be read", () => {
  it("shows nothing about notice and still sends the request", async () => {
    request.mockRejectedValue(notFound());
    start.mockResolvedValue({
      id: "x1",
      status: "AWAITING_HR",
      lastWorkingDay: "2026-12-01",
      manager: null,
      progress: { done: 0, total: 0, percent: 0 },
    });
    const user = userEvent.setup();
    render(<Resign defaultOpen />);
    await user.click(
      screen.getByRole("button", { name: "Resignation request" }),
    );
    await screen.findByRole("dialog");
    await waitFor(() => expect(request).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText(/My last day/), {
      target: { value: "2026-12-01" },
    });
    await user.type(screen.getByLabelText(/Why I am leaving/), "New role");

    expect(screen.queryByText(/notice is asked for/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Shorter than/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    const send = screen.getByRole("button", {
      name: "Send resignation request",
    });
    expect(send).toBeEnabled();
    await user.click(send);
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  });
});
