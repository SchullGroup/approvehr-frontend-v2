import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiPosting } from "@/lib/api/careers";
import type { ApiRequisitionDetail } from "@/lib/api/recruitment";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * One job, connected: the approved role and its advert on one page.
 *
 * Its one button is whatever the job needs next, and depends on who is looking. What
 * is behind the menu is only what can be done now, cancelling asks first, and a refusal
 * is shown in the API's own words. The open tab is in the address without a history
 * entry, and links written for the old five tabs still land.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/hiring/requisitions/job-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/client", async (original) => {
  const real = await original<typeof import("@/lib/api/client")>();
  return { ...real, tokens: { ...real.tokens, has: () => true } };
});
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: true,
    isLoading: false,
    user: null,
    organization: undefined,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));

let held: string[] = [];
let deciding = false;
vi.mock("@/lib/permissions", () => ({
  useCan: (key: string) => held.includes(key),
  usePermissions: () => ({
    can: (key: string) => held.includes(key),
    loading: deciding,
  }),
}));

const mutations = Object.fromEntries(
  ["update", "submit", "approve", "hold", "reopen", "fill", "cancel"].map(
    (name) => [name, vi.fn()],
  ),
) as Record<string, ReturnType<typeof vi.fn>>;
const stages = {
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  reorder: vi.fn(),
};
const reload = vi.fn();
let detail: {
  requisition: ApiRequisitionDetail | null;
  loading: boolean;
  error: Error | null;
  notFound: boolean;
};
vi.mock("@/lib/store/recruitment", async (original) => ({
  ...(await original<typeof import("@/lib/store/recruitment")>()),
  useRequisitionDetail: () => ({ ...detail, reload }),
  useRequisitionMutations: () => mutations,
  useStageMutations: () => stages,
}));

const api = {
  listPostings: vi.fn(),
  analytics: vi.fn(),
  listApplications: vi.fn(),
  getPosting: vi.fn(),
  getForm: vi.fn(),
  getSettings: vi.fn(),
  shareLinks: vi.fn(),
  publishPosting: vi.fn(),
  closePosting: vi.fn(),
  createPosting: vi.fn(),
  updatePosting: vi.fn(),
};
vi.mock("@/lib/api/careers", async (original) => {
  const real = await original<typeof import("@/lib/api/careers")>();
  return { ...real, careersApi: { ...real.careersApi, ...api } };
});

/* The board, the access list and a stage's emails have tests of their own. */
vi.mock("@/app/(app)/hiring/requisitions/[id]/pipeline-workspace", () => ({
  PipelineWorkspace: () => <p>the board</p>,
}));
vi.mock("@/components/hiring/access/job-access", () => ({
  JobAccessCard: ({ canManage }: { canManage: boolean }) => (
    <p>access, {canManage ? "to change" : "to read"}</p>
  ),
}));
vi.mock("@/lib/hiring/pipeline/use-comms", async (original) => ({
  ...(await original<typeof import("@/lib/hiring/pipeline/use-comms")>()),
  useStageMail: () => ({ stages: null, catalog: null, reload: vi.fn() }),
}));

const { JobScreen } =
  await import("@/app/(app)/hiring/requisitions/[id]/job-screen");

const job = (over: Record<string, unknown> = {}): ApiRequisitionDetail =>
  ({
    id: "job-1",
    jobTitle: "Payroll Analyst",
    status: "OPEN",
    departmentName: "Finance",
    location: "Lagos",
    employmentType: "FULL_TIME",
    bandMinKobo: 40_000_000,
    bandMaxKobo: 60_000_000,
    headcount: 2,
    description: "Run payroll.",
    applications: { hired: 0 },
    stages: [
      ["s1", "Applied", "APPLIED"],
      ["s2", "Phone chat", "SCREENING"],
      ["s3", "Case study", "TEST"],
      ["s4", "Hired", "HIRED"],
    ].map(([id, name, type], order) => ({
      id,
      name,
      type,
      order,
      requiresScorecards: false,
      currentCount: 0,
    })),
    ...over,
  }) as unknown as ApiRequisitionDetail;

const advert = (over: Partial<ApiPosting> = {}): ApiPosting =>
  ({
    id: "post-1",
    slug: "payroll-analyst",
    title: "Payroll Analyst",
    summary: "Run payroll for all of us.",
    description:
      "Run payroll for four hundred people, every month without fail.",
    location: "Lagos",
    employmentType: "FULL_TIME",
    showSalary: false,
    salaryMinKobo: null,
    salaryMaxKobo: null,
    status: "PUBLISHED",
    publishedAt: "2026-10-01T09:00:00.000Z",
    closesOn: "2026-12-31",
    acceptingApplications: true,
    requisitionId: "job-1",
    requisitionReference: null,
    requisitionStatus: null,
    applicationCount: 7,
    publicPath: "/acme/payroll-analyst",
    createdAt: "2026-10-01T09:00:00.000Z",
    ...over,
  }) as unknown as ApiPosting;
const draft = () =>
  advert({
    status: "DRAFT",
    acceptingApplications: false,
    publishedAt: null,
    applicationCount: 0,
  });

const adverts = (...rows: ApiPosting[]) =>
  api.listPostings.mockResolvedValue({
    data: rows,
    meta: { total: rows.length },
  });

const address = (search = "") =>
  window.history.replaceState(null, "", `/hiring/requisitions/job-1${search}`);

beforeEach(() => {
  address();
  held = ["MANAGE_HIRING", "APPROVE_HIRING"];
  deciding = false;
  detail = { requisition: job(), loading: false, error: null, notFound: false };
  reload.mockReset();
  for (const fn of [...Object.values(mutations), ...Object.values(stages)])
    fn.mockReset().mockResolvedValue({});
  for (const fn of Object.values(api)) fn.mockReset();
  adverts(advert());
  api.analytics.mockResolvedValue({
    totals: {
      postings: 1,
      live: 1,
      applications: 0,
      waiting: 0,
      advanced: 0,
      declined: 0,
      withdrawn: 0,
      advanceRate: null,
    },
    perPosting: [],
    perSource: [],
    cvNote: null,
  });
  api.listApplications.mockResolvedValue({
    data: [],
    meta: { total: 0, nextCursor: null },
  });
  api.getPosting.mockImplementation(() => Promise.resolve(advert()));
  api.getForm.mockReturnValue(new Promise(() => {}));
  api.getSettings.mockReturnValue(new Promise(() => {}));
  api.shareLinks.mockResolvedValue({
    postingId: "post-1",
    live: true,
    page: "https://approvehr.io/careers/acme/payroll-analyst",
    links: [
      {
        channel: "linkedin",
        label: "LinkedIn",
        url: "https://approvehr.io/careers/acme/payroll-analyst?src=linkedin",
        shareUrl: null,
      },
    ],
  });
});
afterEach(() => window.history.replaceState(null, "", "/"));

const mount = () => renderInToasts(<JobScreen id="job-1" />);
const button = (name: string) => screen.findByRole("button", { name });
const menu = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await button("More for this job"));
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
};
/** Every button that could be the page's main one. */
const STEPS =
  /^(Approve job|Send for approval|Reopen job|Advertise this job|Publish advert|Share job|Extend the advert|Advertise again)$/;

describe("who may open a job", () => {
  it("tells somebody with neither hiring permission, and asks the API nothing about it", () => {
    held = [];
    mount();
    expect(screen.getByText("You cannot see this job")).toBeInTheDocument();
    expect(screen.queryByText("Payroll Analyst")).not.toBeInTheDocument();
    expect(api.listPostings).not.toHaveBeenCalled();
  });

  it("does not refuse anybody while their permissions are still loading", () => {
    held = [];
    deciding = true;
    mount();
    expect(screen.queryByText("You cannot see this job")).toBeNull();
    expect(screen.getByText("Loading this job")).toBeInTheDocument();
  });

  it("says a job that is not there is not there", () => {
    detail = {
      requisition: null,
      loading: false,
      error: new ApiError(404, "not_found", "No such job."),
      notFound: true,
    };
    mount();
    expect(screen.getByText("That job is not here")).toBeInTheDocument();
  });

  it("says a failure is a failure, in the API's words, with a way to try again", async () => {
    detail = {
      requisition: null,
      loading: false,
      error: new ApiError(500, "internal", "The server is busy."),
      notFound: false,
    };
    const user = userEvent.setup();
    mount();
    expect(screen.getByText("This job did not load")).toBeInTheDocument();
    expect(screen.getByText("The server is busy.")).toBeInTheDocument();
    await user.click(await button("Try again"));
    expect(reload).toHaveBeenCalled();
  });
});

describe("what a job says about itself", () => {
  it("is its title, status, place, pay in naira, and how many are hired of how many wanted", async () => {
    detail.requisition = job({ applications: { hired: 1 } });
    mount();
    expect(
      screen.getByRole("heading", { level: 1, name: "Payroll Analyst" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /^Finance · Lagos · Full time · ₦400,000(\.00)? to ₦600,000(\.00)?$/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("1 of 2 hired")).toBeInTheDocument();
    expect(await screen.findByText("Open")).toBeInTheDocument();
  });

  it("does not call an open job advertised when its advert is past its last day", async () => {
    adverts(advert({ acceptingApplications: false, closesOn: "2026-11-20" }));
    mount();
    expect(await screen.findByText("Open, not advertised")).toBeInTheDocument();
  });
});

describe("the one button", () => {
  const MANAGE = ["MANAGE_HIRING"];
  const APPROVE = ["APPROVE_HIRING"];
  const both = [...MANAGE, ...APPROVE];

  it.each([
    ["DRAFT", both, "Approve job", "approve"],
    ["PENDING_APPROVAL", APPROVE, "Approve job", "approve"],
    ["DRAFT", MANAGE, "Send for approval", "submit"],
    ["ON_HOLD", MANAGE, "Reopen job", "reopen"],
  ])(
    "for a job that is %s, to somebody with %j, is %s",
    async (status, permissions, label, call) => {
      held = permissions;
      detail.requisition = job({ status });
      adverts();
      const user = userEvent.setup();
      mount();
      await user.click(await button(label));
      await waitFor(() =>
        expect(mutations[call]).toHaveBeenCalledWith("job-1"),
      );
      expect(reload).toHaveBeenCalled();
    },
  );

  it.each([
    ["no advert", [], "Advertise this job"],
    ["a draft advert", [draft()], "Publish advert"],
    ["a live advert", [advert()], "Share job"],
    [
      "an advert past its last day",
      [advert({ acceptingApplications: false })],
      "Extend the advert",
    ],
    [
      "an advert that was taken down",
      [advert({ status: "CLOSED", acceptingApplications: false })],
      "Advertise again",
    ],
  ])("for an open job with %s, is %s", async (_state, rows, label) => {
    adverts(...(rows as ApiPosting[]));
    mount();
    expect(await button(label)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: STEPS })).toHaveLength(1);
  });

  it.each([
    ["PENDING_APPROVAL", MANAGE],
    ["ON_HOLD", APPROVE],
    ["OPEN", APPROVE],
    ["FILLED", both],
    ["CANCELLED", both],
  ])(
    "is not there on a job that is %s for somebody with %j",
    async (status, permissions) => {
      held = permissions;
      detail.requisition = job({ status });
      mount();
      await waitFor(() => expect(api.listPostings).toHaveBeenCalled());
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: STEPS })).toBeNull(),
      );
    },
  );

  it("shows why it was refused, in the API's words", async () => {
    detail.requisition = job({ status: "DRAFT" });
    mutations["approve"]!.mockRejectedValue(
      new ApiError(409, "conflict", "Somebody else has to approve this one."),
    );
    const user = userEvent.setup();
    mount();
    await user.click(await button("Approve job"));
    expect(await screen.findByText("Not done")).toBeInTheDocument();
    expect(
      screen.getByText("Somebody else has to approve this one."),
    ).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("publishing from the job", () => {
  it("asks first with what applicants will read, then offers the links to share", async () => {
    adverts(draft());
    api.publishPosting.mockResolvedValue(advert());
    const user = userEvent.setup();
    mount();
    await user.click(await button("Publish advert"));
    const dialog = await screen.findByRole("dialog", {
      name: "Publish Payroll Analyst?",
    });
    expect(dialog).toHaveTextContent(
      "Run payroll for four hundred people, every month without fail.",
    );
    expect(api.publishPosting).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Publish it" }),
    );
    await waitFor(() =>
      expect(api.publishPosting).toHaveBeenCalledWith("post-1"),
    );
    expect(
      await screen.findByRole("dialog", { name: "Share this job" }),
    ).toBeInTheDocument();
  });

  it("stays shut and says why when the API refuses it", async () => {
    adverts(draft());
    api.publishPosting.mockRejectedValue(
      new ApiError(409, "conflict", "The role is not approved yet."),
    );
    const user = userEvent.setup();
    mount();
    await user.click(await button("Publish advert"));
    await user.click(await button("Publish it"));
    expect(await screen.findByText("Not published")).toBeInTheDocument();
    expect(
      screen.getByText("The role is not approved yet."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Share this job" })).toBeNull();
  });
});

describe("the menu", () => {
  it("has what can be done to an open job", async () => {
    const user = userEvent.setup();
    mount();
    await button("Share job");
    expect(await menu(user)).toEqual([
      "See the public page",
      "Edit job",
      "Put on hold",
      "Mark as filled",
      "Cancel job",
    ]);
  });

  it("opens the people hired for this job, once there are any", async () => {
    detail.requisition = job({ applications: { hired: 1 } });
    const user = userEvent.setup();
    mount();
    await button("Share job");
    await menu(user);
    expect(
      screen.getByRole("menuitem", { name: "Who was hired" }),
    ).toHaveAttribute("href", "/hiring/hired?job=job-1");
  });

  it("has no public page to see until the advert is live", async () => {
    adverts(draft());
    const user = userEvent.setup();
    mount();
    await button("Publish advert");
    expect(await menu(user)).not.toContain("See the public page");
  });

  it("offers nothing that changes the job to somebody who only approves", async () => {
    held = ["APPROVE_HIRING"];
    const user = userEvent.setup();
    mount();
    await screen.findByText("Open");
    await waitFor(async () =>
      expect(await button("More for this job")).toBeEnabled(),
    );
    expect(await menu(user)).toEqual(["See the public page"]);
  });

  it("offers nothing that changes a job that is over", async () => {
    detail.requisition = job({ status: "FILLED", applications: { hired: 2 } });
    adverts();
    const user = userEvent.setup();
    mount();
    expect(await menu(user)).toEqual(["Who was hired"]);
  });

  it("cancels only after a yes, and says what that does", async () => {
    const user = userEvent.setup();
    mount();
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: "Cancel job" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Cancel Payroll Analyst?",
    });
    expect(dialog).toHaveTextContent("Everyone who applied stays on record.");
    expect(mutations["cancel"]).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mutations["cancel"]).not.toHaveBeenCalled();

    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: "Cancel job" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Cancel job",
      }),
    );
    await waitFor(() =>
      expect(mutations["cancel"]).toHaveBeenCalledWith("job-1"),
    );
  });
});

describe("marking it filled", () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>) => {
    mount();
    await button("Share job");
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: "Mark as filled" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Mark Payroll Analyst as filled?",
    });
    expect(dialog).toHaveTextContent("any open offers are withdrawn");
    expect(mutations["fill"]).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Mark as filled" }),
    );
    await waitFor(() =>
      expect(mutations["fill"]).toHaveBeenCalledWith("job-1"),
    );
  };

  it("asks first, then keeps on screen who had already been sent an offer", async () => {
    mutations["fill"]!.mockResolvedValueOnce({
      withdrawnOffers: [
        { id: "o-1", candidateName: "Zainab Bello", wasSent: true },
      ],
    });
    const user = userEvent.setup();
    await fill(user);
    const told = await screen.findByRole("dialog", {
      name: "Payroll Analyst is filled",
    });
    expect(told).toHaveTextContent(
      "Let Zainab Bello know: their offer had been sent.",
    );
    await user.click(within(told).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says nothing more when no offer was open", async () => {
    mutations["fill"]!.mockResolvedValueOnce({ withdrawnOffers: [] });
    await fill(userEvent.setup());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("the tabs", () => {
  const selected = () =>
    screen.getByRole("tab", { selected: true }).textContent;

  it("open on the people going for it", () => {
    mount();
    expect(selected()).toBe("Candidates");
    expect(screen.getByText("the board")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it.each([
    ["advert", "Advert"],
    ["settings", "Settings"],
    /* As they were called before the job and its advert were one page. */
    ["pipeline", "Candidates"],
    ["applicants", "Candidates"],
    ["stages", "Settings"],
    ["access", "Settings"],
    ["role", "Advert"],
    ["nonsense", "Candidates"],
  ])("open where ?tab=%s asks", (asked, opened) => {
    address(`?tab=${asked}`);
    mount();
    expect(selected()).toBe(opened);
  });

  it("put the open one in the address without a step back, and keep the rest of it", async () => {
    address("?from=jobs");
    const user = userEvent.setup();
    const before = window.history.length;
    mount();
    await user.click(screen.getByRole("tab", { name: "Settings" }));
    expect(window.location.search).toBe("?from=jobs&tab=settings");
    await user.click(screen.getByRole("tab", { name: "Candidates" }));
    /* The first tab is what the bare address means. */
    expect(window.location.search).toBe("?from=jobs");
    expect(window.history.length).toBe(before);
  });
});

describe("the Advert tab", () => {
  it("has the advert, the form and the screening rules, and says how long it is live", async () => {
    address("?tab=advert");
    mount();
    expect(
      await screen.findByText("Live until 31 Dec 2026"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Run payroll for four hundred people, every month without fail.",
      ),
    ).toBeInTheDocument();
    for (const name of [
      "What applicants read",
      "Application form",
      "Screening",
    ])
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
  });

  it("shows an edit as soon as it is saved: this is what applicants read", async () => {
    address("?tab=advert");
    const user = userEvent.setup();
    mount();
    const words = (
      await screen.findByRole("heading", { name: "What applicants read" })
    ).closest("section") as HTMLElement;
    await within(words).findByText(/four hundred people/);
    await user.click(within(words).getByRole("button", { name: "Edit" }));
    const after = advert({
      summary: "Run two payrolls, monthly.",
      description:
        "Run payroll for six hundred people, every month without fail.",
    });
    api.updatePosting.mockResolvedValue(after);
    api.getPosting.mockResolvedValue(after);
    adverts(after);
    const summary = within(
      await screen.findByRole("dialog", { name: "Edit advert" }),
    ).getByDisplayValue("Run payroll for all of us.");
    await user.clear(summary);
    await user.type(summary, "Run two payrolls, monthly.");
    await user.click(screen.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(api.updatePosting).toHaveBeenCalled());
    expect(
      await within(words).findByText(
        "Run payroll for six hundred people, every month without fail.",
      ),
    ).toBeInTheDocument();
    expect(
      within(words).getByText("Run two payrolls, monthly."),
    ).toBeInTheDocument();
  });

  it("opens the part a link asks for", async () => {
    address("?tab=advert&part=form");
    mount();
    const back = await screen.findByRole("button", { name: "Advert" });
    const user = userEvent.setup();
    await user.click(back);
    expect(
      await screen.findByRole("heading", { name: "What applicants read" }),
    ).toBeInTheDocument();
    expect(window.location.search).toBe("?tab=advert");
  });

  it("takes an advert down only after a yes, and says who stays", async () => {
    address("?tab=advert");
    api.closePosting.mockResolvedValue({ waiting: 3 });
    const user = userEvent.setup();
    mount();
    await user.click(await button("More for this advert"));
    await user.click(screen.getByRole("menuitem", { name: "Take it down" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Take this advert down?",
    });
    expect(dialog).toHaveTextContent("Everyone who already did stays here.");
    expect(api.closePosting).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Take it down" }),
    );
    await waitFor(() =>
      expect(api.closePosting).toHaveBeenCalledWith("post-1"),
    );
  });

  it("is to read for somebody who only approves", async () => {
    held = ["APPROVE_HIRING"];
    address("?tab=advert");
    mount();
    const words = (
      await screen.findByRole("heading", { name: "What applicants read" })
    ).closest("section") as HTMLElement;
    expect(within(words).queryByRole("button", { name: "Edit" })).toBeNull();
    /* The API keeps the form and the screening rules to whoever runs hiring. */
    expect(
      screen.queryByRole("button", { name: /^(Edit|Set up)$/ }),
    ).toBeNull();
    /* The preview, the spreadsheet and taking it down are theirs too, which is
       the whole menu. */
    expect(
      screen.queryByRole("button", { name: "More for this advert" }),
    ).toBeNull();
  });

  it("does not open the form editor for them from a link either", async () => {
    held = ["APPROVE_HIRING"];
    address("?tab=advert&part=form");
    mount();
    expect(
      await screen.findByRole("heading", { name: "What applicants read" }),
    ).toBeInTheDocument();
  });

  it("starts the first advert from the job, and only once the job is approved", async () => {
    address("?tab=advert");
    adverts();
    detail.requisition = job({ status: "PENDING_APPROVAL" });
    const first = mount();
    expect(await screen.findByText("No advert yet")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Write the advert" }),
    ).toBeNull();
    first.unmount();

    detail.requisition = job();
    const user = userEvent.setup();
    mount();
    await user.click(await button("Write the advert"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByDisplayValue("Payroll Analyst")).toBeVisible();
    expect(within(dialog).getByDisplayValue("Lagos")).toBeVisible();
  });

  it("asks which, when a job has more than one, and starts on the live one", async () => {
    address("?tab=advert");
    adverts(
      advert({
        id: "post-2",
        location: "Abuja",
        status: "DRAFT",
        acceptingApplications: false,
      }),
      advert(),
    );
    const user = userEvent.setup();
    mount();
    expect(
      await screen.findByRole("radio", { name: "Payroll Analyst, Lagos" }),
    ).toBeChecked();
    await user.click(
      screen.getByRole("radio", { name: "Payroll Analyst, Abuja" }),
    );
    expect(await button("Publish advert")).toBeInTheDocument();
  });
});

describe("the Settings tab", () => {
  const act = async (
    user: ReturnType<typeof userEvent.setup>,
    stage: string,
    item: string,
  ) => {
    await user.click(await button(`Actions for ${stage}`));
    await user.click(screen.getByRole("menuitem", { name: item }));
  };

  it("has the stages and who can see the job", () => {
    address("?tab=settings");
    mount();
    expect(screen.getByText("Phone chat")).toBeInTheDocument();
    expect(screen.getByText("access, to change")).toBeInTheDocument();
  });

  it("sends the whole new order when a stage is moved by one", async () => {
    address("?tab=settings");
    const user = userEvent.setup();
    mount();
    await act(user, "Phone chat", "Move down");
    await waitFor(() =>
      expect(stages.reorder).toHaveBeenCalledWith("job-1", [
        "s1",
        "s3",
        "s2",
        "s4",
      ]),
    );
  });

  const add = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await button("Add stage"));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Reference check");
    await user.click(within(dialog).getByRole("button", { name: "Add stage" }));
    await waitFor(() => expect(stages.create).toHaveBeenCalled());
    return stages.create.mock.calls[0];
  };

  it("adds a stage with its type", async () => {
    address("?tab=settings");
    mount();
    expect(await add(userEvent.setup())).toEqual([
      "job-1",
      {
        name: "Reference check",
        type: "SCREENING",
        requiresScorecards: false,
        order: 4,
      },
    ]);
  });

  it("sends no type to an API that predates stage types: it refuses the field", async () => {
    detail.requisition = job({
      stages: job().stages.map((stage) => ({ ...stage, type: undefined })),
    });
    address("?tab=settings");
    mount();
    const [, body] = await add(userEvent.setup());
    expect(body).not.toHaveProperty("type");
  });

  it("says why a stage could not go", async () => {
    stages.remove.mockRejectedValue(
      new ApiError(409, "conflict", "Four people are in this stage."),
    );
    address("?tab=settings");
    const user = userEvent.setup();
    mount();
    await act(user, "Phone chat", "Remove stage");
    expect(
      await screen.findByText("Four people are in this stage."),
    ).toBeInTheDocument();
  });
});
