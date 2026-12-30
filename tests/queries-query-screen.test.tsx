import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiQueryDetail } from "@/lib/api/queries";
import { can, detail, SUBJECT_LINE, WHAT_HAPPENED } from "./queries-fixtures";

/**
 * One query, as each reader meets it.
 *
 * What is proved: the person reads "A letter from HR" and sees the page the server narrowed for
 * them; a reply is one box, with the sentence that a sent reply cannot be changed **on the page
 * before the button**, and a sent reply is read back frozen with no box; receipt is a button that
 * says it is not agreement; the issuer is not offered the outcome form unless the server says so,
 * and is told the rule in words instead; a server that sends no `can` offers nothing; silence is
 * never described with an accusing word; a person served on paper reads "Nobody was told in
 * ApproveHR"; and only staff get the printed letter.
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
    breadcrumb,
    tabs,
  }: {
    title: string;
    subline?: React.ReactNode;
    action?: React.ReactNode;
    breadcrumb?: { href: string; label: string }[];
    tabs?: React.ReactNode;
  }) => (
    <>
      <h1>{title}</h1>
      {subline}
      {tabs}
      {action}
      {breadcrumb?.map((crumb) => (
        <a key={crumb.href} href={crumb.href} data-crumb>
          {crumb.label}
        </a>
      ))}
    </>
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
}));

const publish = vi.fn();
let current: ApiQueryDetail | null = null;
const actions = {
  readOnly: false,
  create: vi.fn(),
  update: vi.fn(),
  issue: vi.fn(),
  addFile: vi.fn(),
  removeFile: vi.fn(),
  fileContent: vi.fn(),
  confirmReceipt: vi.fn(),
  saveReply: vi.fn(),
  sendReply: vi.fn(),
  replyFromPaper: vi.fn(),
  extend: vi.fn(),
  outcome: vi.fn(),
  withdraw: vi.fn(),
  archive: vi.fn(),
  updateSettings: vi.fn(),
};
vi.mock("@/lib/store/queries", async (original) => ({
  ...(await original<typeof import("@/lib/store/queries")>()),
  useQueryDetail: () => ({
    detail: current,
    loading: false,
    error: null,
    reload: vi.fn(),
    publish,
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

beforeEach(() => {
  vi.clearAllMocks();
  employeeId = "e-1";
  held = new Set();
  current = null;
});

describe("the person the letter is addressed to", () => {
  it("goes back to their list of letters, which the Queries row opens, and not to a profile they came from", () => {
    mount(detail());
    const crumbs = [...document.querySelectorAll("a[data-crumb]")];
    expect(crumbs.map((a) => a.getAttribute("href"))).toEqual([
      "/people/queries",
    ]);
    expect(crumbs[0]?.textContent).toBe("Queries");
  });

  it("is told it is a letter from HR, and reads the letter on the page", () => {
    mount(detail());
    expect(
      screen.getByRole("heading", { name: "A letter from HR" }),
    ).toBeInTheDocument();
    expect(screen.getByText(SUBJECT_LINE)).toBeInTheDocument();
    expect(screen.getByText(WHAT_HAPPENED)).toBeInTheDocument();
    /* Not the staff view: no row naming the person to themselves, no actions, no printed copy. */
    expect(screen.queryByText("Actions")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /print the letter/i }),
    ).not.toBeInTheDocument();
    expect(document.querySelector("article")).toBeNull();
  });

  it("says in the letter that a query changes no pay, status or exit", () => {
    mount(detail());
    expect(
      screen.getByText(/changes no pay, no employment status and no exit/),
    ).toBeInTheDocument();
  });

  it("has one box for the reply, and says before the button that it cannot be changed", async () => {
    mount(detail({ can: can({ reply: true }) }));
    await userEvent.click(screen.getByRole("tab", { name: "Reply" }));
    expect(screen.getAllByRole("textbox").length).toBe(1);
    const sentence = screen.getByText(
      "Once sent, a reply cannot be changed. Read it through first.",
    );
    const button = screen.getByRole("button", { name: "Send your reply" });
    /* On the page and beside the button, not behind an icon. */
    expect(
      sentence.compareDocumentPosition(button) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("saves the words and then sends them, after a confirmation that does not say it a second time", async () => {
    const user = userEvent.setup();
    const next = detail({
      reply: {
        body: "I was ill.",
        source: "IN_PRODUCT",
        sent: true,
        sentAt: "2026-11-19T08:00:00.000Z",
        receivedOn: null,
        enteredByName: null,
        replyHash: null,
      },
    });
    actions.saveReply.mockResolvedValue(detail({ can: can({ reply: true }) }));
    actions.sendReply.mockResolvedValue(next);
    mount(detail({ can: can({ reply: true }) }));

    await user.click(screen.getByRole("tab", { name: "Reply" }));
    await user.type(screen.getByRole("textbox"), "I was ill.");
    await user.click(screen.getByRole("button", { name: "Send your reply" }));
    const dialog = screen.getByRole("dialog");
    /* Said once, beside the send button, and not again in the confirmation. */
    expect(
      within(dialog).queryByText(/Once sent, a reply cannot be changed/),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByText(/Once sent, a reply cannot be changed/),
    ).toHaveLength(1);
    expect(actions.sendReply).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Send it" }));
    await waitFor(() => expect(actions.sendReply).toHaveBeenCalledWith("q-1"));
    expect(actions.saveReply).toHaveBeenCalledWith("q-1", "I was ill.");
    expect(publish).toHaveBeenLastCalledWith(next);
  });

  it("reads a sent reply back frozen, with no box to change it", async () => {
    mount(
      detail({
        status: "REPLIED",
        replyState: "replied_on_time",
        replyStateLabel: "Replied on 19 Nov 2026, 9:00 am.",
        reply: {
          body: "I was ill.",
          source: "IN_PRODUCT",
          sent: true,
          sentAt: "2026-11-19T08:00:00.000Z",
          receivedOn: null,
          enteredByName: null,
          replyHash: null,
        },
        can: can(),
      }),
    );
    await userEvent.click(screen.getByRole("tab", { name: "Reply" }));
    expect(screen.getByText("I was ill.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /send/i }),
    ).not.toBeInTheDocument();
    /* Behind the small icon on the heading, once, rather than as a paragraph under the reply. */
    expect(
      screen.getByRole("button", { name: "More about Your reply" }),
    ).toBeInTheDocument();
  });

  it("confirms receipt with a button that says it is not agreement and that nothing waits on it", async () => {
    const user = userEvent.setup();
    actions.confirmReceipt.mockResolvedValue(
      detail({ receiptConfirmedAt: "2026-11-18T10:00:00.000Z" }),
    );
    mount(detail({ can: can({ confirmReceipt: true }) }));
    expect(
      screen.getByText(/not agreeing with it, and nothing waits on it/),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "I received this query" }),
    );
    await waitFor(() =>
      expect(actions.confirmReceipt).toHaveBeenCalledWith("q-1"),
    );
    expect(publish).toHaveBeenCalled();
  });

  it("offers neither the outcome form nor any action when the server sends no `can`", () => {
    mount(detail({ can: can() }));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText("Record the outcome")).not.toBeInTheDocument();
  });

  it("reads the outcome and what recording it did not do", () => {
    mount(
      detail({
        status: "CLOSED",
        outcome: {
          outcome: "WARNING",
          reasons: "Given the facts, a warning is recorded.",
          decidedByName: "Tunde Bakare",
          decidedAt: "2026-11-21T09:00:00.000Z",
        },
      }),
    );
    /* On the page, and on the last of the steps beside it. */
    expect(screen.getAllByText("A warning")).toHaveLength(2);
    expect(
      screen.getByText("Given the facts, a warning is recorded."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no warning is issued from here/),
    ).toBeInTheDocument();
  });
});

describe("silence is not a finding", () => {
  it("shows the server's own sentence in neutral words, with no accusing one anywhere", () => {
    held = new Set(["ISSUE_QUERIES"]);
    employeeId = "e-9";
    mount(
      detail({
        issuedById: "u-other",
        replyState: "no_reply_by_deadline",
        replyStateLabel: "No reply by 14 Nov 2026, 5:00 pm.",
        replyBy: "2026-11-14T16:00:00.000Z",
      }),
    );
    expect(
      screen.getAllByText("No reply by 14 Nov 2026, 5:00 pm.").length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("No reply in time").length).toBeGreaterThan(0);
    const text = (document.body.textContent ?? "").toLowerCase();
    for (const word of [
      "refused to reply",
      "ignored",
      "failed to reply",
      "defaulted",
    ]) {
      expect(text).not.toContain(word);
    }
  });
});

describe("somebody who works queries", () => {
  beforeEach(() => {
    employeeId = "e-9";
    held = new Set(["ISSUE_QUERIES", "DECIDE_QUERIES"]);
  });

  it("keeps the way back to the register", () => {
    mount(detail({ issuedById: "u-other", can: can({ extend: true }) }));
    const crumbs = [...document.querySelectorAll("a[data-crumb]")];
    expect(crumbs.map((a) => a.getAttribute("href"))).toEqual([
      "/people/queries",
    ]);
  });

  it("is shown the person, the actions and the printed letter, and not the person's draft", async () => {
    mount(
      detail({
        issuedById: "u-other",
        can: can({ extend: true, withdraw: true }),
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Query to Chidi Nwosu" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Q-2026-014").length).toBeGreaterThan(0);
    /* Print, extend and withdraw are in one menu, not four buttons on the page. */
    expect(
      screen.queryByRole("button", { name: /print the letter/i }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "More for this query" }),
    );
    expect(
      screen.getByRole("menuitem", { name: /print the letter/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Extend the reply-by time" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Open their record" }),
    ).toHaveAttribute("href", "/people/e-1");
    expect(document.querySelector("article")).not.toBeNull();
    expect(screen.queryByText("Their reply")).not.toBeInTheDocument();
  });

  it("bounds the new reply-by date to 2000 to 2100, the same as the server", async () => {
    mount(
      detail({
        issuedById: "u-other",
        can: can({ extend: true, withdraw: true }),
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "More for this query" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Extend the reply-by time" }),
    );
    const day = screen.getByLabelText(/^New date/);
    expect(day).toHaveAttribute("min", "2000-01-01");
    expect(day).toHaveAttribute("max", "2100-12-31");
  });

  it("is not offered the outcome form when the server says it cannot decide, and is told the rule", () => {
    mount(
      detail({
        status: "REPLIED",
        issuedById: "u-me",
        reply: {
          body: "Here.",
          source: "IN_PRODUCT",
          sent: true,
          sentAt: "2026-11-19T08:00:00.000Z",
          receivedOn: null,
          enteredByName: null,
          replyHash: null,
        },
        can: can({ decide: false }),
      }),
    );
    expect(
      screen.queryByRole("button", { name: "Record the outcome" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        /You issued this query, so somebody else who can decide queries records the outcome/,
      ),
    ).toBeInTheDocument();
  });

  it("does not say the issuer rule to somebody who did not issue it", () => {
    mount(
      detail({
        status: "REPLIED",
        issuedById: "u-other",
        can: can({ decide: false }),
      }),
    );
    expect(screen.queryByText(/You issued this query/)).not.toBeInTheDocument();
  });

  it("records one outcome with written reasons, after a confirmation that says what it closes", async () => {
    const user = userEvent.setup();
    const closed = detail({ status: "CLOSED" });
    actions.outcome.mockResolvedValue(closed);
    mount(
      detail({
        status: "REPLIED",
        issuedById: "u-other",
        reply: {
          body: "Here.",
          source: "IN_PRODUCT",
          sent: true,
          sentAt: "2026-11-19T08:00:00.000Z",
          receivedOn: null,
          enteredByName: null,
          replyHash: null,
        },
        can: can({ decide: true }),
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Record the outcome" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Continue" }),
    ).toBeDisabled();
    await user.click(
      within(dialog).getByRole("radio", { name: /No further action/ }),
    );
    await user.type(
      within(dialog).getByRole("textbox", { name: /Reasons/ }),
      "Explained, and accepted.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Continue" }));
    /* Read back before it is kept, and nothing sent yet. */
    expect(actions.outcome).not.toHaveBeenCalled();
    expect(
      within(dialog).getByText("Explained, and accepted."),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/This closes the query/),
    ).toBeInTheDocument();
    /* The general sentence is on the letter and behind an icon, not in the confirmation. */
    expect(
      within(dialog).queryByText(/changes no pay/),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Record it" }));
    await waitFor(() =>
      expect(actions.outcome).toHaveBeenCalledWith("q-1", {
        outcome: "NO_FURTHER_ACTION",
        reasons: "Explained, and accepted.",
      }),
    );
  });

  it("refuses reasons under ten characters before anything is sent", async () => {
    const user = userEvent.setup();
    mount(
      detail({
        status: "REPLIED",
        issuedById: "u-other",
        can: can({ decide: true }),
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Record the outcome" }),
    );
    await user.click(screen.getByRole("radio", { name: /No further action/ }));
    await user.type(screen.getByRole("textbox", { name: /Reasons/ }), "Fine.");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      screen.getByText("Say a little more: at least 10 characters."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Record it" }),
    ).not.toBeInTheDocument();
    expect(actions.outcome).not.toHaveBeenCalled();
  });

  it("enters a reply from paper only where the server says so, and reads it back against the copy first", async () => {
    const user = userEvent.setup();
    actions.replyFromPaper.mockResolvedValue(detail({ status: "REPLIED" }));
    const { unmount } = mount(
      detail({ issuedById: "u-other", can: can({ enterPaperReply: true }) }),
    );
    await user.click(screen.getByRole("button", { name: "Enter their reply" }));
    await user.type(
      screen.getByRole("textbox", { name: /What the signed copy says/ }),
      "I was ill.",
    );
    await user.type(
      screen.getByLabelText(/Signed copy received on/),
      "2026-11-19",
    );
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      screen.getByText(/Once entered, the reply cannot be changed/),
    ).toBeInTheDocument();
    expect(actions.replyFromPaper).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Enter it" }));
    await waitFor(() =>
      expect(actions.replyFromPaper).toHaveBeenCalledWith("q-1", {
        body: "I was ill.",
        receivedOn: "2026-11-19",
        files: [],
      }),
    );
    unmount();
    mount(detail({ issuedById: "u-other", can: can({ extend: true }) }));
    expect(
      screen.queryByRole("button", { name: "Enter their reply" }),
    ).not.toBeInTheDocument();
  });

  it("says nobody was told in ApproveHR for a letter served in person", () => {
    mount(
      detail({
        issuedById: "u-other",
        served: {
          ...detail().served,
          how: "IN_PERSON",
          at: "2026-11-18T09:00:00.000Z",
          handedByName: "Fatima Bello",
        },
      }),
    );
    expect(
      screen.getAllByText("Nobody was told in ApproveHR.").length,
    ).toBeGreaterThan(0);
  });

  it("says it plainly when it was marked as served in ApproveHR and nobody was", () => {
    mount(
      detail({
        issuedById: "u-other",
        served: { ...detail().served, nobodyToldInProduct: true },
      }),
    );
    expect(
      screen.getAllByText("Nobody was told in ApproveHR.").length,
    ).toBeGreaterThan(0);
  });

  it("shows no 'nobody was told' for a letter served in ApproveHR to somebody who was told", () => {
    mount(detail({ issuedById: "u-other" }));
    expect(
      screen.queryByText("Nobody was told in ApproveHR."),
    ).not.toBeInTheDocument();
  });

  it("does not draw a reply that is only a draft of the person's, because the server never sends one", () => {
    mount(detail({ issuedById: "u-other", reply: null }));
    expect(screen.queryByText("Their reply")).not.toBeInTheDocument();
    /* What there is to know is on the steps beside the letter: it is waiting. */
    expect(screen.getAllByText("Waiting for a reply").length).toBeGreaterThan(
      0,
    );
  });
});

describe("a draft", () => {
  it("is the one place a letter is written, and issuing is a deliberate step", async () => {
    const user = userEvent.setup();
    employeeId = "e-9";
    held = new Set(["ISSUE_QUERIES"]);
    mount(
      detail({
        status: "DRAFT",
        reference: null,
        issuedBy: null,
        issuedAt: null,
        issuedById: "u-me",
        can: can({ edit: true, issue: true, withdraw: true }),
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Query to Chidi Nwosu" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Subject line/ })).toHaveValue(
      SUBJECT_LINE,
    );
    await user.click(screen.getByRole("button", { name: "Issue the query" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/freezes the wording/)).toBeInTheDocument();
    expect(
      within(dialog).getByText(/changes no pay, no status and no exit/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/says nothing about what it is/),
    ).toBeInTheDocument();
    expect(actions.issue).not.toHaveBeenCalled();
  });

  it("says nobody can be told in ApproveHR for a person with no sign-in", () => {
    employeeId = "e-9";
    held = new Set(["ISSUE_QUERIES"]);
    mount(
      detail({
        status: "DRAFT",
        issuedById: "u-me",
        served: {
          ...detail().served,
          how: "IN_PRODUCT",
          subjectHasSignInNow: false,
        },
        can: can({ edit: true, issue: true }),
      }),
    );
    expect(
      screen.getByText(
        /This person has no sign-in, so nobody can be told in ApproveHR/,
      ),
    ).toBeInTheDocument();
  });
});
