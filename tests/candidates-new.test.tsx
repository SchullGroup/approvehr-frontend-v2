import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiApplication } from "@/lib/api/careers";

/**
 * The people nobody has looked at, one at a time.
 *
 * Once somebody is decided about, the next person opens by themselves and the keyboard
 * is on their name. Nobody is turned down without a reason, nobody is moved to a job
 * nobody chose, and what they sent is shown as they sent it: a flag is a prompt to look,
 * a possible duplicate is said and never merged, and a CV is opened through the API, on
 * the press, with no link to it in the page.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/hiring/candidates",
}));
vi.mock("@/lib/api/client", async (original) => {
  const real = await original<typeof import("@/lib/api/client")>();
  return { ...real, tokens: { ...real.tokens, has: () => true } };
});
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => true, loading: false }),
  useCan: () => true,
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({ isConnected: true, isLoading: false }),
}));
vi.mock("@/lib/store/recruitment", () => ({
  useRequisitions: () => ({
    requisitions: [
      { id: "req-1", jobTitle: "Payroll Analyst", status: "OPEN" },
      { id: "req-9", jobTitle: "Old job", status: "CANCELLED" },
    ],
    total: 2,
    loading: false,
    error: null,
    connected: true,
    reload: () => {},
  }),
}));
vi.mock("@/lib/hiring/pipeline/use-pipeline", async (original) => ({
  ...(await original<typeof import("@/lib/hiring/pipeline/use-pipeline")>()),
  useRejectionReasons: () => ({
    items: [
      { id: "late", label: "Cannot start in time", active: true },
      { id: "old", label: "Retired reason", active: false },
    ],
    loading: false,
    error: null,
  }),
}));
/* Fit scores have tests of their own. */
vi.mock("@/components/hiring/screening/screening-card", () => ({
  ScreeningCard: () => null,
}));

const api = {
  listApplications: vi.fn(),
  listPostings: vi.fn(),
  analytics: vi.fn(),
  getApplication: vi.fn(),
  openAnswerFile: vi.fn(),
  openCv: vi.fn(),
  advance: vi.fn(),
  decline: vi.fn(),
};
vi.mock("@/lib/api/careers", async (original) => {
  const real = await original<typeof import("@/lib/api/careers")>();
  return { ...real, careersApi: { ...real.careersApi, ...api } };
});

const { CandidatesScreen } =
  await import("@/app/(app)/hiring/candidates/candidates-screen");

const application = (n: number, over: Partial<ApiApplication> = {}) =>
  ({
    id: `app-${String(n)}`,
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
    cv: null,
    appliedAt: "2026-10-01T09:00:00.000Z",
    reference: `APP-${String(n)}`,
    knockoutCount: 0,
    duplicate: null,
    ...over,
  }) as ApiApplication;

/** What the API holds: a decision takes somebody off it, as it would there. */
let held: ApiApplication[] = [];
let details: Record<string, object> = {};

beforeEach(() => {
  held = [application(3), application(2), application(1)];
  details = {};
  for (const fn of Object.values(api)) fn.mockReset();
  api.listApplications.mockImplementation(async (params: object) => {
    const { postingId } = params as { postingId?: string };
    const rows = held.filter(
      (row) => !postingId || row.postingId === postingId,
    );
    return {
      data: rows,
      meta: { total: rows.length, nextCursor: null, hasMore: false },
    };
  });
  api.getApplication.mockImplementation(async (id: string) => ({
    ...held.find((row) => row.id === id),
    otherApplications: [],
    history: [],
    answers: [],
    consent: null,
    likelyDuplicates: [],
    ...details[id],
  }));
  const gone = (id: string) => {
    held = held.filter((row) => row.id !== id);
  };
  api.advance.mockImplementation(async (id: string) => {
    gone(id);
    return { candidateId: `cand-of-${id}` };
  });
  api.decline.mockImplementation(async (id: string) => {
    gone(id);
    return {};
  });
  const posting = (id: string, over: object) => ({
    id,
    title: "Payroll Analyst",
    requisitionId: "req-1",
    requisitionReference: "REQ-1",
    requisitionStatus: "OPEN",
    ...over,
  });
  api.listPostings.mockResolvedValue({
    data: [
      posting("post-1", {}),
      posting("loose", {
        title: "Open applications",
        requisitionId: null,
        requisitionReference: null,
        requisitionStatus: null,
      }),
      posting("over", {
        title: "Driver",
        requisitionId: "req-7",
        requisitionStatus: "FILLED",
      }),
    ],
    meta: { total: 3 },
  });
  api.analytics.mockResolvedValue({
    totals: {},
    perPosting: [],
    perSource: [],
    cvNote: null,
  });
});
afterEach(() => vi.unstubAllGlobals());

const mount = (posting = "", status = "") =>
  render(
    <ToastProvider>
      <CandidatesScreen posting={posting} status={status} />
    </ToastProvider>,
  );
const onScreen = (name: string) =>
  screen.findByRole("heading", { level: 2, name: new RegExp(name) });
const decided = () => screen.getByRole("region", { name: "Just decided" });
const press = (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(screen.getByRole("button", { name }));

describe("which view opens", () => {
  it.each([
    ["", "New"],
    ["RECEIVED", "New"],
    ["ALL", "Everyone"],
    ["DECLINED", "Everyone"],
  ])("for a link with status '%s' is %s", async (status, view) => {
    mount("", status);
    expect(
      await screen.findByRole("radio", { name: new RegExp(`^${view}`) }),
    ).toBeChecked();
  });

  it("asks for new people only, for the job a link names, and says how many", async () => {
    mount("post-1");
    await onScreen("Applicant 3");
    expect(api.listApplications.mock.calls.at(-1)?.[0]).toMatchObject({
      status: "RECEIVED",
      postingId: "post-1",
    });
    expect(screen.getByRole("radio", { name: "New 3" })).toBeChecked();
  });
});

describe("deciding", () => {
  it("opens the next person by itself once one has moved forward, with the keyboard on them", async () => {
    const user = userEvent.setup();
    mount();
    await onScreen("Applicant 3");
    await press(user, "Move forward");
    expect(api.advance).toHaveBeenCalledWith("app-3", {});
    expect(await onScreen("Applicant 2")).toHaveFocus();

    expect(within(decided()).getByText("Applicant 3")).toBeInTheDocument();
    expect(within(decided()).getByText("Moved forward")).toBeInTheDocument();
    expect(
      within(decided()).getByRole("link", { name: "Open" }),
    ).toHaveAttribute(
      "href",
      "/hiring/candidates/cand-of-app-3?kind=candidate",
    );
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "New 2" })).toBeInTheDocument(),
    );
  });

  it("needs a reason to turn somebody down, one the company still uses, then opens the next", async () => {
    const user = userEvent.setup();
    mount();
    await onScreen("Applicant 3");
    await press(user, "Turn down");
    const dialog = await screen.findByRole("dialog", {
      name: "Turn Applicant 3 down?",
    });
    const go = within(dialog).getByRole("button", { name: "Turn down" });
    expect(go).toBeDisabled();
    expect(
      within(dialog).queryByRole("option", { name: "Retired reason" }),
    ).toBeNull();
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: /Reason/ }),
      "Cannot start in time",
    );
    await user.click(go);
    await waitFor(() =>
      expect(api.decline).toHaveBeenCalledWith("app-3", "Cannot start in time"),
    );
    expect(await onScreen("Applicant 2")).toHaveFocus();
    expect(within(decided()).getByText("Turned down")).toBeInTheDocument();
    expect(within(decided()).queryByRole("link")).toBeNull();
  });

  it("does nothing to anybody when the box is closed again", async () => {
    const user = userEvent.setup();
    mount();
    await onScreen("Applicant 3");
    await press(user, "Turn down");
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Cancel",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.decline).not.toHaveBeenCalled();
    expect(await onScreen("Applicant 3")).toBeInTheDocument();
  });

  it("keeps somebody on screen when it was refused, and says why beside the button", async () => {
    api.advance.mockRejectedValue(
      new ApiError(409, "conflict", "Somebody has already turned them down."),
    );
    const user = userEvent.setup();
    mount();
    await onScreen("Applicant 3");
    await press(user, "Move forward");
    expect(
      await screen.findByText("Somebody has already turned them down."),
    ).toHaveAttribute("role", "alert");
    expect(await onScreen("Applicant 3")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Just decided" })).toBeNull();
  });

  it("asks which job, when the advert was never tied to one, and offers only open ones", async () => {
    held = [application(3, { postingId: "loose" }), application(2)];
    const user = userEvent.setup();
    mount();
    await onScreen("Applicant 3");
    await press(user, "Move forward");
    const dialog = await screen.findByRole("dialog", {
      name: "Which job is Applicant 3 for?",
    });
    expect(api.advance).not.toHaveBeenCalled();
    const go = within(dialog).getByRole("button", { name: "Move forward" });
    expect(go).toBeDisabled();
    await user.click(within(dialog).getByRole("combobox"));
    expect(screen.queryByRole("option", { name: /Old job/ })).toBeNull();
    await user.click(
      within(screen.getByRole("listbox")).getByRole("option", {
        name: /Payroll Analyst/,
      }),
    );
    await user.click(go);
    await waitFor(() =>
      expect(api.advance).toHaveBeenCalledWith("app-3", {
        requisitionId: "req-1",
      }),
    );
    expect(await onScreen("Applicant 2")).toBeInTheDocument();
  });

  it("does not offer to move somebody into a job that is over", async () => {
    held = [application(3, { postingId: "over", postingTitle: "Driver" })];
    mount();
    await onScreen("Applicant 3");
    expect(
      await screen.findByText("This job is no longer taking people."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move forward" })).toBeNull();
    expect(screen.getByRole("button", { name: "Turn down" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Open the job" })).toHaveAttribute(
      "href",
      "/hiring/requisitions/req-7",
    );
  });

  it("says when everybody has been looked at, and not before", async () => {
    held = [application(1)];
    const user = userEvent.setup();
    mount();
    await onScreen("Applicant 1");
    await press(user, "Move forward");
    expect(await onScreen("Everybody has been looked at")).toBeInTheDocument();
  });

  it("says a failure is one, never that nobody is new", async () => {
    api.listApplications.mockRejectedValue(
      new ApiError(500, "internal", "The server is busy."),
    );
    mount();
    expect(
      await screen.findByRole("button", { name: /Try again/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Nobody new")).toBeNull();
  });
});

describe("what they sent", () => {
  const answered = {
    reference: "APP-3",
    answers: [
      {
        id: "ans-1",
        questionId: "q1",
        position: 0,
        kind: "YES_NO",
        question: "Right to work in Nigeria?",
        value: false,
        display: "No",
        flagged: true,
        flagReason: 'Answered No to "Right to work in Nigeria?"',
        file: null,
      },
    ],
    consent: {
      noticeRef: "default-1",
      noticeText: "We keep it.",
      noticeUrl: null,
      acceptedAt: "2026-10-01T09:00:00.000Z",
      postingId: "post-1",
      postingTitle: "Payroll Analyst",
    },
  };

  it("is their answers with the ones to look at marked, and what they agreed to", async () => {
    held = [application(3, { knockoutCount: 1 })];
    details["app-3"] = answered;
    mount();
    expect(
      await screen.findByText("Right to work in Nigeria?"),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Answered No to "Right to work in Nigeria?"'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Agreed to the privacy notice on 1 Oct 2026",
      }),
    ).toBeInTheDocument();
    /* A flag decides nothing: they can still be moved forward. */
    expect(screen.getByRole("button", { name: "Move forward" })).toBeEnabled();
  });

  it("says they may have applied before, with a way to the earlier one", async () => {
    held = [
      application(3, {
        duplicate: { ofId: "earlier-1", reason: "SAME_PHONE" },
      }),
    ];
    details["app-3"] = answered;
    mount();
    const marker = await screen.findByTestId("duplicate-marker");
    expect(within(marker).getByRole("link")).toHaveAttribute(
      "href",
      "/hiring/candidates/earlier-1?kind=applicant",
    );
  });

  it("says so when it did not load, and lets somebody try again before deciding", async () => {
    held = [application(3)];
    api.getApplication.mockRejectedValueOnce(
      new ApiError(500, "internal", "The server is busy."),
    );
    details["app-3"] = answered;
    const user = userEvent.setup();
    mount();
    await onScreen("Applicant 3");
    await user.click(await screen.findByRole("button", { name: /Try again/ }));
    expect(
      await screen.findByText("Right to work in Nigeria?"),
    ).toBeInTheDocument();
  });
});

describe("opening a CV", () => {
  const cv = { key: "k/3", url: null, expiresAt: null, note: null };
  const openIt = async (tab: unknown) => {
    held = [application(3, { cv } as Partial<ApiApplication>)];
    const openWindow = vi.fn(() => tab);
    vi.stubGlobal("open", openWindow);
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: "Open CV" }));
    return openWindow;
  };
  const newTab = () => ({
    opener: {} as unknown,
    location: { href: "" },
    close: vi.fn(),
  });
  const file = {
    url: "https://files.example/cv.pdf?sig=1",
    expiresAt: null,
    filename: "CV - Applicant 3.pdf",
    note: null,
  };

  it("is not offered for somebody who attached none", async () => {
    mount();
    await onScreen("Applicant 3");
    expect(await screen.findByText("No CV")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open CV" })).toBeNull();
  });

  it("asks the API for that person's file, opens it in a tab, and never puts a link in the page", async () => {
    api.openCv.mockResolvedValue(file);
    const tab = newTab();
    const openWindow = await openIt(tab);
    await waitFor(() => expect(tab.location.href).toBe(file.url));
    expect(api.openCv).toHaveBeenCalledWith("app-3");
    /* Opened inside the click and cut loose from this page. */
    expect(openWindow).toHaveBeenCalledWith("", "_blank");
    expect(tab.opener).toBeNull();
    expect(document.querySelector('a[href*="files.example"]')).toBeNull();
  });

  it.each([
    [
      "refused",
      new ApiError(403, "forbidden", "You cannot open CVs for this advert."),
    ],
    [
      "down",
      new ApiError(
        503,
        "storage_unavailable",
        "We could not check that file just now. Wait a minute and try again.",
      ),
    ],
  ])(
    "says why in the API's own words when it is %s, closes the tab, and can be tried again",
    async (_case, error) => {
      api.openCv.mockRejectedValue(error);
      const tab = newTab();
      await openIt(tab);
      expect(await screen.findByText(error.message)).toHaveAttribute(
        "role",
        "alert",
      );
      expect(tab.close).toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Open CV" })).toBeEnabled();
    },
  );

  it("shows the API's own sentence, and opens nothing, when there is no file to open", async () => {
    api.openCv.mockResolvedValue({
      ...file,
      url: null,
      note: "This application names a CV, and no file was ever uploaded against it.",
    });
    const tab = newTab();
    await openIt(tab);
    /* An answer, not a failure. */
    expect(
      await screen.findByText(/no file was ever uploaded against it/),
    ).toHaveAttribute("role", "status");
    expect(tab.close).toHaveBeenCalled();
    expect(tab.location.href).toBe("");
  });

  it("offers a link to press when the browser refused the new tab", async () => {
    api.openCv.mockResolvedValue(file);
    await openIt(null);
    const link = await screen.findByRole("link", { name: "Open the file" });
    expect(link).toHaveAttribute("href", file.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });
});
