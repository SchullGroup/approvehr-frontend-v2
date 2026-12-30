import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiApplication } from "@/lib/api/careers";

/**
 * Everybody who has applied, for finding one person or doing many at once.
 *
 * It used to load the newest hundred and filter, search and count them in the
 * browser, so the hundred-and-first applicant did not exist as far as the screen
 * was concerned. These tests stand in for the API — a list of 120 applicants
 * served fifty at a time behind a cursor — and read what the screen asks for and
 * what it shows: the server's count, "Load more", every filter sent as a question
 * rather than applied to what it had, and a search that waits for the typing to pause.
 * And what can be done to somebody: only to people nobody has decided about, never
 * without a reason, and never to a number that was not the one confirmed.
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/hiring/candidates",
}));

/* jsdom's storage is not usable under this runner, so "signed in" is stated
   rather than stored. */
vi.mock("@/lib/api/client", async (original) => {
  const real = await original<typeof import("@/lib/api/client")>();
  return { ...real, tokens: { ...real.tokens, has: () => true } };
});

let canManage = true;
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => canManage, loading: false }),
  useCan: () => canManage,
}));

vi.mock("@/lib/store/recruitment", () => ({
  useRequisitions: () => ({
    requisitions: [
      { id: "req-1", jobTitle: "Payroll Analyst", status: "OPEN" },
      { id: "req-9", jobTitle: "Old job", status: "FILLED" },
    ],
    total: 2,
    loading: false,
    error: null,
    connected: true,
    reload: () => {},
  }),
}));

vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({ isConnected: true, isLoading: false }),
}));

const listApplications = vi.fn();
const listPostings = vi.fn();
const analytics = vi.fn();
const getApplication = vi.fn();
const advance = vi.fn();
const decline = vi.fn();

vi.mock("@/lib/api/careers", async (original) => {
  const real = await original<typeof import("@/lib/api/careers")>();
  return {
    ...real,
    careersApi: {
      ...real.careersApi,
      listApplications: (...args: unknown[]) => listApplications(...args),
      listPostings: (...args: unknown[]) => listPostings(...args),
      analytics: (...args: unknown[]) => analytics(...args),
      getApplication: (...args: unknown[]) => getApplication(...args),
      advance: (...args: unknown[]) => advance(...args),
      decline: (...args: unknown[]) => decline(...args),
    },
  };
});

vi.mock("@/lib/hiring/pipeline/use-pipeline", async (original) => ({
  ...(await original<typeof import("@/lib/hiring/pipeline/use-pipeline")>()),
  useRejectionReasons: () => ({
    items: [{ id: "late", label: "Cannot start in time", active: true }],
    loading: false,
    error: null,
  }),
}));

const { CandidatesScreen } =
  await import("@/app/(app)/hiring/candidates/candidates-screen");

const application = (n: number, over: Partial<ApiApplication> = {}) =>
  ({
    id: `app-${String(n).padStart(3, "0")}`,
    postingId: "post-1",
    postingTitle: "Payroll Analyst",
    firstName: "Applicant",
    lastName: String(n),
    name: `Applicant ${String(n)}`,
    email: `applicant${String(n)}@example.com`,
    phone: null,
    coverNote: null,
    source: null,
    status: "RECEIVED",
    screenedAt: null,
    declineReason: null,
    candidateId: null,
    cv: { key: `k/${String(n)}`, url: null, expiresAt: null, note: null },
    appliedAt: "2026-10-01T09:00:00.000Z",
    ...over,
  }) as ApiApplication;

/** A fake API holding `count` applicants, newest first, `size` to a page. */
function serve(count: number, size = 50) {
  const all = Array.from({ length: count }, (_, i) => application(count - i));
  listApplications.mockImplementation(
    async (params: { cursor?: string; pageSize?: number }) => {
      const start = params.cursor ? Number.parseInt(params.cursor, 10) : 0;
      const end = start + (params.pageSize ?? size);
      return {
        data: all.slice(start, end),
        meta: {
          total: count,
          nextCursor: end < count ? String(end) : null,
          page: 1,
          pageSize: size,
          totalPages: 1,
          hasMore: end < count,
        },
      };
    },
  );
  return all;
}

const sentParams = (call = -1): Record<string, unknown> =>
  (listApplications.mock.calls.at(call)?.[0] ?? {}) as Record<string, unknown>;

const open = (status = "ALL", posting = "") =>
  render(
    <ToastProvider>
      <CandidatesScreen posting={posting} status={status} />
    </ToastProvider>,
  );

const table = () => screen.getByRole("table", { name: "Candidates" });
/** Who is on screen: the table and the phone's list hold the same people. */
const people = () =>
  within(table())
    .queryAllByRole("link", { name: /^Applicant \d+$/ })
    .map((link) => link.textContent);
/** Waits until this person is on screen. */
const found = (name: string) => waitFor(() => expect(people()).toContain(name));

beforeEach(() => {
  push.mockReset();
  listApplications.mockReset();
  listPostings.mockReset();
  analytics.mockReset();
  canManage = true;
  getApplication.mockReset().mockReturnValue(new Promise(() => {}));
  advance.mockReset();
  decline.mockReset().mockResolvedValue({});
  listPostings.mockResolvedValue({
    data: [
      {
        id: "post-1",
        title: "Payroll Analyst",
        requisitionId: "req-1",
        requisitionReference: "REQ-1",
        requisitionStatus: "OPEN",
      },
      {
        id: "post-2",
        title: "HR Officer",
        requisitionId: null,
        requisitionReference: null,
        requisitionStatus: null,
      },
    ],
    meta: { total: 2 },
  });
  analytics.mockResolvedValue({
    totals: {},
    perPosting: [],
    perSource: [
      { source: "LinkedIn", applications: 5, share: 50 },
      { source: "Not given", applications: 5, share: 50 },
    ],
    cvNote: null,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a long queue", () => {
  it("shows the first fifty of the server's count, not the count of what it holds", async () => {
    serve(120);
    open();

    await found("Applicant 120");
    expect(people()).toHaveLength(50);
    expect(screen.getByText("Showing 50 of 120 people")).toBeInTheDocument();
    expect(sentParams()).toMatchObject({ pageSize: 50 });
  });

  it("loads the next fifty on request, behind the cursor the API gave, until it runs out", async () => {
    serve(120);
    const user = userEvent.setup();
    open();
    await found("Applicant 120");

    await user.click(screen.getByRole("button", { name: "Load more" }));
    await found("Applicant 70");
    expect(people()).toHaveLength(100);
    expect(sentParams()).toMatchObject({ cursor: "50" });

    await user.click(screen.getByRole("button", { name: "Load more" }));
    await found("Applicant 1");
    expect(people()).toHaveLength(120);
    expect(sentParams()).toMatchObject({ cursor: "100" });

    expect(screen.getByText("All 120 people shown")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
  });

  it("shows no footer at all for a list that is plainly all there", async () => {
    serve(1);
    open();
    await found("Applicant 1");
    expect(screen.queryByText(/shown$/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
  });

  it("keeps what is on screen, says why, and offers to try again when a page fails", async () => {
    serve(120);
    const user = userEvent.setup();
    open();
    await found("Applicant 120");

    const normal = listApplications.getMockImplementation()!;
    listApplications.mockImplementation(async (params: { cursor?: string }) => {
      if (params.cursor) throw new ApiError(500, "internal", "Boom.");
      return normal(params);
    });
    await user.click(screen.getByRole("button", { name: "Load more" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong on our side",
    );
    expect(people()).toHaveLength(50);

    listApplications.mockImplementation(normal);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await found("Applicant 70");
    expect(people()).toHaveLength(100);
  });
});

describe("filters are questions to the server", () => {
  it("starts on the status a link names, and starts a new list when it changes", async () => {
    serve(120);
    const user = userEvent.setup();
    open("DECLINED");
    await found("Applicant 120");
    expect(sentParams()).toMatchObject({ status: "DECLINED" });

    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Status" }),
      "Moved forward",
    );
    await waitFor(() =>
      expect(sentParams()).toMatchObject({ status: "ADVANCED" }),
    );
    expect(sentParams()).not.toHaveProperty("cursor");
  });

  it("sends the job, the source and the dates, and shows each as a chip that can be removed", async () => {
    serve(120);
    const user = userEvent.setup();
    open();
    await found("Applicant 120");

    await user.click(screen.getByRole("button", { name: /Filters/ }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Job" }),
      "post-2",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Came from" }),
      "LinkedIn",
    );
    await user.type(screen.getByLabelText(/Applied from/), "2026-09-01");
    await user.type(screen.getByLabelText(/Applied to/), "2026-09-30");

    await waitFor(() =>
      expect(sentParams()).toMatchObject({
        postingId: "post-2",
        source: "LinkedIn",
        from: "2026-09-01",
        to: "2026-09-30",
      }),
    );
    /* "Not given" is a bucket the tally invents; it is not a source the API can
       filter on, so it is not offered. */
    expect(
      within(screen.getByRole("combobox", { name: "Came from" })).queryByRole(
        "option",
        {
          name: "Not given",
        },
      ),
    ).not.toBeInTheDocument();

    const chip = screen.getByRole("button", { name: /Job:.*HR Officer/ });
    await user.click(chip);
    await waitFor(() => expect(sentParams()).not.toHaveProperty("postingId"));
  });

  it("does not send a date range that runs backwards, and says so", async () => {
    serve(10);
    const user = userEvent.setup();
    open();
    await found("Applicant 10");

    await user.click(screen.getByRole("button", { name: /Filters/ }));
    await user.type(screen.getByLabelText(/Applied from/), "2026-09-30");
    await user.type(screen.getByLabelText(/Applied to/), "2026-09-01");

    expect(
      await screen.findByText(/That is before the first date/),
    ).toBeInTheDocument();
    expect(sentParams()).not.toHaveProperty("from");
    expect(sentParams()).not.toHaveProperty("to");
  });

  it("says nobody matches, and clears everything in one press", async () => {
    serve(10);
    const user = userEvent.setup();
    open();
    await found("Applicant 10");

    listApplications.mockResolvedValueOnce({
      data: [],
      meta: {
        total: 0,
        nextCursor: null,
        page: 1,
        pageSize: 50,
        totalPages: 0,
        hasMore: false,
      },
    });
    await user.type(
      screen.getByRole("textbox", { name: /Find somebody by name or email/ }),
      "zzz",
    );

    expect(await screen.findByText("Nobody matches")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await found("Applicant 10");
    expect(sentParams()).not.toHaveProperty("q");
  });
});

describe("the search", () => {
  it("waits for the typing to pause, then asks the server, and does not filter what it already had", async () => {
    serve(120);
    const user = userEvent.setup();
    open();
    await found("Applicant 120");
    const before = listApplications.mock.calls.length;

    await user.type(
      screen.getByRole("textbox", { name: /Find somebody by name or email/ }),
      "ada",
    );

    /* Typed, not yet sent: the rows on screen answer the old question, and the
       screen says so rather than dressing them up as the answer. */
    expect(table().closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");

    await waitFor(() => expect(sentParams()).toMatchObject({ q: "ada" }));
    /* One request for the whole word, not one per letter. */
    const asked = listApplications.mock.calls
      .slice(before)
      .map((call) => (call[0] as { q?: string }).q);
    expect(asked).toEqual(["ada"]);
  });
});

describe("who may see it", () => {
  it("is whoever runs hiring, and nothing is asked of the API for anybody else", () => {
    canManage = false;
    open();
    expect(screen.getByText("You cannot see candidates")).toBeInTheDocument();
    expect(listApplications).not.toHaveBeenCalled();
  });
});

describe("one person", () => {
  /** Three people: one new, one moved forward, one turned down. */
  const mixed = (over: Partial<ApiApplication> = {}) =>
    listApplications.mockResolvedValue({
      data: [
        application(3, over),
        application(2, { status: "ADVANCED", candidateId: "cand-2" }),
        application(1, { status: "DECLINED" }),
      ],
      meta: { total: 3, nextCursor: null, hasMore: false },
    });
  const act = async (
    user: ReturnType<typeof userEvent.setup>,
    name: string,
    item: string,
  ) => {
    await user.click(
      screen.getByRole("button", { name: `Actions for ${name}` }),
    );
    await user.click(screen.getByRole("menuitem", { name: item }));
  };

  it("is opened by the record they are known by", async () => {
    mixed();
    open();
    await found("Applicant 3");
    const href = (name: string) =>
      within(table()).getByRole("link", { name }).getAttribute("href");
    expect(href("Applicant 3")).toBe(
      "/hiring/candidates/app-003?kind=applicant",
    );
    expect(href("Applicant 2")).toBe(
      "/hiring/candidates/cand-2?kind=candidate",
    );
  });

  it("can be ticked, and acted on, only while nobody has decided about them", async () => {
    mixed();
    open();
    await found("Applicant 3");
    expect(
      screen
        .getAllByRole("checkbox", { name: /^Select Applicant/ })
        .map(
          (box) =>
            box.getAttribute("aria-label") ?? box.closest("label")?.textContent,
        ),
    ).toHaveLength(1);
    expect(
      screen.getByRole("checkbox", { name: "Select Applicant 3" }),
    ).toBeEnabled();
    expect(
      screen.getAllByRole("button", { name: /^Actions for / }),
    ).toHaveLength(1);
  });

  it("goes to their own page once moved forward", async () => {
    mixed();
    advance.mockResolvedValue({ candidateId: "cand-3" });
    const user = userEvent.setup();
    open();
    await found("Applicant 3");
    await act(user, "Applicant 3", "Move forward");
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        "/hiring/candidates/cand-3?kind=candidate",
      ),
    );
    expect(advance.mock.calls[0]?.[0]).toBe("app-003");
  });

  it("is asked which job, when their advert was never tied to one, and only open ones are offered", async () => {
    mixed({ postingId: "post-2" });
    advance.mockResolvedValue({ candidateId: "cand-3" });
    const user = userEvent.setup();
    open();
    await found("Applicant 3");
    await act(user, "Applicant 3", "Move forward");
    const dialog = await screen.findByRole("dialog", {
      name: "Which job is Applicant 3 for?",
    });
    expect(advance).not.toHaveBeenCalled();
    const go = within(dialog).getByRole("button", { name: "Move forward" });
    expect(go).toBeDisabled();
    await user.click(within(dialog).getByRole("combobox"));
    expect(screen.queryByRole("option", { name: /Old job/ })).toBeNull();
    await user.click(screen.getByRole("option", { name: /Payroll Analyst/ }));
    await user.click(go);
    await waitFor(() =>
      expect(advance).toHaveBeenCalledWith("app-003", {
        requisitionId: "req-1",
      }),
    );
  });

  it("is turned down only with a reason, and a refusal is shown in the box that asked", async () => {
    mixed();
    decline.mockRejectedValueOnce(
      new ApiError(409, "conflict", "Somebody has already moved them on."),
    );
    const user = userEvent.setup();
    open();
    await found("Applicant 3");
    await act(user, "Applicant 3", "Turn down");
    const dialog = await screen.findByRole("dialog", {
      name: "Turn Applicant 3 down?",
    });
    const go = within(dialog).getByRole("button", { name: "Turn down" });
    expect(go).toBeDisabled();
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: /Reason/ }),
      "Cannot start in time",
    );
    await user.type(
      within(dialog).getByRole("textbox", { name: /Note/ }),
      "Three months' notice",
    );
    await user.click(go);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Somebody has already moved them on.",
    );
    await user.click(go);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    /* The reason they picked and what they added, as the one line the API keeps. */
    expect(decline).toHaveBeenLastCalledWith(
      "app-003",
      "Cannot start in time: Three months' notice",
    );
  });
});

describe("everybody at once", () => {
  const all = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(
      screen.getByRole("checkbox", {
        name: "Select everybody new on this page",
      }),
    );

  it("is offered only where the count is of new people and nobody else", async () => {
    serve(80);
    const user = userEvent.setup();
    open();
    await found("Applicant 80");
    await all(user);
    /* Eighty is everybody who ever applied. Some of them have been decided about, so
       it is not how many would be turned down. */
    expect(
      screen.queryByRole("button", { name: /^Select all/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "To choose everybody new, filter the list to New first.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Status" }),
      "New",
    );
    await waitFor(() =>
      expect(sentParams()).toMatchObject({ status: "RECEIVED" }),
    );
    await waitFor(() =>
      expect(table().closest("[aria-busy]")).toHaveAttribute(
        "aria-busy",
        "false",
      ),
    );
    await all(user);
    expect(
      screen.getByRole("button", {
        name: "Select all 80 matching these filters",
      }),
    ).toBeInTheDocument();
  });

  it("stops at a hundred, and says to narrow the list", async () => {
    serve(120);
    const user = userEvent.setup();
    open();
    await found("Applicant 120");
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Status" }),
      "New",
    );
    await waitFor(() =>
      expect(table().closest("[aria-busy]")).toHaveAttribute(
        "aria-busy",
        "false",
      ),
    );
    await all(user);
    expect(
      screen.getByText(
        "You can do 100 people at a time. Filter the list first.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Select all/ }),
    ).not.toBeInTheDocument();
  });
});

describe("a refresh while somebody is reading", () => {
  it("does not blank or collapse the list", async () => {
    serve(120);
    const user = userEvent.setup();
    open();
    await found("Applicant 120");
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await found("Applicant 70");

    await act(async () => {
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("focus"));
    });
    /* Whatever the window-focus signal does, the hundred rows stay put. */
    expect(people()).toHaveLength(100);
  });
});
