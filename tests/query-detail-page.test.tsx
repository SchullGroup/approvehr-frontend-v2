import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiQueryDetail } from "@/lib/api/queries";
import type { ApiCitation } from "@/lib/api/query-ties";
import { can, detail } from "./queries-fixtures";

/**
 * The shape of the query page: one page and one primary button, sections that are drawn only when
 * they have something in them, the steps down the side, one "More for this query" menu, a draft that
 * says how it will be served, and the sentences that are said once.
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
  PageHeader: ({
    title,
    subline,
    action,
    tabs,
  }: {
    title: string;
    subline?: React.ReactNode;
    action?: React.ReactNode;
    tabs?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {subline}
      {action}
      {tabs}
    </header>
  ),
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

/** Opens one of the tabs in the title row. */
const tab = (name: string) =>
  userEvent.click(screen.getByRole("tab", { name }));
const tabs = () =>
  screen.queryAllByRole("tab").map((one) => one.textContent ?? "");

/** The filled buttons and links on the page that can be seen: the primaries. */
const primaries = () =>
  [...document.querySelectorAll<HTMLElement>("button, a")].filter(
    (element) =>
      element.className.includes("bg-accent text-white") &&
      !element.closest("[hidden]"),
  );

const sections = () =>
  screen
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent ?? "");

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

describe("one primary button", () => {
  beforeEach(() => {
    held = new Set(["ISSUE_QUERIES", "DECIDE_QUERIES"]);
  });

  it("staff, waiting on somebody who has no sign-in: Enter their reply, and nothing else is filled", () => {
    employeeId = "e-9";
    mount(
      detail({ issuedById: "u-other", can: can({ enterPaperReply: true }) }),
    );
    expect(primaries().map((button) => button.textContent)).toEqual([
      "Enter their reply",
    ]);
  });

  it("staff, waiting, with nothing needed of them: no primary", () => {
    employeeId = "e-9";
    mount(detail({ issuedById: "u-other", can: can({ extend: true }) }));
    expect(primaries()).toHaveLength(0);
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

  it("staff, with the time up and no sign-in: deciding is the primary, and the paper reply is in the menu", async () => {
    employeeId = "e-9";
    mount(
      detail({
        issuedById: "u-other",
        replyState: "no_reply_by_deadline",
        can: can({ decide: true, enterPaperReply: true }),
      }),
    );
    expect(primaries().map((button) => button.textContent)).toEqual([
      "Record the outcome",
    ]);
    await userEvent.click(
      screen.getByRole("button", { name: "More for this query" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Enter their reply from paper" }),
    ).toBeInTheDocument();
  });

  it("the person, who has not replied: the way to their reply and then Send, and receipt stays a quiet button", async () => {
    mount(detail({ can: can({ reply: true, confirmReceipt: true }) }));
    expect(primaries().map((button) => button.textContent)).toEqual([
      "Write your reply",
    ]);
    const receipt = screen.getByRole("button", {
      name: "I received this query",
    });
    expect(receipt.className).not.toContain("bg-accent text-white");
    await userEvent.click(
      screen.getByRole("button", { name: "Write your reply" }),
    );
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent(
      "Reply",
    );
    expect(screen.getByRole("textbox", { name: "Your reply" })).toHaveFocus();
    expect(primaries().map((button) => button.textContent)).toEqual([
      "Send your reply",
    ]);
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
      "Open their record",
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
    expect(await open()).toEqual([
      "Print the letter",
      "Open their record",
      "Withdraw",
    ]);
  });

  it("is not on the page for the person the letter is addressed to", () => {
    mount(detail({ can: can({ reply: true }) }));
    expect(
      screen.queryByRole("button", { name: "More for this query" }),
    ).not.toBeInTheDocument();
  });

  it("has no print before the letter is issued", async () => {
    employeeId = "e-9";
    mount(draft({ can: can({ edit: true, issue: true }) }));
    expect(await open()).toEqual(["Open their record"]);
  });
});

describe("one page, with nothing empty on it", () => {
  it("is the letter and where it is, while there is nothing else", () => {
    mount(detail({ can: can(), events: [] }));
    expect(tabs()).toEqual([]);
    expect(sections()).toEqual(["Where this is", detail().subjectLine]);
  });

  it("adds a tab for the reply, the references and the history when there is something in each", async () => {
    employeeId = "e-9";
    mount(
      detail({
        status: "REPLIED",
        issuedById: "u-other",
        reply: sent,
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
    expect(sections()).toEqual(["Where this is", detail().subjectLine]);
    await tab("Reply and outcome");
    expect(sections()).toEqual(["Where this is", "Their reply"]);
    await tab("References and documents");
    expect(sections()).toEqual(["Where this is", "References"]);
    await tab("History");
    expect(screen.getByRole("list", { name: "History" })).toBeVisible();
  });

  it("shows the person the letter and the box for their reply, and no box when they cannot reply", async () => {
    const { unmount } = mount(
      detail({ can: can({ reply: true }), events: [] }),
    );
    expect(tabs()).toEqual(["Letter", "Reply"]);
    await tab("Reply");
    expect(sections()).toEqual(["Where this is", "Your reply"]);
    unmount();
    mount(detail({ can: can(), events: [] }));
    expect(sections()).toEqual(["Where this is", detail().subjectLine]);
  });

  it("scrolls to a reply that was sent when the address ends #reply, and stays at the top otherwise", () => {
    const scroll = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    employeeId = "e-9";
    const closed = () =>
      detail({ status: "CLOSED", issuedById: "u-other", reply: sent });
    window.history.replaceState(null, "", "/people/queries/q-1#reply");
    const waiting = mount(detail({ issuedById: "u-other" }));
    expect(scroll).not.toHaveBeenCalled();
    waiting.unmount();
    const replied = mount(closed());
    expect(document.getElementById("reply")?.tagName).toBe("SECTION");
    expect(document.getElementById("reply")?.closest("[hidden]")).toBeNull();
    expect(scroll).toHaveBeenCalledTimes(1);
    replied.unmount();
    window.history.replaceState(null, "", "/people/queries/q-1");
    mount(closed());
    expect(scroll).toHaveBeenCalledTimes(1);
    Element.prototype.scrollIntoView = original;
    window.history.replaceState(null, "", "/");
  });
});

describe("where this is", () => {
  const steps = () =>
    within(screen.getByRole("region", { name: "Where this is" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent ?? "");

  it("says a reply-by time that passed as the server's sentence on a finished step, and the outcome is next", () => {
    employeeId = "e-9";
    mount(
      detail({
        issuedById: "u-other",
        replyState: "no_reply_by_deadline",
        replyStateLabel: "No reply by 14 Nov 2026, 5:00 pm.",
      }),
    );
    expect(steps().join(" ")).toContain("No reply by 14 Nov 2026, 5:00 pm.");
    expect(
      document.querySelector('[aria-current="step"]')?.textContent,
    ).toContain("Outcome");
  });

  it("says who opened it and confirmed it only once they have", () => {
    employeeId = "e-9";
    const { unmount } = mount(
      detail({
        issuedById: "u-other",
        openedAt: null,
        receiptConfirmedAt: null,
      }),
    );
    expect(steps().join(" ")).not.toMatch(/Opened|Receipt/);
    unmount();
    mount(
      detail({
        issuedById: "u-other",
        openedAt: "2026-11-18T10:00:00.000Z",
        receiptConfirmedAt: "2026-11-18T10:05:00.000Z",
      }),
    );
    expect(steps().join(" ")).toMatch(
      /Opened by the person.*Receipt confirmed/,
    );
  });
});

describe("how it will be served", () => {
  beforeEach(() => {
    employeeId = "e-9";
  });

  it("is on the letter with the choice showing, and never chosen for the issuer", () => {
    const { unmount } = mount(draft());
    expect(screen.getByLabelText(/How it will be served/)).toHaveValue(
      "IN_PRODUCT",
    );
    unmount();
    mount(draft({ served: { ...detail().served, how: null } }));
    expect(screen.getByLabelText(/How it will be served/)).toHaveValue("");
  });

  it("warns for a person with no sign-in, beside the choice", () => {
    mount(
      draft({ served: { ...detail().served, subjectHasSignInNow: false } }),
    );
    expect(
      screen.getByText(/This person has no sign-in, so nobody can be told/),
    ).toBeVisible();
  });

  it("asks who handed it over and when only for a letter handed over in person", async () => {
    mount(draft());
    expect(screen.queryByLabelText(/Handed over on/)).not.toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByLabelText(/How it will be served/),
      "IN_PERSON",
    );
    expect(screen.getByLabelText(/Handed over on/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Handed over by/)).toBeInTheDocument();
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
    await tab("Reply");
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
    await tab("References and documents");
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
