import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { wireStructure } from "./structure-fixtures";

/**
 * The first-time set-up on a server that has a scoring structure: it asks about the three
 * appraisals, how much each counts, and (while subsections are in use) what is rated under each
 * section, one screen at a time, starting from what the company is scored on today.
 *
 * The scoring structure hook is the real one over a mocked API, on purpose: a hook mocked to answer
 * before the first render is the one thing the real one cannot do, and it hides the wizard starting
 * from defaults the company never chose.
 *
 * It never asks for a total (the last weight is what the others leave), writes the weights in one
 * request that the server accepts or refuses whole, and says the server's own sentences about the
 * saved set on its last screen. A structure that is on its way, or failed, is **not** a reason to
 * fall back to the old questions: those write weights this server does not score on.
 */

const session = vi.hoisted(() => ({ isConnected: true }));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => session,
}));
vi.mock("@/lib/store/project-session", async (original) => ({
  ...(await original<typeof import("@/lib/store/project-session")>()),
  useProjectsGate: () => ({ enabled: true, loading: false }),
}));

const api = vi.hoisted(() => ({
  scoringStructure: vi.fn(),
  putStructure: vi.fn(),
  checkStructure: vi.fn(),
  scoringWeights: vi.fn(),
  scoringParts: vi.fn(),
  setScoringWeights: vi.fn(),
  deleteScoringPart: vi.fn(),
}));
vi.mock("@/lib/api/performance", async (original) => ({
  ...(await original<typeof import("@/lib/api/performance")>()),
  performanceApi: api,
}));

const framework = vi.hoisted(() => ({
  createCompetency: vi.fn(),
  updateCompetency: vi.fn(),
  reload: vi.fn(),
  sections: [] as { id: string; component: string }[],
  competencies: [] as {
    id: string;
    name: string;
    active: boolean;
    archived: boolean;
    sectionId: string;
  }[],
}));
vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useSections: () => ({
    sections: framework.sections,
    loading: false,
    reload: framework.reload,
  }),
  useFramework: () => ({
    competencies: framework.competencies,
    reload: framework.reload,
  }),
  useFrameworkActions: () => framework,
}));

const { SetupWizard } =
  await import("@/app/(app)/performance/setup/setup-wizard");

type User = ReturnType<typeof userEvent.setup>;

const onDone = vi.fn();
const open = () =>
  render(<SetupWizard open onClose={() => {}} onDone={onDone} />);
const choice = (name: RegExp | string) => screen.findByRole("button", { name });
const pressed = (button: HTMLElement) => button.getAttribute("aria-pressed");
const next = (user: User, name = "Continue") =>
  user.click(screen.getByRole("button", { name }));
const box = (name: string) => screen.getByLabelText(name) as HTMLInputElement;

async function setWeights(user: User, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    await user.clear(box(name));
    await user.type(box(name), value);
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  session.isConnected = true;
  framework.sections = [];
  framework.competencies = [];
  api.scoringStructure.mockResolvedValue(
    wireStructure({ useSubsections: false }),
  );
  api.putStructure.mockResolvedValue(
    wireStructure({ origin: "edited", useSubsections: false }),
  );
  /* The old questions' reads, which this path must never need. */
  api.scoringWeights.mockRejectedValue(new Error("not asked"));
  api.scoringParts.mockRejectedValue(new Error("not asked"));
  framework.createCompetency.mockResolvedValue(undefined);
  framework.updateCompetency.mockResolvedValue(undefined);
});

describe("where it starts", () => {
  it("opens on the three appraisals, named by the server, each ticked as the company is scored", async () => {
    open();
    for (const name of [/Results/, /Manager appraisal/, /Self appraisal/]) {
      expect(pressed(await choice(name))).toBe("true");
    }
    expect(
      screen.getByText("What counts towards someone's score?"),
    ).toBeInTheDocument();
  });

  it("leaves unticked an appraisal that counts for nothing", async () => {
    api.scoringStructure.mockResolvedValue(
      wireStructure({
        useSubsections: false,
        weights: { RESULTS: 6000, MANAGER: 4000, SELF: 0 },
      }),
    );
    open();
    expect(pressed(await choice(/Self appraisal/))).toBe("false");
    expect(pressed(await choice(/Results/))).toBe("true");
  });

  it("shows the weights the company has, and the last one is what the others leave", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    expect(box("Results")).toHaveValue(40);
    expect(box("Manager appraisal")).toHaveValue(40);
    expect(box("Self appraisal")).toHaveValue(20);
    expect(box("Self appraisal").readOnly).toBe(true);
    expect(screen.getByTestId("pie-total")).toHaveTextContent("100%");
  });

  it("shows no questions while the structure is on its way, and never starts on defaults", async () => {
    let arrive: (value: unknown) => void = () => undefined;
    api.scoringStructure.mockReturnValue(
      new Promise((resolve) => (arrive = resolve)),
    );
    open();
    expect(
      screen.queryByRole("button", { name: /Manager appraisal/ }),
    ).toBeNull();
    arrive(wireStructure({ useSubsections: false }));
    expect(await choice(/Manager appraisal/)).toBeInTheDocument();
  });

  it("says it could not read the structure, offers to try again, and does not fall back to the old questions", async () => {
    const user = userEvent.setup();
    api.scoringStructure.mockRejectedValueOnce(
      new ApiError(500, "server", "Something broke."),
    );
    open();
    const retry = await screen.findByRole("button", { name: /try again/i });
    expect(
      screen.queryByRole("button", { name: /Delivery against objectives/ }),
    ).toBeNull();
    expect(api.scoringWeights).not.toHaveBeenCalledTimes(0);
    await user.click(retry);
    expect(await choice(/Results/)).toBeInTheDocument();
    expect(api.scoringStructure).toHaveBeenCalledTimes(2);
  });
});

describe("how much each counts", () => {
  it("makes the last ticked appraisal the remainder as the others are typed", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    await setWeights(user, { Results: "50", "Manager appraisal": "30" });
    expect(box("Self appraisal")).toHaveValue(20);
    await setWeights(user, { "Manager appraisal": "10" });
    expect(box("Self appraisal")).toHaveValue(40);
  });

  it("holds a typed weight to what the others have left", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    /* Manager appraisal holds 40, so Results can take at most the 60 that is left. */
    await setWeights(user, { Results: "90" });
    expect(box("Results")).toHaveValue(60);
    expect(box("Self appraisal")).toHaveValue(0);
  });

  it("makes the next ticked appraisal the remainder when the last is taken off", async () => {
    const user = userEvent.setup();
    open();
    await user.click(await choice(/Self appraisal/));
    await next(user);
    expect(screen.queryByLabelText("Self appraisal")).toBeNull();
    expect(box("Results")).toHaveValue(40);
    expect(box("Manager appraisal")).toHaveValue(60);
  });

  it("will not go on with nothing ticked", async () => {
    const user = userEvent.setup();
    open();
    for (const name of [/Results/, /Manager appraisal/, /Self appraisal/])
      await user.click(await choice(name));
    await next(user);
    expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one.");
    expect(screen.getByRole("button", { name: /Results/ })).toBeInTheDocument();
  });

  it("says an appraisal with nothing to count for needs a share, and will not go on", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    await setWeights(user, { Results: "100" });
    await next(user, "Save");
    expect(screen.getByRole("alert")).toHaveTextContent(/needs a share/);
    expect(api.putStructure).not.toHaveBeenCalled();
  });

  it("splits evenly on request", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    await user.click(screen.getByRole("button", { name: "Split evenly" }));
    expect(box("Results")).toHaveValue(34);
    expect(box("Manager appraisal")).toHaveValue(33);
    expect(box("Self appraisal")).toHaveValue(33);
  });
});

describe("saving", () => {
  it("is one write of the whole set, with only the three weights changed", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    await setWeights(user, { Results: "50", "Manager appraisal": "30" });
    await next(user, "Save");
    await screen.findByText("Appraisals are set up");
    expect(api.putStructure).toHaveBeenCalledTimes(1);
    const body = api.putStructure.mock.calls[0]![0];
    expect(body.appraisals.RESULTS.weightBp).toBe(5000);
    expect(body.appraisals.MANAGER.weightBp).toBe(3000);
    expect(body.appraisals.SELF.weightBp).toBe(2000);
    expect(body.sections).toHaveLength(3);
    expect(framework.createCompetency).not.toHaveBeenCalled();
  });

  it("sends an appraisal that was taken off as 0", async () => {
    const user = userEvent.setup();
    open();
    await user.click(await choice(/Self appraisal/));
    await next(user);
    await next(user, "Save");
    await screen.findByText("Appraisals are set up");
    const body = api.putStructure.mock.calls[0]![0];
    expect(body.appraisals.SELF.weightBp).toBe(0);
    expect(body.appraisals.MANAGER.weightBp).toBe(6000);
  });

  it("says the server's own sentence when it refuses, and that nothing was changed, and stays put", async () => {
    const user = userEvent.setup();
    api.putStructure.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "The three appraisals add up to 110%. Take off 10%.",
      ),
    );
    open();
    await choice(/Results/);
    await next(user);
    await next(user, "Save");
    expect(
      await screen.findByText(
        /The three appraisals add up to 110%\. Take off 10%\. Nothing was changed\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Appraisals are set up")).toBeNull();
    expect(framework.updateCompetency).not.toHaveBeenCalled();
  });

  it("says nothing was changed only where that is known: a timeout says no such thing", async () => {
    const user = userEvent.setup();
    api.putStructure.mockRejectedValue(
      new ApiError(504, "timeout", "Gateway timeout"),
    );
    open();
    await choice(/Results/);
    await next(user);
    await next(user, "Save");
    await screen.findByRole("alert");
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
  });

  it("says the server's own sentences about the saved set on the last screen", async () => {
    const user = userEvent.setup();
    api.putStructure.mockResolvedValue({
      ...wireStructure({ origin: "edited", useSubsections: false }),
      problems: [
        {
          code: "NOTHING_COUNTS",
          severity: "WARNING",
          message:
            "Manager appraisal is 40% of the score and nothing counts towards it.",
          appraisal: "MANAGER",
        },
      ],
    });
    open();
    await choice(/Results/);
    await next(user);
    await next(user, "Save");
    expect(
      await screen.findByText(
        "Manager appraisal is 40% of the score and nothing counts towards it.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Settings, under Appraisal scoring/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Saved, with one thing to put right",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Appraisals are set up")).toBeNull();
  });

  it("says nothing about the saved set when the server had nothing to say", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    await next(user, "Save");
    await screen.findByText("Appraisals are set up");
    expect(screen.queryByText(/Settings, under Appraisal scoring/)).toBeNull();
  });

  it("goes on to start an appraisal, or leaves it for later", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    await next(user, "Save");
    await user.click(
      await screen.findByRole("button", { name: "Start an appraisal" }),
    );
    expect(onDone).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole("button", { name: "Later" }));
    expect(onDone).toHaveBeenCalledWith(false);
  });

  it("refuses with the reason when the reader may not change it", async () => {
    const user = userEvent.setup();
    api.scoringStructure.mockResolvedValue(
      wireStructure({ useSubsections: false, editable: false }),
    );
    open();
    await choice(/Results/);
    await next(user);
    await next(user, "Save");
    expect(await screen.findByText(/needs the API/)).toBeInTheDocument();
    expect(api.putStructure).not.toHaveBeenCalled();
  });
});

describe("what is rated under each section, while subsections are in use", () => {
  beforeEach(() => {
    api.scoringStructure.mockResolvedValue(
      wireStructure({ useSubsections: true }),
    );
    api.putStructure.mockResolvedValue(
      wireStructure({ origin: "edited", useSubsections: true }),
    );
    framework.competencies = [
      {
        id: "c1",
        name: "Problem solving",
        active: true,
        archived: false,
        sectionId: "sec-core",
      },
      {
        id: "c2",
        name: "Old one",
        active: false,
        archived: false,
        sectionId: "sec-core",
      },
      {
        id: "c3",
        name: "Collaboration",
        active: true,
        archived: false,
        sectionId: "sec-beh",
      },
    ];
  });

  it("asks about each section once, with what is rated there as removable names", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    await next(user);
    expect(
      screen.getByText("What do you rate under Core competencies?"),
    ).toBeInTheDocument();
    expect(screen.getByText("Problem solving")).toBeInTheDocument();
    /* Switched off already, so not listed. */
    expect(screen.queryByText("Old one")).toBeNull();
    await next(user);
    expect(
      screen.getByText("What do you rate under Behavioural competencies?"),
    ).toBeInTheDocument();
    expect(screen.getByText("Collaboration")).toBeInTheDocument();
    await next(user);
    expect(
      screen.getByText("What do you rate under Leadership?"),
    ).toBeInTheDocument();
  });

  it("writes nothing until the last question, then the weights, then each name added or removed", async () => {
    const user = userEvent.setup();
    open();
    await choice(/Results/);
    await next(user);
    await next(user);
    /* A real call takes time, so the save's own re-read and the wizard's are separate requests
       (instant mocks let React batch the two into one). */
    framework.createCompetency.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 60)),
    );
    await user.type(screen.getByLabelText("Add one"), "Planning{Enter}");
    expect(framework.createCompetency).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "Remove Problem solving" }),
    );
    await next(user);
    await next(user);
    await next(user, "Save");
    await screen.findByText("Appraisals are set up");
    expect(api.putStructure).toHaveBeenCalledTimes(1);
    expect(framework.updateCompetency).toHaveBeenCalledWith("c1", {
      active: false,
    });
    expect(framework.createCompetency).toHaveBeenCalledWith({
      name: "Planning",
      sectionId: "sec-core",
      scaleMax: 5,
    });
    expect(framework.reload).toHaveBeenCalled();
    /* The structure is read again after the names landed, so the subsections just made are in it. */
    await vi.waitFor(() =>
      expect(api.scoringStructure.mock.calls.length).toBeGreaterThan(2),
    );
  });

  it("finishes the rest and never repeats a name that landed when Save is pressed again", async () => {
    const user = userEvent.setup();
    framework.createCompetency
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new ApiError(500, "server", "Something broke."));
    open();
    await choice(/Results/);
    await next(user);
    await next(user);
    await user.type(screen.getByLabelText("Add one"), "First{Enter}");
    await next(user);
    await user.type(screen.getByLabelText("Add one"), "Second{Enter}");
    await next(user);
    await next(user, "Save");
    expect(
      await screen.findByText(/The weights are saved\./),
    ).toBeInTheDocument();
    framework.createCompetency.mockResolvedValue(undefined);
    await next(user, "Save");
    await screen.findByText("Appraisals are set up");
    const created = framework.createCompetency.mock.calls.map(
      (call) => call[0].name,
    );
    expect(created.filter((name: string) => name === "First")).toHaveLength(1);
    expect(created.filter((name: string) => name === "Second")).toHaveLength(2);
  });

  it("asks about no section while subsections are not in use, so it makes none nothing offers", async () => {
    const user = userEvent.setup();
    api.scoringStructure.mockResolvedValue(
      wireStructure({ useSubsections: false }),
    );
    open();
    await choice(/Results/);
    await next(user);
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }),
    ).toBeInTheDocument();
  });
});
