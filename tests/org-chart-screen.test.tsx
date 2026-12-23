import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiDepartment, ApiOrgNode } from "@/lib/api/endpoints";

/**
 * The org chart's two views, and rearranging it without a mouse.
 *
 * What is proved: both views can be reached (a merge once kept the switch's state and lost the
 * switch, so the chart was unreachable and Arrange with it); Arrange is there for those who may use
 * it whatever the view; the menus make the same writes as a drag; a refusal is read in the dialog
 * with the choice still made; and a reader sees nothing they may not do or open.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/people/org-chart",
  useSearchParams: () => new URLSearchParams(),
}));
let held = new Set<string>();
vi.mock("@/lib/permissions", () => ({
  useCan: (key: string) => held.has(key),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, employeeId: "e-chidi" }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({
    title,
    subline,
    action,
  }: {
    title: string;
    subline?: React.ReactNode;
    action?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      <div data-testid="facts">{subline}</div>
      {action}
    </header>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

const api = vi.hoisted(() => ({
  orgChart: vi.fn(),
  tree: vi.fn(),
  assign: vi.fn(),
  move: vi.fn(),
  update: vi.fn(),
  archive: vi.fn(),
}));
vi.mock("@/lib/api/endpoints", async (original) => ({
  ...(await original<typeof import("@/lib/api/endpoints")>()),
  employees: { orgChart: api.orgChart },
  departments: {
    tree: api.tree,
    assign: api.assign,
    move: api.move,
    update: api.update,
    archive: api.archive,
  },
}));

const { OrgChartScreen } = await import("@/app/(app)/people/org-chart/chart");

const person = (
  id: string,
  name: string,
  department: string | null,
  reports: ApiOrgNode[] = [],
): ApiOrgNode => ({
  id,
  employeeNo: id.toUpperCase(),
  name,
  jobTitle: "Officer",
  department,
  workLocation: null,
  status: "ACTIVE",
  reports,
  totalBelow: reports.reduce((sum, one) => sum + 1 + one.totalBelow, 0),
});

const department = (
  id: string,
  name: string,
  over: Partial<ApiDepartment> = {},
): ApiDepartment =>
  ({
    id,
    name,
    parentId: null,
    headId: null,
    headName: null,
    costCentre: null,
    archived: false,
    depth: 0,
    directEmployees: 1,
    totalEmployees: 1,
    payrollKobo: null,
    children: [],
    ...over,
  }) as ApiDepartment;

function company(roots: ApiOrgNode[], tree: ApiDepartment[]) {
  const flat = (list: ApiDepartment[]): ApiDepartment[] =>
    list.flatMap((one) => [one, ...flat(one.children)]);
  api.orgChart.mockResolvedValue({ roots, covered: 0, detached: [] });
  api.tree.mockResolvedValue({ tree, flat: flat(tree), counts: {} });
}

const usual = () =>
  company(
    [
      person("e-ada", "Ada Obi", "Finance", [
        person("e-chidi", "Chidi Nwosu", "Finance"),
        person("e-bola", "Bola Ade", "Operations"),
      ]),
      person("e-new", "New Starter", null),
    ],
    [
      department("d-fin", "Finance", { headName: "Ada Obi", headId: "e-ada" }),
      department("d-ops", "Operations", {
        children: [
          department("d-log", "Logistics", { depth: 1, parentId: "d-ops" }),
        ],
      }),
    ],
  );

const mount = async () => {
  render(
    <ToastProvider>
      <OrgChartScreen />
    </ToastProvider>,
  );
  await screen.findByRole("radiogroup", { name: "How to draw the company" });
};

beforeEach(() => {
  vi.clearAllMocks();
  held = new Set(["MANAGE_SETTINGS", "EDIT_RECORDS", "VIEW_SALARIES"]);
  usual();
  for (const write of [api.assign, api.move, api.update, api.archive])
    write.mockResolvedValue({});
});

describe("two views of one company", () => {
  it("opens on the reporting lines when anybody has a manager, and switches to the departments", async () => {
    const user = userEvent.setup();
    await mount();
    expect(
      screen.getByRole("radio", { name: "Reporting lines" }),
    ).toBeChecked();
    expect(
      screen.getByRole("region", { name: /^Org chart/ }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Departments" }));
    expect(
      screen.getByRole("list", { name: "The company by department" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^Org chart/ })).toBeNull();
  });

  it("opens on the departments when nobody has a manager", async () => {
    company(
      [person("a", "Ada", "Finance"), person("b", "Bola", "Finance")],
      [department("d-fin", "Finance")],
    );
    await mount();
    expect(screen.getByRole("radio", { name: "Departments" })).toBeChecked();
  });

  it("says the company in one line, and leaves out what is nought", async () => {
    await mount();
    expect(screen.getByTestId("facts")).toHaveTextContent(
      "4 people3 departments1 not in a department2 without a manager",
    );
  });

  it("does not count the one person at the top as missing a manager", async () => {
    company(
      [person("a", "Ada", "Finance", [person("b", "Bola", "Finance")])],
      [department("d-fin", "Finance")],
    );
    await mount();
    expect(screen.getByTestId("facts")).not.toHaveTextContent("manager");
  });
});

describe("the departments", () => {
  const toDepartments = async () => {
    const user = userEvent.setup();
    await mount();
    await user.click(screen.getByRole("radio", { name: "Departments" }));
    return user;
  };

  it("start open in a small company, close from the keyboard, and say who leads them", async () => {
    const user = await toDepartments();
    const finance = screen.getByRole("button", { name: "Finance" });
    expect(finance).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Led by Ada Obi")).toBeInTheDocument();
    expect(screen.getByText("Chidi Nwosu")).toBeInTheDocument();
    finance.focus();
    await user.keyboard("{Enter}");
    expect(finance).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Chidi Nwosu")).not.toBeInTheDocument();
  });

  it("start closed in a large one, and a search opens the way to a match", async () => {
    company(
      [
        person(
          "boss",
          "The Boss",
          "Finance",
          Array.from({ length: 60 }, (_, i) =>
            person(`p${String(i)}`, `Person ${String(i)}`, "Finance"),
          ),
        ),
      ],
      [department("d-fin", "Finance", { totalEmployees: 61 })],
    );
    const user = await toDepartments();
    expect(screen.getByRole("button", { name: "Finance" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await user.click(screen.getByRole("button", { name: "Finance" }));
    expect(
      screen.getByRole("button", { name: "Show all 61 in Finance" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Finance" }));
    await user.type(screen.getByLabelText("Search the org chart"), "person 59");
    expect(screen.getByText("Person 59")).toBeInTheDocument();
    expect(screen.queryByText("Person 1")).not.toBeInTheDocument();
  });

  it("looks for a person with no department as well, and says when nobody matches", async () => {
    const user = await toDepartments();
    const box = screen.getByLabelText("Search the org chart");
    await user.type(box, "new starter");
    expect(screen.getByText("New Starter")).toBeInTheDocument();
    expect(screen.queryByText("Finance")).not.toBeInTheDocument();
    await user.clear(box);
    await user.type(box, "zzz");
    expect(screen.getByText("Nothing matches “zzz”.")).toBeInTheDocument();
  });
});

describe("arranging without a mouse", () => {
  const arrange = async () => {
    const user = userEvent.setup();
    await mount();
    await user.click(screen.getByRole("button", { name: "Arrange" }));
    return user;
  };
  const pick = async (
    user: ReturnType<typeof userEvent.setup>,
    who: string,
    item: string,
  ) => {
    await user.click(screen.getByRole("button", { name: `More for ${who}` }));
    await user.click(screen.getByRole("menuitem", { name: item }));
    return screen.getByRole("dialog");
  };

  it("is offered from the reporting lines too, and takes the reader to where it works", async () => {
    const user = await arrange();
    expect(screen.getByRole("radio", { name: "Departments" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(
      screen.queryByRole("button", { name: "More for Finance" }),
    ).not.toBeInTheDocument();
  });

  it("moves a person to the department chosen", async () => {
    const user = await arrange();
    const dialog = await pick(
      user,
      "New Starter",
      "Move to another department",
    );
    const button = within(dialog).getByRole("button", { name: "Move them" });
    expect(button).toBeDisabled();
    await user.selectOptions(
      within(dialog).getByLabelText("Department"),
      "Operations",
    );
    await user.click(button);
    await waitFor(() =>
      expect(api.assign).toHaveBeenCalledWith("d-ops", ["e-new"]),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("moves a department, never into itself or what is under it", async () => {
    const user = await arrange();
    const dialog = await pick(user, "Operations", "Move it");
    expect(
      within(dialog)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Nothing, it is a top-level department", "Finance"]);
    await user.selectOptions(
      within(dialog).getByLabelText("Inside"),
      "Finance",
    );
    await user.click(within(dialog).getByRole("button", { name: "Move it" }));
    await waitFor(() =>
      expect(api.move).toHaveBeenCalledWith("d-ops", "d-fin"),
    );
  });

  it("opens on who leads it now, and offers only the people in it", async () => {
    const user = await arrange();
    const dialog = await pick(user, "Finance", "Choose who leads it");
    const box = within(dialog).getByLabelText("Head of department");
    expect(box).toHaveValue("e-ada");
    expect(within(dialog).getAllByRole("option")).toHaveLength(3);
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    await user.selectOptions(box, "e-chidi");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith("d-fin", { headId: "e-chidi" }),
    );
  });

  it("asks before hiding, and keeps the server's refusal in the dialog", async () => {
    api.archive.mockRejectedValue(
      new ApiError(409, "conflict", "2 people are still in Finance."),
    );
    const user = await arrange();
    const dialog = await pick(user, "Finance", "Hide it");
    expect(api.archive).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Hide it" }));
    expect(
      await within(dialog).findByText("2 people are still in Finance."),
    ).toBeInTheDocument();
    expect(api.archive).toHaveBeenCalledWith("d-fin");
  });

  it("is only the half somebody may do", async () => {
    held = new Set(["EDIT_RECORDS"]);
    await arrange();
    expect(
      screen.getByRole("button", { name: "More for Chidi Nwosu" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More for Finance" }),
    ).not.toBeInTheDocument();
  });

  it("is not there for somebody who may do neither, who opens nobody's record but their own", async () => {
    held = new Set();
    const user = userEvent.setup();
    await mount();
    expect(screen.queryByRole("button", { name: "Arrange" })).toBeNull();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["Chidi Nwosu"],
    );
    await user.click(screen.getByRole("radio", { name: "Departments" }));
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["Chidi Nwosu"],
    );
  });
});
