import { readFileSync } from "node:fs";
import path from "node:path";
import {
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type {
  ApiDeliveryCounts,
  ApiDeliveryMeta,
  ApiDeliveryRow,
} from "@/lib/api/delivery-report";

/**
 * The weekly delivery report screen.
 *
 * The rules to hold are the house ones: logged and graded are kept apart, a
 * week nobody has graded has no rate and says so (never 0%), people are listed
 * by name in the order the API sends and never ranked, the team is drawn only
 * when the API sent a scope, an empty week is an empty state and not an error,
 * and a failure is the shared failure card.
 *
 * Answers are shaped from the merged backend (`modules/delivery-report`).
 */

const api = vi.hoisted(() => ({ report: vi.fn() }));
vi.mock("@/lib/api/delivery-report", async (original) => ({
  ...(await original<typeof import("@/lib/api/delivery-report")>()),
  deliveryReportApi: api,
}));

let connected = true;
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: connected, employeeId: "e-me" }),
  useOrgTimezone: () => "Africa/Lagos",
}));

/* A Wednesday. Its Monday is 2 November 2026. */
vi.mock("@/lib/use-today", () => ({ useToday: () => "2026-11-04" }));

import { DeliveryScreen } from "@/app/(app)/wellness/delivery-screen";
import { useDeliveryReport } from "@/lib/store/delivery-report";
import { weekLabel } from "@/lib/wellness/format";

const THIS_WEEK = "2026-11-02";

const counts = (over: Partial<ApiDeliveryCounts> = {}): ApiDeliveryCounts => ({
  logged: 0,
  completed: 0,
  partial: 0,
  notCompleted: 0,
  rejected: 0,
  ungraded: 0,
  rate: null,
  ...over,
});

const row = (
  name: string,
  over: Partial<ApiDeliveryCounts> = {},
): ApiDeliveryRow => ({
  employeeId: `e-${name.toLowerCase().replace(/\W+/g, "-")}`,
  name,
  ...counts(over),
});

const answer = (
  rows: ApiDeliveryRow[],
  meta: Partial<ApiDeliveryMeta> = {},
  page: { page?: number; total?: number } = {},
) => ({
  data: rows,
  meta: {
    page: page.page ?? 1,
    pageSize: 25,
    total: page.total ?? rows.length,
    totalPages: Math.max(1, Math.ceil((page.total ?? rows.length) / 25)),
    hasMore: false,
    week: { start: THIS_WEEK, end: "2026-11-08", closed: false },
    me: counts(),
    scope: null,
    summary: null,
    silent: null,
    ...meta,
  } satisfies ApiDeliveryMeta & Record<string, unknown>,
});

/** Bola: 2 done, 1 partly, 1 rejected: 2.5 of 4 is 63. The backend's own example. */
const BOLA = counts({
  logged: 4,
  completed: 2,
  partial: 1,
  rejected: 1,
  rate: 63,
});

beforeEach(() => {
  vi.resetAllMocks();
  connected = true;
  api.report.mockResolvedValue(answer([], { me: BOLA }));
});

describe("asking", () => {
  it("asks for this week's Monday, the first page, and says which week it is", async () => {
    render(<DeliveryScreen />);
    await screen.findByText("Your week");

    expect(api.report).toHaveBeenCalledWith(
      { weekStart: THIS_WEEK, page: 1, pageSize: 25 },
      expect.anything(),
    );
    expect(screen.getByText("2 Nov to 8 Nov 2026")).toBeInTheDocument();
    expect(screen.getByText("In progress")).toBeInTheDocument();
  });

  it("asks nothing while there is no API", async () => {
    connected = false;
    const { result } = renderHook(() => useDeliveryReport(THIS_WEEK, 1));
    expect(result.current.data).toBeNull();
    expect(api.report).not.toHaveBeenCalled();
  });
});

describe("your week", () => {
  const week = async () => {
    const heading = await screen.findByRole("heading", { name: "Your week" });
    return within(heading.closest("section") as HTMLElement);
  };
  /** The answer beside a label in the strip of facts. */
  const fact = (scope: ReturnType<typeof within>, label: string) =>
    scope.getByText(label).nextElementSibling as HTMLElement;

  it("keeps what was logged apart from what was graded, and says what is waiting", async () => {
    api.report.mockResolvedValue(
      answer([], { me: counts({ ...BOLA, logged: 5, ungraded: 1 }) }),
    );
    render(<DeliveryScreen />);
    const mine = await week();

    expect(mine.getByText("5 tasks logged")).toBeInTheDocument();
    expect(
      mine.getByText("4 graded, 1 waiting for review"),
    ).toBeInTheDocument();
    expect(fact(mine, "Delivery rate")).toHaveTextContent("63%");
    /* What it is taken over is behind the icon. */
    expect(
      mine.getByText(/Taken over what has been graded\. Done counts as one/),
    ).toBeInTheDocument();
  });

  it("lists the four outcomes in the grades' own words, once something is graded", async () => {
    render(<DeliveryScreen />);
    const mine = await week();

    expect(
      ["Done", "Partly done", "Not done", "Rejected"].map(
        (label) => fact(mine, label).textContent,
      ),
    ).toEqual(["2", "1", "0", "1"]);
  });

  it("says nothing graded yet, never 0%, and shows no row of noughts", async () => {
    api.report.mockResolvedValue(
      answer([], { me: counts({ logged: 3, ungraded: 3 }) }),
    );
    render(<DeliveryScreen />);
    await week();

    expect(
      screen.getByText("Nothing graded yet, 3 waiting for review"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/0%/)).toBeNull();
    expect(screen.queryByText("Delivery rate")).toBeNull();
    expect(screen.queryByText("Rejected")).toBeNull();
  });

  it("prints a real 0% when something was graded and not done", async () => {
    api.report.mockResolvedValue(
      answer([], { me: counts({ logged: 1, notCompleted: 1, rate: 0 }) }),
    );
    render(<DeliveryScreen />);
    await week();

    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing graded yet/)).toBeNull();
  });

  it("is a plain answer, not an error, for a week with nothing logged", async () => {
    api.report.mockResolvedValue(answer([], { me: counts() }));
    render(<DeliveryScreen />);

    expect(await screen.findByText("Nothing logged")).toBeInTheDocument();
    expect(screen.queryByText(/did not load/)).toBeNull();
    expect(screen.queryByText("Delivery rate")).toBeNull();
  });

  it("says why there is no week for a sign-in with no staff record", async () => {
    api.report.mockResolvedValue(answer([], { me: null }));
    render(<DeliveryScreen />);

    expect(
      await screen.findByText("No week of your own to show"),
    ).toBeInTheDocument();
  });
});

describe("a week read from Projects", () => {
  /* What the API sends for one: the same number twice, and no rate. */
  const finished = (n: number) => counts({ logged: n, completed: n });
  const week = {
    start: THIS_WEEK,
    end: "2026-11-08",
    closed: false,
    source: "PROJECT_TASKS" as const,
  };
  const GRADE_WORDS =
    /graded|waiting for review|Delivery rate|Rejected|Partly done|%|logged/i;

  it("says how many were finished, and nothing about grades", async () => {
    api.report.mockResolvedValue(
      answer([row("Aisha Bello", finished(3)), row("Bola Eze", finished(1))], {
        week,
        me: finished(6),
        scope: "REPORTS",
        summary: { people: 2, logged: 4, graded: 4, rate: null },
        silent: 2,
      }),
    );
    const { container } = render(<DeliveryScreen />);

    expect(await screen.findByText("6 tasks finished")).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Person", "Tasks finished"]);
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((r) => r.textContent),
    ).toEqual(["Aisha Bello3", "Bola Eze1"]);
    expect(
      screen.getByText("2 other people finished nothing this week."),
    ).toBeInTheDocument();
    /* It said "Graded 6" beside "Nothing graded yet". */
    expect(container.textContent).not.toMatch(GRADE_WORDS);
  });

  it("is a plain answer when nothing was finished", async () => {
    api.report.mockResolvedValue(
      answer([], {
        week,
        me: finished(0),
        scope: "ALL",
        summary: { people: 0, logged: 0, graded: 0, rate: null },
        silent: 40,
      }),
    );
    const { container } = render(<DeliveryScreen />);

    expect(await screen.findByText("No tasks finished")).toBeInTheDocument();
    expect(
      screen.getByText("Nobody finished tasks this week."),
    ).toBeInTheDocument();
    expect(container.textContent).not.toMatch(GRADE_WORDS);
    expect(container.textContent).not.toMatch(/40/);
  });
});

describe("the team", () => {
  const team = [
    row("Aisha Bello", { logged: 2, ungraded: 2 }),
    row("Bola Eze", BOLA),
    row("Chidi Obi", { logged: 2, completed: 2, rate: 100 }),
  ];
  const summary = { people: 3, logged: 8, graded: 6, rate: 83 };

  it("is not drawn for somebody the API sent no scope for, and shows no other person", async () => {
    api.report.mockResolvedValue(answer([], { me: BOLA, scope: null }));
    render(<DeliveryScreen />);
    await screen.findByText("Your week");

    expect(screen.queryByText("Your team")).toBeNull();
    expect(screen.queryByText("Everyone")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("is not drawn from a row alone: the scope is what the API went by", async () => {
    api.report.mockResolvedValue(answer(team, { me: BOLA, scope: null }));
    render(<DeliveryScreen />);
    await screen.findByText("Your week");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Aisha Bello")).toBeNull();
  });

  it("lists people by name in the order the API sent, with no way to sort by rate", async () => {
    /* Sent by name. The rates are 0, 63 and 100: a screen that sorted by rate
       would reorder these, and one that ranked would put Chidi first. */
    api.report.mockResolvedValue(
      answer(team, { me: BOLA, scope: "REPORTS", summary, silent: 1 }),
    );
    render(<DeliveryScreen />);
    await screen.findByText("Your team");

    const table = screen.getByRole("table");
    const names = within(table)
      .getAllByRole("row")
      .slice(1)
      .map(
        (r) =>
          within(r).getByRole("rowheader").querySelector("span span span")
            ?.textContent ?? "",
      );
    expect(names).toEqual(["Aisha Bello", "Bola Eze", "Chidi Obi"]);
    /* Headers are text, not controls that sort. */
    expect(within(table).queryAllByRole("button")).toHaveLength(0);
    for (const header of within(table).getAllByRole("columnheader")) {
      expect(header).not.toHaveAttribute("aria-sort");
    }
  });

  it("shows each person's logged and graded apart, and an absence where nothing is graded", async () => {
    api.report.mockResolvedValue(
      answer(team, { me: BOLA, scope: "REPORTS", summary, silent: 0 }),
    );
    render(<DeliveryScreen />);
    await screen.findByText("Your team");

    const table = screen.getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual([
      "Person",
      "Logged",
      "Waiting for review",
      "Grades",
      "Delivery rate",
    ]);
    const aisha = within(table)
      .getByText("Aisha Bello")
      .closest("tr") as HTMLElement;
    /* Two logged, both waiting: no outcomes to count and no rate, and not 0%. */
    expect(
      within(aisha).getAllByText("Nothing graded yet").length,
    ).toBeGreaterThan(0);
    expect(within(aisha).queryByText("0%")).toBeNull();
    const cells = within(aisha)
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(cells).toEqual(["2", "2", "", "Nothing graded yet"]);

    const bola = within(table)
      .getByText("Bola Eze")
      .closest("tr") as HTMLElement;
    expect(
      within(bola)
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["4", "0", "2 done, 1 partly done, 1 rejected", "63%"]);
  });

  it("has the summary and the waiting count, and says how many logged nothing", async () => {
    api.report.mockResolvedValue(
      answer(team, { me: BOLA, scope: "REPORTS", summary, silent: 2 }),
    );
    render(<DeliveryScreen />);
    await screen.findByText("Your team");

    expect(screen.getByText("People who logged")).toBeInTheDocument();
    expect(
      screen.getAllByText("Waiting for review")[0]?.nextElementSibling,
    ).toHaveTextContent("2");
    expect(screen.getByText("83%")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Review tasks" })).toBeNull();
    expect(
      screen.getByText("2 other people logged nothing this week."),
    ).toBeInTheDocument();
  });

  it("says everyone, for HR", async () => {
    api.report.mockResolvedValue(
      answer(team, { me: BOLA, scope: "ALL", summary, silent: 10 }),
    );
    render(<DeliveryScreen />);
    expect(await screen.findByText("Everyone")).toBeInTheDocument();
    expect(screen.queryByText("Your team")).toBeNull();
  });

  it("does not say how many people logged nothing company-wide: it counts people with no objectives and reads as blame", async () => {
    /* The API still sends the figure for scope ALL. It is every current
       employee who logged nothing, so it is not drawn. */
    api.report.mockResolvedValue(
      answer(team, { me: BOLA, scope: "ALL", summary, silent: 391 }),
    );
    render(<DeliveryScreen />);
    await screen.findByText("Everyone");

    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByText(/logged nothing/)).toBeNull();
    expect(screen.queryByText(/391/)).toBeNull();
    expect(screen.queryByText(/other people/)).toBeNull();
  });

  it("does not say it in the empty week either, for everyone", async () => {
    api.report.mockResolvedValue(
      answer([], {
        me: BOLA,
        scope: "ALL",
        summary: { people: 0, logged: 0, graded: 0, rate: null },
        silent: 391,
      }),
    );
    render(<DeliveryScreen />);

    expect(
      await screen.findByText("Nobody logged tasks this week."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/have not logged any yet/)).toBeNull();
    expect(screen.queryByText(/391/)).toBeNull();
  });

  it("says nobody logged, and how many have not, instead of an empty table", async () => {
    api.report.mockResolvedValue(
      answer([], {
        me: BOLA,
        scope: "REPORTS",
        summary: { people: 0, logged: 0, graded: 0, rate: null },
        silent: 3,
      }),
    );
    render(<DeliveryScreen />);

    expect(
      await screen.findByText(
        "Nobody logged tasks this week. 3 people have not logged any yet.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/did not load/)).toBeNull();
  });

  it("draws each person once, with what is waiting under the name on a phone", async () => {
    api.report.mockResolvedValue(
      answer(team, { me: BOLA, scope: "REPORTS", summary, silent: 0 }),
    );
    render(<DeliveryScreen />);
    await screen.findByText("Your team");

    expect(screen.getAllByText("Bola Eze")).toHaveLength(1);
    const aisha = screen.getByRole("rowheader", { name: /Aisha Bello/ });
    expect(within(aisha).getByText("2 waiting for review")).toBeInTheDocument();
  });

  it("turns the page with the API's own page, and keeps what was on screen while it comes", async () => {
    const first = Array.from({ length: 25 }, (_, i) =>
      row(`Person ${String(i).padStart(2, "0")}`, { logged: 1, ungraded: 1 }),
    );
    api.report.mockResolvedValueOnce(
      answer(
        first,
        { scope: "ALL", summary: { ...summary, people: 40 } },
        { total: 40 },
      ),
    );
    render(<DeliveryScreen />);
    await screen.findByText("Everyone");
    expect(screen.getByText("1–25 of 40 people")).toBeInTheDocument();

    let release!: () => void;
    api.report.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () =>
            resolve(
              answer(
                [row("Zed Last", { logged: 1, ungraded: 1 })],
                { scope: "ALL", summary },
                { page: 2, total: 40 },
              ),
            );
        }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(api.report).toHaveBeenLastCalledWith(
      { weekStart: THIS_WEEK, page: 2, pageSize: 25 },
      expect.anything(),
    );
    /* Still the first page, dimmed, until the second arrives. */
    expect(screen.getAllByText("Person 00").length).toBeGreaterThan(0);
    expect(screen.getByRole("table").closest("[aria-busy]")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    release();
    expect((await screen.findAllByText("Zed Last")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Person 00")).toBeNull();
  });
});

describe("the week", () => {
  it("steps back by seven days, starts again at page one, and offers the way home", async () => {
    render(<DeliveryScreen />);
    await screen.findByText("Your week");
    expect(screen.queryByRole("button", { name: "This week" })).toBeNull();
    expect(screen.getByRole("button", { name: "Next week" })).toBeDisabled();

    api.report.mockResolvedValue(
      answer([], {
        me: BOLA,
        week: { start: "2026-10-26", end: "2026-11-01", closed: true },
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Previous week" }),
    );

    await waitFor(() =>
      expect(api.report).toHaveBeenLastCalledWith(
        { weekStart: "2026-10-26", page: 1, pageSize: 25 },
        expect.anything(),
      ),
    );
    expect(await screen.findByText("26 Oct to 1 Nov 2026")).toBeInTheDocument();
    expect(await screen.findByText("Ended")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next week" })).toBeEnabled();

    await userEvent.click(screen.getByRole("button", { name: "This week" }));
    await waitFor(() =>
      expect(api.report).toHaveBeenLastCalledWith(
        { weekStart: THIS_WEEK, page: 1, pageSize: 25 },
        expect.anything(),
      ),
    );
    expect(screen.queryByRole("button", { name: "This week" })).toBeNull();
  });

  it("does not show last week's figures under this week's heading while it loads", async () => {
    render(<DeliveryScreen />);
    await screen.findByText("63%");

    api.report.mockImplementation(() => new Promise(() => {}));
    await userEvent.click(
      screen.getByRole("button", { name: "Previous week" }),
    );

    expect(screen.getByText("26 Oct to 1 Nov 2026")).toBeInTheDocument();
    expect(screen.queryByText("63%")).toBeNull();
    expect(screen.queryByText("Your week")).toBeNull();
  });

  it("says the year once, and on both ends when the week straddles New Year", () => {
    expect(weekLabel("2026-11-02", "2026-11-08")).toBe("2 Nov to 8 Nov 2026");
    expect(weekLabel("2025-12-29", "2026-01-04")).toBe(
      "29 Dec 2025 to 4 Jan 2026",
    );
  });
});

describe("when it does not load", () => {
  it("says so with the shared failure card, offers a retry, and does not say the week was empty", async () => {
    api.report.mockRejectedValue(new ApiError(500, "internal", "Broke."));
    render(<DeliveryScreen />);

    expect(
      await screen.findByText("The weekly delivery report did not load"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Nothing logged")).toBeNull();
    expect(screen.queryByText("Your week")).toBeNull();

    api.report.mockResolvedValue(answer([], { me: BOLA }));
    await userEvent.click(
      screen.getByRole("button", { name: /Try again|Retry/ }),
    );
    expect(await screen.findByText("Your week")).toBeInTheDocument();
  });
});

describe("the source", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const code = (file: string) =>
    read(file)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");

  it("never sorts or ranks, and has no sortable column", () => {
    const screenCode = code("src/app/(app)/wellness/delivery-screen.tsx");
    expect(screenCode).not.toMatch(
      /\.sort\(|\.toSorted\(|SortableTH|aria-sort/,
    );
    const adapter = code("src/lib/api/delivery-report.ts");
    expect(adapter).not.toMatch(/\bsort\b|\border\b/);
  });

  it("keeps nothing in the browser", () => {
    for (const file of [
      "src/app/(app)/wellness/delivery-screen.tsx",
      "src/lib/store/delivery-report.ts",
      "src/lib/api/delivery-report.ts",
    ]) {
      expect(code(file), file).not.toMatch(
        /localStorage|sessionStorage|indexedDB|createSharedResource/,
      );
    }
  });
});
