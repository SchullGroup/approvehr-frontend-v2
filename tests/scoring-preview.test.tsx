import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiScoringPreview } from "@/lib/api/performance";

/**
 * What counts towards the score, as the server reads it.
 *
 * Every sentence about a warning or a section with nothing under it is the server's and is drawn as it
 * came: the warning in plain red words beside the appraisal's row, the soft mark as a small icon beside
 * the section. What is written here is a label. A reader who may not manage settings is not asked, a
 * server that predates the read has none, and a read that failed says so: none of them is "nothing
 * counts", and none draws a warning.
 */

const { ScoringPreviewCard } =
  await import("@/components/performance/scoring-preview");

type Read = Parameters<typeof ScoringPreviewCard>[0]["result"];
const hook = { state: {} as Read };
/** The card, drawn from the read the screen would hand it. */
const Subject = () => <ScoringPreviewCard result={hook.state} />;

const WARNING =
  "Manager appraisal is 40% of the score and nothing counts towards it.";
const MARK =
  "Behavioural competency has a weight under Manager appraisal and nothing counts towards it, so it is left out of the score and the other sections share its weight.";

const preview = (over: Partial<ApiScoringPreview> = {}): ApiScoringPreview => ({
  basis: { cycleId: "c1", cycleName: "H2 2026 appraisal", stage: "DRAFT" },
  from: "saved",
  problems: [],
  appraisals: [
    {
      appraisal: "RESULTS",
      label: "Results",
      weightBp: 2000,
      workedOutFrom: "QUESTIONS",
      counts: true,
      warning: null,
      parts: [
        { kind: "OBJECTIVES", weightBp: 7000 },
        { kind: "TASKS", weightBp: 3000 },
      ],
      sections: [],
      overallRating: false,
    },
    {
      appraisal: "MANAGER",
      label: "Manager appraisal",
      weightBp: 4000,
      workedOutFrom: "QUESTIONS",
      counts: true,
      warning: null,
      parts: [],
      overallRating: false,
      sections: [
        {
          sectionId: "s-core",
          name: "Core competencies",
          weightBp: 6000,
          mark: null,
          items: [
            {
              kind: "SUBSECTION_QUESTIONS",
              competencyId: "k-team",
              name: "Teamwork",
              weightBp: 7000,
              questions: [
                {
                  questionId: "q1",
                  prompt: "How well did they work with others?",
                  kind: "RATING",
                },
                {
                  questionId: "q2",
                  prompt: "Did they ask for help?",
                  kind: "BOOLEAN",
                },
              ],
            },
            {
              kind: "SUBSECTION_RATING",
              competencyId: "k-craft",
              name: "Craft",
              answerKind: "RATING",
            },
            {
              kind: "OTHER_QUESTIONS",
              weightBp: 3000,
              questions: [
                {
                  questionId: "q3",
                  prompt: "How was the handover?",
                  kind: "CHOICE",
                },
              ],
            },
          ],
        },
        {
          sectionId: "s-beh",
          name: "Behavioural competency",
          weightBp: 4000,
          mark: MARK,
          items: [],
        },
        {
          sectionId: "s-off",
          name: "Leadership",
          weightBp: 0,
          mark: null,
          items: [],
        },
      ],
    },
    {
      appraisal: "SELF",
      label: "Self appraisal",
      weightBp: 4000,
      workedOutFrom: "OVERALL_RATING",
      counts: true,
      warning: null,
      parts: [],
      sections: [],
      overallRating: true,
    },
  ],
  ...over,
});

beforeEach(() => {
  hook.state = {
    preview: preview(),
    loading: false,
    error: null,
    predates: false,
    reload: vi.fn(),
  };
});

describe("when there is nothing to draw", () => {
  it("draws nothing where there is no read: the reader is not asked, or there is no server", () => {
    hook.state = { ...hook.state, preview: null, loading: false, error: null };
    const { container } = render(<Subject />);
    expect(container).toBeEmptyDOMElement();
  });
  it("draws nothing on a server that predates it", () => {
    hook.state = { ...hook.state, preview: null, predates: true };
    const { container } = render(<Subject />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("what is drawn", () => {
  it("names each appraisal with its weight", () => {
    render(<Subject />);
    for (const [name, weight] of [
      ["Results", "20%"],
      ["Manager appraisal", "40%"],
      ["Self appraisal", "40%"],
    ] as const) {
      const heading = within(screen.getByRole("region", { name })).getByRole(
        "heading",
        { name },
      );
      expect(heading.nextElementSibling).toHaveTextContent(weight);
    }
  });

  it("splits Results into its parts, with their weights", () => {
    render(<Subject />);
    const results = screen.getByRole("region", { name: "Results" });
    expect(within(results).getByText("Objectives")).toBeInTheDocument();
    expect(within(results).getByText("70%")).toBeInTheDocument();
    expect(within(results).getByText("Tasks done")).toBeInTheDocument();
    expect(within(results).getByText("30%")).toBeInTheDocument();
  });

  it("lists each section's subsections and the scored questions under them, with their kinds", () => {
    render(<Subject />);
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    expect(within(manager).getByText("Core competencies")).toBeInTheDocument();
    expect(within(manager).getByText("Teamwork")).toBeInTheDocument();
    expect(
      within(manager).getByText("How well did they work with others?"),
    ).toBeInTheDocument();
    expect(
      within(manager).getByText("A rating from 1 to 5"),
    ).toBeInTheDocument();
    expect(
      within(manager).getByText("Did they ask for help?"),
    ).toBeInTheDocument();
    expect(within(manager).getByText("Yes or no")).toBeInTheDocument();
    expect(within(manager).getByText("Other questions")).toBeInTheDocument();
    expect(
      within(manager).getByText("How was the handover?"),
    ).toBeInTheDocument();
    expect(within(manager).getByText("Pick from a list")).toBeInTheDocument();
  });

  it("says a subsection worked out from one rating is, and lists no question under it", () => {
    render(<Subject />);
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    const craft = within(manager)
      .getByText("Craft")
      .closest("li") as HTMLElement;
    expect(
      within(craft).getByText("Worked out from its overall rating."),
    ).toBeInTheDocument();
  });

  it("says an appraisal worked out from its overall rating is, and lists no section", () => {
    render(<Subject />);
    const self = screen.getByRole("region", { name: "Self appraisal" });
    expect(
      within(self).getByText("Worked out from its overall rating."),
    ).toBeInTheDocument();
    expect(within(self).queryByRole("list")).toBeNull();
  });

  it("gives a subsection and the other questions a weight only while subsections are weighted", () => {
    render(<Subject />);
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    expect(within(manager).getByText("70%")).toBeInTheDocument();
    expect(within(manager).getByText("30%")).toBeInTheDocument();
    hook.state = {
      ...hook.state,
      preview: preview({
        appraisals: preview().appraisals.map((a) => ({
          ...a,
          sections: a.sections.map((s) => ({
            ...s,
            items: s.items.map((i) =>
              "weightBp" in i ? { ...i, weightBp: null } : i,
            ),
          })),
        })),
      }),
    };
    const { container } = render(<Subject />);
    const none = within(
      container.querySelectorAll("section")[1] as HTMLElement,
    );
    expect(none.queryByText("70%")).toBeNull();
    expect(none.queryByText("30%")).toBeNull();
  });

  it("says a section with no weight is not counted here, and does not call it 0%", () => {
    render(<Subject />);
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    const leadership = within(manager)
      .getByText("Leadership")
      .closest("li") as HTMLElement;
    expect(
      within(leadership).getByText("Not counted here"),
    ).toBeInTheDocument();
    expect(within(leadership).queryByText("0%")).toBeNull();
  });

  it("says which period's questions were read, in its own name", () => {
    render(<Subject />);
    expect(
      screen.getByText("Questions are read from H2 2026 appraisal."),
    ).toBeInTheDocument();
  });

  it("says there is no period to read when there is none", () => {
    hook.state = { ...hook.state, preview: preview({ basis: null }) };
    render(<Subject />);
    expect(
      screen.getByText("No period has been made yet, so no question is read."),
    ).toBeInTheDocument();
  });
});

describe("what the server says", () => {
  it("draws an appraisal's warning in plain red words, as sent", () => {
    hook.state = {
      ...hook.state,
      preview: preview({
        appraisals: preview().appraisals.map((a) =>
          a.appraisal === "MANAGER"
            ? { ...a, counts: false, warning: WARNING }
            : a,
        ),
      }),
    };
    render(<Subject />);
    const warning = screen.getByText(WARNING);
    expect(warning.className).toMatch(/text-danger-text/);
    /* Beside the row it is about, not in a box and not behind an icon. */
    expect(warning.className).not.toMatch(/border|bg-/);
    expect(
      within(
        screen.getByRole("region", { name: "Manager appraisal" }),
      ).getByText(WARNING),
    ).toBeInTheDocument();
  });

  it("draws no warning when the server sends none", () => {
    render(<Subject />);
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("puts the soft mark beside the section it is about, as an icon with the server's words", async () => {
    render(<Subject />);
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    const row = within(manager)
      .getByText("Behavioural competency")
      .closest("li") as HTMLElement;
    const icon = within(row).getByRole("button", { name: MARK });
    expect(icon).toBeInTheDocument();
    /* A section without one carries none. */
    const core = within(manager)
      .getByText("Core competencies")
      .closest("li") as HTMLElement;
    expect(within(core).queryByRole("button", { name: MARK })).toBeNull();
  });
});

describe("a read that has not given an answer", () => {
  it("says it is on its way, and draws no warning and no weight", () => {
    hook.state = { ...hook.state, preview: null, loading: true };
    render(<Subject />);
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(screen.queryByRole("region", { name: "Results" })).toBeNull();
  });

  it("says it could not be read, with a way to try again, and does not say nothing counts", async () => {
    const user = userEvent.setup();
    hook.state = {
      ...hook.state,
      preview: null,
      error: new ApiError(500, "server_error", "boom"),
    };
    render(<Subject />);
    expect(screen.queryByRole("region", { name: "Results" })).toBeNull();
    const retry = screen.getByRole("button", { name: /try again/i });
    await user.click(retry);
    expect(hook.state.reload).toHaveBeenCalled();
  });
});

describe("what has no weight is not listed as if it counted", () => {
  const zeroed = (
    over: (
      a: ApiScoringPreview["appraisals"][number],
    ) => ApiScoringPreview["appraisals"][number],
  ) =>
    preview({
      appraisals: preview().appraisals.map((a) =>
        a.appraisal === "MANAGER" ? over(a) : a,
      ),
    });

  it("reads an appraisal with no weight as Not counted, and lists nothing under it", () => {
    hook.state = {
      ...hook.state,
      preview: zeroed((a) => ({ ...a, weightBp: 0 })),
    };
    render(<Subject />);
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    expect(within(manager).getByText("Not counted")).toBeInTheDocument();
    expect(within(manager).queryByText("40%")).toBeNull();
    expect(within(manager).queryByText("Core competencies")).toBeNull();
    expect(within(manager).queryByText("Teamwork")).toBeNull();
  });

  it("lists none of the questions under a section that is not counted here, whatever the server sends", () => {
    hook.state = {
      ...hook.state,
      preview: zeroed((a) => ({
        ...a,
        sections: a.sections.map((s) =>
          s.sectionId === "s-core" ? { ...s, weightBp: 0 } : s,
        ),
      })),
    };
    render(<Subject />);
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    expect(within(manager).getByText("Core competencies")).toBeInTheDocument();
    expect(within(manager).queryByText("Teamwork")).toBeNull();
    expect(
      within(manager).queryByText("How well did they work with others?"),
    ).toBeNull();
  });

  it("reads a part of Results with no weight as not counted here, and not as 0%", () => {
    hook.state = {
      ...hook.state,
      preview: preview({
        appraisals: preview().appraisals.map((a) =>
          a.appraisal === "RESULTS"
            ? {
                ...a,
                parts: [
                  { kind: "OBJECTIVES" as const, weightBp: 10000 },
                  { kind: "TASKS" as const, weightBp: 0 },
                ],
              }
            : a,
        ),
      }),
    };
    render(<Subject />);
    const results = screen.getByRole("region", { name: "Results" });
    const tasks = within(results)
      .getByText("Tasks done")
      .closest("li") as HTMLElement;
    expect(within(tasks).getByText("Not counted here")).toBeInTheDocument();
    expect(within(tasks).queryByText("0%")).toBeNull();
  });

  it("puts a part's weight beside its name, as a section's is", () => {
    render(<Subject />);
    const results = screen.getByRole("region", { name: "Results" });
    const objectives = within(results)
      .getByText("Objectives")
      .closest("li") as HTMLElement;
    expect(objectives.className).not.toMatch(/justify-between/);
    expect(within(objectives).getByText("70%")).toBeInTheDocument();
  });
});

describe("each appraisal folds", () => {
  const regionOf = (name: string) => screen.getByRole("region", { name });
  const toggle = (name: string) =>
    within(regionOf(name)).getByRole("button", { name });
  const panelOf = (name: string) =>
    document.getElementById(toggle(name).getAttribute("aria-controls") ?? "")!;

  it("opens an appraisal that has something inside it, and a press folds it away and back", async () => {
    const user = userEvent.setup();
    render(<Subject />);
    expect(toggle("Manager appraisal")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(panelOf("Manager appraisal").hidden).toBe(false);
    await user.click(toggle("Manager appraisal"));
    expect(toggle("Manager appraisal")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(panelOf("Manager appraisal").hidden).toBe(true);
    /* Another appraisal is not touched. */
    expect(toggle("Results")).toHaveAttribute("aria-expanded", "true");
    await user.click(toggle("Manager appraisal"));
    expect(panelOf("Manager appraisal").hidden).toBe(false);
  });

  it("keeps the server's warning in view when its appraisal is folded away", async () => {
    const user = userEvent.setup();
    hook.state = {
      ...hook.state,
      preview: preview({
        appraisals: preview().appraisals.map((a) =>
          a.appraisal === "MANAGER"
            ? { ...a, counts: false, warning: WARNING }
            : a,
        ),
      }),
    };
    render(<Subject />);
    await user.click(toggle("Manager appraisal"));
    expect(panelOf("Manager appraisal").hidden).toBe(true);
    const warning = screen.getByText(WARNING);
    expect(warning.closest("[hidden]")).toBeNull();
    expect(regionOf("Manager appraisal").contains(warning)).toBe(true);
  });

  it("has no toggle on an appraisal weighted at nothing, which lists nothing under it", () => {
    hook.state = {
      ...hook.state,
      preview: preview({
        appraisals: preview().appraisals.map((a) =>
          a.appraisal === "MANAGER" ? { ...a, weightBp: 0 } : a,
        ),
      }),
    };
    render(<Subject />);
    expect(
      within(regionOf("Manager appraisal")).queryByRole("button", {
        name: "Manager appraisal",
      }),
    ).toBeNull();
    expect(
      within(regionOf("Manager appraisal")).queryByText("Core competencies"),
    ).toBeNull();
    expect(toggle("Results")).toHaveAttribute("aria-expanded", "true");
  });
});
