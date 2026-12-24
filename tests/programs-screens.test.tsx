import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { programRollup } from "@/lib/projects/programs";
import {
  NOW,
  WHO,
  actorOf,
  fakeProgramActions,
  people,
  programHooks,
  scene,
  viewerOf,
  type Who,
} from "./programs-fixture";

/**
 * The program screens, for the people the rules are about.
 *
 * What is proved is what each person is *shown* and which call a control makes:
 * tabs and buttons that exist only for the people the API lets use them (absent,
 * not greyed out), a plain sentence for somebody who can only read, and the
 * choices on the New program form. The rules behind the numbers are in
 * `projects-programs-engine.test.ts`.
 */

let who: Who = WHO.hr;
let search = new URLSearchParams();
const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useSearchParams: () => search,
  usePathname: () => "/projects/programs",
  useRouter: () => ({ push, replace, back: vi.fn() }),
}));

const pushToast = vi.fn();
vi.mock("@/components/ui", async (original) => ({
  ...(await original<typeof import("@/components/ui")>()),
  useToast: () => ({ push: pushToast }),
}));

let actions = fakeProgramActions();
/** A program with this many people on its list, instead of the engine's three. */
let crowd = 0;
vi.mock("@/lib/store/programs", async () => {
  const fixture = await import("./programs-fixture");
  const hooks = fixture.programHooks(() => who);
  return {
    ...hooks,
    useProgramActions: () => actions,
    useProgramPeople: (id: string, enabled: boolean) => {
      if (crowd === 0) return hooks.useProgramPeople(id, enabled);
      return {
        status: "ready" as const,
        error: null,
        reload: vi.fn(),
        data: {
          lead: { id: "lead", name: "Halima Sani" },
          total: crowd,
          capped: false,
          people: Array.from({ length: crowd }, (_, i) => ({
            employeeId: `e${i}`,
            name: `Person ${String(i + 1).padStart(3, "0")}`,
            jobTitle: i % 2 === 0 ? "Analyst" : "Driver",
            departmentId: null,
            departmentName: null,
            level: "READ" as const,
          })),
        },
      };
    },
  };
});

vi.mock("@/lib/store/projects", () => ({
  useCreateProject: () => vi.fn(),
  useProjectActions: () => ({ archiveProject: vi.fn() }),
}));

vi.mock("@/lib/store/project-session", async () => {
  const fixture = await import("./programs-fixture");
  return {
    useProjectsGate: () => ({ enabled: true, loading: false }),
    usePeople: () => fixture.people,
    useProjectActor: () => fixture.actorOf(who),
  };
});

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: false, actingId: who.id }),
  useOrgTimezone: () => "Africa/Lagos",
}));

vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "d-eng", name: "Engineering", archived: false },
      { id: "d-fin", name: "Finance", archived: false },
    ],
    reload: () => {},
  }),
}));

/* The department field has its own tests; here it is a plain select. */
vi.mock("@/components/projects/department-field", () => ({
  DepartmentField: ({
    value,
    onChange,
    onAdded,
    error,
  }: {
    value: string;
    onChange: (id: string) => void;
    onAdded?: (department: { id: string; name: string }) => void;
    error?: string;
  }) => (
    <>
      <label>
        Department
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose a department</option>
          <option value="d-eng">Engineering</option>
          <option value="d-fin">Finance</option>
          <option value="d-ops">Operations</option>
        </select>
        {error ? <span>{error}</span> : null}
      </label>
      {/* What the real field does after adding one: tell, then choose. */}
      <button
        type="button"
        onClick={() => {
          onAdded?.({ id: "d-ops", name: "Operations" });
          onChange("d-ops");
        }}
      >
        Add Operations
      </button>
    </>
  ),
}));

/* The picker has its own tests; here it is a plain select, so a person can be chosen. */
vi.mock("@/components/projects/person", () => ({
  PersonPicker: ({
    value,
    onChange,
    exclude = [],
    "aria-label": label,
  }: {
    value: string;
    onChange: (id: string) => void;
    exclude?: string[];
    "aria-label"?: string;
  }) => (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Choose a person</option>
      {people.people
        .filter((p) => !exclude.includes(p.id))
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </select>
  ),
}));

const { ProgramsScreen } =
  await import("@/app/(app)/projects/programs/programs-screen");
const { ProgramScreen } =
  await import("@/app/(app)/projects/programs/[id]/program-screen");

beforeEach(() => {
  crowd = 0;
  who = WHO.hr;
  search = new URLSearchParams();
  actions = fakeProgramActions();
  push.mockClear();
  replace.mockClear();
  pushToast.mockClear();
});

const tabs = () =>
  Array.from(document.querySelectorAll("nav.scroll-x a")).map(
    (a) => a.textContent,
  );

/* ------------------------------------------------------------ the index -- */

describe("the Programs index", () => {
  it("shows HR a row per program, the Unassigned bucket, and a way to start one", () => {
    render(<ProgramsScreen />);
    expect(screen.getByText("Operations")).toBeInTheDocument();
    expect(screen.getByText("Technology")).toBeInTheDocument();
    expect(screen.getByText("Unassigned")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New program" }),
    ).toBeInTheDocument();
  });

  /** The row a program is on. */
  const row = (name: string) =>
    screen.getByRole("link", { name }).closest("tr")!;

  it("says who leads each program and how many projects it has, and opens it", async () => {
    render(<ProgramsScreen />);
    expect(screen.getByRole("link", { name: "Operations" })).toHaveAttribute(
      "href",
      "/projects/programs/pg-ops",
    );
    const operations = row("Operations");
    expect(
      within(operations).getByRole("cell", { name: "Halima Sani" }),
    ).toBeInTheDocument();
    expect(
      within(operations).getByRole("cell", { name: "2" }),
    ).toBeInTheDocument();
    /* The whole row opens it, not only its name. */
    await userEvent.click(
      within(operations).getByRole("cell", { name: "Halima Sani" }),
    );
    expect(push).toHaveBeenCalledWith("/projects/programs/pg-ops");
  });

  it("shows a reader only the program they have, with no button to start one and no Unassigned", () => {
    who = WHO.read;
    render(<ProgramsScreen />);
    expect(screen.getByText("Operations")).toBeInTheDocument();
    expect(screen.queryByText("Technology")).not.toBeInTheDocument();
    expect(screen.queryByText("Unassigned")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "New program" }),
    ).not.toBeInTheDocument();
  });

  it("does not tell a reader how many people are on the list, which is not theirs to see", () => {
    who = WHO.read;
    render(<ProgramsScreen />);
    expect(row("Operations")).not.toHaveTextContent(/\d+ (people|person)/);
  });

  it("tells somebody with no programs so, plainly, and does not offer to start one", () => {
    who = WHO.outsider;
    render(<ProgramsScreen />);
    expect(screen.getByText("No programs yet")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "New program" }),
    ).not.toBeInTheDocument();
  });

  it("draws no search over a list this short", () => {
    render(<ProgramsScreen />);
    expect(screen.queryByLabelText(/search programs/i)).toBeNull();
  });

  it("finds a program by its lead, from the address, and keeps the search there", async () => {
    search = new URLSearchParams("q=adaeze");
    render(<ProgramsScreen />);
    expect(screen.getByText("Technology")).toBeInTheDocument();
    expect(screen.queryByText("Operations")).toBeNull();
    await userEvent.type(screen.getByLabelText(/search programs/i), "x");
    expect(replace).toHaveBeenCalled();
  });
});

/* ------------------------------------------------- the New program form -- */

describe("New program", () => {
  async function open() {
    render(<ProgramsScreen />);
    await userEvent.click(screen.getByRole("button", { name: "New program" }));
    return screen.getByRole("dialog");
  }

  it("asks for a name before it does anything", async () => {
    const dialog = await open();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Create program" }),
    );
    expect(
      within(dialog).getByText("Give the program a name."),
    ).toBeInTheDocument();
    expect(actions.createProgram).not.toHaveBeenCalled();
  });

  it("starts with the creator as lead and the department's people as nobody", async () => {
    const dialog = await open();
    expect(within(dialog).getByLabelText("Lead")).toHaveValue("p-05");
    /* The level is asked only once a department is chosen, and starts at nobody. */
    expect(within(dialog).queryByLabelText(/^Access for people in/)).toBeNull();
    await userEvent.selectOptions(
      within(dialog).getByLabelText(/^Department/),
      "d-eng",
    );
    const access = within(dialog).getByLabelText(
      "Access for people in Engineering",
    );
    expect(access).toHaveValue("none");
    expect(access).toHaveTextContent("None for now");
  });

  it("will not make a program without a department", async () => {
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText(/^Name/), "Finance");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Create program" }),
    );
    expect(
      within(dialog).getByText("Choose a department."),
    ).toBeInTheDocument();
    expect(actions.createProgram).not.toHaveBeenCalled();
  });

  it("uses a department added from the form, before its list has heard of it", async () => {
    /* The dialog's own department list never learns of Operations here, as it
       would not until its reload lands: the program is still made in it. */
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText(/^Name/), "Ops");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add Operations" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Create program" }),
    );
    expect(within(dialog).queryByText("Choose a department.")).toBeNull();
    expect(actions.createProgram).toHaveBeenCalledWith(
      expect.objectContaining({
        departmentId: "d-ops",
        departmentName: "Operations",
      }),
      expect.anything(),
    );
  });

  it("says how many a level would add now, and who is not added later", async () => {
    const dialog = await open();
    await userEvent.selectOptions(
      within(dialog).getByLabelText(/^Department/),
      "d-eng",
    );
    expect(dialog).not.toHaveTextContent(/3 people/);
    await userEvent.selectOptions(
      within(dialog).getByLabelText("Access for people in Engineering"),
      "WRITE",
    );
    expect(dialog).toHaveTextContent(
      "3 people now. People who join later are not added.",
    );
  });

  it("makes the program and adds nobody when no level is chosen", async () => {
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText(/^Name/), "Finance");
    await userEvent.selectOptions(
      within(dialog).getByLabelText(/^Department/),
      "d-fin",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Create program" }),
    );
    await waitFor(() => expect(actions.createProgram).toHaveBeenCalled());
    expect(actions.createProgram.mock.calls[0]![0]).toMatchObject({
      name: "Finance",
      departmentId: "d-fin",
      leadId: "p-05",
    });
    expect(actions.addDepartment).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/projects/programs/pg-new"),
    );
  });

  it("adds the department at the chosen level, once, and names it in the call", async () => {
    const dialog = await open();
    await userEvent.type(
      within(dialog).getByLabelText(/^Name/),
      "Engineering ops",
    );
    await userEvent.selectOptions(
      within(dialog).getByLabelText(/^Department/),
      "d-eng",
    );
    await userEvent.selectOptions(
      within(dialog).getByLabelText("Access for people in Engineering"),
      "READ",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Create program" }),
    );
    await waitFor(() => expect(actions.addDepartment).toHaveBeenCalled());
    const [program, department, level, ids] = actions.addDepartment.mock
      .calls[0]! as unknown as [
      { id: string },
      { id: string },
      string,
      string[],
    ];
    expect(program.id).toBe("pg-new");
    expect(department.id).toBe("d-eng");
    expect(level).toBe("READ");
    /* The lead is p-05, who is not in Engineering; all three of its people are added. */
    expect([...ids].sort()).toEqual(["p-01", "p-03", "p-09"]);
  });

  it("shows a name somebody has beside the name, not in a toast", async () => {
    actions.createProgram.mockResolvedValueOnce({
      ok: false,
      message: "Another program is already called Operations.",
      error: new Error("x"),
    } as never);
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText(/^Name/), "Operations");
    await userEvent.selectOptions(
      within(dialog).getByLabelText(/^Department/),
      "d-eng",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Create program" }),
    );
    expect(
      await within(dialog).findByText(
        "Another program is already called Operations.",
      ),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------ the page -- */

describe("a program's page", () => {
  it("names the row of tabs, so it is not a second unnamed navigation", () => {
    who = WHO.lead;
    render(<ProgramScreen id="pg-ops" />);
    const named = screen.getByRole("navigation", {
      name: "Operations sections",
    });
    expect(
      within(named).getByRole("link", { name: "Tasks" }),
    ).toBeInTheDocument();
    /* Every navigation on the page has a name. */
    for (const nav of screen.getAllByRole("navigation")) {
      expect(nav).toHaveAccessibleName();
    }
  });

  it("keeps the way back, and the colour swatches, 40px or more on a phone", () => {
    who = WHO.lead;
    search = new URLSearchParams("view=settings");
    render(<ProgramScreen id="pg-ops" />);
    expect(screen.getByRole("link", { name: /^Back to / }).className).toContain(
      "min-h-10",
    );
    const swatch = screen.getAllByRole("radio", { hidden: true })[0]!;
    expect(swatch.className).toContain("max-sm:size-10");
  });

  it("offers its lead every tab", () => {
    who = WHO.lead;
    render(<ProgramScreen id="pg-ops" />);
    expect(tabs()).toEqual(["Overview", "Tasks", "Timeline", "People"]);
  });

  /** The menu beside the name, or null where there is none. */
  async function headerMenu() {
    const trigger = screen.queryByRole("button", {
      name: /^More actions for Operations/,
    });
    if (!trigger) return null;
    await userEvent.click(trigger);
    return screen.getAllByRole("menuitem").map((el) => el.textContent?.trim());
  }

  it("gives its lead a menu to edit and archive it", async () => {
    who = WHO.lead;
    render(<ProgramScreen id="pg-ops" />);
    expect(await headerMenu()).toEqual(["Edit program", "Archive program"]);
  });

  it.each(["read", "write", "projectOnly"] as const)(
    "gives no menu, no People and no edit form to %s, even from an old link",
    async (person) => {
      who = WHO[person];
      search = new URLSearchParams("view=settings");
      render(<ProgramScreen id="pg-ops" />);
      expect(await headerMenu()).toBeNull();
      expect(tabs()).not.toContain("People");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.querySelector("[aria-current=page]")?.textContent).toBe(
        "Overview",
      );
    },
  );

  it("lands an old Projects link on the Overview, where the projects are", () => {
    who = WHO.lead;
    search = new URLSearchParams("view=projects");
    render(<ProgramScreen id="pg-ops" />);
    expect(document.querySelector("[aria-current=page]")?.textContent).toBe(
      "Overview",
    );
    expect(
      screen.getByRole("link", { name: "Content calendar" }),
    ).toHaveAttribute("href", "/projects/pj-cnt");
  });

  it("leaves People off for a reader, and says what they have", () => {
    who = WHO.read;
    render(<ProgramScreen id="pg-ops" />);
    expect(tabs()).toEqual(["Overview", "Tasks", "Timeline"]);
    expect(
      screen.getByText(
        "You can read this program, but you can't change it. Ask its lead for read and write access.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "New project" }),
    ).not.toBeInTheDocument();
  });

  it("gives read and write people the work tabs but not the management ones", () => {
    who = WHO.write;
    render(<ProgramScreen id="pg-ops" />);
    expect(tabs()).toEqual(["Overview", "Tasks", "Timeline"]);
    expect(
      screen.queryByText(/but you can't change it/),
    ).not.toBeInTheDocument();
  });

  it("says a project-only member sees what they are on and no more", () => {
    who = WHO.projectOnly;
    render(<ProgramScreen id="pg-ops" />);
    expect(
      screen.getByText(
        /You can see the tasks and projects you are on in this program/,
      ),
    ).toBeInTheDocument();
  });

  it("says how much is left, from the rollup", () => {
    who = WHO.lead;
    render(<ProgramScreen id="pg-ops" />);
    /* However many tasks the demo's two Operations projects hold. */
    const open = programRollup(scene, viewerOf(WHO.lead), "pg-ops", NOW)!.totals
      .open;
    expect(
      screen.getByRole("link", { name: `${open} tasks left` }),
    ).toHaveAttribute(
      "href",
      "/projects/programs/pg-ops?view=tasks&bucket=open",
    );
  });

  it("lists a project-only member's one project, and not its sibling", () => {
    who = WHO.projectOnly;
    render(<ProgramScreen id="pg-ops" />);
    expect(screen.getByText("Content calendar")).toBeInTheDocument();
    expect(screen.queryByText("HR onboarding")).not.toBeInTheDocument();
  });

  it("falls back to the Overview for a tab the person is not offered", () => {
    who = WHO.read;
    search = new URLSearchParams("view=people");
    render(<ProgramScreen id="pg-ops" />);
    expect(
      screen.getAllByRole("link", { name: /tasks? left$/ })[0],
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "What each level can do" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add people" }),
    ).not.toBeInTheDocument();
  });

  it("opens the tab the address names, for somebody who is offered it", () => {
    who = WHO.lead;
    search = new URLSearchParams("view=board");
    render(<ProgramScreen id="pg-ops" />);
    expect(
      screen.getByRole("region", { name: "Not started" }),
    ).toBeInTheDocument();
  });

  it("says a program is not here for somebody who cannot see it, as for one that is gone", () => {
    who = WHO.outsider;
    render(<ProgramScreen id="pg-ops" />);
    expect(screen.getByText("This program is not here")).toBeInTheDocument();
  });

  it("opens the bucket of projects in no program for a manager of one", () => {
    who = WHO.hr;
    render(<ProgramScreen id="unassigned" />);
    expect(
      screen.getByRole("heading", { name: "Unassigned" }),
    ).toBeInTheDocument();
    expect(tabs()).toEqual(["Overview", "Tasks"]);
    expect(screen.getByText("Office move")).toBeInTheDocument();
    expect(screen.queryByText("Content calendar")).not.toBeInTheDocument();
  });
});

/* ---------------------------------------------------------------- people -- */

describe("a program's people", () => {
  const open = () => {
    who = WHO.lead;
    search = new URLSearchParams("view=people");
    render(<ProgramScreen id="pg-ops" />);
  };
  const menus = () =>
    screen.getAllByRole("button", { name: /^More actions for (?!Operations)/ });
  const menuOf = (name: string) =>
    userEvent.click(
      screen.getByRole("button", { name: `More actions for ${name}` }),
    );
  const SEARCH =
    "Search the people with access by name, job or department" as const;

  it("draws fifty people at a time, with a search over all of them", async () => {
    crowd = 400;
    open();
    expect(menus()).toHaveLength(50);
    expect(screen.getByText("Showing 50 of 400 people")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(menus()).toHaveLength(100);
    /* The search looks through everybody, not only who is drawn. */
    await userEvent.type(screen.getByLabelText(SEARCH), "Person 399");
    expect(menus()).toHaveLength(1);
    expect(screen.getByText("Person 399")).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText(SEARCH));
    await userEvent.type(screen.getByLabelText(SEARCH), "nobody called this");
    expect(screen.getByText("Nobody matches.")).toBeInTheDocument();
  });

  it("offers no search and no footer for a small list", () => {
    crowd = 11;
    open();
    expect(menus()).toHaveLength(11);
    expect(screen.queryByLabelText(SEARCH)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
  });

  it("says what each level can do, in one plain sentence each", async () => {
    open();
    /* One info tooltip; the sentences are in its text. */
    await userEvent.click(
      screen.getByRole("button", { name: "What each level can do" }),
    );
    expect(
      await screen.findByText(
        /Can see every project, task and comment in it\. Cannot change anything\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Manages the program/)).toBeInTheDocument();
  });

  it("lists the lead and everybody with a level", () => {
    open();
    const table = screen.getByRole("table", { name: "People in Operations" });
    const accessOf = (name: string) =>
      within(within(table).getByText(name).closest("tr")!)
        .getAllByRole("cell")
        .at(-2)!.textContent;
    expect(accessOf("Halima Sani")).toBe("Lead");
    expect(accessOf("Grace Effiong")).toBe("Read and write");
    expect(accessOf("Musa Ibrahim")).toBe("Read");
    /* The lead is changed by editing the program, so their row has no menu. */
    expect(
      screen.queryByRole("button", { name: "More actions for Halima Sani" }),
    ).toBeNull();
  });

  it("changes a level at once, naming the person and the program", async () => {
    open();
    await menuOf("Musa Ibrahim");
    expect(
      screen.queryByRole("menuitem", { name: "Change to read only" }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Change to read and write" }),
    );
    expect(actions.setLevel).toHaveBeenCalledWith(
      expect.objectContaining({ id: "pg-ops" }),
      { employeeId: "p-07", name: "Musa Ibrahim" },
      "WRITE",
    );
  });

  it("asks before it removes somebody, and says what that means", async () => {
    open();
    await menuOf("Musa Ibrahim");
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Remove from program" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Remove Musa Ibrahim?");
    expect(dialog).toHaveTextContent("unless they are a member of one");
    expect(actions.removePerson).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove" }),
    );
    await waitFor(() =>
      expect(actions.removePerson).toHaveBeenCalledWith(
        expect.objectContaining({ id: "pg-ops" }),
        { employeeId: "p-07", name: "Musa Ibrahim" },
      ),
    );
  });

  describe("adding", () => {
    async function openAdd() {
      open();
      await userEvent.click(screen.getByRole("button", { name: "Add people" }));
      return screen.getByRole("dialog", { name: "Add people" });
    }
    const list = async (dialog: HTMLElement) => {
      await userEvent.click(
        within(dialog).getByRole("combobox", { name: /Person or department/ }),
      );
      return within(dialog).getAllByRole("option");
    };
    async function choose(dialog: HTMLElement, name: RegExp) {
      const option = (await list(dialog)).find((o) =>
        name.test(o.textContent ?? ""),
      )!;
      await userEvent.click(option);
    }

    it("leaves the lead and people already on it out of the choices", async () => {
      const dialog = await openAdd();
      const names = (await list(dialog)).map((o) => o.textContent);
      expect(names.some((n) => /Adaeze Okonkwo/.test(n ?? ""))).toBe(true);
      expect(names.some((n) => /Halima Sani/.test(n ?? ""))).toBe(false);
      expect(names.some((n) => /Musa Ibrahim/.test(n ?? ""))).toBe(false);
    });

    it("says what is missing, and asks the API for nothing", async () => {
      const dialog = await openAdd();
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Add" }),
      );
      expect(
        within(dialog).getByText("Choose a person or a department."),
      ).toBeInTheDocument();
      expect(actions.addPeople).not.toHaveBeenCalled();
    });

    it("adds one person, to read unless something else is chosen", async () => {
      const dialog = await openAdd();
      await choose(dialog, /Chidi Nwosu/);
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Add 1 person" }),
      );
      await waitFor(() =>
        expect(actions.addPeople).toHaveBeenCalledWith(
          expect.objectContaining({ id: "pg-ops" }),
          ["p-03"],
          "READ",
          expect.anything(),
        ),
      );
      expect(actions.addDepartment).not.toHaveBeenCalled();
    });

    it("adds a department with a level, counts its people, and says who is not added later", async () => {
      const dialog = await openAdd();
      await choose(dialog, /^Engineering/);
      expect(dialog).toHaveTextContent(
        "People who join a department later are not added.",
      );
      await userEvent.selectOptions(
        within(dialog).getByLabelText("Access"),
        "WRITE",
      );
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Add 3 people" }),
      );
      await waitFor(() => expect(actions.addDepartment).toHaveBeenCalled());
      const call = actions.addDepartment.mock.calls[0]! as unknown as [
        { id: string },
        { id: string },
        string,
        string[],
      ];
      expect(call[1].id).toBe("d-eng");
      expect(call[2]).toBe("WRITE");
      expect([...call[3]].sort()).toEqual(["p-01", "p-03", "p-09"]);
      expect(actions.addPeople).not.toHaveBeenCalled();
    });

    it("says a refusal beside the button, and keeps only who is still to add", async () => {
      actions.addDepartment.mockResolvedValueOnce({
        ok: false,
        message: "This program is archived.",
        error: new Error("x"),
      } as never);
      const dialog = await openAdd();
      await choose(dialog, /Chidi Nwosu/);
      await choose(dialog, /^Engineering/);
      /* Somebody named and in the department is one person, not two. */
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Add 3 people" }),
      );
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "This program is archived.",
      );
      expect(
        within(dialog).queryByRole("button", { name: "Take off Chidi Nwosu" }),
      ).toBeNull();
      expect(
        within(dialog).getByRole("button", { name: "Take off Engineering" }),
      ).toBeInTheDocument();
    });
  });
});

/* ------------------------------------------------- its details, archiving -- */

describe("an archived program", () => {
  const program = scene.programs["pg-ops"]!;
  beforeEach(() => {
    Object.assign(program, { archivedAt: NOW });
    return () => void Object.assign(program, { archivedAt: null });
  });

  it("offers its lead Restore, and neither a new project nor archiving it again", async () => {
    who = WHO.lead;
    render(<ProgramScreen id="pg-ops" />);
    expect(screen.getByText("Archived")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New project" })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Restore program" }),
    );
    expect(actions.archiveProgram).toHaveBeenCalledWith(
      expect.objectContaining({ id: "pg-ops" }),
      false,
    );
  });

  it("offers a reader neither", () => {
    who = WHO.read;
    render(<ProgramScreen id="pg-ops" />);
    expect(screen.getByText("Archived")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Restore program" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "New project" })).toBeNull();
  });
});

describe("Edit program", () => {
  const open = () => {
    who = WHO.lead;
    search = new URLSearchParams("view=settings");
    render(<ProgramScreen id="pg-ops" />);
    return screen.getByRole("dialog", { name: "Edit Operations" });
  };

  it("saves only what changed, and closes the old Settings link's address", async () => {
    const dialog = open();
    const name = within(dialog).getByLabelText(/^Name/);
    expect(name).toHaveValue("Operations");
    await userEvent.clear(name);
    await userEvent.type(name, "Ops and people");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(actions.updateProgram).toHaveBeenCalled());
    expect(actions.updateProgram.mock.calls[0]![1]).toEqual({
      name: "Ops and people",
    });
    expect(replace).toHaveBeenCalledWith("/projects/programs/pg-ops", {
      scroll: false,
    });
  });

  it("asks the API for nothing when nothing changed", async () => {
    const dialog = open();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(actions.updateProgram).not.toHaveBeenCalled();
  });

  it("asks before archiving, and says everybody keeps their access", async () => {
    who = WHO.lead;
    render(<ProgramScreen id="pg-ops" />);
    await userEvent.click(
      screen.getByRole("button", { name: "More actions for Operations" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Archive program" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Archive Operations?");
    expect(dialog).toHaveTextContent("Everybody keeps the access they have");
    expect(actions.archiveProgram).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Archive program" }),
    );
    await waitFor(() =>
      expect(actions.archiveProgram).toHaveBeenCalledWith(
        expect.objectContaining({ id: "pg-ops" }),
        true,
      ),
    );
  });
});

void actorOf;
void programHooks;
