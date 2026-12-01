import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type {
  ApiAppraisalGroup,
  ApiScoringParts,
  AppraisalKey,
  ScoreComponent,
} from "@/lib/api/performance";

/**
 * The company's parts under the three appraisals, on Settings > Appraisal scoring.
 *
 * Which part is under which appraisal, and what each appraisal's weights add up
 * to, are the server's: the list shows them as sent, in the server's order, and
 * says nothing about a group with no part. While weights are being typed in the
 * editor the figure beside a group's name is the plain sum of what is typed, said
 * to be that. A server that sent no groups gets exactly the flat list it had.
 */

const SOURCES: [ScoreComponent, string, AppraisalKey][] = [
  ["OBJECTIVES", "Delivery against objectives", "RESULTS"],
  ["TASKS", "Weekly tasks", "RESULTS"],
  ["CORE_COMPETENCY", "Core competencies", "MANAGER"],
  ["BEHAVIOURAL_COMPETENCY", "Behavioural competencies", "MANAGER"],
  ["LEADERSHIP", "Leadership", "MANAGER"],
  ["MANAGER_APPRAISAL", "Manager appraisal", "MANAGER"],
  ["SELF_ASSESSMENT", "Self-assessment", "SELF"],
];

type Part = {
  id: string;
  source: ScoreComponent;
  name: string;
  weightBp: number;
};

const LABELS: Record<AppraisalKey, string> = {
  RESULTS: "Results",
  MANAGER: "Manager appraisal",
  SELF: "Self appraisal",
};

const appraisalOf = (source: ScoreComponent): AppraisalKey =>
  SOURCES.find((one) => one[0] === source)![2];

/** The parts read, with the server's appraisals unless `withGroups` is off. */
const viewOf = (
  parts: Part[],
  { withGroups = true, share }: { withGroups?: boolean; share?: number } = {},
): ApiScoringParts => {
  const totalBp = parts.reduce((sum, part) => sum + part.weightBp, 0);
  const groups: ApiAppraisalGroup[] = (
    ["RESULTS", "MANAGER", "SELF"] as AppraisalKey[]
  ).map((appraisal) => {
    const inGroup = parts.filter(
      (part) => appraisalOf(part.source) === appraisal,
    );
    const subtotalBp = inGroup.reduce((sum, part) => sum + part.weightBp, 0);
    return {
      appraisal,
      label: LABELS[appraisal],
      components: inGroup.map((part) => part.source),
      subtotalBp,
      shareBp:
        share ??
        (totalBp === 0 ? 0 : Math.round((subtotalBp * 10000) / totalBp)),
    };
  });
  return {
    parts: parts.map((part) => ({
      ...part,
      sourceLabel: SOURCES.find((one) => one[0] === part.source)![1],
      description: null,
      shareBp:
        totalBp === 0 ? 0 : Math.round((part.weightBp * 10000) / totalBp),
      ...(withGroups ? { appraisal: appraisalOf(part.source) } : {}),
    })),
    totalBp,
    sources: SOURCES.map(([source, label, appraisal]) => ({
      source,
      label,
      description: `About ${label}`,
      usedBy: parts.find((part) => part.source === source)?.id ?? null,
      ...(withGroups ? { appraisal } : {}),
    })),
    selfAssessmentNote: "THE SELF NOTE",
    ...(withGroups ? { appraisals: groups } : {}),
  };
};

const delivery: Part = {
  id: "p-obj",
  source: "OBJECTIVES",
  name: "Delivery",
  weightBp: 4000,
};
const core: Part = {
  id: "p-core",
  source: "CORE_COMPETENCY",
  name: "Core",
  weightBp: 2000,
};
const line: Part = {
  id: "p-mgr",
  source: "MANAGER_APPRAISAL",
  name: "Line view",
  weightBp: 2000,
};
const self: Part = {
  id: "p-self",
  source: "SELF_ASSESSMENT",
  name: "Their own rating",
  weightBp: 2000,
};

let view: ApiScoringParts = viewOf([delivery, core, line, self]);
const saveWeights = vi.fn();

vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/demo", () => ({ sourceNote: () => null }));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useScoringParts: () => ({
    parts: view,
    loading: false,
    error: null,
    source: "api",
    editable: true,
    refusal: "",
    add: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    reload: vi.fn(),
  }),
  useScoringWeights: () => ({
    weights: null,
    loading: false,
    error: null,
    source: "api",
    editable: true,
    refusal: "",
    save: saveWeights,
    reload: vi.fn(),
  }),
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({
    overallMark: false,
    editable: true,
    loading: false,
    saving: null,
    error: null,
    setOverallMark: vi.fn(),
    workInAnswers: null,
    flags: { projects: true },
  }),
}));

import { ScoringWeightsForm } from "@/app/(app)/settings/performance/weights-form";

const mount = () =>
  render(
    <ToastProvider>
      <ScoringWeightsForm scale={<p>THE SCALE FORM</p>} initialTab="weights" />
    </ToastProvider>,
  );

const group = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  vi.clearAllMocks();
  view = viewOf([delivery, core, line, self]);
  window.history.replaceState(null, "", "/settings/performance");
});

describe("the company's parts, under the three appraisals", () => {
  it("lists each part under its appraisal, in the server's order", () => {
    mount();
    const names = ["Results", "Manager appraisal", "Self appraisal"];
    for (const name of names) expect(group(name)).toBeInTheDocument();
    expect(within(group("Results")).getByText("Delivery")).toBeInTheDocument();
    expect(
      within(group("Manager appraisal")).getByText("Core"),
    ).toBeInTheDocument();
    expect(
      within(group("Manager appraisal")).getByText("Line view"),
    ).toBeInTheDocument();
    expect(
      within(group("Self appraisal")).getByText("Their own rating"),
    ).toBeInTheDocument();
    const order = screen
      .getAllByRole("region")
      .map((one) => one.getAttribute("aria-labelledby"));
    expect(order).toEqual([
      "parts-appraisal-results",
      "parts-appraisal-manager",
      "parts-appraisal-self",
    ]);
  });

  it("shows the server's sum under each appraisal, not one worked out here", () => {
    mount();
    expect(within(group("Results")).getAllByText("40%").length).toBeGreaterThan(
      0,
    );
    // Manager appraisal: the sum of 20% + 20% is the server's 40%.
    const manager = within(group("Manager appraisal"));
    expect(
      manager.getByRole("heading", { name: "Manager appraisal" }).parentElement,
    ).toHaveTextContent("40%");
    expect(
      within(group("Self appraisal")).getByRole("heading").parentElement,
    ).toHaveTextContent("20%");
  });

  it("uses the sum the server sent even where it would not be the sum of the rows", () => {
    // A server that put 77% on the group: this side adds nothing up.
    view = {
      ...view,
      appraisals: view.appraisals!.map((one) =>
        one.appraisal === "RESULTS"
          ? { ...one, subtotalBp: 7700, shareBp: 7700 }
          : one,
      ),
    };
    mount();
    expect(
      within(group("Results")).getByRole("heading").parentElement,
    ).toHaveTextContent("77%");
  });

  it("says what a sum counts for where the whole does not add up to 100%", () => {
    view = viewOf([delivery, core, line, self], { share: 5000 });
    mount();
    expect(
      within(group("Results")).getByRole("heading").parentElement,
    ).toHaveTextContent("40%, 50% of the score");
  });

  it("leaves out an appraisal with no part, and says nothing about it", () => {
    view = viewOf([delivery]);
    mount();
    expect(screen.queryByRole("region", { name: "Self appraisal" })).toBeNull();
    expect(
      screen.queryByRole("region", { name: "Manager appraisal" }),
    ).toBeNull();
    expect(group("Results")).toBeInTheDocument();
  });

  it("is the flat list it always was from a server that sent no groups", () => {
    view = viewOf([delivery, core, line, self], { withGroups: false });
    mount();
    expect(screen.queryAllByRole("region")).toHaveLength(0);
    expect(screen.getByText("Delivery")).toBeInTheDocument();
    expect(screen.getByText("Their own rating")).toBeInTheDocument();
  });

  it("is not grouped when a part is in none of the server's groups", () => {
    view = {
      ...viewOf([delivery, core, line, self]),
      appraisals: viewOf([delivery, core, line, self]).appraisals!.map(
        (one) => ({
          ...one,
          components: one.components.filter((c) => c !== "SELF_ASSESSMENT"),
        }),
      ),
      // and the part carries no appraisal of its own either
      parts: viewOf([delivery, core, line, self]).parts.map((part) => {
        const rest = { ...part };
        delete rest.appraisal;
        return rest;
      }),
    };
    mount();
    expect(screen.queryAllByRole("region")).toHaveLength(0);
    expect(screen.getByText("Their own rating")).toBeInTheDocument();
  });

  it("keeps a part's edit and delete beside it under its appraisal", () => {
    mount();
    expect(
      within(group("Results")).getByRole("button", { name: "Edit Delivery" }),
    ).toBeInTheDocument();
    expect(
      within(group("Self appraisal")).getByRole("button", {
        name: "Delete Their own rating",
      }),
    ).toBeInTheDocument();
  });
});

describe("Edit weights, under the three appraisals", () => {
  const open = async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Edit weights" }));
    return { user, dialog: screen.getByRole("dialog") };
  };

  it("groups the fields and says each sum is what is typed", async () => {
    const { dialog } = await open();
    const results = within(
      within(dialog).getByRole("group", { name: "Results" }),
    );
    expect(results.getByLabelText("Delivery")).toBeInTheDocument();
    expect(results.getByText("40% as typed")).toBeInTheDocument();
    expect(
      within(
        within(dialog).getByRole("group", { name: "Manager appraisal" }),
      ).getByText("40% as typed"),
    ).toBeInTheDocument();
    expect(
      within(
        within(dialog).getByRole("group", { name: "Self appraisal" }),
      ).getByText("20% as typed"),
    ).toBeInTheDocument();
  });

  it("follows what is typed without waiting for a save", async () => {
    const { user, dialog } = await open();
    const field = within(dialog).getByLabelText("Core");
    await user.clear(field);
    await user.type(field, "10");
    expect(
      within(
        within(dialog).getByRole("group", { name: "Manager appraisal" }),
      ).getByText("30% as typed"),
    ).toBeInTheDocument();
    // The total still says what is wrong with the whole.
    expect(within(dialog).getByText("90%")).toBeInTheDocument();
  });

  it("claims no sum over a half-typed field", async () => {
    const { user, dialog } = await open();
    const field = within(dialog).getByLabelText("Core");
    await user.clear(field);
    const manager = within(
      within(dialog).getByRole("group", { name: "Manager appraisal" }),
    );
    expect(manager.queryByText(/as typed/)).toBeNull();
    expect(manager.queryByText(/^0%/)).toBeNull();
  });

  it("is the flat editor from a server that sent no groups", async () => {
    view = viewOf([delivery, core, line, self], { withGroups: false });
    const { dialog } = await open();
    expect(within(dialog).queryAllByRole("group")).toHaveLength(0);
    expect(within(dialog).queryByText(/as typed/)).toBeNull();
    expect(within(dialog).getByLabelText("Delivery")).toBeInTheDocument();
  });
});
