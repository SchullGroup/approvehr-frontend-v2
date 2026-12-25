import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiCycleParticipants } from "@/lib/api/performance";

/**
 * The period page: how far each step has come and one next step on top, one list
 * of people with where each stands and their score, tabs only for what has
 * something in them, a menu for the rest, and a redirect for somebody it has
 * nothing to show.
 */

type Fixture = {
  stage: string;
  loading: boolean;
  perms: Record<string, boolean>;
  flagged: number;
  undecided: number;
  lock: string | null;
  questionCount: number;
  participants: ApiCycleParticipants | null;
  register: unknown;
  report: unknown;
};

const fx = vi.hoisted(
  () =>
    ({
      stage: "SELF",
      loading: false,
      perms: {},
      flagged: 0,
      undecided: 0,
      lock: null,
      questionCount: 4,
      participants: null,
      register: null,
      report: null,
    }) as Fixture,
);
const replace = vi.hoisted(() => vi.fn());
const advance = vi.hoisted(() => vi.fn());
const activate = vi.hoisted(() => vi.fn());
const finaliseAll = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace }),
  usePathname: () => "/performance/periods/cycle-1",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => fx.perms[permission] ?? false,
  usePermissions: () => ({ loading: fx.loading }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [] }),
}));
vi.mock("@/lib/store/performance", () => ({
  useCycleReport: () => ({
    cycle: null,
    report: fx.report,
    loading: false,
    error: null,
    reload: () => {},
  }),
  useKpis: () => ({
    goals: [],
    cascade: [],
    loading: false,
    error: null,
    reload: () => {},
  }),
  useReviewFlags: () => ({
    flags: fx.flagged > 0 ? {} : null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useCycleQuestions: () => ({
    questions: [],
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useFramework: () => ({
    competencies: [],
    groups: [],
    loading: false,
    error: null,
    source: "api",
    reload: () => {},
  }),
  useFrameworkActions: () => ({ editable: false }),
  useCycleMutations: () => ({
    advance,
    activate,
    finaliseAll,
    updateCycle: vi.fn(),
  }),
  useCycleRegister: () => ({
    cycle: {
      id: "cycle-1",
      name: "H2 2026 Appraisal",
      stage: fx.stage,
      stageLabel: fx.stage.toLowerCase(),
      dueDate: "2026-12-05",
      scoringFrozen: true,
      departmentIds: [],
      periodStart: null,
      periodEnd: null,
      managersCanAddQuestions: false,
      appraiseOwner: false,
      appraiseHrManager: false,
      questionCount: fx.questionCount,
      reviewCount: 6,
    },
    participants: fx.participants,
    register: fx.register,
    revisionRequests: [],
    revisionsUnavailable: false,
    available: true,
    refusal: null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));
vi.mock("@/app/(app)/performance/period-dialogs", () => ({
  QuestionsDialog: () => null,
}));
vi.mock("@/app/(app)/performance/periods/[id]/ask-peers", () => ({
  AskPeersDialog: () => null,
}));
vi.mock(
  "@/app/(app)/performance/periods/[id]/fairness/calibration-audit",
  () => ({
    CalibrationAudit: () => <div>the calibration audit</div>,
  }),
);
vi.mock("@/app/(app)/performance/periods/[id]/fairness/publish-lock", () => ({
  publishLock: () => fx.lock,
  undecidedScores: () => fx.undecided,
}));
vi.mock(
  "@/app/(app)/performance/periods/[id]/fairness/people-to-review",
  () => ({
    flaggedCount: () => fx.flagged,
  }),
);
vi.mock("@/app/(app)/performance/periods/[id]/period-weights-section", () => ({
  PeriodWeightsSection: () => <div>the weights</div>,
}));
vi.mock("@/components/performance/calibrate-dialog", () => ({
  CalibrateDialog: () => null,
}));

const { PeriodScreen } =
  await import("@/app/(app)/performance/periods/[id]/period-screen");
const { ToastProvider } = await import("@/components/ui");

const mount = () =>
  render(
    <ToastProvider>
      <PeriodScreen cycleId="cycle-1" />
    </ToastProvider>,
  );

const person = (name: string, self: boolean) => ({
  employeeId: name,
  employeeName: name,
  departmentId: null,
  self: { reviewId: `s-${name}`, submitted: self },
  managers: [],
  peers: { asked: 0, answered: 0 },
});
const people = (waiting: number, done = 1): ApiCycleParticipants =>
  ({
    cycleId: "cycle-1",
    cycleName: "H2 2026 Appraisal",
    stage: "SELF",
    rows: [
      ...Array.from({ length: waiting }, (_, i) =>
        person(`Late ${String(i)}`, false),
      ),
      ...Array.from({ length: done }, (_, i) =>
        person(`Done ${String(i)}`, true),
      ),
    ],
    counts: { people: waiting + done, selfDone: done, managerDone: 0 },
  }) as unknown as ApiCycleParticipants;

const row = (name: string, over: Record<string, unknown> = {}) => ({
  employeeId: name,
  employeeName: name,
  jobTitle: "Analyst",
  departmentName: "Finance",
  objectives: { agreed: 2, awaitingApproval: 0 },
  scoreBp: 7200,
  scoreOutOf5: 3.6,
  computedBp: 7200,
  components: [],
  calibration: null,
  signOff: {
    submitted: false,
    finalised: false,
    acknowledged: false,
    disputed: false,
    reviewId: null,
  },
  ...over,
});

const REPORT = {
  progress: {
    self: { done: 3, of: 4 },
    manager: { done: 1, of: 4 },
    finalised: { done: 0, of: 4 },
    acknowledged: { done: 0, of: 0 },
  },
  unfinalised: [],
};

beforeEach(() => {
  fx.stage = "SELF";
  fx.loading = false;
  fx.perms = { EDIT_RECORDS: true, MANAGE_SETTINGS: true, VIEW_FAIRNESS: true };
  fx.flagged = 0;
  fx.undecided = 0;
  fx.lock = null;
  fx.questionCount = 4;
  fx.participants = people(2);
  fx.register = null;
  fx.report = REPORT;
  replace.mockClear();
  advance.mockReset().mockResolvedValue({});
  activate.mockReset().mockResolvedValue({
    participants: 6,
    reviewsCreated: 6,
    notified: 5,
    withoutAgreedObjectives: [],
    withoutAppraiser: [],
    viaFallback: [],
  });
});

const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.textContent);

describe("the tabs", () => {
  it("opens on the people while the period runs", () => {
    mount();
    expect(tabNames()).toEqual(["People", "Questions", "Settings"]);
    expect(screen.getByRole("tab", { name: "People" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("has no Settings tab once published", () => {
    fx.stage = "PUBLISHED";
    mount();
    expect(tabNames()).toEqual(["People", "Questions"]);
  });

  it("leaves out the Questions tab of a started period that has none", () => {
    fx.questionCount = 0;
    mount();
    expect(tabNames()).not.toContain("Questions");
  });

  it("draws one tab as the page, since it is not a choice", () => {
    fx.stage = "PUBLISHED";
    fx.questionCount = 0;
    mount();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("opens a draft on what is left to do before it can start", () => {
    fx.stage = "DRAFT";
    mount();
    expect(tabNames()).toEqual(["Get ready", "Questions", "Settings"]);
    expect(screen.getByText("Who appraises whom")).toBeInTheDocument();
    /* Nothing has been sent, so there is nothing to measure. */
    expect(
      screen.queryByRole("list", { name: "How far this period has got" }),
    ).toBeNull();
  });
});

describe("how far it has come, and the one next step", () => {
  it("counts each step, and reminds while anybody owes a form", () => {
    mount();
    const steps = within(
      screen.getByRole("list", { name: "How far this period has got" }),
    );
    expect(steps.getByText("Self").closest("li")).toHaveTextContent(/3 of 4/);
    expect(
      screen.getByRole("button", { name: "Remind 2 people" }),
    ).toBeInTheDocument();
  });

  it("moves on once nobody owes anything, and asks first", async () => {
    fx.participants = people(0);
    mount();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Open manager appraisals" }));
    /* It cannot be undone. */
    expect(advance).not.toHaveBeenCalled();
    await userEvent.setup().click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Move it",
      }),
    );
    expect(advance).toHaveBeenCalledWith("cycle-1", "MANAGER");
  });

  it("calls the move into the score review by that word", () => {
    fx.stage = "MANAGER";
    fx.participants = people(0);
    mount();
    expect(
      screen.getByRole("button", { name: "Move to score review" }),
    ).toBeInTheDocument();
  });

  it("keeps the move reachable from the menu while somebody still owes a form", async () => {
    mount();
    expect(
      screen.queryByRole("button", { name: "Open manager appraisals" }),
    ).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "More for this period" }));
    await userEvent
      .setup()
      .click(screen.getByRole("menuitem", { name: "Open manager appraisals" }));
    await userEvent.setup().click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Move it",
      }),
    );
    expect(advance).toHaveBeenCalledWith("cycle-1", "MANAGER");
  });

  it("leads to the flagged scores, instead of a button that cannot publish", async () => {
    fx.stage = "CALIBRATION";
    fx.participants = people(0);
    fx.undecided = 2;
    fx.lock = "2 scores flagged by the fairness check still need a decision.";
    mount();
    expect(
      screen.getByRole("link", { name: "Decide 2 flagged scores" }),
    ).toHaveAttribute(
      "href",
      "/performance/periods/cycle-1/fairness?tab=people",
    );
    expect(screen.queryByRole("button", { name: /Publish/ })).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "More for this period" }));
    expect(screen.queryByRole("menuitem", { name: /Publish/ })).toBeNull();
  });

  it("offers Publish once nothing is waiting", () => {
    fx.stage = "CALIBRATION";
    fx.participants = people(0);
    mount();
    expect(
      screen.getByRole("button", { name: "Publish results" }),
    ).toBeInTheDocument();
  });

  describe("scores that are written and not final", () => {
    const written = (count: number) => {
      fx.stage = "CALIBRATION";
      fx.participants = people(0);
      fx.report = {
        ...(fx.report as object),
        unfinalised: Array.from({ length: count }, (_, i) => ({
          employeeId: `e${String(i)}`,
          employeeName: `Person ${String(i)}`,
        })),
      } as typeof fx.report;
    };

    it("comes before Publish, asks first, and does them in one press", async () => {
      written(12);
      finaliseAll.mockResolvedValue({ finalised: 12, notTold: [], left: [] });
      const user = userEvent.setup();
      mount();
      await user.click(
        screen.getByRole("button", { name: "Make 12 scores final" }),
      );
      const dialog = screen.getByRole("dialog");
      expect(finaliseAll).not.toHaveBeenCalled();
      await user.click(
        within(dialog).getByRole("button", { name: "Make final" }),
      );
      expect(finaliseAll).toHaveBeenCalledWith("cycle-1");
      expect(await screen.findByText("12 scores are final")).toBeVisible();
    });

    it("names whoever is left, with the reason and the way to them", async () => {
      written(2);
      finaliseAll.mockResolvedValue({
        finalised: 1,
        notTold: [],
        left: [
          {
            employeeId: "e1",
            employeeName: "Chi Obi",
            reason: "Wait for Ada.",
          },
        ],
      });
      const user = userEvent.setup();
      mount();
      await user.click(
        screen.getByRole("button", { name: "Make 2 scores final" }),
      );
      await user.click(screen.getByRole("button", { name: "Make final" }));
      expect(await screen.findByText("1 score is final")).toBeVisible();
      expect(screen.getByText("Wait for Ada.")).toBeVisible();
      expect(screen.getByRole("link", { name: "Chi Obi" })).toHaveAttribute(
        "href",
        "/performance/periods/cycle-1/people/e1",
      );
    });

    it("is said before publishing, with the button beside it", async () => {
      written(1);
      const user = userEvent.setup();
      mount();
      await user.click(
        screen.getByRole("button", { name: "More for this period" }),
      );
      await user.click(
        screen.getByRole("menuitem", { name: "Publish results" }),
      );
      const dialog = screen.getByRole("dialog");
      expect(dialog).toHaveTextContent("1 score is not final yet");
      await user.click(
        within(dialog).getByRole("button", { name: "Make it final" }),
      );
      expect(
        await screen.findByText("Make 1 score final?"),
      ).toBeInTheDocument();
    });

    it("waits for flagged scores, and for score review", async () => {
      written(3);
      fx.undecided = 2;
      fx.lock = "2 scores still need a decision.";
      const first = mount();
      const user = userEvent.setup();
      await user.click(
        screen.getByRole("button", { name: "More for this period" }),
      );
      expect(screen.queryByRole("menuitem", { name: /final/ })).toBeNull();
      first.unmount();
      written(3);
      fx.undecided = 0;
      fx.lock = null;
      fx.stage = "MANAGER";
      mount();
      expect(screen.queryByRole("button", { name: /scores final/ })).toBeNull();
    });
  });

  it("offers nothing to do to somebody who cannot manage settings", async () => {
    fx.perms = { EDIT_RECORDS: true };
    mount();
    expect(
      screen.getByRole("list", { name: "How far this period has got" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remind/ })).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "More for this period" }));
    for (const act of [
      "Open manager appraisals",
      "End early",
      "Edit details",
      "Archive period",
      "Delete period",
    ]) {
      expect(screen.queryByRole("menuitem", { name: act })).toBeNull();
    }
  });
});

describe("the menu", () => {
  const menu = async () => {
    mount();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "More for this period" }));
    return screen.getAllByRole("menuitem").map((item) => item.textContent);
  };

  it("holds the places a period leads to", async () => {
    expect(await menu()).toEqual(
      expect.arrayContaining([
        "Results",
        "Report",
        "Talent map",
        "Fairness check",
        "Who appraises whom",
      ]),
    );
  });

  it("says how many scores the fairness check flagged", async () => {
    fx.flagged = 3;
    expect(await menu()).toContain("Fairness check, 3 flagged");
  });

  it("has no fairness check for somebody who may not see it", async () => {
    fx.perms = { EDIT_RECORDS: true, MANAGE_SETTINGS: true };
    expect((await menu()).join()).not.toMatch(/Fairness/);
  });
});

describe("somebody the page has nothing to show", () => {
  it("is sent to their own Performance page", () => {
    fx.perms = {};
    const { container } = mount();
    expect(replace).toHaveBeenCalledWith("/performance");
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText("This page covers the whole company")).toBeNull();
  });

  it("is not sent anywhere while who they are is still being worked out", () => {
    fx.perms = {};
    fx.loading = true;
    mount();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("the scores", () => {
  const registerOf = (rows: unknown[]) => ({
    weightsFrom: "frozen",
    weightsTotalBp: 10000,
    counts: {},
    rows,
  });

  it("shows no moves while no score was moved", () => {
    fx.stage = "CALIBRATION";
    fx.participants = people(0);
    fx.register = registerOf([row("Done 0")]);
    mount();
    expect(screen.queryByText("the calibration audit")).toBeNull();
  });

  it("shows the moves under the people once a score has been moved", () => {
    fx.stage = "CALIBRATION";
    fx.participants = people(0);
    fx.register = registerOf([
      row("Done 0", {
        calibration: { originalBp: 7000, calibratedBp: 6200, reason: "Agreed" },
      }),
    ]);
    mount();
    expect(screen.getByText("the calibration audit")).toBeInTheDocument();
  });
});

describe("Settings", () => {
  it("says who is appraised on a draft", async () => {
    fx.stage = "DRAFT";
    mount();
    await userEvent
      .setup()
      .click(screen.getByRole("tab", { name: "Settings" }));
    expect(screen.queryByText("Delete this period")).toBeNull();
    expect(screen.queryByText("Who is included")).toBeNull();
    expect(screen.getByText("Who is appraised")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Appraise the Owner in this period"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Managers say how far each person could go"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Off for both by default/)).toBeNull();
  });
});

describe("starting the period", () => {
  const SENTENCE =
    "Manager appraisal is 40% of the score and nothing counts towards it. Turn on Counts towards the score for a question that sits under one of its sections, or work a subsection out from its overall rating, then start the period.";

  const openStart = async (user: ReturnType<typeof userEvent.setup>) => {
    fx.stage = "DRAFT";
    mount();
    await user.click(screen.getByRole("button", { name: "Start period" }));
    return screen.getByRole("dialog");
  };

  it("ends on a page that says who was told, and what comes next", async () => {
    const user = userEvent.setup();
    const dialog = await openStart(user);
    await user.click(within(dialog).getByRole("button", { name: "Start it" }));
    await waitFor(() => expect(activate).toHaveBeenCalledWith("cycle-1"));
    expect(
      await screen.findByText("H2 2026 Appraisal has started"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^6 people have a form\. 5 people told in the app/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "See who is in it" }));
    await waitFor(() =>
      expect(screen.queryByText("H2 2026 Appraisal has started")).toBeNull(),
    );
  });

  it("keeps the question open with the server's refusal in its own words, and nothing is started", async () => {
    const user = userEvent.setup();
    activate.mockRejectedValue(new ApiError(422, "unprocessable", SENTENCE));
    const dialog = await openStart(user);
    await user.click(within(dialog).getByRole("button", { name: "Start it" }));
    const refusal = await screen.findByText(SENTENCE);
    expect(refusal).toHaveAttribute("role", "alert");
    /* Still there to read, and to try again from. */
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Start it",
      }),
    ).toBeEnabled();
  });

  it("drops the refusal when the question is closed and opened again", async () => {
    const user = userEvent.setup();
    activate.mockRejectedValue(new ApiError(422, "unprocessable", SENTENCE));
    const dialog = await openStart(user);
    await user.click(within(dialog).getByRole("button", { name: "Start it" }));
    await screen.findByText(SENTENCE);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancel",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Start period" }));
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });

  it("says a failure that is not a refusal in the question too, with no status code", async () => {
    const user = userEvent.setup();
    activate.mockRejectedValue(new Error("network"));
    const dialog = await openStart(user);
    await user.click(within(dialog).getByRole("button", { name: "Start it" }));
    const said = await within(screen.getByRole("dialog")).findByRole("alert");
    expect(said.textContent).not.toMatch(/network|\d{3}/);
    expect(said.textContent).not.toBe("");
  });
});
