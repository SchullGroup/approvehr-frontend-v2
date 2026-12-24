import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { fakeGateway, passMark, passMarkCount } from "./screening-helpers";

/**
 * The pass mark: where the line is, and what it would do before it is drawn.
 *
 * What these hold: two independent optional figures (the test one a percentage of
 * one named test), a switch for flagged answers, the count of who would be below is
 * asked for what is typed and says so when it is still answering an older figure,
 * people with no score are named apart and never counted as below, saving asks first
 * with the same number in the question, and what is refused stays in the boxes.
 *
 * It sits on the screening page and is saved with it: see
 * `screening-criteria-panel.test.tsx` for the two together.
 */

const current = { gateway: fakeGateway() };
vi.mock("@/lib/hiring/screening/use-gateway", () => ({
  useScreeningGateway: () => current.gateway,
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, isLoading: false, user: null }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  usePermissions: () => ({ can: () => true, loading: false }),
}));

const { ScreeningWorkbench } =
  await import("@/components/hiring/screening/screening-workbench");

const open = () =>
  render(
    <ToastProvider>
      <ScreeningWorkbench postingId="p1" />
    </ToastProvider>,
  );

const fitBox = () =>
  screen.getByRole("textbox", { name: /Fit score, at least/ });
const testBox = () =>
  screen.getByRole("textbox", { name: /Test result, at least/ });
const whichTest = () => screen.queryByRole("combobox", { name: /Which test/ });

/** What is sent for the boxes as they stand. */
const asked = (over: Record<string, unknown> = {}) => ({
  fitMin: 50,
  assessmentMin: null,
  assessmentTest: null,
  flagKnockouts: true,
  ...over,
});

const lastAsked = (over: Record<string, unknown>) =>
  waitFor(() =>
    expect(current.gateway.passMark.count).toHaveBeenLastCalledWith(
      "p1",
      asked(over),
      expect.anything(),
    ),
  );

/** The count on screen answers what is in the boxes. */
const settled = () =>
  waitFor(() =>
    expect(screen.getByTestId("pass-mark-count")).toHaveAttribute(
      "aria-busy",
      "false",
    ),
  );

const loaded = () => waitFor(() => expect(fitBox()).toHaveValue("50"));

const withPassMark = (
  over: Partial<ReturnType<typeof fakeGateway>["passMark"]>,
) => fakeGateway({ passMark: { ...fakeGateway().passMark, ...over } });

beforeEach(() => {
  current.gateway = fakeGateway();
});

describe("the pass mark as it stands", () => {
  it("shows the saved figures, the flagged answers and what is below it now", async () => {
    open();
    await loaded();
    expect(testBox()).toHaveValue("");
    expect(
      await screen.findByText("Now, 412 of 4,210 people are below it."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Right to work in Nigeria\? Flags No\./),
    ).toBeInTheDocument();
  });

  it("splits the count by reason, and says when they overlap", async () => {
    open();
    expect(
      await screen.findByText(
        "400 on fit score, 22 on a flagged answer. Some are below for more than one reason.",
      ),
    ).toBeInTheDocument();
  });

  it("names people with no score apart, and does not count them as below", async () => {
    open();
    expect(
      await screen.findByText(
        "31 have no score yet, so are not counted as below.",
      ),
    ).toBeInTheDocument();
  });

  it("says plainly when there is no pass mark at all", async () => {
    current.gateway = withPassMark({
      get: vi.fn(async () =>
        passMark({
          fitMin: null,
          flagKnockouts: false,
          knockouts: [],
          version: null,
          updatedAt: null,
          updatedBy: null,
        }),
      ),
      count: vi.fn(async () =>
        passMarkCount({
          below: 0,
          byReason: { fit: 0, assessment: 0, knockout: 0 },
          notScored: 0,
        }),
      ),
    });
    open();
    expect(
      await screen.findByText("No pass mark, so nobody is flagged."),
    ).toBeInTheDocument();
  });

  it("says a person kept in the running is not counted, and a missing result is not a low one", async () => {
    current.gateway = withPassMark({
      count: vi.fn(async () =>
        passMarkCount({ kept: 3, noAssessment: 12, notScored: 0 }),
      ),
    });
    open();
    expect(
      await screen.findByText(
        "3 are under it but were kept in the running by a person, so are not counted.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "12 have no test result yet, so are not counted as below on it.",
      ),
    ).toBeInTheDocument();
  });

  it("lists the tests with results, and links to the import and to the people below", async () => {
    current.gateway = withPassMark({
      get: vi.fn(async () =>
        passMark({
          tests: [{ key: "aptitude", name: "Aptitude", applicants: 3000 }],
        }),
      ),
    });
    open();
    await loaded();
    expect(screen.getByText("Aptitude").closest("li")).toHaveTextContent(
      "3,000 results",
    );
    expect(
      screen.getByRole("link", { name: "Import results" }),
    ).toHaveAttribute("href", "/hiring/postings/p1/assessment-scores");
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/hiring/postings/p1/below-pass-mark",
    );
    expect(
      await screen.findByText("412 of 4,210 waiting for a look."),
    ).toBeInTheDocument();
  });
});

describe("changing it", () => {
  it("asks for the count of what is typed, once the typing pauses", async () => {
    const user = userEvent.setup();
    open();
    await loaded();
    current.gateway.passMark.count.mockClear();
    await user.clear(fitBox());
    await user.type(fitBox(), "65");
    await lastAsked({ fitMin: 65 });
    /* One question for the settled figure, not one per keystroke. */
    expect(current.gateway.passMark.count).toHaveBeenCalledTimes(1);
  });

  it("takes the test figure on its own, and each is optional", async () => {
    const user = userEvent.setup();
    open();
    await loaded();
    await user.clear(fitBox());
    await user.type(testBox(), "60");
    await lastAsked({ fitMin: null, assessmentMin: 60 });
  });

  it("offers the tests that have results, and sends the one chosen with the percentage", async () => {
    current.gateway = withPassMark({
      get: vi.fn(async () =>
        passMark({
          tests: [
            { key: "aptitude", name: "Aptitude", applicants: 3000 },
            { key: "interview task", name: "Interview task", applicants: 41 },
          ],
        }),
      ),
    });
    const user = userEvent.setup();
    open();
    await loaded();
    /* Which test only matters once there is a figure to hold it to. */
    expect(whichTest()).toBeNull();
    await user.type(testBox(), "60");
    const choose = whichTest() as HTMLElement;
    expect(
      within(choose)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["The one entered last", "Aptitude", "Interview task"]);
    await user.selectOptions(choose, "Aptitude");
    await lastAsked({ assessmentMin: 60, assessmentTest: "Aptitude" });
  });

  it("says the test figure is a percentage of what the test is marked out of", async () => {
    open();
    await loaded();
    expect(testBox()).toHaveAccessibleDescription(
      /percentage of what the test is marked out of/,
    );
  });

  it("does not offer a test to choose when nobody has a result yet", async () => {
    const user = userEvent.setup();
    open();
    await loaded();
    await user.type(testBox(), "60");
    expect(whichTest()).toBeNull();
    expect(screen.getByText("None yet.")).toBeInTheDocument();
  });

  it("lets flagged answers be switched off, and sends that", async () => {
    const user = userEvent.setup();
    open();
    await loaded();
    const box = screen.getByRole("checkbox", {
      name: /wrong answer to a knockout question/,
    });
    expect(box).toBeChecked();
    await user.click(box);
    expect(screen.queryByText(/Right to work in Nigeria\?/)).toBeNull();
    await lastAsked({ flagKnockouts: false });
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("says 'if you save this' while the boxes differ from what is saved", async () => {
    const user = userEvent.setup();
    open();
    await loaded();
    await user.clear(fitBox());
    await user.type(fitBox(), "70");
    expect(
      await screen.findByText(
        "If you save this, 412 of 4,210 people would be below it.",
      ),
    ).toBeInTheDocument();
  });

  it("says the count is on today's scores while what is looked for has changed too", async () => {
    const user = userEvent.setup();
    open();
    await loaded();
    await user.type(
      screen.getByRole("textbox", { name: /^Must-have skills/ }),
      "Tax{Enter}",
    );
    expect(
      await screen.findByText(
        "With today's scores, 412 of 4,210 people would be below it.",
      ),
    ).toBeInTheDocument();
  });

  it("dims a count that still answers the old figure", async () => {
    let release: (value: unknown) => void = () => undefined;
    const user = userEvent.setup();
    open();
    await loaded();
    await settled();
    const answer = passMarkCount({
      below: 900,
      byReason: { fit: 900, assessment: 0, knockout: 0 },
      notScored: 0,
    });
    current.gateway.passMark.count.mockImplementation(
      async (_id: string, input: { fitMin: number | null }) =>
        input.fitMin === 80
          ? await new Promise<typeof answer>((resolve) => {
              release = resolve as (value: unknown) => void;
            })
          : answer,
    );
    await user.clear(fitBox());
    await user.type(fitBox(), "80");
    /* Typed, asked, and not yet answered: the old count is dimmed and says so. */
    await lastAsked({ fitMin: 80 });
    const count = screen.getByTestId("pass-mark-count");
    expect(count).toHaveAttribute("aria-busy", "true");
    expect(within(count).getByText("Updating the count")).toBeInTheDocument();
    release(answer);
    await waitFor(() => expect(count).toHaveAttribute("aria-busy", "false"));
    expect(count).toHaveTextContent("900 of 4,210");
  });

  it("refuses a figure outside the range, says so on its box, and shows no count for it", async () => {
    const user = userEvent.setup();
    open();
    await loaded();
    await user.clear(fitBox());
    await user.type(fitBox(), "120");
    expect(screen.getByText("A number from 0 to 100.")).toBeInTheDocument();
    expect(screen.queryByTestId("pass-mark-count")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fitBox()).toHaveFocus());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(current.gateway.passMark.save).not.toHaveBeenCalled();
  });

  it("offers no Save when nothing has changed", async () => {
    open();
    await loaded();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });
});

describe("saving it", () => {
  const save = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
  };

  it("asks first, with the number in the question, and says nobody is turned down", async () => {
    const user = userEvent.setup();
    open();
    await loaded();
    await user.clear(fitBox());
    await user.type(fitBox(), "70");
    await lastAsked({ fitMin: 70 });
    await settled();
    await user.click(screen.getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Save this pass mark?",
    });
    expect(dialog).toHaveTextContent(
      "412 of 4,210 people would be below it. Nobody is turned down until a person does it.",
    );
    expect(current.gateway.passMark.save).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(current.gateway.passMark.save).toHaveBeenCalledWith(
        "p1",
        asked({ fitMin: 70 }),
      ),
    );
    expect(await screen.findByText("Pass mark saved")).toBeInTheDocument();
    /* Nobody is scored again for a new line. */
    expect(current.gateway.criteria.save).not.toHaveBeenCalled();
  });

  it("starts watching the recompute", async () => {
    let calls = 0;
    current.gateway = fakeGateway({
      rescore: {
        start: null,
        progress: vi.fn(async () => {
          calls += 1;
          return { running: false, done: 0, total: 0, cause: null };
        }),
      },
    });
    const user = userEvent.setup();
    open();
    await loaded();
    await user.clear(fitBox());
    await user.type(fitBox(), "60");
    await save(user);
    await waitFor(() => expect(calls).toBeGreaterThanOrEqual(2));
  });

  it("keeps the figures and says why when it is refused", async () => {
    current.gateway = withPassMark({
      save: vi.fn(async () => {
        throw new ApiError(
          422,
          "unprocessable",
          "Set the criteria before the pass mark.",
        );
      }),
    });
    const user = userEvent.setup();
    open();
    await loaded();
    await user.clear(fitBox());
    await user.type(fitBox(), "60");
    await save(user);
    expect(
      await screen.findByText(
        "Not saved. Set the criteria before the pass mark.",
      ),
    ).toBeInTheDocument();
    expect(fitBox()).toHaveValue("60");
  });
});
