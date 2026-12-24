import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type {
  ApiDepartmentBody,
  ApiDepartmentWeights,
  ApiDepartmentWeightsState,
} from "@/lib/api/department-weights";
import type { ApiStructureCheck } from "@/lib/api/performance";
import {
  companyOf,
  DEPT_IDS,
  follows,
  followsParent,
  NOT_ASKED,
  owns,
  SECTION_IDS,
  viewOf,
} from "./department-weights-fixtures";

/**
 * Departments, in Appraisal scoring: the list, and one department's own page.
 *
 * What is asserted is what a person can see and do, and where the words come from. Every sentence is
 * the server's and is drawn as it came; a state is a state the server said (a department is never
 * "following the company" because nothing was said); a set is saved **whole**, with what the department
 * is never asked left out; and nothing is offered to a reader the server would refuse.
 */

type Hook = {
  view: ApiDepartmentWeights | null;
  loading: boolean;
  error: ApiError | null;
  predates: boolean;
  connected: boolean;
  reload: () => void;
  check: (
    departmentId: string,
    body: ApiDepartmentBody,
    signal?: AbortSignal,
  ) => Promise<ApiStructureCheck>;
  save: (
    departmentId: string,
    body: ApiDepartmentBody,
  ) => Promise<ApiDepartmentWeightsState | null>;
  reset: (departmentId: string) => Promise<ApiDepartmentWeightsState | null>;
};

const state = vi.hoisted(() => ({
  hook: null as unknown,
  can: true,
  features: {
    useSubsections: true as boolean | null,
    weightSubsections: false as boolean | null,
    keepStartingDepartmentWeights: true as boolean | null,
    subDepartmentsFollowParent: false as boolean | null,
    editable: true,
    loading: false,
    saving: null as string | null,
  },
}));

vi.mock("@/lib/store/department-weights", () => ({
  useDepartmentWeights: () => state.hook as Hook,
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({
    ...state.features,
    setKeepStartingDepartmentWeights: vi.fn(),
    setSubDepartmentsFollowParent: vi.fn(),
  }),
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => state.can,
}));

vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({
    title,
    subline,
    action,
    breadcrumb,
  }: {
    title: string;
    subline?: React.ReactNode;
    action?: React.ReactNode;
    breadcrumb: { href: string; label: string }[];
  }) => (
    <header>
      <a href={breadcrumb.at(-1)!.href}>Back to {breadcrumb.at(-1)!.label}</a>
      <h1>{title}</h1>
      {subline}
      {action}
    </header>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

import { DepartmentsPage } from "@/app/(app)/settings/performance/departments-page";

const check = vi.fn<Hook["check"]>();
const save = vi.fn<Hook["save"]>();
const reset = vi.fn<Hook["reset"]>();
const reload = vi.fn();

const ok: ApiStructureCheck = { ok: true, problems: [] };
const settle = { timeout: 4000 };

const hookOf = (over: Partial<Hook> = {}): Hook => ({
  view: null,
  loading: false,
  error: null,
  predates: false,
  connected: true,
  reload,
  check,
  save,
  reset,
  ...over,
});

const LIST = "/settings/performance/departments";
/** The page at an address: the list, or one department's own page. */
const at = (path: string) => (
  <ToastProvider>
    <DepartmentsPage
      openId={
        path === LIST ? null : decodeURIComponent(path.slice(LIST.length + 1))
      }
    />
  </ToastProvider>
);
let shown: ReturnType<typeof render>;
const mount = (view: ApiDepartmentWeights, over: Partial<Hook> = {}) => {
  state.hook = hookOf({ view, ...over });
  shown = render(at(LIST));
  return shown;
};

/** Follow a link, which is what opens a department and what goes back. */
const follow = async (name: string) =>
  shown.rerender(
    at(screen.getByRole("link", { name }).getAttribute("href") as string),
  );
const open = follow;
const back = () => follow("Back to Departments");
const weight = (name: string) =>
  screen.getByRole("spinbutton", { name }) as HTMLInputElement;

beforeEach(() => {
  vi.resetAllMocks();
  state.can = true;
  state.features = {
    useSubsections: true,
    weightSubsections: false,
    keepStartingDepartmentWeights: true,
    subDepartmentsFollowParent: false,
    editable: true,
    loading: false,
    saving: null,
  };
  check.mockResolvedValue(ok);
  save.mockResolvedValue(owns(DEPT_IDS.ops, "Operations"));
  reset.mockResolvedValue(follows(DEPT_IDS.ops, "Operations"));
});

describe("the list", () => {
  it("names each department, how many are in it, where it stands, and the server's sentence", () => {
    mount(
      viewOf([
        follows(DEPT_IDS.ops, "Operations", { people: 12 }),
        owns(DEPT_IDS.sales, "Sales", { people: 1 }),
      ]),
    );
    const ops = screen.getByText("Operations").closest("tr")!;
    expect(within(ops).getAllByText("12 people").length).toBeGreaterThan(0);
    /* Said once: the server's sentence for it says no more than this. */
    expect(within(ops).getByText("Follows the company")).toBeInTheDocument();
    expect(within(ops).queryByText(/follows the company's weights/)).toBeNull();
    const sales = screen.getByText("Sales").closest("tr")!;
    expect(within(sales).getAllByText("1 person").length).toBeGreaterThan(0);
    expect(
      within(sales).getByText(/Own weights · Differs from the company/),
    ).toBeInTheDocument();
    expect(
      within(sales).getByText(
        "Sales has weights of its own, which differ from the company's. They apply to Sales only.",
      ),
    ).toBeInTheDocument();
  });

  it("says Differs from the company only for a set the server says differs", () => {
    mount(
      viewOf([
        owns(DEPT_IDS.ops, "Operations", {
          differs: false,
          sameAsCompany: true,
          sentence:
            "Operations has weights of its own, which are the same as the company's today. If the company's weights change, Operations's will not follow.",
        }),
      ]),
    );
    expect(screen.queryByText(/Differs from the company/)).toBeNull();
    expect(screen.getByText(/Own weights/)).toBeInTheDocument();
  });

  it("draws the server's sentence for a set equal to the company's, and does not hide it", () => {
    const sentence =
      "Operations has weights of its own, which are the same as the company's today. If the company's weights change, Operations's will not follow.";
    mount(
      viewOf([
        owns(DEPT_IDS.ops, "Operations", {
          differs: false,
          sameAsCompany: true,
          sentence,
        }),
      ]),
    );
    expect(screen.getByText(sentence)).toBeInTheDocument();
  });

  it("puts a sub-department under its parent, and draws no sentence of ours about inheriting", () => {
    mount(
      viewOf([
        follows(DEPT_IDS.support, "Support", {
          parentId: DEPT_IDS.ops,
          sentence: "Support follows the company's weights.",
        }),
        owns(DEPT_IDS.ops, "Operations", {
          sentence:
            "Operations has weights of its own, which differ from the company's. They apply to Operations only. Its sub-departments (Support) do not inherit them: each follows the company unless it has weights of its own.",
        }),
      ]),
    );
    const names = within(screen.getByRole("table"))
      .getAllByRole("link")
      .map((one) => one.textContent);
    expect(names).toEqual(["Operations", "Support"]);
    expect(screen.queryByText(/inherit/i)).toBe(
      screen.getByText(/do not inherit them/),
    );
  });

  it("says Archived of an archived department the server still lists", () => {
    mount(
      viewOf([owns(DEPT_IDS.old, "Old unit", { archived: true, people: 0 })]),
    );
    expect(screen.getByText(/Archived/)).toBeInTheDocument();
    expect(screen.getAllByText("Nobody in it").length).toBeGreaterThan(0);
  });

  it("shows what the server found wrong with a set of its own, in its own words", () => {
    mount(
      viewOf([
        owns(DEPT_IDS.ops, "Operations", {
          problems: [
            {
              code: "SECTION_TOTAL",
              severity: "BLOCKER",
              message:
                "The sections under Manager appraisal add up to 70%. They have to make 100% exactly, so a score can be explained. Add 30%.",
              appraisal: "MANAGER",
            },
          ],
        }),
      ]),
    );
    expect(
      screen.getByText(
        "The sections under Manager appraisal add up to 70%. They have to make 100% exactly, so a score can be explained. Add 30%.",
      ),
    ).toBeInTheDocument();
  });

  it("draws the server's sentence about comparability, as it came, and nothing else about it", () => {
    const sentence =
      "Scores will be less comparable across departments in periods that start from now. Sales has weights that differ from the company's, so the same answers can come to a different score there than elsewhere.";
    mount(
      viewOf([owns(DEPT_IDS.sales, "Sales")], {
        comparability: {
          differing: [{ departmentId: DEPT_IDS.sales, name: "Sales" }],
          sentence,
        },
      }),
    );
    expect(screen.getByText(sentence)).toBeInTheDocument();
  });

  it("draws no comparison where the server sent none, and ranks nothing", () => {
    mount(viewOf([follows(DEPT_IDS.ops, "Operations")]));
    expect(screen.queryByText(/less comparable/)).toBeNull();
    expect(screen.queryByText(/rank|best|worst|higher|lower/i)).toBeNull();
  });

  it("says there are no departments, with a way to add them, when the server sent an empty list", () => {
    mount(viewOf([]));
    expect(screen.getByText("No departments yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open departments" }),
    ).toHaveAttribute("href", "/people/departments");
  });

  it("opens a department on a page of its own, at its own address", () => {
    mount(viewOf([follows(DEPT_IDS.ops, "Operations")]));
    expect(screen.getByRole("link", { name: "Operations" })).toHaveAttribute(
      "href",
      `${LIST}/${DEPT_IDS.ops}`,
    );
  });

  it("says so, and lists the ones there are, for the address of one that has gone", () => {
    state.hook = hookOf({
      view: viewOf([follows(DEPT_IDS.ops, "Operations")]),
    });
    render(at(`${LIST}/gone`));
    expect(
      screen.getByText(/That department is no longer here/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Operations" })).toBeVisible();
  });

  it("puts the mover switch's sentence, the server's, under the departments", () => {
    mount(viewOf([follows(DEPT_IDS.ops, "Operations")]));
    expect(
      screen.getByText(/^A person who changes department during a period/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("switch", {
        name: "Keep people on the weights of the department they started the period in",
      }),
    ).toBeChecked();
  });

  it("says once, over the list, why somebody who may not change settings cannot press the switches", () => {
    state.can = false;
    state.features.editable = false;
    mount(viewOf([follows(DEPT_IDS.ops, "Operations")], { editable: false }));
    for (const one of screen.getAllByRole("switch")) expect(one).toBeDisabled();
    expect(
      screen.getAllByText("Only people who manage settings can change these."),
    ).toHaveLength(1);
  });
});

describe("three states that are not every department following the company", () => {
  it("says the server does not offer it yet, and draws no list", () => {
    mount(viewOf([follows(DEPT_IDS.ops, "Operations")]), {
      view: null,
      predates: true,
    });
    expect(
      screen.getByText("This server doesn't offer this setting yet."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Operations")).toBeNull();
  });

  it("says the setting is kept on the server with no server, and draws no list", () => {
    mount(viewOf([follows(DEPT_IDS.ops, "Operations")]), {
      view: null,
      connected: false,
    });
    expect(
      screen.getByText("This setting is kept on the server."),
    ).toBeInTheDocument();
  });

  it("says it did not load on a failed read, and never says there are no departments", () => {
    state.hook = hookOf({
      view: null,
      error: new ApiError(500, "server", "Boom"),
    });
    render(at(LIST));
    expect(screen.queryByText("No departments yet")).toBeNull();
    expect(screen.queryByText("Operations")).toBeNull();
    expect(
      screen.getByRole("button", { name: /Try again/ }),
    ).toBeInTheDocument();
  });

  it("draws skeletons and no empty state while the read is on its way", () => {
    state.hook = hookOf({ view: null, loading: true });
    render(at(LIST));
    expect(screen.queryByText("No departments yet")).toBeNull();
  });
});

describe("a department that follows the company", () => {
  const view = () =>
    viewOf([follows(DEPT_IDS.ops, "Operations")], { company: companyOf() });

  it("opens to the company's weights, read only, with the reason", async () => {
    mount(view());
    await open("Operations");
    expect(
      screen.getByRole("heading", { name: "Operations" }),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(
      screen.getByText(
        "These are the company's weights, which Operations follows. Give Operations its own weights to change them for Operations only.",
      ),
    ).toBeInTheDocument();
    /* What each appraisal is worth is the company's: 40, 40, 20. */
    expect(screen.getByText("Results")).toBeInTheDocument();
    expect(screen.getAllByText("40%").length).toBeGreaterThan(0);
  });

  it("shows what a section is worked out from as text, because it is the company's", async () => {
    mount(view());
    await open("Operations");
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
  });

  it("goes back to the list", async () => {
    mount(view());
    await open("Operations");
    await back();
    expect(screen.getByRole("link", { name: "Operations" })).toBeVisible();
  });

  it("starts a set from what it is scored on today when it is given one", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    expect(weight("Results, weight").value).toBe("40");
    expect(weight("Manager appraisal, weight").value).toBe("40");
    expect(weight("Self appraisal, weight").value).toBe("20");
    /* Said before it is saved, not after. */
    expect(
      screen.getByText(
        /One that is running keeps the weights it started with\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Keep following the company" }),
    ).toBeInTheDocument();
    /* Still no picker for what a section is worked out from. */
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
  });

  it("can be kept following the company after all", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Keep following the company" }),
    );
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    ).toBeInTheDocument();
  });

  it("forgets what was typed when it is kept following the company, and starts clean the next time", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    const box = weight("Results, weight");
    await userEvent.clear(box);
    await userEvent.type(box, "45");
    await userEvent.click(
      screen.getByRole("button", { name: "Keep following the company" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    expect(weight("Results, weight").value).toBe("40");
  });

  it("may be saved as it stands, with nothing typed, because starting a set is the choice", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      settle,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [id, body] = save.mock.calls[0] as [string, ApiDepartmentBody];
    expect(id).toBe(DEPT_IDS.ops);
    expect(body.appraisals).toEqual({
      RESULTS: { weightBp: 4000, objectivesBp: 7000, tasksBp: 3000 },
      MANAGER: { weightBp: 4000 },
      SELF: { weightBp: 2000 },
    });
    /* The whole set: every section, once. */
    expect(body.sections.map((one) => one.sectionId).sort()).toEqual(
      [
        SECTION_IDS.behavioural,
        SECTION_IDS.core,
        SECTION_IDS.leadership,
      ].sort(),
    );
    expect(JSON.stringify(body)).not.toContain("workedOutFrom");
  });

  it("is not saved until the server's own check has passed", async () => {
    let release: (value: ApiStructureCheck) => void = () => undefined;
    check.mockReturnValue(
      new Promise<ApiStructureCheck>((resolve) => {
        release = resolve;
      }),
    );
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    release(ok);
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      settle,
    );
  });

  it("is asked about as the department it is, with the whole set", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    const [id, body] = check.mock.calls[0] as [string, ApiDepartmentBody];
    expect(id).toBe(DEPT_IDS.ops);
    expect(body.sections).toHaveLength(3);
  });

  it("keeps Save shut on a blocker and says it under the row it names, in the server's words", async () => {
    const message =
      "The sections under Manager appraisal add up to 90%. They have to make 100% exactly, so a score can be explained. Add 10%.";
    check.mockResolvedValue({
      ok: false,
      problems: [
        {
          code: "SECTION_TOTAL",
          severity: "BLOCKER",
          message,
          appraisal: "MANAGER",
        },
      ],
    });
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    expect(
      await screen.findByText(message, undefined, settle),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("tells the person it saved, by department, and says the server's sentence for what it is now", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      settle,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Weights saved for Operations"),
    ).toBeInTheDocument();
  });

  it("shows the server's refusal beside Save, in its own words, and keeps the set", async () => {
    save.mockRejectedValueOnce(
      new ApiError(422, "unprocessable", "Quota is only asked of Sales."),
    );
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      settle,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Quota is only asked of Sales."),
    ).toBeInTheDocument();
    expect(weight("Results, weight").value).toBe("40");
  });
});

describe("what a department is never asked", () => {
  const leadership = {
    sectionId: SECTION_IDS.leadership,
    competencyId: null,
    name: "Leadership",
    sentence: NOT_ASKED("Leadership", "Sales", "Operations"),
  };
  const view = () =>
    viewOf([
      follows(DEPT_IDS.ops, "Operations", { unavailable: [leadership] }),
    ]);

  it("is greyed read only, with the server's sentence under it and the company's weight beside it", async () => {
    mount(view());
    await open("Operations");
    expect(screen.getByText(leadership.sentence)).toBeInTheDocument();
    expect(screen.getAllByText("20%").length).toBeGreaterThan(0);
  });

  it("has no weight box, and says so, while a set is being written", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    expect(
      screen.queryByRole("spinbutton", {
        name: "Leadership, weight under Manager appraisal",
      }),
    ).toBeNull();
    expect(screen.getByText("Not asked here")).toBeInTheDocument();
    expect(screen.getByText(leadership.sentence)).toBeInTheDocument();
    expect(
      screen.getByRole("spinbutton", {
        name: "Core competencies, weight under Manager appraisal",
      }),
    ).toBeInTheDocument();
  });

  it("is left out of the set that is checked and saved", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Operations its own weights" }),
    );
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    const [, body] = check.mock.calls[0] as [string, ApiDepartmentBody];
    expect(body.sections.map((one) => one.sectionId)).not.toContain(
      SECTION_IDS.leadership,
    );
    expect(body.sections).toHaveLength(2);
  });
});

describe("a department with weights of its own", () => {
  const view = (over: Partial<ApiDepartmentWeightsState> = {}) =>
    viewOf([owns(DEPT_IDS.ops, "Operations", over)]);

  it("opens to its own weights, editable at once, with no button to give it any", async () => {
    mount(view());
    await open("Operations");
    expect(weight("Results, weight").value).toBe("50");
    expect(weight("Manager appraisal, weight").value).toBe("30");
    expect(
      screen.queryByRole("button", { name: /Give Operations its own weights/ }),
    ).toBeNull();
    expect(screen.queryByText(/These are the company's weights/)).toBeNull();
  });

  it("has Save shut until something changes, as the company's does", async () => {
    mount(view());
    await open("Operations");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText("Nothing has changed yet.")).toBeInTheDocument();
  });

  it("saves the whole set under its own id after a change the server accepts", async () => {
    mount(view());
    await open("Operations");
    const box = weight("Results, weight");
    await userEvent.clear(box);
    await userEvent.type(box, "45");
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      settle,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [id, body] = save.mock.calls[0] as [string, ApiDepartmentBody];
    expect(id).toBe(DEPT_IDS.ops);
    expect(body.appraisals.RESULTS.weightBp).toBe(4500);
    expect(body.appraisals.MANAGER.weightBp).toBe(3000);
  });

  it("shows a stale set in the server's words, under the row they name", async () => {
    const message =
      "The sections under Manager appraisal add up to 70%. They have to make 100% exactly, so a score can be explained. Add 30%.";
    mount(
      view({
        problems: [
          {
            code: "SECTION_TOTAL",
            severity: "BLOCKER",
            message,
            appraisal: "MANAGER",
          },
        ],
      }),
    );
    await open("Operations");
    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
  });

  it("goes back to the company's weights only after asking, and says what that does", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Use the company's weights" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Use the company's weights for Operations?",
    });
    expect(
      within(dialog).getByText(
        /A period that has already started keeps the weights it started with\./,
      ),
    ).toBeInTheDocument();
    expect(reset).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Use the company's weights" }),
    );
    await waitFor(() => expect(reset).toHaveBeenCalledWith(DEPT_IDS.ops));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("changes nothing when the reset is not confirmed", async () => {
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Use the company's weights" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(reset).not.toHaveBeenCalled();
  });

  it("shows the server's refusal of a reset in its own words", async () => {
    reset.mockRejectedValueOnce(
      new ApiError(
        422,
        "unprocessable",
        "That department is not in this company.",
      ),
    );
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Use the company's weights" }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Use the company's weights",
      }),
    );
    expect(
      await screen.findByText("That department is not in this company."),
    ).toBeInTheDocument();
  });

  it("says the department is gone, in words of its own, when the server cannot find it", async () => {
    reset.mockRejectedValueOnce(new ApiError(404, "not_found", "Not found"));
    mount(view());
    await open("Operations");
    await userEvent.click(
      screen.getByRole("button", { name: "Use the company's weights" }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Use the company's weights",
      }),
    );
    expect(
      await screen.findByText(
        "That department is not there any more, so nothing was changed.",
      ),
    ).toBeInTheDocument();
  });

  it("draws the server's sentence for a set equal to the company's", async () => {
    const sentence =
      "Operations has weights of its own, which are the same as the company's today. If the company's weights change, Operations's will not follow.";
    mount(view({ differs: false, sameAsCompany: true, sentence }));
    await open("Operations");
    expect(screen.getByText(sentence)).toBeInTheDocument();
  });

  it("is a new form each time it is opened: what was typed over it is gone", async () => {
    mount(view());
    await open("Operations");
    const box = weight("Results, weight");
    await userEvent.clear(box);
    await userEvent.type(box, "45");
    await back();
    await open("Operations");
    expect(weight("Results, weight").value).toBe("50");
  });
});

describe("a reader who may not change it", () => {
  it("sees the weights as text, with the reason, and no box, no picker, no button to change them", async () => {
    state.can = false;
    mount(viewOf([owns(DEPT_IDS.ops, "Operations")], { editable: false }));
    await open("Operations");
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    expect(
      screen.getByText("Only people who manage settings can change these."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Use the company's weights" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("is offered no way to give a following department weights", async () => {
    state.can = false;
    mount(viewOf([follows(DEPT_IDS.ops, "Operations")], { editable: false }));
    await open("Operations");
    expect(
      screen.queryByRole("button", { name: /Give Operations its own weights/ }),
    ).toBeNull();
  });

  it("is read only when the server says the reader may not, whatever this side believes", async () => {
    mount(viewOf([owns(DEPT_IDS.ops, "Operations")], { editable: false }));
    await open("Operations");
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
  });
});

describe("an archived department", () => {
  const archived = () =>
    viewOf([owns(DEPT_IDS.old, "Old unit", { archived: true })]);

  it("is read only, with the reason, and can still go back to the company's weights", async () => {
    mount(archived());
    await open("Old unit");
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(
      screen.getByText(
        "Old unit is archived, so its weights cannot be changed. You can still go back to the company's weights.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Use the company's weights" }),
    ).toBeInTheDocument();
  });
});

describe("the mover switch under the list", () => {
  it("is offered only where the server says it, and says nothing else where it does not", () => {
    state.features.keepStartingDepartmentWeights = null;
    state.features.subDepartmentsFollowParent = null;
    mount(
      viewOf([follows(DEPT_IDS.ops, "Operations")], {
        mover: null,
        inheritance: null,
      }),
    );
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText(/changes department/)).toBeNull();
  });
});

describe("the sub-department switch under the list", () => {
  it("sits under the mover switch with the server's sentence, off until the company chooses", () => {
    mount(viewOf([follows(DEPT_IDS.ops, "Operations")]));
    const names = screen
      .getAllByRole("switch")
      .map((one) => one.closest("li")?.querySelector("label")?.textContent);
    expect(names).toEqual([
      "Keep people on the weights of the department they started the period in",
      "Sub-departments follow the weights of the department above them",
    ]);
    expect(
      screen.getByRole("switch", {
        name: "Sub-departments follow the weights of the department above them",
      }),
    ).not.toBeChecked();
    expect(
      screen.getByText(
        /A sub-department that has no weights of its own is scored on the company's weights/,
      ),
    ).toBeInTheDocument();
  });

  it("is offered only where the server says it, and says nothing else where it does not", () => {
    state.features.subDepartmentsFollowParent = null;
    mount(viewOf([follows(DEPT_IDS.ops, "Operations")], { inheritance: null }));
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(
      screen.queryByText(/A sub-department that has no weights/),
    ).toBeNull();
  });
});

describe("a sub-department that follows the department above it", () => {
  const sales = { id: DEPT_IDS.sales, name: "Sales" };
  const view = () =>
    viewOf([
      owns(DEPT_IDS.sales, "Sales"),
      followsParent(DEPT_IDS.support, "Support", sales),
    ]);

  it("is listed as following that department, with the server's sentence, and not as following the company", () => {
    mount(view());
    const row = screen.getByText("Support").closest("tr")!;
    expect(
      within(row).getByText("Follows Sales · Differs from the company"),
    ).toBeInTheDocument();
    expect(within(row).queryByText("Follows the company")).toBeNull();
    expect(
      within(row).getByText(
        "Support has no weights of its own, so it follows Sales's: if Sales's weights change, so do Support's. Give Support weights of its own to stop that.",
      ),
    ).toBeInTheDocument();
  });

  it("opens to the weights it follows, read only, with a reason that names the department", async () => {
    mount(view());
    await open("Support");
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(
      screen.getByText(
        "These are Sales's weights, which Support follows. Give Support its own weights to change them for Support only.",
      ),
    ).toBeInTheDocument();
    /* The weights it follows: Results 50. Never the company's 40. */
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Use the company's weights" }),
    ).toBeNull();
  });

  it("starts a set from the weights it follows, and backs out to the department it followed", async () => {
    mount(view());
    await open("Support");
    await userEvent.click(
      screen.getByRole("button", { name: "Give Support its own weights" }),
    );
    expect(weight("Results, weight").value).toBe("50");
    await userEvent.click(
      screen.getByRole("button", { name: "Keep following Sales" }),
    );
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
  });

  it("shows what the server found wrong with the weights it follows, under its row, in the server's words", () => {
    mount(
      viewOf([
        owns(DEPT_IDS.sales, "Sales"),
        followsParent(DEPT_IDS.support, "Support", sales, {
          problems: [
            {
              code: "SECTION_NOT_IN_DEPARTMENT",
              severity: "BLOCKER",
              message: NOT_ASKED("Core", "Sales", "Support"),
              sectionId: SECTION_IDS.core,
            },
          ],
        }),
      ]),
    );
    expect(
      screen.getByText(NOT_ASKED("Core", "Sales", "Support")),
    ).toBeInTheDocument();
  });

  it("is read only for a reader who may not change it, with no way to give it weights", async () => {
    state.can = false;
    mount(view());
    await open("Support");
    expect(
      screen.queryByRole("button", { name: "Give Support its own weights" }),
    ).toBeNull();
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
  });
});
