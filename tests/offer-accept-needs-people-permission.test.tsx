import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HiredSettings } from "@/lib/hiring/hired/model";
import { onAJob } from "./candidate-record-helpers";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * Recording that a candidate accepted.
 *
 * It used to create their employee record in the same breath, and the API asked for
 * permission to edit people as well as to manage hiring because of it. It now puts
 * them on the Hired list and creates an employee only where the company's setting says
 * so and it has Core HR. So: the button asks first and says what will happen, in a
 * sentence driven by that setting; the permission it needs follows what it does; and
 * what is said afterwards comes from the API's answer, never from the setting.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/hiring/candidates/pa-1",
}));

let granted = new Set<string>();
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => granted.has(permission),
  usePermissions: () => ({
    can: (p: string) => granted.has(p),
    loading: false,
  }),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, isLoading: false, employeeId: null }),
  useOrgTimezone: () => "Africa/Lagos",
}));

const setting = vi.hoisted(() => ({ current: null as HiredSettings | null }));
vi.mock("@/lib/hiring/hired/use-hired", () => ({
  useHiredSettings: () => ({
    settings: setting.current,
    loading: false,
    error: null,
    reload: () => undefined,
    save: async () => {
      throw new Error("not used");
    },
  }),
}));

const accept = vi.fn();
vi.mock("@/lib/api/recruitment", async (original) => {
  const real = await original<typeof import("@/lib/api/recruitment")>();
  return {
    ...real,
    recruitmentApi: {
      ...real.recruitmentApi,
      listStages: async () => [],
      acceptOffer: (...args: unknown[]) => accept(...args),
    },
  };
});

const { InPipeline } =
  await import("@/app/(app)/hiring/candidates/[id]/in-pipeline");

const settings = (over: Partial<HiredSettings> = {}): HiredSettings => ({
  onOfferAccepted: "HIRED_LIST_ONLY",
  effective: "HIRED_LIST_ONLY",
  coreHr: true,
  coreHrReason: null,
  canChange: true,
  ...over,
});

const open = (offer: Record<string, unknown> = {}, onChanged = () => {}) =>
  renderInToasts(
    <InPipeline
      application={onAJob({
        stageName: "Offer",
        outcome: "OFFER_MADE",
        offer: {
          id: "offer-1",
          applicationId: "pa-1",
          grossMonthlyKobo: 50_000_000,
          startDate: "2026-11-01",
          status: "SENT",
          outsideBand: false,
          approvedById: "u1",
          approvedAt: "2026-10-10T09:00:00.000Z",
          sentAt: "2026-10-11T09:00:00.000Z",
          respondedAt: null,
          employeeId: null,
          ...offer,
        },
      })}
      record={null}
      onChanged={onChanged}
    />,
  );

type User = ReturnType<typeof userEvent.setup>;

const YES = { name: "They said yes" };

const press = async (user: User) => {
  await user.click(await screen.findByRole("button", YES));
  return screen.findByRole("dialog", {
    name: "Record that Chioma Aduba accepted?",
  });
};

/** What is behind "…", by name. */
const menuItems = async (user: User) => {
  await user.click(
    await screen.findByRole("button", {
      name: "More actions for Chioma Aduba",
    }),
  );
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
};

/** The page has settled: the offer is on it, whatever may be done about it. */
const settled = () => screen.findByRole("heading", { name: "Offer" });

beforeEach(() => {
  accept.mockReset();
  granted = new Set();
  setting.current = settings();
});

describe("recording that an offer was accepted", () => {
  it("asks first, and says what happens: on the Hired list, no employee record yet", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    const user = userEvent.setup();
    open();
    const dialog = await press(user);
    expect(dialog).toHaveTextContent(
      "They are added to the Hired list. No employee record is created yet.",
    );
    expect(dialog).toHaveTextContent(
      "Create it from the Hired list when you are ready",
    );
    expect(dialog).toHaveTextContent("If this takes the last place on the job");
    /* Nothing has been sent to the API by pressing the button. */
    expect(accept).not.toHaveBeenCalled();
  });

  it("is done by the confirm, with the offer's id, and names where the person is now", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    accept.mockResolvedValue({
      employeeId: null,
      rejectedOthers: 0,
      requisitionFilled: false,
      hiresSoFar: 1,
      headcount: 3,
    });
    const onChanged = vi.fn();
    const user = userEvent.setup();
    open({}, onChanged);
    const dialog = await press(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Record accepted" }),
    );
    await waitFor(() => expect(accept).toHaveBeenCalledWith("offer-1"));
    expect(
      await screen.findByText(
        /Chioma Aduba is on the Hired list\. No employee record was created\./,
      ),
    ).toBeInTheDocument();
    /* A job with room for more is not filled by the first, and the line says
       which hire this was instead of leaving "accepted" to read as "done". */
    expect(
      screen.getByText(
        /That is hire 1 of 3 for this role, so it is still open/,
      ),
    ).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();
  });

  it("says the role is filled, and who was rejected, when the last hire closes it", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    accept.mockResolvedValue({
      employeeId: null,
      rejectedOthers: 4,
      requisitionFilled: true,
      hiresSoFar: 3,
      headcount: 3,
    });
    const user = userEvent.setup();
    open();
    const dialog = await press(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Record accepted" }),
    );
    expect(
      await screen.findByText(
        /4 other candidates still in this pipeline were automatically rejected/,
      ),
    ).toBeInTheDocument();
  });

  it("claims an employee record only when the API's answer carries one", async () => {
    granted = new Set(["MANAGE_HIRING", "EDIT_RECORDS"]);
    setting.current = settings({
      onOfferAccepted: "CREATE_EMPLOYEE",
      effective: "CREATE_EMPLOYEE",
    });
    accept.mockResolvedValue({
      employeeId: "emp-9",
      rejectedOthers: 0,
      requisitionFilled: true,
      hiresSoFar: 1,
      headcount: 1,
    });
    const user = userEvent.setup();
    open();
    const dialog = await press(user);
    expect(dialog).toHaveTextContent(
      "They are added to the Hired list and their employee record is created now.",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Record accepted" }),
    );
    expect(
      await screen.findByText(
        /Chioma Aduba is on the Hired list and their employee record was created\./,
      ),
    ).toBeInTheDocument();
  });

  it("shows the API's refusal by the offer and says nothing was created", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    const { ApiError } = await import("@/lib/api/client");
    accept.mockRejectedValue(
      new ApiError(409, "conflict", "FIN-032 already has all 1 of its people."),
    );
    const user = userEvent.setup();
    open();
    const dialog = await press(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Record accepted" }),
    );
    expect(
      (
        await screen.findByText("FIN-032 already has all 1 of its people.")
      ).closest('[role="alert"]'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/is on the Hired list/)).not.toBeInTheDocument();
  });
});

describe("the sentence, by the company's setting and Core HR", () => {
  const cases: {
    name: string;
    setting: HiredSettings | null;
    says: RegExp;
    saysNot?: RegExp;
  }[] = [
    {
      name: "default, with Core HR",
      setting: settings(),
      says: /No employee record is created yet\./,
      saysNot: /created now/,
    },
    {
      name: "default, without Core HR",
      setting: settings({ coreHr: false, coreHrReason: "No Core HR." }),
      says: /does not use Core HR[\s\S]*Hired list is where they stay/,
    },
    {
      name: "old behaviour, with Core HR",
      setting: settings({
        onOfferAccepted: "CREATE_EMPLOYEE",
        effective: "CREATE_EMPLOYEE",
      }),
      says: /their employee record is created now/,
    },
    {
      name: "old behaviour chosen, Core HR since lost",
      setting: settings({
        onOfferAccepted: "CREATE_EMPLOYEE",
        effective: "HIRED_LIST_ONLY",
        coreHr: false,
      }),
      says: /No employee record is created, because your company does not use Core HR/,
      saysNot: /created now/,
    },
    {
      name: "not read yet",
      setting: null,
      says: /Whether an employee record is made as well depends on Hiring settings/,
      saysNot: /created now|No employee record is created yet/,
    },
  ];

  for (const entry of cases) {
    it(`says it truthfully: ${entry.name}`, async () => {
      granted = new Set(["MANAGE_HIRING", "EDIT_RECORDS"]);
      setting.current = entry.setting;
      const user = userEvent.setup();
      open();
      const dialog = await press(user);
      expect(dialog).toHaveTextContent(entry.says);
      if (entry.saysNot) expect(dialog).not.toHaveTextContent(entry.saysNot);
      expect(dialog.textContent).not.toMatch(/!/);
    });
  }

  it("sends a person to Hiring settings when the setting could not be read", async () => {
    granted = new Set(["MANAGE_HIRING", "EDIT_RECORDS"]);
    setting.current = null;
    const user = userEvent.setup();
    open();
    const dialog = await press(user);
    expect(
      within(dialog).getByRole("link", {
        name: "Check Accepted offers in Hiring settings",
      }),
    ).toHaveAttribute("href", "/hiring/settings/accepted-offers");
  });
});

describe("who is offered the button", () => {
  it("is anybody who may manage hiring when it only adds to the Hired list", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    open();
    expect(await screen.findByRole("button", YES)).toBeInTheDocument();
  });

  it("needs permission to edit people as well where it makes the employee record, and says why", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    setting.current = settings({
      onOfferAccepted: "CREATE_EMPLOYEE",
      effective: "CREATE_EMPLOYEE",
    });
    const user = userEvent.setup();
    open();
    await settled();
    expect(screen.queryByRole("button", YES)).not.toBeInTheDocument();
    expect(
      screen.getByText(/it needs somebody who can edit people/),
    ).toBeInTheDocument();
    /* A no creates nobody, so it is still theirs to record. */
    const items = await menuItems(user);
    expect(items).toContain("They said no");
    expect(items).not.toContain("They said yes");
  });

  it("keeps the stricter rule while the setting is not known", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    setting.current = null;
    open();
    await settled();
    expect(screen.queryByRole("button", YES)).not.toBeInTheDocument();
  });

  it("is not offered to an approver who cannot manage hiring, and neither is any other act", async () => {
    granted = new Set(["APPROVE_HIRING", "EDIT_RECORDS"]);
    const user = userEvent.setup();
    open();
    await settled();
    expect(screen.queryByRole("button", YES)).not.toBeInTheDocument();
    /* They may still have the letter they approved. */
    expect(await menuItems(user)).toEqual(["Download offer letter"]);
  });
});

describe("an accepted offer", () => {
  it("links to the staff record when there is one, and to the Hired list when there is not", async () => {
    granted = new Set(["MANAGE_HIRING"]);
    const { unmount } = open({ status: "ACCEPTED", employeeId: "emp-9" });
    expect(
      await screen.findByRole("link", { name: "Open their staff record" }),
    ).toHaveAttribute("href", "/people/emp-9");
    unmount();

    open({ status: "ACCEPTED", employeeId: null });
    expect(
      await screen.findByRole("link", { name: "Add them to your staff" }),
    ).toHaveAttribute("href", "/hiring/hired?job=req-1");
    expect(
      screen.queryByRole("link", { name: "Open their staff record" }),
    ).not.toBeInTheDocument();
  });
});
