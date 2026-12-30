import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { PermissionKey } from "@/lib/permission-keys";
import type { ApiAdvance } from "@/lib/api/advances";

/**
 * The pay-early screen, where somebody asks and somebody else approves.
 *
 * The store is replaced with canned answers because this feature has no demo
 * mode and nothing here needs a server: what is tested is what the screen does
 * with the answers. Asking ends in what was sent, and the screen behind is not
 * told until that is closed. Approving is one press, and the one thing it must
 * say is that approved is not paid.
 */

let held = new Set<PermissionKey>();

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: PermissionKey) => held.has(permission),
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ employeeId: "e-reader", isConnected: true }),
  useOrgTimezone: () => "Africa/Lagos",
}));

vi.mock("@/components/portal/shell", () => ({
  PageHeader: () => null,
  LedgerPage: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

const request = vi.fn();
const approve = vi.fn();
const reloadMine = vi.fn();
const reloadWaiting = vi.fn();
const reloadAll = vi.fn();

const read = <T,>(data: T, reload = vi.fn()) => ({
  data,
  loading: false,
  error: null,
  available: true,
  refusal: "",
  reload,
});

const advance = (over: Partial<ApiAdvance> = {}): ApiAdvance => ({
  id: "adv-1",
  employeeId: "e1",
  employeeName: "Chidi Nwosu",
  period: "2026-10-01",
  amountKobo: 2_000_000,
  feeKobo: 0,
  outstandingKobo: 2_000_000,
  earnedAtRequestKobo: 4_700_000,
  capAtRequestKobo: 2_350_000,
  status: "REQUESTED",
  requestedAt: "2026-10-09T09:00:00.000Z",
  decidedAt: null,
  declineReason: null,
  paidAt: null,
  recoveredAt: null,
  recoveredKobo: 0,
  ...over,
});

/* The store hands back the same answer until it asks again, so these do too. */
const mine = read(
  {
    earned: {
      employeeId: "e1",
      period: "2026-10-01",
      asOf: "2026-10-09",
      grossMonthlyKobo: 165_000_000,
      workingDaysInMonth: 21,
      workingDaysElapsed: 6,
      unpaidDaysSoFar: 0,
      daysEarned: 6,
      earnedKobo: 47_142_857,
    },
    eligibility: {
      employeeId: "e1",
      period: "2026-10-01",
      enabled: true,
      earnedKobo: 47_142_857,
      capKobo: 23_571_428,
      outstandingKobo: 0,
      availableKobo: 23_571_428,
      taken: 0,
      maxPerPeriod: 1,
      maxPercentBp: 5000,
      minAmountKobo: 500_000,
      feeKobo: 0,
      refusal: null,
      estimateNotice: "An estimate.",
    },
  },
  reloadMine,
);
const waiting = read([advance()], reloadWaiting);
const all = read([advance()], reloadAll);
const policy = read({
  enabled: true,
  maxPercentBp: 5000,
  minAmountKobo: 500_000,
  maxAmountKobo: null,
  maxPerPeriod: 1,
  feeKobo: 0,
  feeNotice: "A fee is a decision.",
  fundingNotice: "Company wallet.",
});

vi.mock("@/lib/store/advances", () => ({
  useMyAdvance: () => mine,
  useAdvances: (status?: string) => (status === "REQUESTED" ? waiting : all),
  useAdvancePolicy: () => policy,
  useAdvanceMutations: () => ({
    available: true,
    refusal: "",
    request,
    approve,
    decline: vi.fn(),
    cancel: vi.fn(),
    markPaid: vi.fn(),
    setPolicy: vi.fn(),
  }),
}));

const { AdvancesScreen } =
  await import("@/app/(app)/payroll/advances/advances-screen");

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  held = new Set<PermissionKey>();
  request.mockReset();
  approve.mockReset();
  reloadMine.mockReset();
  reloadWaiting.mockReset();
  reloadAll.mockReset();
});

const draw = () => render(<AdvancesScreen />, { wrapper: ToastProvider });

describe("asking to draw pay early", () => {
  function fill(amount: string) {
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Draw pay early" }));
    fireEvent.change(screen.getByLabelText(/^amount/i), {
      target: { value: amount },
    });
  }
  const send = () => screen.getByRole("button", { name: "Send for approval" });

  async function ask() {
    request.mockResolvedValue(
      advance({ amountKobo: 2_000_000, feeKobo: 50_000 }),
    );
    fill("20,000");
    fireEvent.click(send());
    return screen.findByRole("dialog", {
      name: "Your request is sent for approval",
    });
  }

  it("ends in what was asked, with the fee counted", async () => {
    const done = await ask();
    expect(request).toHaveBeenCalledWith(2_000_000);
    expect(done).toHaveTextContent("₦20,000.00");
    expect(done).toHaveTextContent(
      "Once it is paid, ₦20,500.00 comes off your next payslip, with the ₦500.00 fee",
    );
  });

  it("sends the kobo that was typed", async () => {
    request.mockResolvedValue(advance({ amountKobo: 5_000_050 }));
    fill("50,000.50");
    fireEvent.click(send());
    await waitFor(() => expect(request).toHaveBeenCalledWith(5_000_050));
  });

  it("does not send less than the least or more than there is", () => {
    fill("4999.99");
    expect(send()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^amount/i), {
      target: { value: "235714.29" },
    });
    expect(send()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^amount/i), {
      target: { value: "235714.28" },
    });
    expect(send()).toBeEnabled();
  });

  it("does not tell the screen behind until it is closed", async () => {
    await ask();
    expect(reloadMine).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(reloadMine).toHaveBeenCalled());
  });

  it("starts a clean form when it is opened again", async () => {
    await ask();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Draw pay early" }));
    expect(await screen.findByLabelText(/^amount/i)).toHaveValue("");
  });

  it("keeps the form, and says why, when it is refused", async () => {
    request.mockRejectedValue(new Error("nope"));
    fill("20000");
    fireEvent.click(send());
    expect(
      await screen.findByText("Something went wrong. Try again."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^amount/i)).toHaveValue("20000");
  });
});

describe("approving a pay-early request", () => {
  beforeEach(() => {
    held = new Set<PermissionKey>(["APPROVE_LOANS"]);
  });
  const press = () =>
    fireEvent.click(screen.getByRole("button", { name: "Approve request" }));

  it("says the money has not been sent, and asks for the list again", async () => {
    approve.mockResolvedValue(advance({ status: "APPROVED" }));
    draw();
    press();
    expect(
      await screen.findByText(
        "Chidi Nwosu's request is approved, not sent yet",
      ),
    ).toBeInTheDocument();
    expect(approve).toHaveBeenCalledWith("adv-1");
    expect(reloadWaiting).toHaveBeenCalled();
  });

  it("says why under the request when it is refused, and keeps it", async () => {
    approve.mockRejectedValue(
      new ApiError(409, "conflict", "The wallet is short."),
    );
    draw();
    press();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The wallet is short.",
    );
    expect(screen.queryByText(/is approved/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Approve request" }),
    ).toBeEnabled();
  });

  it("is not offered to somebody who may not decide", () => {
    held = new Set<PermissionKey>();
    draw();
    expect(
      screen.queryByRole("button", { name: "Approve request" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  });
});
