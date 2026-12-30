import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiLoan, LoanListParams } from "@/lib/api/loans";

/**
 * The staff loans page, for whoever keeps the book, an approver, and staff.
 *
 * The request that has waited longest leads the page and is answered there, with
 * any others under it. Then everybody repaying, one row a person. Loans that are
 * over are a tab, there only once there are some.
 *
 * `useLoans` is replaced, so what is tested is the screen's own choices: how it
 * groups, what it prints, what it filters, and what it asks the store for.
 */

const N = (naira: number): number => Math.round(naira * 100);

const world = vi.hoisted(() => ({
  seeEverybody: true,
  canDecide: true,
  addsForOthers: true,
  loans: [] as unknown[],
  /** What the server says the whole book is, when it is more than was sent. */
  total: null as number | null,
  loading: false,
  asked: [] as unknown[],
  push: vi.fn(),
  approve: vi.fn(),
  decline: vi.fn(),
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    employeeId: "me",
    isConnected: true,
    organization: { timezone: "Africa/Lagos" },
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({
    loading: false,
    can: (permission: string) =>
      permission === "VIEW_SALARIES"
        ? world.seeEverybody
        : permission === "APPROVE_LOANS"
          ? world.canDecide
          : permission === "EDIT_RECORDS"
            ? world.addsForOthers
            : false,
  }),
}));

vi.mock("@/lib/store/loans", async (original) => ({
  ...(await original<typeof import("@/lib/store/loans")>()),
  useLoanActions: () => ({ approve: world.approve, decline: world.decline }),
  useLoanStartMonth: () => "2026-11-01",
  useLoanToday: () => "2026-11-18",
  useLoans: (params: LoanListParams & { scope?: string }) => {
    world.asked.push(params);
    const rows = (world.loans as ApiLoan[]).filter((loan) =>
      params.scope === "mine"
        ? loan.employeeId === "me"
        : params.scope === "pending"
          ? loan.status === "PENDING"
          : true,
    );
    return {
      loans: rows,
      total: world.total ?? rows.length,
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 25,
      totalPages: 1,
      loading: world.loading,
      error: null,
      live: true,
      reload: vi.fn(),
    };
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/payroll/loans",
  useRouter: () => ({ push: world.push, back: vi.fn() }),
}));

const { LoansScreen } = await import("@/app/(app)/payroll/loans/loans-screen");

let count = 0;

const loan = (over: Partial<ApiLoan> = {}): ApiLoan => {
  count += 1;
  return {
    id: `loan-${count}`,
    employeeId: "e-ime",
    employeeName: "Ime Dennis",
    employeeNo: "CRF-0042",
    jobTitle: "Site engineer",
    principalKobo: N(600_000),
    interestRate: 0,
    interestKobo: 0,
    totalRepayableKobo: N(600_000),
    termMonths: 6,
    monthlyRepaymentKobo: N(100_000),
    outstandingKobo: N(400_000),
    status: "ACTIVE",
    reason: null,
    startPeriod: "2026-07-01",
    decidedById: null,
    decidedByName: null,
    decidedAt: null,
    declinedReason: null,
    completedAt: null,
    createdAt: "2026-06-01T10:00:00.000Z",
    ...over,
  };
};

/** Ime has two (one repaid, one being repaid); Joseph, Kelechi one each. */
const crafwell = (): ApiLoan[] => [
  loan({
    id: "ime-new",
    reason: "Laptop for evening classes",
    createdAt: "2026-06-22T09:00:00.000Z",
    principalKobo: N(240_000),
    monthlyRepaymentKobo: N(40_000),
    outstandingKobo: N(200_000),
    startPeriod: "2026-07-01",
  }),
  loan({
    id: "ime-old",
    reason: "Generator repair",
    status: "SETTLED",
    createdAt: "2026-01-18T09:00:00.000Z",
    principalKobo: N(180_000),
    monthlyRepaymentKobo: N(60_000),
    outstandingKobo: 0,
    startPeriod: "2026-02-01",
    termMonths: 3,
  }),
  loan({
    id: "joseph-1",
    employeeId: "e-joseph",
    employeeName: "Joseph Ogbonna",
    employeeNo: "CRF-0107",
    jobTitle: "Foreman",
    principalKobo: N(900_000),
    monthlyRepaymentKobo: N(150_000),
    outstandingKobo: N(750_000),
    createdAt: "2026-05-02T09:00:00.000Z",
    startPeriod: "2026-06-01",
  }),
  loan({
    id: "kelechi-1",
    employeeId: "e-kelechi",
    employeeName: "Kelechi Uzor",
    employeeNo: "CRF-0211",
    jobTitle: "Surveyor",
    status: "PENDING",
    principalKobo: N(250_000),
    monthlyRepaymentKobo: N(50_000),
    outstandingKobo: N(250_000),
    startPeriod: null,
    termMonths: 5,
    createdAt: "2026-08-14T14:00:00.000Z",
  }),
];

const page = () => (
  <ToastProvider>
    <LoansScreen />
  </ToastProvider>
);
const show = () => render(page());

const table = () => screen.getByRole("table");
const rows = () => within(table()).getAllByRole("row").slice(1);
const rowFor = (name: string) =>
  rows().find((row) => within(row).queryByText(name) !== null)!;
/** The request the page leads with. */
const leading = (name: string) =>
  screen.getByRole("region", { name: `${name}'s loan request` });
/** The rest, as rows under it. */
const requests = () => screen.queryAllByRole("listitem");
const requestFrom = (name: string) =>
  requests().find((item) => within(item).queryByText(name) !== null)!;
/** A fact in the strip, by its label. */
const fact = (label: string): string | null =>
  screen.queryAllByRole("term").find((term) => term.textContent === label)
    ?.nextElementSibling?.textContent ?? null;
const searchBox = () =>
  screen.queryByRole("textbox", {
    name: "Search staff loans by name or staff number",
  });

/** Enough people that a list wants searching. */
const crowd = (): ApiLoan[] => [
  ...crafwell(),
  ...Array.from({ length: 8 }, (_, i) =>
    loan({
      employeeId: `e-${i}`,
      employeeName: `Staff ${"ABCDEFGH"[i]!}`,
      employeeNo: `CRF-9${i}`,
    }),
  ),
];

beforeEach(() => {
  count = 0;
  world.seeEverybody = true;
  world.canDecide = true;
  world.addsForOthers = true;
  world.loans = crafwell();
  world.total = null;
  world.loading = false;
  world.asked = [];
  world.push.mockReset();
  world.approve.mockReset();
  world.decline.mockReset();
});

describe("requests waiting for an answer", () => {
  it("come first, with what deciding needs", () => {
    show();

    const region = leading("Kelechi Uzor");
    expect(region).toHaveTextContent("₦250,000.00");
    const kelechi = within(region);
    expect(kelechi.getByText("Waiting on you")).toBeInTheDocument();
    expect(
      kelechi.getByText("₦50,000.00 a month for 5 months"),
    ).toBeInTheDocument();
    expect(
      kelechi.getByRole("link", { name: "See the request" }),
    ).toHaveAttribute("href", "/payroll/loans/kelechi-1");
    /* And not a second time among the people repaying. */
    expect(within(table()).queryByText("Kelechi Uzor")).toBeNull();
  });

  it("are in the order they were asked", () => {
    world.loans = [
      ...crafwell(),
      loan({
        id: "older",
        employeeId: "e-old",
        employeeName: "Bola Ade",
        status: "PENDING",
        createdAt: "2026-08-01T14:00:00.000Z",
      }),
    ];
    show();

    expect(leading("Bola Ade")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "1 more waiting" }),
    ).toBeInTheDocument();
    expect(
      requests().map((r) => within(r).getByRole("link").textContent),
    ).toEqual(["Kelechi Uzor"]);
  });

  it("bring the next one up once the first is answered", async () => {
    world.loans = [
      ...crafwell(),
      loan({
        id: "older",
        employeeId: "e-old",
        employeeName: "Bola Ade",
        status: "PENDING",
        createdAt: "2026-08-01T14:00:00.000Z",
      }),
    ];
    world.approve.mockResolvedValue({
      ...crafwell()[3]!,
      id: "older",
      employeeName: "Bola Ade",
      status: "ACTIVE",
    });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Approve loan" }));

    await waitFor(() => expect(leading("Kelechi Uzor")).toBeInTheDocument());
    expect(world.approve).toHaveBeenCalledExactlyOnceWith("older");
    expect(requests()).toHaveLength(0);
  });

  it("are approved in one press, and the answer says what was approved", async () => {
    world.approve.mockResolvedValue({
      ...crafwell()[3]!,
      status: "ACTIVE",
      startPeriod: "2026-12-01",
    });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Approve loan" }));

    expect(
      await screen.findByText("Kelechi Uzor's loan is approved"),
    ).toBeInTheDocument();
    expect(world.approve).toHaveBeenCalledWith("kelechi-1");
    /* The list still holds the request until it has asked again: it is not
       offered a second time meanwhile. */
    expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
  });

  it("count what the person already owes into the monthly figure", () => {
    world.loans = [
      crafwell()[0]!,
      {
        ...crafwell()[3]!,
        principalKobo: 20_000_000,
        termMonths: 4,
        monthlyRepaymentKobo: 5_000_000,
        combinesWith: { count: 1, owedKobo: 10_000_000 },
      },
    ];
    show();

    expect(
      screen.getByText(
        "₦75,000.00 a month for 4 months, with the ₦100,000.00 still owed",
      ),
    ).toBeInTheDocument();
  });

  it("keep saying what was approved while the list is asked for again", async () => {
    world.approve.mockResolvedValue({ ...crafwell()[3]!, status: "ACTIVE" });
    const { rerender } = show();
    fireEvent.click(screen.getByRole("button", { name: "Approve loan" }));
    await screen.findByText("Kelechi Uzor's loan is approved");

    world.loans = [];
    world.loading = true;
    rerender(page());

    expect(
      screen.getByText("Kelechi Uzor's loan is approved"),
    ).toBeInTheDocument();
  });

  it("say why under the request when an approval is refused", async () => {
    world.approve.mockRejectedValue(
      new ApiError(409, "conflict", "That loan was already declined."),
    );
    show();
    fireEvent.click(screen.getByRole("button", { name: "Approve loan" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That loan was already declined.",
    );
    expect(leading("Kelechi Uzor").parentElement).toContainElement(
      screen.getByRole("alert"),
    );
  });

  it("ask for a reason before declining", async () => {
    world.decline.mockResolvedValue({});
    show();
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    const dialog = within(screen.getByRole("dialog"));
    const go = dialog.getByRole("button", { name: "Decline" });
    expect(go).toBeDisabled();
    fireEvent.change(dialog.getByRole("textbox"), {
      target: { value: "Not this quarter" },
    });
    fireEvent.click(go);

    await waitFor(() =>
      expect(world.decline).toHaveBeenCalledWith(
        "kelechi-1",
        "Not this quarter",
      ),
    );
  });

  it("can only be withdrawn by the person who asked", () => {
    world.loans = [
      loan({ employeeId: "me", employeeName: "Me Myself", status: "PENDING" }),
    ];
    show();

    expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Withdraw" }),
    ).toBeInTheDocument();
  });

  it("offer nothing to somebody who cannot decide", () => {
    world.canDecide = false;
    show();

    expect(requestFrom("Kelechi Uzor")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  });

  it("take no room when there are none", () => {
    world.loans = crafwell().filter((l) => l.status !== "PENDING");
    show();

    expect(screen.queryByText(/request|waiting/i)).toBeNull();
  });
});

describe("everybody repaying, one row a person", () => {
  it("lists the biggest balance first, and links to the loan", () => {
    show();

    expect(rows()).toHaveLength(2);
    expect(within(rows()[0]!).getByText("Joseph Ogbonna")).toBeInTheDocument();
    expect(
      within(rowFor("Joseph Ogbonna")).getByRole("link", {
        name: "Joseph Ogbonna",
      }),
    ).toHaveAttribute("href", "/payroll/loans/joseph-1");
  });

  it("prints what is left, what comes off a month, how far along and when it ends", () => {
    show();

    const ime = within(rowFor("Ime Dennis"));
    expect(ime.getByText("₦200,000.00")).toBeInTheDocument();
    expect(ime.getByText("₦40,000.00")).toBeInTheDocument();
    /* 600,000 to repay in the fixture, 200,000 of it left. */
    expect(ime.getByText("67%")).toBeInTheDocument();
    expect(ime.getByText("December 2026")).toBeInTheDocument();
    /* Their repaid loan is under Finished, not added in here. */
    expect(ime.queryByRole("button")).toBeNull();
  });

  it("opens the loan from anywhere on the row", () => {
    show();
    fireEvent.click(within(rowFor("Joseph Ogbonna")).getByText("Foreman"));

    expect(world.push).toHaveBeenCalledWith("/payroll/loans/joseph-1");
  });

  it("adds two running loans together, and opens to show each", () => {
    world.loans = [
      loan({ id: "a", reason: "Laptop", outstandingKobo: N(200_000) }),
      loan({
        id: "b",
        reason: "Rent",
        outstandingKobo: N(100_000),
        createdAt: "2026-07-01T10:00:00.000Z",
      }),
    ];
    show();

    expect(rows()).toHaveLength(1);
    expect(within(rows()[0]!).getByText("₦300,000.00")).toBeInTheDocument();
    /* Two loans to go to, so the name is not a link to either. */
    expect(within(rows()[0]!).queryByRole("link")).toBeNull();

    const button = screen.getByRole("button", {
      name: "Show Ime Dennis’s 2 loans",
    });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(rows()).toHaveLength(3);
    expect(
      within(rowFor("Laptop")).getByText("₦200,000.00"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Rent" })).toHaveAttribute(
      "href",
      "/payroll/loans/b",
    );
    fireEvent.click(button);
    expect(rows()).toHaveLength(1);
  });

  it("has no total of what is owed, and never says a loan was combined", () => {
    show();

    expect(
      screen.queryByText(/still owed|out of this month|in all/),
    ).toBeNull();
    expect(document.body.textContent).not.toMatch(/combin|consolidat/i);
  });

  it("says so in a line when nobody is", () => {
    world.loans = crafwell().filter((l) => l.status !== "ACTIVE");
    show();

    expect(screen.getByText("Nobody is repaying a loan.")).toBeInTheDocument();
  });
});

describe("loans that are over", () => {
  it("are a tab, saying how each ended", () => {
    world.loans = [
      ...crafwell(),
      loan({
        id: "no",
        employeeId: "e-no",
        employeeName: "Solomon Augustine",
        status: "DECLINED",
        decidedAt: "2026-09-02T10:00:00.000Z",
      }),
    ];
    show();
    fireEvent.click(screen.getByRole("tab", { name: /^Finished/ }));

    expect(rows()).toHaveLength(2);
    expect(
      within(rowFor("Solomon Augustine")).getByText("Declined"),
    ).toBeInTheDocument();
    const ime = within(rowFor("Ime Dennis"));
    expect(ime.getByText("Fully repaid")).toBeInTheDocument();
    expect(ime.getByText("₦180,000.00")).toBeInTheDocument();
    expect(ime.getByRole("link")).toHaveAttribute(
      "href",
      "/payroll/loans/ime-old",
    );
  });

  it("have no tab until there is one", () => {
    world.loans = [loan()];
    show();

    expect(screen.queryByRole("tab")).toBeNull();
  });
});

describe("search", () => {
  it("is not there for a list short enough to read", () => {
    show();
    expect(searchBox()).toBeNull();
  });

  it("narrows by name, case aside, or by staff number", () => {
    world.loans = crowd();
    show();
    expect(rows()).toHaveLength(10);

    fireEvent.change(searchBox()!, { target: { value: "dennis IME" } });
    expect(rows()).toHaveLength(1);
    expect(rowFor("Ime Dennis")).toBeInTheDocument();

    fireEvent.change(searchBox()!, { target: { value: "crf-0107" } });
    expect(rows()).toHaveLength(1);
    expect(rowFor("Joseph Ogbonna")).toBeInTheDocument();
  });

  it("finds a request too", () => {
    world.loans = crowd();
    show();
    fireEvent.change(searchBox()!, { target: { value: "kelechi" } });

    expect(leading("Kelechi Uzor")).toBeInTheDocument();
  });

  it("says so, and offers to clear it, when nobody matches", () => {
    world.loans = crowd();
    show();
    fireEvent.change(searchBox()!, { target: { value: "ime ogbonna" } });

    expect(screen.getByText("Nobody matches that")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(searchBox()).toHaveValue("");
    expect(rows()).toHaveLength(10);
  });
});

describe("asking for the book", () => {
  const lastAsked = () =>
    world.asked[world.asked.length - 1] as LoanListParams & { scope: string };

  it("asks for all of it at the API's page size, holding rows while it asks again", () => {
    show();

    expect(lastAsked()).toMatchObject({
      scope: "all",
      pageSize: 200,
      page: 1,
      keepPrevious: true,
    });
    expect(lastAsked().status).toBeUndefined();
  });

  it("does not send the search when the whole book is in hand", async () => {
    world.loans = crowd();
    show();
    fireEvent.change(searchBox()!, { target: { value: "ime" } });
    /* Past the pause a send would have waited for. */
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(world.asked.some((asked) => "q" in (asked as object))).toBe(false);
  });

  it("sends it as well when the book is bigger than one request", async () => {
    world.total = 450;
    show();
    expect(
      screen.getByText(
        "Showing the first 4 of 450 loans. Search to narrow it.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("1–200 of 450 loans")).toBeInTheDocument();

    fireEvent.change(searchBox()!, { target: { value: "  ime  " } });
    await waitFor(() => expect(lastAsked().q).toBe("ime"));
    expect(
      screen.getByText("Searching the first 4 of 450 loans."),
    ).toBeInTheDocument();
    /* Still filtered in the browser too, in case the server ignores it. */
    expect(within(table()).queryByText("Joseph Ogbonna")).toBeNull();
  });
});

describe("the way to add one", () => {
  it("is one button, in the header while there are loans", () => {
    show();
    expect(screen.getAllByRole("button", { name: "Add a loan" })).toHaveLength(
      1,
    );
  });

  it("is one button, in the middle, when there are none", () => {
    world.loans = [];
    show();

    expect(screen.getByText("Nobody has a staff loan")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add a loan" })).toHaveLength(
      1,
    );
  });
});

describe("somebody who cannot see the book", () => {
  beforeEach(() => {
    world.seeEverybody = false;
    world.canDecide = false;
    world.addsForOthers = false;
    world.loans = [
      loan({ id: "mine-1", employeeId: "me", reason: "Rent deposit" }),
      loan({
        id: "mine-2",
        employeeId: "me",
        reason: "Generator repair",
        status: "SETTLED",
        outstandingKobo: 0,
        completedAt: "2026-04-28T09:00:00.000Z",
      }),
      loan({ id: "theirs", employeeName: "Ime Dennis" }),
    ];
  });

  it("sees their own loan, and earlier ones under it", () => {
    show();

    const mine = screen.getByRole("region", { name: "Your loan" });
    expect(mine).toHaveTextContent("₦400,000.00Left to pay");
    expect(fact("Comes off pay")).toBe("₦100,000.00");
    expect(fact("Ends")).toBe("December 2026");
    expect(
      within(mine).getByRole("link", { name: "See every month" }),
    ).toHaveAttribute("href", "/payroll/loans/mine-1");
    expect(
      screen.getByRole("link", { name: "Generator repair" }),
    ).toHaveAttribute("href", "/payroll/loans/mine-2");
    expect(screen.queryByText("Ime Dennis")).toBeNull();
  });

  it("sees a request as waiting, can take it back, and is not asked to ask again", () => {
    world.loans = [
      loan({
        employeeId: "me",
        status: "PENDING",
        startPeriod: "2026-10-01",
        monthlyRepaymentKobo: N(100_000),
      }),
    ];
    show();

    const mine = screen.getByRole("region", { name: "Your request" });
    expect(mine).toHaveTextContent("₦600,000.00Waiting for approval");
    /* October is already paid, so it would start in November. */
    expect(fact("For")).toBe("Nov 2026 to Apr 2027");
    expect(
      within(mine).getByRole("button", { name: "Withdraw" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask for a loan" })).toBeNull();
  });

  it("asks from the middle of the page when they have none", () => {
    world.loans = [];
    show();

    expect(screen.getByText("You have no loan")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Ask for a loan" }),
    ).toHaveLength(1);
  });

  it("asks the store for their own and nobody else's", () => {
    show();

    expect(
      world.asked.every(
        (asked) => (asked as { scope: string }).scope === "mine",
      ),
    ).toBe(true);
    expect(searchBox()).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("still answers requests when that is their job", () => {
    world.canDecide = true;
    world.loans = [...(world.loans as ApiLoan[]), crafwell()[3]!];
    show();

    expect(
      within(leading("Kelechi Uzor")).getByRole("button", {
        name: "Approve loan",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Your loan" }),
    ).toBeInTheDocument();
  });
});
