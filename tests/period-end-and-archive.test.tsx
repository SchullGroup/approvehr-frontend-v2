import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";
import type {
  ApiCycleParticipants,
  ApiCycleReport,
} from "@/lib/api/performance";

/**
 * Ending a period early, putting one away and getting it back, from the period's own page.
 *
 * What goes wrong here is not a layout. It is a button offered where its only outcome is a refusal
 * (Archive on a running period), a one-way act that does not ask first, a refusal read in a toast that
 * is gone in six seconds, and a control drawn for a server that has no archive. None is a type error.
 */

type Stage = "DRAFT" | "SELF" | "MANAGER" | "CALIBRATION" | "PUBLISHED";

let publish: Mock<(...args: unknown[]) => Promise<unknown>>;
let archive: Mock<(...args: unknown[]) => Promise<unknown>>;
let restore: Mock<(...args: unknown[]) => Promise<unknown>>;
let stage: Stage;
/* `undefined` is a server with no archive at all, `null` is "not archived", a string is archived. */
let archivedAt: string | null | undefined;
let permissions: Record<string, boolean>;
let owing: number | null;
/* The period's report, which the bar follows, and the two reads End early has to ask again. */
let report: ApiCycleReport | null;
let reportReload: Mock<() => void>;
let registerReload: Mock<() => void>;

const stageLabel: Record<Stage, string> = {
  DRAFT: "draft",
  SELF: "self-review",
  MANAGER: "manager review",
  CALIBRATION: "score review",
  PUBLISHED: "published",
};

const participants = (people: number): ApiCycleParticipants =>
  ({
    cycleId: "cycle-1",
    cycleName: "H2 2026 Appraisal",
    stage: "SELF",
    rows: Array.from({ length: people }, (_, index) => ({
      employeeId: `e${String(index)}`,
      employeeName: `Person ${String(index)}`,
      self: { reviewId: `r${String(index)}`, submitted: false },
      managers: [],
      peers: { asked: 0, answered: 0 },
    })),
    counts: { people, selfDone: 0, managerDone: 0 },
  }) as unknown as ApiCycleParticipants;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/periods/cycle-1",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => permissions[permission] ?? false,
  usePermissions: () => ({ loading: false }),
}));
vi.mock("@/lib/store/performance", () => ({
  /* The bar follows the work, so the cards and the period page read the report. These tests are not
     about it, so there is none and the bar is the stage alone. */
  useCycleReport: (_id: string, enabled: boolean) => ({
    cycle: null,
    report: enabled ? report : null,
    loading: false,
    error: null,
    reload: () => reportReload(),
  }),
  useKpis: () => ({
    goals: [],
    cascade: [],
    loading: false,
    error: null,
    reload: () => {},
  }),
  outstandingIn: () => [],
  useCycleQuestions: () => ({
    questions: [],
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useRatingScale: () => ({ scale: { levels: [], max: 5, source: "default" } }),
  useReviewFlags: () => ({
    flags: null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useCycleRegister: () => ({
    cycle: {
      id: "cycle-1",
      name: "H2 2026 Appraisal",
      stage,
      stageLabel: stageLabel[stage],
      ...(archivedAt === undefined ? {} : { archivedAt }),
      dueDate: "2026-11-30",
      scoringFrozen: true,
      departmentIds: [],
      periodStart: null,
      periodEnd: null,
      managersCanAddQuestions: false,
      appraiseOwner: false,
      appraiseHrManager: false,
      questionCount: 3,
      reviewCount: 6,
    },
    participants: owing === null ? null : participants(owing),
    register: null,
    revisionRequests: [],
    revisionsUnavailable: false,
    available: true,
    refusal: null,
    loading: false,
    error: null,
    reload: () => registerReload(),
  }),
  useFrameworkActions: () => ({}),
  useCycleMutations: () => ({
    remind: () => Promise.resolve(null),
    advance: () => Promise.resolve({}),
    publish: (...args: unknown[]) => publish(...args),
    archive: (...args: unknown[]) => archive(...args),
    restore: (...args: unknown[]) => restore(...args),
  }),
}));
vi.mock("@/app/(app)/performance/period-dialogs", () => ({
  QuestionsDialog: () => null,
}));
vi.mock("@/app/(app)/performance/sections-dialog", () => ({
  SectionsDialog: () => null,
}));
vi.mock("@/app/(app)/performance/periods/[id]/ask-peers", () => ({
  AskPeersButton: () => null,
}));
vi.mock(
  "@/app/(app)/performance/periods/[id]/fairness/calibration-audit",
  () => ({ CalibrationAudit: () => null }),
);
vi.mock(
  "@/app/(app)/performance/periods/[id]/fairness/fairness-status",
  () => ({ FairnessStatus: () => null, publishLock: () => null }),
);
vi.mock("@/app/(app)/performance/periods/[id]/period-weights-section", () => ({
  PeriodWeightsSection: () => null,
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

const openMenu = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    screen.getByRole("button", { name: "More for this period" }),
  );
};
const item = (name: string) => screen.queryByRole("menuitem", { name });

beforeEach(() => {
  report = null;
  reportReload = vi.fn();
  registerReload = vi.fn();
  publish = vi.fn().mockResolvedValue({ unscored: [] });
  archive = vi.fn().mockResolvedValue({});
  restore = vi.fn().mockResolvedValue({});
  stage = "SELF";
  archivedAt = null;
  owing = 3;
  permissions = {
    MANAGE_SETTINGS: true,
    EDIT_RECORDS: true,
    VIEW_FAIRNESS: false,
    EXPORT_DATA: false,
  };
});

describe("the bar on the period's page", () => {
  const withProgress = (self: { done: number; of: number }) =>
    ({
      progress: {
        self,
        manager: { done: 0, of: 0 },
        finalised: { done: 0, of: 0 },
        acknowledged: { done: 0, of: 0 },
      },
    }) as unknown as ApiCycleReport;

  it("follows the work, with the stage still at self-review", () => {
    report = withProgress({ done: 3, of: 4 });
    mount();
    expect(
      screen.getByRole("progressbar", { name: "H2 2026 Appraisal progress" }),
    ).toHaveAttribute("aria-valuenow", "19");
  });

  it("is the stage alone while there is no report to follow", () => {
    mount();
    expect(
      screen.getByRole("progressbar", { name: "H2 2026 Appraisal progress" }),
    ).toHaveAttribute("aria-valuemax", "4");
  });

  it("is read again when the period is ended early, so the bar and the page agree", async () => {
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("End early")!);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "End and publish",
      }),
    );
    await screen.findByText("H2 2026 Appraisal ended and published");
    expect(reportReload).toHaveBeenCalled();
    expect(registerReload).toHaveBeenCalled();
  });
});

describe("End early", () => {
  it.each(["SELF", "MANAGER"] as const)(
    "is in the menu while the period is at %s",
    async (value) => {
      stage = value;
      const user = userEvent.setup();
      mount();
      await openMenu(user);
      expect(item("End early")).toBeInTheDocument();
    },
  );

  it.each(["DRAFT", "CALIBRATION", "PUBLISHED"] as const)(
    "is not in the menu at %s: a draft has nothing to end, score review has Publish, and a published period has ended",
    async (value) => {
      stage = value;
      const user = userEvent.setup();
      mount();
      await openMenu(user);
      expect(item("End early")).toBeNull();
    },
  );

  it("is not offered to somebody who may not manage settings", async () => {
    permissions = { ...permissions, MANAGE_SETTINGS: false };
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    expect(item("End early")).toBeNull();
  });

  it("asks first, and publishes nothing on the first press", async () => {
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("End early")!);
    expect(publish).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("End H2 2026 Appraisal now?"),
    ).toBeInTheDocument();
  });

  it("names how many people have not sent everything, and says what happens to their forms", async () => {
    owing = 3;
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("End early")!);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/3 people have not sent everything/);
    expect(dialog).toHaveTextContent(/left out/);
    expect(dialog).toHaveTextContent(/cannot be undone/);
    expect(dialog.textContent).not.toMatch(/delet|discard/i);
  });

  it("names no number when this reader cannot see who owes what", async () => {
    owing = null;
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("End early")!);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/Any form not sent by now is left out/);
    expect(dialog.textContent).not.toMatch(/\d+ (person|people)/);
  });

  it("publishes when confirmed, and says who finishes with no score", async () => {
    publish.mockResolvedValue({ unscored: ["Ada Eze", "Bola Ade"] });
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("End early")!);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "End and publish",
      }),
    );
    expect(publish).toHaveBeenCalledWith("cycle-1");
    expect(
      await screen.findByText("H2 2026 Appraisal ended and published"),
    ).toBeVisible();
    expect(
      screen.getByText("2 people finish with no score: Ada Eze, Bola Ade."),
    ).toBeVisible();
  });

  it("does nothing when the question is dismissed", async () => {
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("End early")!);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /Cancel/,
      }),
    );
    expect(publish).not.toHaveBeenCalled();
  });

  it("keeps the server's refusal in the question, in its own words, and leaves the question open", async () => {
    const said =
      "The fairness check flagged 2 marks. Move the period to calibration and decide on each one before publishing.";
    publish.mockRejectedValue(new ApiError(409, "conflict", said));
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("End early")!);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "End and publish",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("alert")).toHaveTextContent(said);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("clears an old refusal when the question is opened again", async () => {
    publish.mockRejectedValueOnce(new ApiError(409, "conflict", "Not yet."));
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("End early")!);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "End and publish",
      }),
    );
    expect(await screen.findByText("Not yet.")).toBeVisible();
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /Cancel/,
      }),
    );
    await openMenu(user);
    await user.click(item("End early")!);
    expect(screen.queryByText("Not yet.")).not.toBeInTheDocument();
  });
});

describe("Archive", () => {
  it.each(["DRAFT", "PUBLISHED"] as const)(
    "is in the menu for a %s period",
    async (value) => {
      stage = value;
      const user = userEvent.setup();
      mount();
      await openMenu(user);
      expect(item("Archive period")).toBeInTheDocument();
    },
  );

  it.each(["SELF", "MANAGER", "CALIBRATION"] as const)(
    "is not in the menu for a period that is running (%s): end it first",
    async (value) => {
      stage = value;
      const user = userEvent.setup();
      mount();
      await openMenu(user);
      expect(item("Archive period")).toBeNull();
    },
  );

  it("is not offered to somebody who may not manage settings", async () => {
    stage = "PUBLISHED";
    permissions = { ...permissions, MANAGE_SETTINGS: false };
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    expect(item("Archive period")).toBeNull();
  });

  it("is not offered by a server that does not say whether a period is archived", async () => {
    stage = "PUBLISHED";
    archivedAt = undefined;
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    expect(item("Archive period")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Restore period" }),
    ).not.toBeInTheDocument();
  });

  it("asks first, and says it deletes nothing", async () => {
    stage = "PUBLISHED";
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("Archive period")!);
    expect(archive).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Archive H2 2026 Appraisal?"),
    ).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/forms and scores are kept/);
    expect(dialog).toHaveTextContent(/a link to it still opens it/);
  });

  it("archives when confirmed, and says where to find it", async () => {
    stage = "PUBLISHED";
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("Archive period")!);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );
    expect(archive).toHaveBeenCalledWith("cycle-1");
    expect(await screen.findByText("H2 2026 Appraisal archived")).toBeVisible();
    expect(screen.getByText(/Archived on the Periods tab/)).toBeVisible();
  });

  it("keeps the server's refusal in the question", async () => {
    stage = "PUBLISHED";
    const said = '"H2" is already archived.';
    archive.mockRejectedValue(new ApiError(409, "conflict", said));
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    await user.click(item("Archive period")!);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );
    expect(
      within(await screen.findByRole("dialog")).getByRole("alert"),
    ).toHaveTextContent(said);
  });

  it("keeps Delete beside it for a draft, and offers no delete for a published period", async () => {
    stage = "DRAFT";
    const user = userEvent.setup();
    const draft = mount();
    await openMenu(user);
    expect(item("Archive period")).toBeInTheDocument();
    expect(item("Delete period")).toBeInTheDocument();
    draft.unmount();

    stage = "PUBLISHED";
    mount();
    await openMenu(user);
    expect(item("Delete period")).toBeNull();
  });
});

describe("a period that has been put away", () => {
  beforeEach(() => {
    stage = "PUBLISHED";
    archivedAt = "2026-12-07T10:00:00.000Z";
  });

  it("says it is archived, and when", () => {
    mount();
    expect(screen.getByText("Archived")).toBeInTheDocument();
    expect(screen.getByText("Archived 7 Dec 2026")).toBeInTheDocument();
  });

  it("offers Restore as a button, and not Archive", async () => {
    const user = userEvent.setup();
    mount();
    expect(
      screen.getByRole("button", { name: "Restore period" }),
    ).toBeInTheDocument();
    await openMenu(user);
    expect(item("Archive period")).toBeNull();
  });

  it("restores at once, without asking: it is harmless and reversible", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Restore period" }));
    expect(restore).toHaveBeenCalledWith("cycle-1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      await screen.findByText("H2 2026 Appraisal is back in the list"),
    ).toBeVisible();
  });

  it("is not offered to somebody who may not manage settings", () => {
    permissions = { ...permissions, MANAGE_SETTINGS: false };
    mount();
    expect(
      screen.queryByRole("button", { name: "Restore period" }),
    ).not.toBeInTheDocument();
  });

  it("does not offer to start an archived draft: restore it first", () => {
    stage = "DRAFT";
    mount();
    expect(
      screen.queryByRole("button", { name: "Start period" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Restore period" }),
    ).toBeInTheDocument();
  });

  it("does not offer to delete an archived draft", async () => {
    stage = "DRAFT";
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    expect(item("Delete period")).toBeNull();
  });
});

describe("a period that is not archived says nothing of it", () => {
  it("draws no Archived mark and no Restore", () => {
    stage = "PUBLISHED";
    mount();
    expect(screen.queryByText("Archived")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Restore period" }),
    ).not.toBeInTheDocument();
  });
});

/**
 * The way from a period to its results. A link to the Results page is offered only where that page
 * opens on this period: it quietly opens on another one for a draft, which has no scores, and for a
 * period that has been put away, which its list leaves out. A link that goes somewhere else would show
 * another period's figures under this period's name.
 */
describe("the link to this period's results", () => {
  /* The sidebar has a link named Results as well, so this one is named for its period. */
  const resultsLink = () =>
    screen.queryByRole("link", { name: "Results for H2 2026 Appraisal" });

  it("is a button in the header of a running period, naming the period", () => {
    mount();
    expect(resultsLink()).toHaveAttribute(
      "href",
      "/performance/results?period=cycle-1",
    );
  });

  it("is there for a period whose results were shared", () => {
    stage = "PUBLISHED";
    mount();
    expect(resultsLink()).toHaveAttribute(
      "href",
      "/performance/results?period=cycle-1",
    );
  });

  it("is left out of a draft, which has no scores", () => {
    stage = "DRAFT";
    mount();
    expect(resultsLink()).toBeNull();
  });

  it("is left out of a period that has been put away", () => {
    stage = "PUBLISHED";
    archivedAt = "2026-12-07T10:00:00.000Z";
    mount();
    expect(resultsLink()).toBeNull();
  });

  it("does not need the permission to manage settings: it reads the company's figures, it changes nothing", () => {
    permissions = { EDIT_RECORDS: true };
    mount();
    expect(resultsLink()).toBeInTheDocument();
  });

  it("says which period it is for, and starts with the words it shows", () => {
    mount();
    expect(resultsLink()).toHaveAccessibleName(/^Results/);
    expect(resultsLink()).toHaveTextContent(/^Results$/);
  });

  it("is still offered on a server that has no archive", () => {
    archivedAt = undefined;
    mount();
    expect(resultsLink()).toBeInTheDocument();
  });

  it("leaves the full report in the menu, as it was", async () => {
    const user = userEvent.setup();
    mount();
    await openMenu(user);
    expect(item("Report")).toHaveAttribute(
      "href",
      "/performance/periods/cycle-1/report",
    );
  });
});
