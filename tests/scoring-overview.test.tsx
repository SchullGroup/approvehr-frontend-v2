import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiAppraiserRuleOptions } from "@/lib/api/appraiser-rule-options";

/**
 * The first page of Appraisal scoring: what each thing is set to now, and the way to change it.
 *
 * What is proved: each answer is the company's own; what the server has not said is never drawn as off,
 * and its group says why once (on its way, did not load, not on this server, no server); somebody who
 * may not change settings is told so once and has nothing to press; and the old `?tab=` links, which
 * other screens still use, go to the page or the place they used to open.
 */

type Features = Record<string, unknown> & { flags: { projects: boolean } };
const KNOWN: Features = {
  overallMark: false,
  reviewRoundLimit: 2,
  workEvidenceMonths: null,
  workInAnswers: false,
  workAssists: false,
  flags: { projects: true },
  editable: true,
  loading: false,
  saving: null,
  error: null,
};
const UNKNOWN: Features = {
  ...KNOWN,
  overallMark: null,
  reviewRoundLimit: null,
  workEvidenceMonths: undefined,
  workInAnswers: null,
  workAssists: null,
};
const RULES: ApiAppraiserRuleOptions = {
  departmentRulesReachSubDepartments: false,
  appraiserRulePrecedence: "CONFLICT",
  reach: { sentence: null, people: null },
  precedence: { sentence: null, people: null },
  when: null,
};

const state = vi.hoisted(() => ({
  canManage: true,
  source: "api" as "api" | "demo",
  features: {} as Record<string, unknown>,
  rules: {} as Record<string, unknown>,
  structure: {} as Record<string, unknown>,
  departments: {} as Record<string, unknown>,
}));

vi.mock("@/lib/permissions", () => ({ useCan: () => state.canManage }));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => state.features,
}));
vi.mock("@/lib/store/appraiser-rule-options", () => ({
  useAppraiserRuleOptions: () => state.rules,
}));
vi.mock("@/lib/store/department-weights", () => ({
  useDepartmentWeights: () => state.departments,
}));
vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useScoringParts: () => ({
    parts: {
      parts: [
        { id: "a", name: "Delivery", weightBp: 6000, source: "OBJECTIVES" },
        { id: "b", name: "Conduct", weightBp: 4000, source: "CORE_COMPETENCY" },
      ],
      sources: [],
      totalBp: 10000,
    },
    loading: false,
    error: null,
    source: state.source,
    editable: state.source === "api",
    reload: vi.fn(),
  }),
  useScoringStructure: () => state.structure,
  useSections: () => ({
    sections: [{ id: "one" }, { id: "two" }],
    loading: false,
    reload: vi.fn(),
  }),
  useRatingScale: () => ({
    scale: {
      source: "saved",
      max: 2,
      levels: [
        { level: 1, label: "Behind", meaning: "" },
        { level: 2, label: "Ahead", meaning: "" },
      ],
    },
    loading: false,
    error: null,
    editable: state.source === "api",
    save: vi.fn(),
  }),
}));
const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`redirect ${to}`);
  }),
);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect,
}));

import PerformanceSettingsPage from "@/app/(app)/settings/performance/page";
import { ScoringOverview } from "@/app/(app)/settings/performance/overview";

const mount = () =>
  render(
    <ToastProvider>
      <ScoringOverview at="marks" />
    </ToastProvider>,
  );
/** A row, by its name, wherever it leads. */
const row = (name: string) =>
  screen.getByText(name, { selector: "span" }).closest("li") as HTMLElement;
/** One titled group. */
const group = (title: string) =>
  screen
    .getByRole("heading", { name: title })
    .closest("section") as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  state.canManage = true;
  state.source = "api";
  state.features = { ...KNOWN };
  state.rules = {
    view: RULES,
    loading: false,
    error: null,
    predates: false,
    editable: true,
    reload: vi.fn(),
    save: vi.fn(),
  };
  state.structure = {
    structure: {
      appraisals: [
        { appraisal: "RESULTS", label: "Results", weightBp: 3750 },
        { appraisal: "MANAGER", label: "Manager appraisal", weightBp: 6250 },
        { appraisal: "SELF", label: "Self appraisal", weightBp: 0 },
      ],
    },
    error: null,
    predates: false,
    source: "api",
  };
  state.departments = {
    view: {
      departments: [{ state: "OWN" }, { state: "COMPANY" }],
    },
    error: null,
    predates: false,
  };
});

describe("the answers", () => {
  it("say what each thing is now, and lead to where it is changed", () => {
    mount();
    expect(row("Parts of the score")).toHaveTextContent(
      "Results 37.5%, Manager appraisal 62.5%",
    );
    expect(row("Sections")).toHaveTextContent("2 sections");
    expect(row("Departments")).toHaveTextContent("1 with its own weights");
    expect(row("Rating names")).toHaveTextContent("Behind to Ahead");
    expect(
      screen.getAllByRole("link").map((one) => one.getAttribute("href")),
    ).toEqual([
      "/settings/performance/parts",
      "/settings/performance/sections",
      "/settings/performance/departments",
    ]);
  });

  it("read the parts themselves on a server without the structure", () => {
    state.structure = { structure: null, error: null, predates: true };
    mount();
    expect(row("Parts of the score")).toHaveTextContent(
      "Delivery 60%, Conduct 40%",
    );
  });

  it("say a read did not load, and never that nothing counts", () => {
    state.structure = {
      structure: null,
      error: new Error("down"),
      predates: false,
      source: "api",
    };
    state.departments = { view: null, error: new Error("x"), predates: false };
    mount();
    expect(row("Parts of the score")).toHaveTextContent("Didn't load");
    expect(row("Departments")).toHaveTextContent("Didn't load");
    expect(screen.queryByText("Nothing counts yet")).toBeNull();
  });

  it("have no Departments row on a server that has no department weights", () => {
    state.departments = { view: null, error: null, predates: true };
    mount();
    expect(screen.queryByText("Departments")).toBeNull();
  });
});

describe("the choices that stand on the page", () => {
  it("are what is on the form, the appraisers, and the work done in the period", () => {
    mount();
    const form = within(group("On the form"));
    expect(form.getByRole("switch", { name: /overall rating/ })).toBeVisible();
    expect(
      form.getByRole("switch", { name: /add their finished work/ }),
    ).toBeVisible();
    expect(form.getByRole("button", { name: /^Times HR/ })).toBeVisible();
    expect(
      within(group("Appraisers")).getByRole("switch", {
        name: /department's rule/,
      }),
    ).toBeVisible();
    const work = within(group("Work done in the period"));
    expect(work.getByRole("button", { name: /^Work kept/ })).toBeVisible();
    expect(
      work.getByRole("switch", { name: /linked tasks next to Confirm/ }),
    ).toBeVisible();
  });

  it("leave out the two that need Projects when it is off, with no line about it", () => {
    state.features = { ...KNOWN, flags: { projects: false } };
    mount();
    expect(
      screen.queryByRole("switch", { name: /finished work|linked tasks/ }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: /^Work kept/ }),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Projects/);
  });
});

describe("what is not known is not off", () => {
  const none = () => {
    for (const title of ["On the form", "Work done in the period"])
      expect(within(group(title)).queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Not kept")).toBeNull();
  };

  it("says nothing but that it is on its way while it is read", () => {
    state.features = { ...UNKNOWN, loading: true };
    mount();
    none();
    expect(
      screen.getAllByRole("status", { name: "Loading these settings" }),
    ).toHaveLength(2);
    expect(screen.queryByText(/doesn't offer/)).toBeNull();
  });

  it("says a read did not load, and not that the server is behind", () => {
    state.features = { ...UNKNOWN, error: new Error("boom") };
    mount();
    none();
    expect(
      screen.getAllByText(
        "This setting didn't load. Reload the page to try again.",
      ),
    ).toHaveLength(2);
    expect(screen.queryByText(/doesn't offer/)).toBeNull();
  });

  it("says a server does not have them yet, once for each group", () => {
    state.features = { ...UNKNOWN };
    mount();
    none();
    expect(
      screen.getAllByText("This server doesn't offer this setting yet."),
    ).toHaveLength(2);
  });

  it("says once that they are kept on the server when there is none", () => {
    state.source = "demo";
    state.features = { ...UNKNOWN };
    state.structure = { structure: null, error: null, source: "demo" };
    mount();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(
      screen.getAllByText("This setting is kept on the server."),
    ).toHaveLength(1);
    /* What it can show without one is still shown. */
    expect(row("Parts of the score")).toHaveTextContent("Delivery 60%");
    expect(row("Rating names")).toHaveTextContent("Behind to Ahead");
  });

  it.each([
    ["on their way", { view: null, loading: true }, null],
    [
      "on a server that predates them",
      { view: null, predates: true },
      "This server doesn't offer this setting yet.",
    ],
    [
      "refused to somebody who may not change settings",
      { view: null, editable: false },
      "Only people who manage settings can see and change these choices.",
    ],
    ["not loaded", { view: null, error: new Error("down") }, null],
  ])(
    "draws no appraiser choice, and no default, when they are %s",
    (_name, over, said) => {
      state.rules = { ...state.rules, ...over };
      mount();
      const rules = within(group("Appraisers"));
      expect(rules.queryByRole("switch")).toBeNull();
      expect(rules.queryByText(/Use neither/)).toBeNull();
      if (said) expect(rules.getByText(said)).toBeVisible();
    },
  );
});

describe("somebody who may look and not change", () => {
  it("is told so once, and has no form to open and no switch to press", () => {
    state.canManage = false;
    state.features = { ...KNOWN, editable: false };
    state.rules = { ...state.rules, view: null, editable: false };
    mount();
    expect(
      screen.getAllByText("Only people who manage settings can change these."),
    ).toHaveLength(1);
    for (const one of screen.getAllByRole("switch")) expect(one).toBeDisabled();
    for (const name of [/^Rating names/, /^Times HR/, /^Work kept/])
      expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByText("Behind to Ahead")).toBeVisible();
  });
});

describe("the links made when this was six tabs", () => {
  const open = (tab?: string) =>
    PerformanceSettingsPage({
      searchParams: Promise.resolve(tab ? { tab } : {}),
    });

  it.each([
    ["weights", "/settings/performance/parts"],
    ["sections", "/settings/performance/sections"],
    ["departments", "/settings/performance/departments"],
  ])("?tab=%s goes to its page", async (tab, to) => {
    await expect(open(tab)).rejects.toThrow(`redirect ${to}`);
  });

  it.each([undefined, "appraisers", "marks", "records", "nonsense"])(
    "?tab=%s stays here",
    async (tab) => {
      await open(tab);
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it.each(["appraisers", "records"] as const)(
    "?tab=%s lands on its place",
    (at) => {
      const seen = vi.fn();
      Element.prototype.scrollIntoView = function (this: Element) {
        seen(this.id);
      };
      render(
        <ToastProvider>
          <ScoringOverview at={at} />
        </ToastProvider>,
      );
      expect(seen).toHaveBeenCalledWith(at);
    },
  );
});
