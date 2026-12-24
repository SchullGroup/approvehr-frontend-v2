import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { NO_CRITERIA } from "@/lib/hiring/screening/model";
import { fakeGateway, passMark, savedView } from "./screening-helpers";

/**
 * An advert's screening, whole: read, edited, previewed, saved, and re-scored.
 *
 * What these hold: nothing is saved by typing; one Save sends only what changed, what
 * is looked for first, from the version the edit started on; it says what it will do
 * before it does it; a refused save keeps the work and says why, and when only the
 * second half is refused it says the first half is saved; a clash with somebody
 * else's save sends nothing at all; and saving starts a visible re-score the person
 * can ignore.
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
const { RescoreBar } =
  await import("@/components/hiring/screening/rescore-progress");

type User = ReturnType<typeof userEvent.setup>;

const open = () =>
  render(
    <ToastProvider>
      <ScreeningWorkbench postingId="p1" />
    </ToastProvider>,
  );

const must = () => screen.findByRole("textbox", { name: /^Must-have skills/ });
const fit = () => screen.getByRole("textbox", { name: /Fit score, at least/ });
const saveButton = () => screen.queryByRole("button", { name: "Save" });

const addSkill = async (user: User, list: RegExp, text: string) =>
  user.type(
    await screen.findByRole("textbox", { name: list }),
    `${text}{Enter}`,
  );

const setFit = async (user: User, figure: string) => {
  await user.clear(fit());
  await user.type(fit(), figure);
};

/** Press Save, and Save again in the question it asks. */
const save = async (user: User) => {
  await user.click(screen.getByRole("button", { name: "Save" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};

/** The gateway with the criteria part changed. */
const withCriteria = (
  over: Partial<ReturnType<typeof fakeGateway>["criteria"]>,
) => fakeGateway({ criteria: { ...fakeGateway().criteria, ...over } });

const clash = () =>
  vi.fn(async () => {
    throw new ApiError(
      409,
      "conflict",
      "Somebody saved newer criteria, version 4, while you were editing.",
    );
  });

beforeEach(() => {
  current.gateway = fakeGateway();
});

describe("reading", () => {
  it("shows the version, who saved it and when", async () => {
    open();
    expect(await screen.findByTestId("criteria-version")).toHaveTextContent(
      "Version 3, saved 10 Oct 2026 by Fatima Bello.",
    );
  });

  it("says plainly that nobody has a score before anything is saved", async () => {
    current.gateway = withCriteria({
      get: vi.fn(async () =>
        savedView({
          version: null,
          configured: false,
          criteria: NO_CRITERIA,
          updatedAt: null,
          updatedBy: null,
        }),
      ),
    });
    open();
    expect(
      await screen.findByText(/Nobody has a score until you save this/),
    ).toBeVisible();
    expect(screen.queryByTestId("criteria-version")).toBeNull();
  });

  it("says nobody is turned down until a person does it", async () => {
    open();
    expect(
      await screen.findByText("Nobody is turned down until a person does it."),
    ).toBeVisible();
  });

  it("names a failure to load, with a way to try again", async () => {
    current.gateway = withCriteria({
      get: vi.fn(async () => {
        throw new ApiError(503, "unavailable", "The service is busy.");
      }),
    });
    open();
    expect(
      await screen.findByRole("button", { name: /Try again/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText("What you are looking for")).toBeNull();
  });
});

describe("editing and saving", () => {
  it("writes nothing while somebody types, and offers Save once something changed", async () => {
    const user = userEvent.setup();
    open();
    await must();
    expect(saveButton()).toBeNull();
    await addSkill(user, /^Must-have skills/, "Tax");
    expect(saveButton()).toBeEnabled();
    expect(current.gateway.criteria.save).not.toHaveBeenCalled();
    expect(current.gateway.passMark.save).not.toHaveBeenCalled();
  });

  it("asks first, saying what it will do, then saves from the version it started on", async () => {
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Must-have skills/, "Tax");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Score everybody again?",
    });
    expect(dialog).toHaveTextContent("Everybody who has applied is scored");
    expect(dialog).toHaveTextContent(
      "Nobody is turned down until a person does it",
    );
    expect(current.gateway.criteria.save).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(current.gateway.criteria.save).toHaveBeenCalledTimes(1),
    );
    const [postingId, sent, base] = current.gateway.criteria.save.mock
      .calls[0] as unknown as [
      string,
      { mustHave: { label: string }[] },
      number,
    ];
    expect(postingId).toBe("p1");
    expect(base).toBe(3);
    expect(sent.mustHave.map((c) => c.label)).toEqual(["Payroll", "Tax"]);
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    /* The pass mark was not touched, so it is not sent. */
    expect(current.gateway.passMark.save).not.toHaveBeenCalled();
  });

  it("will not save something it can see is wrong, and marks it", async () => {
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Nice-to-have skills/, "payroll");
    expect(screen.queryByText(/is in both lists/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/is in both lists/)).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: /^Nice-to-have skills/ }),
      ).toHaveFocus(),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(current.gateway.criteria.save).not.toHaveBeenCalled();
  });

  it("puts the API's own words on a refusal, beside the box it is about", async () => {
    current.gateway = withCriteria({
      save: vi.fn(async () => {
        throw new ApiError(400, "validation_failed", "Not valid.", [
          { field: "skills.must.0.term", message: "Use up to 60 characters." },
        ]);
      }),
    });
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Must-have skills/, "Tax");
    await save(user);
    expect(
      await screen.findByText("Not saved. Use up to 60 characters."),
    ).toBeInTheDocument();
    expect(await must()).toHaveAccessibleDescription(
      /Use up to 60 characters\./,
    );
    expect(
      screen.getByRole("textbox", { name: /^Nice-to-have skills/ }),
    ).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Remove Tax" })).toBeVisible();
  });

  it("throws changes away only after asking", async () => {
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Must-have skills/, "Tax");
    await setFit(user, "65");
    await user.click(screen.getByRole("button", { name: "Discard" }));
    await user.click(
      await screen.findByRole("button", { name: "Discard changes" }),
    );
    expect(screen.queryByRole("button", { name: "Remove Tax" })).toBeNull();
    expect(fit()).toHaveValue("50");
    expect(saveButton()).toBeNull();
  });

  it("offers suggestions from the advert, applying nothing", async () => {
    const user = userEvent.setup();
    open();
    await must();
    await user.click(
      screen.getByRole("button", { name: "Suggest from the advert" }),
    );
    expect(
      await screen.findByRole("button", { name: "Add PAYE to must-have" }),
    ).toBeVisible();
    expect(current.gateway.criteria.suggest).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(saveButton()).toBeNull();
  });
});

describe("one Save, two things behind it", () => {
  it("saves what is looked for first, then the pass mark, on one press", async () => {
    const order: string[] = [];
    const base = fakeGateway();
    current.gateway = fakeGateway({
      criteria: {
        ...base.criteria,
        save: vi.fn(async () => {
          order.push("criteria");
          return savedView({ version: 4 });
        }),
      },
      passMark: {
        ...base.passMark,
        save: vi.fn(async () => {
          order.push("pass mark");
          return passMark();
        }),
      },
    });
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Must-have skills/, "Tax");
    await setFit(user, "65");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("then held to the new pass mark");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(order).toEqual(["criteria", "pass mark"]));
    await waitFor(() => expect(saveButton()).toBeNull());
  });

  it("says the first half is saved when only the pass mark is refused, and keeps that half", async () => {
    const base = fakeGateway();
    current.gateway = fakeGateway({
      passMark: {
        ...base.passMark,
        save: vi.fn(async () => {
          throw new ApiError(422, "unprocessable", "That test has no results.");
        }),
      },
    });
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Must-have skills/, "Tax");
    await setFit(user, "65");
    await save(user);
    expect(
      await screen.findByText(
        "What you are looking for is saved. The pass mark is not: That test has no results.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Saved")).toBeNull();
    expect(fit()).toHaveValue("65");
    /* Pressing again sends only what is still unsaved. */
    await save(user);
    await waitFor(() =>
      expect(current.gateway.passMark.save).toHaveBeenCalledTimes(2),
    );
    expect(current.gateway.criteria.save).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when somebody saved first, keeps the work, and offers their version", async () => {
    current.gateway = withCriteria({ save: clash() });
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Must-have skills/, "Tax");
    await setFit(user, "65");
    await save(user);
    expect(
      await screen.findByText(
        /^Not saved\..*version 4, while you were editing/,
      ),
    ).toBeInTheDocument();
    expect(current.gateway.passMark.save).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Remove Tax" }),
    ).toBeInTheDocument();

    current.gateway.criteria.get.mockResolvedValue(savedView({ version: 4 }));
    await user.click(
      screen.getByRole("button", { name: "Reload the newest version" }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("criteria-version")).toHaveTextContent(
        "Version 4",
      ),
    );
    /* Only the half that clashed goes; the pass mark typed here is still here. */
    expect(screen.queryByRole("button", { name: "Remove Tax" })).toBeNull();
    expect(fit()).toHaveValue("65");
  });
});

describe("saving what is already saved", () => {
  it("says nothing changed and starts no re-score", async () => {
    current.gateway = withCriteria({
      save: vi.fn(async () => ({ ...savedView(), changed: false })),
    });
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Must-have skills/, "Tax");
    await save(user);
    expect(await screen.findByText("Nothing changed")).toBeInTheDocument();
    expect(screen.getByText(/nobody was scored again/)).toBeInTheDocument();
    expect(current.gateway.rescore.progress).toHaveBeenCalledTimes(1);
  });

  it("says what the API tidied", async () => {
    current.gateway = withCriteria({
      save: vi.fn(async () => ({
        ...savedView({ version: 4 }),
        changed: true,
        notes: ['"Tax" was listed twice; kept once.'],
      })),
    });
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Must-have skills/, "Tax");
    await save(user);
    expect(
      await screen.findByText(/"Tax" was listed twice; kept once\./),
    ).toBeInTheDocument();
  });
});

describe("previewing", () => {
  const preview = async (user: User) => {
    await addSkill(user, /^Must-have skills/, "Tax");
    await user.click(
      screen.getByRole("button", { name: "Preview on current applicants" }),
    );
  };

  it("says how the draft would score the people who have applied, and writes nothing", async () => {
    const user = userEvent.setup();
    open();
    await preview(user);
    const shown = await screen.findByTestId("criteria-preview");
    expect(shown).toHaveTextContent(
      "Tried on the newest 20 of 4,210 applicants whose CV has been read. 19 would get a score, and 1 would not, because there is too little in the CV to judge. The average would be 64.2. Nothing is saved.",
    );
    expect(within(shown).getByText("Ada Okafor")).toBeInTheDocument();
    expect(
      within(shown).getByText("Fit 91, up 31 from 60"),
    ).toBeInTheDocument();
    expect(within(shown).getByText("Matched: Payroll.")).toBeInTheDocument();
    expect(within(shown).getByText("No score either way")).toBeInTheDocument();
    expect(
      within(shown).getByRole("list", { name: "Scores by band" }),
    ).toBeInTheDocument();
    expect(current.gateway.criteria.save).not.toHaveBeenCalled();
    const [, tried] = current.gateway.criteria.preview.mock
      .calls[0] as unknown as [string, { mustHave: { label: string }[] }];
    expect(tried.mustHave.map((c) => c.label)).toEqual(["Payroll", "Tax"]);
  });

  it("marks what is missing instead, while the draft is not complete", async () => {
    const user = userEvent.setup();
    open();
    await must();
    await user.click(screen.getByRole("button", { name: "Remove Payroll" }));
    await user.click(screen.getByRole("button", { name: "Remove Excel" }));
    await user.clear(
      screen.getByRole("textbox", { name: /Years of experience, at least/ }),
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: /Education, at least/ }),
      "Not asked",
    );
    await user.click(
      screen.getByRole("button", { name: "Preview on current applicants" }),
    );
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(current.gateway.criteria.preview).not.toHaveBeenCalled();
  });

  it("says all of them, not the newest of them, when the sample is everybody", async () => {
    current.gateway = withCriteria({
      preview: vi.fn(async () => ({
        available: 16,
        sampled: 16,
        rows: [],
        scored: 16,
        notScorable: 0,
        mean: 55.1,
        bands: [0, 1, 0, 4, 2, 2, 3, 1, 0, 3],
      })),
    });
    const user = userEvent.setup();
    open();
    await preview(user);
    expect(await screen.findByTestId("criteria-preview")).toHaveTextContent(
      "Tried on all 16 applicants whose CV has been read. 16 would get a score. The average would be 55.1.",
    );
  });

  it("says a preview could not be made, and can try again", async () => {
    current.gateway = withCriteria({
      preview: vi.fn(async () => {
        throw new ApiError(503, "unavailable", "Scoring is busy.");
      }),
    });
    const user = userEvent.setup();
    open();
    await preview(user);
    expect(await screen.findByText("Scoring is busy.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(current.gateway.criteria.preview).toHaveBeenCalledTimes(2),
    );
  });
});

describe("re-scoring after a save", () => {
  it("shows how far it has got, says you can keep working, then goes away", async () => {
    let calls = 0;
    current.gateway = fakeGateway({
      rescore: {
        start: null,
        progress: vi.fn(async () => {
          calls += 1;
          /* Nothing running at first; running once a save asks again; then done. */
          if (calls === 1)
            return { running: false, done: 0, total: 0, cause: null };
          if (calls === 2)
            return {
              running: true,
              done: 1240,
              total: 4210,
              cause: "CRITERIA" as const,
            };
          return { running: false, done: 4210, total: 4210, cause: null };
        }),
      },
    });
    const user = userEvent.setup();
    open();
    await addSkill(user, /^Must-have skills/, "Tax");
    const asked = current.gateway.passMark.count.mock.calls.length;
    await save(user);
    const bar = (await screen.findByText("Scoring everybody again")).closest(
      '[role="status"]',
    ) as HTMLElement;
    expect(bar).toHaveTextContent("1,240 of 4,210");
    expect(bar).toHaveTextContent("You can keep working");
    expect(within(bar).getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "1240",
    );
    /* The editor is still usable while it runs. */
    expect(await must()).toBeEnabled();
    await waitFor(() => expect(screen.queryByRole("progressbar")).toBeNull(), {
      timeout: 8000,
    });
    /* And who is below the pass mark is counted again, on the new scores. */
    await waitFor(() =>
      expect(current.gateway.passMark.count.mock.calls.length).toBeGreaterThan(
        asked,
      ),
    );
  }, 15000);

  it("shows a quiet line when it only knows it is running", async () => {
    let calls = 0;
    current.gateway = fakeGateway({
      rescore: {
        start: null,
        progress: vi.fn(async () => {
          calls += 1;
          return calls === 1
            ? { running: true, done: 0, total: 0, cause: "PASS_MARK" as const }
            : { running: false, done: 0, total: 0, cause: null };
        }),
      },
    });
    open();
    expect(
      await screen.findByText("Working out who is below the new pass mark"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

describe("what the progress line says", () => {
  const at = (over: Partial<Parameters<typeof RescoreBar>[0]["progress"]>) => ({
    running: true,
    done: 40,
    total: 100,
    cause: "CRITERIA" as const,
    failure: null,
    ...over,
  });

  it("tells a new pass mark from new criteria", () => {
    const { rerender } = render(<RescoreBar progress={at({})} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Scoring everybody again",
    );
    rerender(<RescoreBar progress={at({ cause: "PASS_MARK" })} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Working out who is below the new pass mark",
    );
    expect(screen.getByRole("status")).not.toHaveTextContent("Scoring");
  });

  it("says when it stopped, why, and offers to score everybody again", async () => {
    const user = userEvent.setup();
    const again = vi.fn(async () => undefined);
    render(
      <RescoreBar
        progress={at({ running: false, failure: "The database restarted." })}
        onRestart={again}
      />,
    );
    expect(screen.getByText(/Scoring stopped part way/)).toHaveTextContent(
      "The database restarted.",
    );
    await user.click(
      screen.getByRole("button", { name: "Score everybody again" }),
    );
    expect(again).toHaveBeenCalledTimes(1);
  });
});
