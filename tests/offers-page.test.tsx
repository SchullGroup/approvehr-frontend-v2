import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiOffer } from "@/lib/api/recruitment";
import type { HiredSettings } from "@/lib/hiring/hired/model";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * Offers: a row each, where it stands, and the one thing to do next.
 *
 * The rules are the API's and this pins that the page keeps them: only somebody who may
 * approve hiring is offered Approve, only somebody who manages it may send or record an
 * answer, an offer is sent only once approved and answered only once sent, and nothing is
 * emailed unless somebody chose it.
 */

let granted = new Set<string>();
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => granted.has(permission),
  usePermissions: () => ({
    can: (p: string) => granted.has(p),
    loading: false,
  }),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, isLoading: false }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/hiring/offers",
  useSearchParams: () => new URLSearchParams(),
}));

const setting = vi.hoisted(() => ({ current: null as HiredSettings | null }));
vi.mock("@/lib/hiring/hired/use-hired", () => ({
  useHiredSettings: () => ({ settings: setting.current, loading: false }),
}));
const mail = vi.hoisted(() => ({ blockedBy: [] as string[] }));
vi.mock("@/lib/hiring/pipeline/use-comms", () => ({
  useEmailReadiness: () => ({
    data: {
      supported: true,
      blockedBy: mail.blockedBy,
      sender: { replyTo: "jobs@example.com" },
    },
    loading: false,
  }),
}));

const api = vi.hoisted(() => ({
  offers: [] as unknown[],
  outcome: "OFFER_MADE",
  submit: vi.fn(),
  approve: vi.fn(),
  send: vi.fn(),
  accept: vi.fn(),
  decline: vi.fn(),
  withdraw: vi.fn(),
}));
vi.mock("@/lib/api/recruitment", async (original) => {
  const real = await original<typeof import("@/lib/api/recruitment")>();
  return {
    ...real,
    recruitmentApi: {
      ...real.recruitmentApi,
      listOffers: async ({ status }: { status: string }) => {
        const data = (api.offers as ApiOffer[]).filter(
          (offer) => offer.status === status,
        );
        return { data, meta: { total: data.length } };
      },
      getApplication: async (id: string) => ({
        requisitionId: "req-1",
        requisitionJobTitle: "Payroll Analyst",
        candidateName: `Chioma ${id}`,
        candidateEmail: "chioma@example.com",
        outcome: api.outcome,
      }),
      submitOffer: api.submit,
      approveOffer: api.approve,
      sendOffer: api.send,
      acceptOffer: api.accept,
      declineOffer: api.decline,
      withdrawOffer: api.withdraw,
    },
  };
});

const { OffersScreen } =
  await import("@/app/(app)/hiring/offers/offers-screen");

const offer = (
  id: string,
  status: ApiOffer["status"],
  over: Partial<ApiOffer> = {},
): ApiOffer =>
  ({
    id: `offer-${id}`,
    applicationId: id,
    grossMonthlyKobo: 50_000_000,
    startDate: "2026-11-02",
    status,
    outsideBand: false,
    approvedById: null,
    approvedAt: null,
    sentAt: null,
    respondedAt: null,
    employeeId: null,
    ...over,
  }) as ApiOffer;

const APPROVED = { approvedAt: "2026-10-10T09:00:00.000Z" };

const row = async (name: string): Promise<HTMLElement> => {
  const link = await screen.findByRole("link", { name });
  return link.closest("tr") as HTMLElement;
};
const press = async (name: string, button: string) => {
  const user = userEvent.setup();
  await user.click(
    within(await row(name)).getByRole("button", { name: `${button}: ${name}` }),
  );
  return { user, dialog: await screen.findByRole("dialog") };
};

beforeEach(() => {
  granted = new Set(["MANAGE_HIRING", "APPROVE_HIRING", "EDIT_RECORDS"]);
  setting.current = {
    onOfferAccepted: "HIRED_LIST_ONLY",
    effective: "HIRED_LIST_ONLY",
    coreHr: true,
    coreHrReason: null,
    canChange: true,
  };
  mail.blockedBy = [];
  api.outcome = "OFFER_MADE";
  api.offers = [
    offer("A", "DRAFT"),
    offer("B", "PENDING_APPROVAL", { outsideBand: true }),
    offer("C", "PENDING_APPROVAL", APPROVED),
    offer("D", "SENT", APPROVED),
  ];
  for (const act of [
    api.submit,
    api.approve,
    api.send,
    api.accept,
    api.decline,
    api.withdraw,
  ]) {
    act.mockReset();
    act.mockResolvedValue({});
  }
});

describe("each offer is a row with one next step", () => {
  it("says who, the job, the pay to the kobo, the day in words and where it stands", async () => {
    renderInToasts(<OffersScreen />);
    const waiting = await row("Chioma B");
    expect(waiting).toHaveTextContent("Payroll Analyst");
    expect(waiting).toHaveTextContent("₦500,000.00");
    expect(waiting).toHaveTextContent("2 Nov 2026");
    expect(waiting).not.toHaveTextContent("2026-11-02");
    expect(waiting).toHaveTextContent("Waiting for approval");
    expect(waiting).toHaveTextContent("Outside the pay band");
  });

  it("puts what needs a decision first, and gives each its own step", async () => {
    renderInToasts(<OffersScreen />);
    await row("Chioma A");
    expect(
      screen
        .getAllByRole("button", { name: /: Chioma/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "Approve: Chioma B",
      "Send: Chioma C",
      "Record answer: Chioma D",
      "Send for approval: Chioma A",
    ]);
  });

  it("offers an approver only Approve, and no way to the people hired", async () => {
    granted = new Set(["APPROVE_HIRING"]);
    renderInToasts(<OffersScreen />);
    await row("Chioma A");
    expect(
      screen
        .getAllByRole("button", { name: /: Chioma/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Approve: Chioma B"]);
    expect(
      screen.queryByRole("link", { name: "Hired" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Chioma D's offer" }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Withdraw the offer" }),
    ).not.toBeInTheDocument();
  });

  it("does not offer Approve to somebody who only manages hiring", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    renderInToasts(<OffersScreen />);
    await row("Chioma B");
    expect(
      screen.queryByRole("button", { name: "Approve: Chioma B" }),
    ).not.toBeInTheDocument();
  });

  it("is closed to anybody else", () => {
    granted = new Set();
    renderInToasts(<OffersScreen />);
    expect(screen.getByText("You cannot see offers")).toBeInTheDocument();
  });

  it("says when the candidate has been turned down since", async () => {
    api.outcome = "REJECTED";
    renderInToasts(<OffersScreen />);
    expect(await row("Chioma D")).toHaveTextContent(
      "Since turned down for this job",
    );
  });
});

describe("the steps", () => {
  it("approves with the figure in front of the person", async () => {
    renderInToasts(<OffersScreen />);
    const { user, dialog } = await press("Chioma B", "Approve");
    expect(dialog).toHaveTextContent("₦500,000.00");
    expect(dialog).toHaveTextContent("outside the pay band");
    await user.click(
      within(dialog).getByRole("button", { name: "Approve offer" }),
    );
    expect(api.approve).toHaveBeenCalledWith("offer-B");
  });

  it("says a refusal beside the button and keeps the question open", async () => {
    api.approve.mockRejectedValue(
      new ApiError(409, "conflict", "This offer has already been approved."),
    );
    renderInToasts(<OffersScreen />);
    const { user, dialog } = await press("Chioma B", "Approve");
    await user.click(
      within(dialog).getByRole("button", { name: "Approve offer" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This offer has already been approved.",
    );
  });

  it("emails nothing unless that was chosen", async () => {
    renderInToasts(<OffersScreen />);
    const { user, dialog } = await press("Chioma C", "Send");
    expect(dialog).toHaveTextContent("ApproveHR does not email it.");
    await user.click(
      within(dialog).getByRole("button", { name: "Mark as sent" }),
    );
    expect(api.send).toHaveBeenCalledWith("offer-C", {});
  });

  it("says why an email cannot leave only once somebody chooses to send one", async () => {
    mail.blockedBy = [
      "Email is not set up on this deployment (RESEND_API_KEY).",
    ];
    renderInToasts(<OffersScreen />);
    const { user, dialog } = await press("Chioma C", "Send");
    expect(dialog).not.toHaveTextContent("not set up");
    await user.click(
      within(dialog).getByRole("switch", { name: /Email Chioma/ }),
    );
    expect(dialog).toHaveTextContent("Email is not set up for ApproveHR yet.");
    expect(dialog).not.toHaveTextContent("RESEND");
    await user.click(
      within(dialog).getByRole("button", { name: "Mark as sent" }),
    );
    expect(api.send).toHaveBeenCalledWith("offer-C", { sendEmail: true });
  });

  it("records a yes, and says what the API says it did", async () => {
    api.accept.mockResolvedValue({
      employeeId: null,
      rejectedOthers: 2,
      requisitionFilled: true,
    });
    renderInToasts(<OffersScreen />);
    const { user, dialog } = await press("Chioma D", "Record answer");
    expect(dialog).toHaveTextContent("No employee record is created yet.");
    expect(dialog).toHaveTextContent("everybody else still being considered");
    await user.click(
      within(dialog).getByRole("button", { name: "They accepted" }),
    );
    expect(api.accept).toHaveBeenCalledWith("offer-D");
    const done = await screen.findByRole("dialog", {
      name: "Chioma D accepted",
    });
    expect(done).toHaveTextContent(
      "2 other candidates for this job were turned down",
    );
    expect(
      within(done).getByRole("link", { name: "See who is hired for this job" }),
    ).toHaveAttribute("href", "/hiring/hired?job=req-1");
  });

  it("records a no", async () => {
    renderInToasts(<OffersScreen />);
    const { user, dialog } = await press("Chioma D", "Record answer");
    await user.click(
      within(dialog).getByRole("button", { name: "They said no" }),
    );
    expect(api.decline).toHaveBeenCalledWith("offer-D", undefined);
    expect(api.accept).not.toHaveBeenCalled();
  });

  it("needs permission to edit people where a yes makes an employee record, or where that is not known", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    setting.current = null;
    renderInToasts(<OffersScreen />);
    const { dialog } = await press("Chioma D", "Record answer");
    expect(
      within(dialog).queryByRole("button", { name: "They accepted" }),
    ).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent("needs permission to edit people");
  });

  it("withdraws from the menu, after asking", async () => {
    const user = userEvent.setup();
    renderInToasts(<OffersScreen />);
    await row("Chioma D");
    await user.click(
      screen.getByRole("button", { name: "More for Chioma D's offer" }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Withdraw the offer" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("They have already been sent it");
    expect(api.withdraw).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Withdraw the offer" }),
    );
    await waitFor(() => expect(api.withdraw).toHaveBeenCalled());
  });
});
