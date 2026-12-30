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
  PageHeader: ({ title, tabs }: { title: string; tabs?: React.ReactNode }) => (
    <>
      <h1>{title}</h1>
      {tabs}
    </>
  ),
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

type Shown = React.ComponentProps<typeof ScoringOverview>["tab"];
const mount = (tab: Shown) =>
  render(
    <ToastProvider>
      <ScoringOverview tab={tab} />
    </ToastProvider>,
  );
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
        { appraisal: "SELF", label: "Self-appraisal", weightBp: 0 },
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

describe("the tabs", () => {
  it("are the same six on every part of it, and the open one is marked", () => {
    mount("marks");
    const tabs = within(
      screen.getByRole("navigation", { name: "Appraisal scoring" }),
    );
    expect(
      tabs.getAllByRole("link").map((one) => one.getAttribute("href")),
    ).toEqual([
      "/settings/performance/parts",
      "/settings/performance/sections",
      "/settings/performance/departments",
      "/settings/performance?tab=appraisers",
      "/settings/performance?tab=marks",
      "/settings/performance?tab=records",
    ]);
    expect(tabs.getByRole("link", { current: "page" })).toHaveTextContent(
      "Rating names",
    );
  });
});

describe("what is behind them", () => {
  it("is the names and the overall rating, under Rating names", () => {
    mount("marks");
    expect(screen.getByText("Ahead")).toBeVisible();
    expect(screen.getByText("Behind")).toBeVisible();
    expect(
      screen.getByRole("switch", { name: /overall rating/ }),
    ).toBeVisible();
    expect(screen.queryByRole("switch", { name: /linked tasks/ })).toBeNull();
  });

  it("is who a rule reaches, under Appraisers", () => {
    mount("appraisers");
    expect(
      screen.getByRole("switch", { name: /department's rule/ }),
    ).toBeVisible();
  });

  it("is the work kept and what may be sent back, under Records", () => {
    mount("records");
    expect(screen.getByRole("button", { name: /^Work kept/ })).toBeVisible();
    expect(
      screen.getByRole("switch", { name: /add their finished work/ }),
    ).toBeVisible();
    expect(
      screen.getByRole("switch", { name: /linked tasks next to Confirm/ }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: /^Times HR/ })).toBeVisible();
  });

  it("leaves out the two that need Projects when it is off, with no line about it", () => {
    state.features = { ...KNOWN, flags: { projects: false } };
    mount("records");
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
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Not kept")).toBeNull();
  };

  it.each(["marks", "records"] as const)(
    "says nothing but that it is on its way while %s are read",
    (tab) => {
      state.features = { ...UNKNOWN, loading: true };
      mount(tab);
      none();
      expect(
        screen.getByRole("status", { name: "Loading these settings" }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/doesn't offer/)).toBeNull();
    },
  );

  it.each(["marks", "records"] as const)(
    "says a read of %s did not load, and not that the server is behind",
    (tab) => {
      state.features = { ...UNKNOWN, error: new Error("boom") };
      mount(tab);
      none();
      expect(
        screen.getByText(
          "This setting didn't load. Reload the page to try again.",
        ),
      ).toBeVisible();
      expect(screen.queryByText(/doesn't offer/)).toBeNull();
    },
  );

  it("says a server does not have them yet", () => {
    state.features = { ...UNKNOWN };
    mount("records");
    none();
    expect(
      screen.getByText("This server doesn't offer this setting yet."),
    ).toBeVisible();
  });

  it("says once that they are kept on the server when there is none", () => {
    state.source = "demo";
    state.features = { ...UNKNOWN };
    mount("marks");
    expect(screen.queryByRole("switch")).toBeNull();
    expect(
      screen.getAllByText("This setting is kept on the server."),
    ).toHaveLength(1);
    /* What it can show without one is still shown. */
    expect(screen.getByText("Ahead")).toBeVisible();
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
      mount("appraisers");
      expect(screen.queryByRole("switch")).toBeNull();
      expect(screen.queryByText(/Use neither/)).toBeNull();
      if (said) expect(screen.getByText(said)).toBeVisible();
    },
  );
});

describe("somebody who may look and not change", () => {
  it("is told so once, and has no form to open and no switch to press", () => {
    state.canManage = false;
    state.features = { ...KNOWN, editable: false };
    for (const [tab, name] of [
      ["marks", "Change the names"],
      ["records", /^(Times HR|Work kept)/],
    ] as const) {
      const view = mount(tab);
      expect(
        screen.getAllByText(
          "Only people who manage settings can change these.",
        ),
      ).toHaveLength(1);
      for (const one of screen.getAllByRole("switch"))
        expect(one).toBeDisabled();
      expect(screen.queryByRole("button", { name })).toBeNull();
      view.unmount();
    }
  });
});

describe("a link to a tab", () => {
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

  it.each([undefined, "nonsense"])("?tab=%s goes to the first", async (tab) => {
    await expect(open(tab)).rejects.toThrow(
      "redirect /settings/performance/parts",
    );
  });

  it.each(["appraisers", "marks", "records"])(
    "?tab=%s stays here",
    async (tab) => {
      await open(tab);
      expect(redirect).not.toHaveBeenCalled();
    },
  );
});
