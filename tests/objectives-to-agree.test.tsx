import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiGoal } from "@/lib/api/performance";
import { ApiError } from "@/lib/api/client";
import { approvalWords, groupQueue } from "@/lib/performance/objective-queue";

/**
 * The "To agree" queue: one objective at a time, agree it or decline it.
 *
 * - Grouped by department, with no search, filter or sentence of rules.
 * - What agreeing means is on every one, above the button that does it, because
 *   agreeing is one press.
 * - Two answers. Decline needs feedback, and is the API's send-back, so the
 *   owner can change it and send it again; the terminal refusal is not offered.
 */

const state = vi.hoisted(() => ({
  queue: [] as ApiGoal[],
  loading: false,
  couldHaveQueue: true,
  agree: vi.fn(),
  sendBack: vi.fn(),
  reject: vi.fn(),
  reload: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/performance/kpis",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useObjectiveApprovals: () => ({
    queue: state.queue,
    loading: state.loading,
    error: null,
    source: "api",
    couldHaveQueue: state.couldHaveQueue,
    reload: state.reload,
  }),
  useObjectiveMutations: () => ({
    agree: state.agree,
    sendBack: state.sendBack,
    reject: state.reject,
  }),
}));
vi.mock("@/lib/store/features", () => ({
  useFeatures: () => ({ appraisals: true, loading: false, projects: false }),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({
    employees: [],
    people: [
      { id: "ada", fullName: "Ada Eze", departmentId: "fin" },
      { id: "tunde", fullName: "Tunde Bello", departmentId: "sales" },
    ],
    loading: false,
  }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "fin", name: "Finance" },
      { id: "sales", name: "Sales" },
    ],
  }),
  useHeadedDepartmentIds: () => new Set<string>(),
}));
vi.mock("@/lib/store/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/session")>()),
  useSession: () => ({ employeeId: "me", actingId: "me", isConnected: true }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/components/performance/completed-work", () => ({
  CompletedWork: () => null,
}));

const { ObjectivesToAgree } =
  await import("@/app/(app)/performance/kpis/to-agree");

const goal = (over: Partial<ApiGoal> & { id: string }): ApiGoal =>
  ({
    title: over.id,
    description: null,
    ownerId: null,
    ownerName: null,
    departmentId: null,
    departmentName: null,
    level: "personal",
    companyWide: false,
    parentId: null,
    parentTitle: null,
    status: "ON_TRACK",
    progress: 0,
    measuredProgress: null,
    keyResults: [],
    approval: "AWAITING_APPROVAL",
    approvalLabel: "Waiting to be agreed",
    approvalNote: null,
    revisionCount: 0,
    submittedAt: "2026-11-20T09:00:00.000Z",
    reviewCycleId: "c-q4",
    reviewCycleName: "Q4 Appraisal",
    dueQuarter: "2026-Q4",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...over,
  }) as ApiGoal;

const RECON = goal({
  id: "recon",
  title: "Reconcile the bank daily",
  description: "Every account, every working day.",
  ownerId: "ada",
  ownerName: "Ada Eze",
  keyResults: [
    {
      id: "kr-1",
      label: "Days reconciled",
      kind: "NUMBER",
      unit: "days",
      startValue: "0",
      targetValue: "20",
      currentValue: "4",
      lowerIsBetter: false,
      met: false,
      lastReadAt: "2026-11-18T00:00:00.000Z",
    } as unknown as ApiGoal["keyResults"][number],
  ],
});
const CALLS = goal({
  id: "calls",
  title: "Call twenty customers",
  ownerId: "tunde",
  ownerName: "Tunde Bello",
  reviewCycleId: null,
  reviewCycleName: null,
  dueQuarter: "2027-Q1",
});
const CLOSE = goal({
  id: "close",
  title: "Close the books in five days",
  level: "department",
  departmentId: "fin",
  departmentName: "Finance",
});

beforeEach(() => {
  state.queue = [RECON, CALLS, CLOSE];
  state.loading = false;
  state.couldHaveQueue = true;
  state.agree = vi.fn().mockResolvedValue({});
  state.sendBack = vi.fn().mockResolvedValue({});
  state.reject = vi.fn().mockResolvedValue({});
  state.reload = vi.fn();
});

const show = () => {
  const user = userEvent.setup();
  const views = (waiting: number) => <p>{`waiting ${String(waiting)}`}</p>;
  const queue = () => (
    <ObjectivesToAgree
      views={views}
      approvals={{
        queue: state.queue,
        loading: state.loading,
        error: null,
        source: "api",
        couldHaveQueue: state.couldHaveQueue,
        reload: state.reload,
      }}
    />
  );
  return { user, ...render(queue()) };
};
const rows = () =>
  [...document.querySelectorAll("[data-queue-row]")].map(
    (row) => row.getAttribute("data-queue-row") ?? "",
  );
const pane = () =>
  document.querySelector("[data-queue-pane]") as unknown as HTMLElement;

describe("the queue", () => {
  it("opens on the first one, grouped by department, with no search or filter", () => {
    show();
    /* A personal objective sits under its owner's department. */
    expect(rows()).toEqual(["recon", "close", "calls"]);
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(expect.arrayContaining(["Finance", "Sales"]));
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByText("waiting 3")).toBeInTheDocument();
    expect(
      within(pane()).getByRole("heading", { name: /Reconcile the bank daily/ }),
    ).toBeInTheDocument();
  });

  it("shows what it says, its target with where it stands, and what agreeing means", () => {
    show();
    const open = within(pane());
    expect(
      open.getByText("Every account, every working day."),
    ).toBeInTheDocument();
    expect(open.getByText("Days reconciled")).toBeInTheDocument();
    expect(open.getByText("20 days")).toBeInTheDocument();
    expect(open.getByText("4 days")).toBeInTheDocument();
    expect(pane()).toHaveTextContent(
      "Once agreed it is fixed, and Ada Eze will be judged on it in Q4 Appraisal. Progress can still change; changing the objective needs it reopened, with who and why recorded.",
    );
  });

  it("says a target already met is worth a second look", () => {
    const [target] = RECON.keyResults;
    state.queue = [
      {
        ...RECON,
        keyResults: [{ ...target!, currentValue: "21", met: true }],
      },
    ];
    show();
    expect(within(pane()).getByText(/already met/)).toBeInTheDocument();
  });

  it("offers two answers and nothing that ends it", () => {
    show();
    expect(
      within(pane()).getByRole("button", { name: /^Agree/ }),
    ).toBeInTheDocument();
    expect(
      within(pane()).getByRole("button", { name: /^Decline/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /refuse|reject/i }),
    ).not.toBeInTheDocument();
  });

  it("agrees, moves to the next one, and keeps the last in sight", async () => {
    const { user } = show();
    await user.click(within(pane()).getByRole("button", { name: /^Agree/ }));
    expect(state.agree).toHaveBeenCalledWith("recon");
    expect(rows()).toEqual(["close", "calls"]);
    expect(
      within(pane()).getByRole("heading", {
        name: /Close the books in five days/,
      }),
    ).toBeInTheDocument();
    const decided = screen.getByRole("region", { name: "Just decided" });
    expect(decided).toHaveTextContent("Reconcile the bank daily");
    expect(decided).toHaveTextContent("Agreed");
  });

  it("says the server's refusal beside the button, and stays", async () => {
    state.agree = vi
      .fn()
      .mockRejectedValue(new ApiError(409, "CONFLICT", "It was withdrawn."));
    const { user } = show();
    await user.click(within(pane()).getByRole("button", { name: /^Agree/ }));
    expect(within(pane()).getByRole("alert")).toHaveTextContent(
      "It was withdrawn.",
    );
    expect(rows()).toHaveLength(3);
  });
});

describe("Decline", () => {
  const decline = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(within(pane()).getByRole("button", { name: /^Decline/ }));
    return screen.getByRole("dialog");
  };

  it("needs written feedback, and sends it back rather than refusing it", async () => {
    const { user } = show();
    const dialog = await decline(user);
    const confirm = within(dialog).getByRole("button", { name: "Decline" });
    if (!confirm.hasAttribute("disabled")) await user.click(confirm);
    expect(state.sendBack).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole("textbox"), "Say which accounts.");
    await user.click(confirm);
    expect(state.sendBack).toHaveBeenCalledWith("recon", "Say which accounts.");
    expect(state.reject).not.toHaveBeenCalled();
    expect(
      screen.getByRole("region", { name: "Just decided" }),
    ).toHaveTextContent("Declined");
  });

  it("keeps the dialog and the feedback when the server refuses", async () => {
    state.sendBack = vi
      .fn()
      .mockRejectedValue(new ApiError(409, "CONFLICT", "It was withdrawn."));
    const { user } = show();
    const dialog = await decline(user);
    await user.type(within(dialog).getByRole("textbox"), "Say which accounts.");
    await user.click(within(dialog).getByRole("button", { name: "Decline" }));
    expect(within(dialog).getByRole("textbox")).toHaveValue(
      "Say which accounts.",
    );
    expect(dialog).toHaveTextContent("It was withdrawn.");
    expect(rows()).toHaveLength(3);
  });
});

describe("the end of it", () => {
  it("says nothing is waiting, once", () => {
    state.queue = [];
    show();
    expect(
      screen.getByRole("heading", { name: /nothing.*(waiting|to agree)/i }),
    ).toBeInTheDocument();
  });
});

describe("the rules, as data", () => {
  it("calls a sent-back objective Declined, in one word", () => {
    expect(
      approvalWords({ approval: "NEEDS_REVISION", approvalLabel: "Sent back" }),
    ).toBe("Declined");
    expect(approvalWords({ approval: "AGREED", approvalLabel: "Agreed" })).toBe(
      "Agreed",
    );
  });

  it("puts each objective under one department, and the company's under its own", () => {
    const owners = new Map([
      ["ada", "fin"],
      ["tunde", null],
    ]);
    const names = new Map([["fin", "Finance"]]);
    const company = goal({ id: "grow", level: "company" });
    expect(
      groupQueue([RECON, CALLS, CLOSE, company], owners, names).map((one) => [
        one.name,
        one.goals.map((each) => each.id),
      ]),
    ).toEqual([
      ["Whole company", ["grow"]],
      ["Finance", ["recon", "close"]],
      ["No department", ["calls"]],
    ]);
  });
});
