import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { QueryPage } from "@/lib/api/queries";
import { can, detail, summary } from "./queries-fixtures";

/**
 * A reply that was sent can be opened from the register, and lands on the reply.
 *
 * The register said "Replied on 14 Dec 2026, 1:21 pm." and nothing else: the reply and the files
 * that came with it are on the query's own page, and the only link in a row was the person's name,
 * which does not read as one. HR could see a reply had come in and had no way to see where to read
 * it. The whole row opens the query now, and where a reply was sent it opens at the reply: an
 * address ending `#reply` scrolls to it once it is drawn.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/people/queries",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (key: string) => key === "ISSUE_QUERIES",
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, employeeId: "e-self" }),
  useOrgTimezone: () => "Africa/Lagos",
}));

let rows = [summary()];
vi.mock("@/lib/store/queries", async (original) => ({
  ...(await original<typeof import("@/lib/store/queries")>()),
  useQueriesSwitch: () => ({
    on: true,
    known: true,
    said: true,
    editable: true,
    error: null,
  }),
  useQueryRegister: () => ({
    data: {
      rows,
      meta: {
        page: 1,
        pageSize: 50,
        total: rows.length,
        totalPages: 1,
        hasMore: false,
      },
      waiting: null,
    } satisfies QueryPage,
    loading: false,
    error: null,
    unavailable: false,
    reload: vi.fn(),
  }),
  useMyQueries: () => ({
    data: null,
    loading: false,
    error: null,
    unavailable: false,
    reload: vi.fn(),
  }),
}));

const { QueriesScreen } =
  await import("@/app/(app)/people/queries/queries-screen");
const { ReplyCard } =
  await import("@/app/(app)/people/queries/[id]/reply-card");

const mountRegister = () =>
  render(
    <ToastProvider>
      <QueriesScreen />
    </ToastProvider>,
  );

describe("the register", () => {
  it("offers the reply of a query that was answered on time", () => {
    rows = [
      summary({
        status: "REPLIED",
        replyState: "replied_on_time",
        replyStateLabel: "Replied on 14 Dec 2026, 1:21 pm.",
      }),
    ];
    mountRegister();
    expect(screen.getByRole("link", { name: "Chidi Nwosu" })).toHaveAttribute(
      "href",
      "/people/queries/q-1#reply",
    );
  });

  it("offers it for a late reply as well, because a late reply is a reply", () => {
    rows = [
      summary({
        status: "REPLIED",
        replyState: "replied_late",
        replyStateLabel: "Replied late. A late reply is accepted.",
      }),
    ];
    mountRegister();
    expect(screen.getByRole("link", { name: "Chidi Nwosu" })).toHaveAttribute(
      "href",
      "/people/queries/q-1#reply",
    );
  });

  it.each([
    "waiting",
    "no_reply_by_deadline",
    "closed_without_reply",
    "withdrawn",
    "not_served",
  ] as const)(
    "opens at the top, not at a reply that is not there, when the state is %s",
    (replyState) => {
      rows = [summary({ replyState })];
      mountRegister();
      expect(screen.getByRole("link", { name: "Chidi Nwosu" })).toHaveAttribute(
        "href",
        "/people/queries/q-1",
      );
    },
  );

  it("says Replied, and leaves the server's sentence to the query it opens", () => {
    rows = [
      summary({
        status: "REPLIED",
        replyState: "replied_on_time",
        replyStateLabel: "Replied on 14 Dec 2026, 1:21 pm.",
      }),
    ];
    mountRegister();
    const row = screen.getByRole("link", { name: "Chidi Nwosu" }).closest("tr");
    expect(row?.lastElementChild).toHaveTextContent(/^Replied$/);
    /* The register keeps that sentence for the Waiting tab, where it is the point. */
    expect(
      screen.queryByText("Replied on 14 Dec 2026, 1:21 pm."),
    ).not.toBeInTheDocument();
  });
});

describe("the reply on the query's page", () => {
  const scroll = vi.fn();
  const original = Element.prototype.scrollIntoView;

  beforeEach(() => {
    scroll.mockClear();
    Element.prototype.scrollIntoView = scroll;
  });
  afterEach(() => {
    Element.prototype.scrollIntoView = original;
    window.history.replaceState(null, "", "/");
  });

  const sent = () =>
    detail({
      status: "REPLIED",
      replyState: "replied_on_time",
      replyStateLabel: "Replied on 14 Dec 2026, 1:21 pm.",
      reply: {
        body: "I was in hospital.",
        source: "IN_PRODUCT",
        sent: true,
        sentAt: "2026-12-14T12:21:00.000Z",
        receivedOn: null,
        enteredByName: null,
        replyHash: "abc",
      },
      files: [
        {
          id: "f-1",
          role: "REPLY",
          filename: "discharge.pdf",
          contentType: "application/pdf",
          sizeBytes: 2048,
          sha256: "x",
          createdAt: "2026-12-14T12:20:00.000Z",
        },
      ],
      can: can(),
    });

  const mountReply = () =>
    render(
      <ToastProvider>
        <ReplyCard
          detail={sent()}
          isSubject={false}
          publish={vi.fn()}
          refresh={vi.fn()}
        />
      </ToastProvider>,
    );

  it("is a place the address can name, and shows the reply and its file", () => {
    const { container } = mountReply();
    expect(container.querySelector("#reply")).not.toBeNull();
    expect(screen.getByText("I was in hospital.")).toBeInTheDocument();
    expect(screen.getByText("discharge.pdf")).toBeInTheDocument();
  });

  it("scrolls to the reply once it is drawn when the address ends #reply", () => {
    window.history.replaceState(null, "", "/people/queries/q-1#reply");
    mountReply();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("does not move the page when the address names nothing", () => {
    window.history.replaceState(null, "", "/people/queries/q-1");
    mountReply();
    expect(scroll).not.toHaveBeenCalled();
  });
});
