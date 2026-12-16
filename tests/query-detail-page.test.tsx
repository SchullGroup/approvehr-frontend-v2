import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiQueryDetail } from "@/lib/api/queries";
import type { ApiCitation } from "@/lib/api/query-ties";
import { can, detail } from "./queries-fixtures";

/**
 * The shape of the query page: one next step with the one primary button, tabs that are offered
 * only when they have something in them, one "More for this query" menu, a draft whose serving
 * options are behind a disclosure that opens when it has to, and the sentences that are said once.
 */

let employeeId: string | null = "e-1";
let held = new Set<string>();
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: true,
    employeeId,
    user: { id: "u-me" },
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (key: string) => held.has(key),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/lib/store/company", () => ({
  useLiveCompanyProfile: () => ({ profile: null, reload: () => undefined }),
}));
vi.mock("@/lib/store/conduct", () => ({
  dayLabel: (day: string | null) => (day ? `D(${day})` : "—"),
  LEVEL_LABEL: {},
}));

let current: ApiQueryDetail | null = null;
const actions = new Proxy(
  { readOnly: false },
  {
    get: (target, key) => (key in target ? target[key as "readOnly"] : vi.fn()),
  },
);
vi.mock("@/lib/store/queries", async (original) => ({
  ...(await original<typeof import("@/lib/store/queries")>()),
  useQueryDetail: () => ({
    detail: current,
    loading: false,
    error: null,
    reload: vi.fn(),
    publish: vi.fn(),
    unavailable: false,
  }),
  useQueryActions: () => actions,
}));

const { QueryScreen } =
  await import("@/app/(app)/people/queries/[id]/query-screen");

const mount = (read: ApiQueryDetail) => {
  current = read;
  return render(
    <ToastProvider>
      <QueryScreen id={read.id} />
    </ToastProvider>,
  );
};

/** The filled buttons and links on the page that can be seen: the primaries. */
const primaries = () =>
  [...document.querySelectorAll<HTMLElement>("button, a")].filter(
    (element) =>
      element.className.includes("bg-accent text-white") &&
      !element.closest("[hidden]"),
  );

const tabs = () =>
  screen.getAllByRole("tab").map((tab) => tab.textContent ?? "");

const sent = {
  body: "I was ill.",
  source: "IN_PRODUCT" as const,
  sent: true,
  sentAt: "2026-11-19T08:00:00.000Z",
  receivedOn: null,
  enteredByName: null,
  replyHash: null,
};

const draft = (over: Partial<ApiQueryDetail> = {}) =>
  detail({
    status: "DRAFT",
    reference: null,
    issuedBy: null,
    issuedAt: null,
    issuedById: "u-me",
    can: can({ edit: true, issue: true, withdraw: true }),
    ...over,
  });

const citation = (over: Partial<ApiCitation> = {}): ApiCitation => ({
  id: "c-1",
  kind: "POLICY",
  title: "Leave policy, version 1",
  takenAt: "2026-11-18T09:00:00.000Z",
  frozen: true,
  asItStood: {
    kind: "POLICY",
    title: "Leave policy",
    category: "People",
    version: 1,
    publishedAt: "2026-10-01T09:00:00.000Z",
    requiresAcknowledgement: true,
    withdrawn: false,
    body: "Seven days' notice.",
    bodyTruncated: null,
    personAcknowledged: false,
    acknowledgedAt: null,
    publishedAfterIncident: null,
  },
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  employeeId = "e-1";
  held = new Set();
  current = null;
});

describe("one primary button, in the next step at the top", () => {
  beforeEach(() => {
    held = new Set(["ISSUE_QUERIES", "DECIDE_QUERIES"]);
  });

  it("staff, waiting on somebody who has no sign-in: Enter the reply, and nothing else is filled", () => {
    employeeId = "e-9";
    mount(
      detail({ issuedById: "u-other", can: can({ enterPaperReply: true }) }),
    );
    expect(primaries().map((button) => button.textContent)).toEqual([
      "Enter the reply",
    ]);
    expect(
      within(screen.getByLabelText("Next step")).getByRole("button", {
        name: "Enter the reply",
      }),
    ).toBeInTheDocument();
  });

  it("staff, waiting, with nothing needed of them: no next step and no primary", () => {
    employeeId = "e-9";
    mount(detail({ issuedById: "u-other", can: can({ extend: true }) }));
    expect(primaries()).toHaveLength(0);
    expect(screen.queryByLabelText("Next step")).not.toBeInTheDocument();
  });

  it("staff, replied: Record the outcome is the one primary", () => {
    employeeId = "e-9";
    mount(
      detail({
        status: "REPLIED",
        issuedById: "u-other",
        reply: sent,
        can: can({ decide: true, withdraw: true }),
      }),
    );
    expect(primaries().map((button) => button.textContent)).toEqual([
      "Record the outcome",
    ]);
  });

  it("the person, who has not replied: Send your reply, and receipt stays a quiet button", () => {
    mount(detail({ can: can({ reply: true, confirmReceipt: true }) }));
    expect(primaries().map((button) => button.textContent)).toEqual([
      "Send your reply",
    ]);
    const receipt = screen.getByRole("button", {
      name: "I received this query",
    });
    expect(receipt.className).not.toContain("bg-accent text-white");
  });

  it("a draft the issuer is writing: Issue the query is the one primary, Save the draft is quiet", () => {
    employeeId = "e-9";
    mount(draft());
    expect(primaries().map((button) => button.textContent)).toEqual([
      "Issue the query",
    ]);
    expect(
      screen.getByRole("button", { name: "Save the draft" }).className,
    ).not.toContain("bg-accent text-white");
  });

  it("a manager's draft has no issue button, so Save the draft is its one primary", () => {
    employeeId = "e-9";
    held = new Set(["DRAFT_QUERIES"]);
    mount(draft({ can: can({ edit: true }) }));
    expect(primaries().map((button) => button.textContent)).toEqual([
      "Save the draft",
    ]);
  });

  it("a closed query has none", () => {
    employeeId = "e-9";
    mount(
      detail({
        status: "CLOSED",
        issuedById: "u-other",
        reply: sent,
        outcome: {
          outcome: "NO_FURTHER_ACTION",
          reasons: "Explained.",
          decidedByName: "Tunde Bakare",
          decidedAt: "2026-11-21T09:00:00.000Z",
        },
      }),
    );
    expect(primaries()).toHaveLength(0);
  });
});

describe("More for this query", () => {
  const open = async () => {
    await userEvent.click(
      screen.getByRole("button", { name: "More for this query" }),
    );
    return screen.getAllByRole("menuitem").map((item) => item.textContent);
  };

  it("holds print, extend, archive and withdraw for staff, with Withdraw last", async () => {
    employeeId = "e-9";
    mount(
      detail({
        issuedById: "u-other",
        can: can({ extend: true, archive: true, withdraw: true }),
      }),
    );
    expect(await open()).toEqual([
      "Print the letter",
      "Extend the reply-by time",
      "Archive",
      "Withdraw",
    ]);
    expect(
      screen.getByRole("menuitem", { name: "Withdraw" }).className,
    ).toContain("text-danger-text");
  });

  it("leaves out what does not apply, rather than greying it", async () => {
    employeeId = "e-9";
    mount(detail({ issuedById: "u-other", can: can({ withdraw: true }) }));
    expect(await open()).toEqual(["Print the letter", "Withdraw"]);
  });

  it("is not on the page for the person the letter is addressed to", () => {
    mount(detail({ can: can({ reply: true }) }));
    expect(
      screen.queryByRole("button", { name: "More for this query" }),
    ).not.toBeInTheDocument();
  });

  it("is absent on a draft with nothing to offer, and has no print before it is issued", () => {
    employeeId = "e-9";
    mount(draft({ can: can({ edit: true, issue: true }) }));
    expect(
      screen.queryByRole("button", { name: "More for this query" }),
    ).not.toBeInTheDocument();
  });
});

describe("tabs", () => {
  it("are offered only when they have something in them, and carry no counts", () => {
    employeeId = "e-9";
    mount(detail({ issuedById: "u-other", can: can() }));
    expect(tabs()).toEqual(["Letter", "Reply and outcome"]);
  });

  it("add References and documents, and History, when there is something to show", () => {
    employeeId = "e-9";
    mount(
      detail({
        issuedById: "u-other",
        citations: [citation(), citation({ id: "c-2" })],
        events: [{ kind: "ISSUED", at: "2026-11-18T09:00:00.000Z" }],
      }),
    );
    expect(tabs()).toEqual([
      "Letter",
      "Reply and outcome",
      "References and documents",
      "History",
    ]);
  });

  it("show the person the letter and their reply, and nothing empty", () => {
    mount(detail({ can: can({ reply: true }) }));
    expect(tabs()).toEqual(["Letter", "Reply"]);
  });

  it("show the person only the letter when there is no reply to write or read", () => {
    mount(detail({ can: can() }));
    expect(tabs()).toEqual(["Letter"]);
  });

  it("a draft has the letter, and References only for the one who may cite", () => {
    employeeId = "e-9";
    mount(draft());
    expect(tabs()).toEqual(["Letter"]);
  });

  describe("an address ending #reply", () => {
    const closed = () =>
      detail({ status: "CLOSED", issuedById: "u-other", reply: sent });
    beforeEach(() => {
      employeeId = "e-9";
      window.history.replaceState(null, "", "/people/queries/q-1#reply");
    });
    afterEach(() => window.history.replaceState(null, "", "/"));

    it("opens the reply, for a reader with nothing left to do", () => {
      mount(closed());
      expect(
        screen.getByRole("tab", { name: "Reply and outcome" }),
      ).toHaveAttribute("aria-selected", "true");
      /* A section of the tab itself, so the rule between its parts is still drawn. */
      const reply = document.getElementById("reply");
      expect(reply?.tagName).toBe("SECTION");
      expect(reply).toBeVisible();
    });

    it("opens the letter when no reply was sent, or when the address asks for nothing", () => {
      const { unmount } = mount(detail({ issuedById: "u-other" }));
      expect(screen.getByRole("tab", { name: "Letter" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      unmount();
      window.history.replaceState(null, "", "/people/queries/q-1");
      mount(closed());
      expect(screen.getByRole("tab", { name: "Letter" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
  });

  it("open on the tab the next step points at", () => {
    employeeId = "e-9";
    held = new Set(["DECIDE_QUERIES"]);
    mount(
      detail({
        status: "REPLIED",
        issuedById: "u-other",
        reply: sent,
        can: can({ decide: true }),
      }),
    );
    expect(
      screen.getByRole("tab", { name: "Reply and outcome" }),
    ).toHaveAttribute("aria-selected", "true");
  });
});

describe("how it will be served", () => {
  beforeEach(() => {
    employeeId = "e-9";
  });
  const toggle = () =>
    screen.getByRole("button", { name: /How it will be served/ });

  it("is closed by default, and says the current choice in its summary", () => {
    mount(draft());
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(toggle()).toHaveTextContent("In ApproveHR");
    /* The letter itself is on the surface. */
    expect(screen.getByLabelText(/Subject line/)).toBeInTheDocument();
    expect(screen.getByLabelText(/The question/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Reply by \(date\)/)).toBeInTheDocument();
  });

  it("opens by itself for a person with no sign-in, and keeps its warning outside when it is closed", async () => {
    const user = userEvent.setup();
    mount(
      draft({ served: { ...detail().served, subjectHasSignInNow: false } }),
    );
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    await user.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByText(/This person has no sign-in, so nobody can be told/),
    ).toBeVisible();
  });

  it("opens by itself when the choice is not the usual one", () => {
    mount(draft({ served: { ...detail().served, how: "IN_PERSON" } }));
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(toggle()).toHaveTextContent("In person");
  });
});

describe("a sentence said once", () => {
  it("'a query changes no pay, status or exit' is on the issued letter once, for the person", () => {
    mount(detail({ can: can({ reply: true }) }));
    expect(
      screen.getAllByText(/changes no pay, no employment status and no exit/),
    ).toHaveLength(1);
  });

  it("is on the issued letter once for staff too, outside the printed copy", () => {
    employeeId = "e-9";
    held = new Set(["DECIDE_QUERIES"]);
    mount(
      detail({
        status: "REPLIED",
        issuedById: "u-other",
        reply: sent,
        can: can({ decide: true }),
      }),
    );
    const onScreen = screen
      .getAllByText(/changes no pay/)
      .filter((element) => !element.closest("article"));
    expect(onScreen).toHaveLength(1);
  });

  it("'once sent, a reply cannot be changed' is beside the send button and nowhere else", async () => {
    const user = userEvent.setup();
    mount(detail({ can: can({ reply: true }) }));
    expect(
      screen.getAllByText(/Once sent, a reply cannot be changed/),
    ).toHaveLength(1);
    await user.type(screen.getByRole("textbox"), "I was ill.");
    await user.click(screen.getByRole("button", { name: "Send your reply" }));
    expect(
      screen.getAllByText(/Once sent, a reply cannot be changed/),
    ).toHaveLength(1);
  });
});

describe("the references", () => {
  it("show the wording as it stood as a plain quoted line, in no tinted box", async () => {
    const user = userEvent.setup();
    employeeId = "e-9";
    mount(detail({ issuedById: "u-other", citations: [citation()] }));
    await user.click(
      screen.getByRole("tab", { name: "References and documents" }),
    );
    await user.click(
      screen.getByRole("button", { name: /What the record said/ }),
    );
    const wording = screen.getByText("Seven days' notice.");
    expect(wording.tagName).toBe("BLOCKQUOTE");
    expect(wording.className).not.toMatch(/bg-/);
    const panel = wording.closest("section") ?? document.body;
    expect(panel.querySelector('[class*="bg-sunken"]')).toBeNull();
  });
});
