import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { QueryPage } from "@/lib/api/queries";
import { summary, SUBJECT_LINE } from "./queries-fixtures";

/**
 * The register, for the people who write or decide queries.
 *
 * What is proved: somebody with neither permission is given their own letters and not a refusal
 * (the row is theirs, see `queries-my-letters.test.tsx`); a company with
 * queries off is told so (with the way to Settings only for somebody who may change it); there is
 * no demo, only the refusal; the server's own sentence for where a reply stands is shown as it
 * came, with "No reply in time" a neutral label and never an accusation; the filter reaches the
 * server as the state it names; and there is no number anywhere on the page, which is what keeps
 * a count from being compared, ranked or worked back to a person.
 */

let held = new Set<string>();
const replaceRoute = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceRoute, push: vi.fn() }),
  usePathname: () => "/people/queries",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (key: string) => held.has(key),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, employeeId: "e-self" }),
  useOrgTimezone: () => "Africa/Lagos",
}));

let on = true;
let known = true;
const registerHook = vi.fn();
const mineHook = vi.fn();
type HookState = {
  data: QueryPage | null;
  loading: boolean;
  error: unknown;
  unavailable: boolean;
};
let registerState: HookState;
let mineState: HookState;
vi.mock("@/lib/store/queries", async (original) => ({
  ...(await original<typeof import("@/lib/store/queries")>()),
  useQueriesSwitch: () => ({
    on,
    known,
    said: true,
    editable: true,
    error: null,
  }),
  useQueryRegister: (...args: unknown[]) => {
    registerHook(...args);
    return { ...registerState, reload: vi.fn() };
  },
  useMyQueries: (...args: unknown[]) => {
    mineHook(...args);
    return { ...mineState, reload: vi.fn() };
  },
}));

const { QueriesScreen } =
  await import("@/app/(app)/people/queries/queries-screen");

const page = (rows = [summary()]): QueryPage => ({
  rows,
  meta: {
    page: 1,
    pageSize: 50,
    total: rows.length,
    totalPages: 1,
    hasMore: false,
  },
  waiting: null,
});

const mount = (props: { subjectId?: string } = {}) =>
  render(
    <ToastProvider>
      <QueriesScreen {...props} />
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  held = new Set(["ISSUE_QUERIES"]);
  on = true;
  known = true;
  registerState = {
    data: page(),
    loading: false,
    error: null,
    unavailable: false,
  };
  mineState = {
    data: page([]),
    loading: false,
    error: null,
    unavailable: false,
  };
});

describe("who may open it", () => {
  it("gives somebody with neither permission their own letters, never the register and never a refusal", () => {
    held = new Set();
    mineState = { ...mineState, data: page([summary()]) };
    mount();
    expect(screen.getByText("Letters addressed to you")).toBeInTheDocument();
    expect(
      screen.queryByText("You cannot open the queries register"),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(SUBJECT_LINE)).not.toBeInTheDocument();
  });

  it("shows a person who works queries their own letters above the register, only when there is one", () => {
    mineState = { ...mineState, data: page([summary()]) };
    const { unmount } = mount();
    expect(screen.getByText("Letters addressed to you")).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    unmount();

    mineState = { ...mineState, data: page([]) };
    mount();
    expect(
      screen.queryByText("Letters addressed to you"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("opens for somebody who may only decide", () => {
    held = new Set(["DECIDE_QUERIES"]);
    mount();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("asks for nothing while the person cannot work queries", () => {
    held = new Set();
    mount();
    expect(registerHook).toHaveBeenLastCalledWith(expect.anything(), false);
  });
});

describe("a company that has not turned queries on", () => {
  it("is sent to the dashboard, not shown a page that can only say no", () => {
    on = false;
    mount();
    expect(replaceRoute).toHaveBeenCalledWith("/dashboard");
    expect(
      screen.queryByText("Queries are switched off for your company"),
    ).not.toBeInTheDocument();
  });

  it("tells somebody who can change it, with nothing deleted", () => {
    on = false;
    held = new Set(["ISSUE_QUERIES", "MANAGE_SETTINGS"]);
    mount();
    expect(
      screen.getByText("Queries are switched off for your company"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Nothing has been deleted/)).toBeInTheDocument();
    expect(replaceRoute).not.toHaveBeenCalled();
  });

  it("offers the way to Settings to somebody who holds the permission", () => {
    on = false;
    held = new Set(["ISSUE_QUERIES", "MANAGE_SETTINGS"]);
    mount();
    expect(
      screen.getByRole("link", { name: "Open Queries settings" }),
    ).toHaveAttribute("href", "/settings/queries");
  });

  it("believes the server's refusal over a flag that has not arrived", () => {
    on = true;
    registerState = {
      data: null,
      loading: false,
      error: new ApiError(422, "unprocessable", "Queries are switched off", {
        reason: "module_off",
      }),
      unavailable: false,
    };
    mount();
    expect(replaceRoute).toHaveBeenCalledWith("/dashboard");
  });
});

describe("no demo", () => {
  it("shows the refusal and nothing invented", () => {
    registerState = {
      data: null,
      loading: false,
      error: null,
      unavailable: true,
    };
    mount();
    expect(screen.getByText("Queries need the API")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("the rows", () => {
  it("shows the person, the subject line and the reference, with a link to the query", () => {
    mount();
    /* The table's row and the phone's card both draw it. */
    for (const link of screen.getAllByRole("link", { name: "Chidi Nwosu" })) {
      expect(link).toHaveAttribute("href", "/people/queries/q-1");
    }
    expect(screen.getAllByText(SUBJECT_LINE).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Q-2026-014").length).toBeGreaterThan(0);
  });

  it("shows the server's own sentence on the Waiting tab, and a plain mark for no reply on the others", async () => {
    registerState = {
      data: page([
        summary({
          replyState: "no_reply_by_deadline",
          replyStateLabel: "No reply by 14 Nov 2026, 5:00 pm.",
        }),
      ]),
      loading: false,
      error: null,
      unavailable: false,
    };
    mount();
    /* Not repeated on every row of every tab: the plain mark says it. */
    expect(
      screen.queryByText("No reply by 14 Nov 2026, 5:00 pm."),
    ).not.toBeInTheDocument();
    const label = screen
      .getAllByText("No reply in time")
      .find((node) => node.tagName === "SPAN");
    expect(label).toBeDefined();
    /* Never the danger colour: a missing reply is a fact about a clock. */
    expect(label?.className ?? "").not.toMatch(/danger|warning/);
    await userEvent
      .setup()
      .click(screen.getByRole("tab", { name: "Waiting for a reply" }));
    expect(
      screen.getAllByText("No reply by 14 Nov 2026, 5:00 pm.").length,
    ).toBeGreaterThan(0);
    const text = (document.body.textContent ?? "").toLowerCase();
    for (const word of ["refus", "ignored", "failed to reply", "overdue"]) {
      expect(text).not.toContain(word);
    }
  });

  it("says an outcome in words and none when there is none", () => {
    registerState = {
      data: page([
        summary({ outcome: "NO_FURTHER_ACTION", status: "CLOSED" }),
        summary({ id: "q-2", reference: "Q-2026-015" }),
      ]),
      loading: false,
      error: null,
      unavailable: false,
    };
    mount();
    expect(screen.getByText("No further action")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
  });

  it("is empty in words, and says which filter it is empty under", async () => {
    registerState = {
      data: page([]),
      loading: false,
      error: null,
      unavailable: false,
    };
    mount();
    expect(screen.getByText("No queries yet")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("tab", { name: "Replied" }));
    expect(screen.getByText("No queries match")).toBeInTheDocument();
  });
});

describe("the filter", () => {
  it("has five tabs and no counts, and the other two states are a filter", async () => {
    const user = userEvent.setup();
    mount();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "All queries",
      "Drafts",
      "Waiting for a reply",
      "Replied",
      "Closed",
    ]);
    await user.click(screen.getByRole("tab", { name: "Replied" }));
    expect(registerHook).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: "replied" }),
      true,
    );
  });

  it("reaches the server as the state it names, from the filter", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.selectOptions(screen.getByLabelText("Status"), [
      "no_reply_by_deadline",
    ]);
    expect(registerHook).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: "no_reply_by_deadline" }),
      true,
    );
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.selectOptions(screen.getByLabelText("Status"), ["withdrawn"]);
    expect(registerHook).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: "withdrawn" }),
      true,
    );
  });

  it("keeps the search in view, and the archive and manager filters behind the filter button", () => {
    mount();
    expect(
      screen.getByRole("textbox", { name: "Search all queries" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Show archived")).not.toBeInTheDocument();
    expect(screen.queryByText("Drafted by managers")).not.toBeInTheDocument();
  });

  it("narrows to one person when the record linked here", () => {
    mount({ subjectId: "6a3e2a30-1111-4222-8333-444455556666" });
    expect(registerHook).toHaveBeenLastCalledWith(
      expect.objectContaining({
        subjectId: "6a3e2a30-1111-4222-8333-444455556666",
        includeArchived: true,
      }),
      true,
    );
    expect(
      screen.getByRole("link", { name: "Show all queries" }),
    ).toBeInTheDocument();
  });
});

describe("no figures to compare", () => {
  it("prints no count on a tab, on the page, or beside a person", () => {
    registerState = {
      data: page([
        summary(),
        summary({ id: "q-2", reference: "Q-2026-015" }),
        summary({ id: "q-3", reference: "Q-2026-016" }),
      ]),
      loading: false,
      error: null,
      unavailable: false,
    };
    mount();
    for (const tab of screen.getAllByRole("tab")) {
      expect(tab.textContent ?? "").not.toMatch(/\d/);
    }
    expect(
      screen.queryByText(/\b\d+ (queries|people|letters)\b/i),
    ).not.toBeInTheDocument();
  });
});
