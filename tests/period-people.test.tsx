import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const exported = vi.hoisted(() => ({
  periodTableExported: vi.fn<
    (cycleId: string, table: string, rows: number) => Promise<void>
  >(() => Promise.resolve()),
}));
vi.mock("@/lib/api/exports", () => exported);

const saved = vi.hoisted(() => ({
  downloads: [] as { filename: string; csv: string }[],
}));
vi.mock("@/lib/csv", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/csv")>()),
  downloadCsv: (filename: string, csv: string) => {
    saved.downloads.push({ filename, csv });
  },
}));

const nudgePerson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/performance", async (original) => {
  const real = await original<typeof import("@/lib/api/performance")>();
  return {
    ...real,
    performanceApi: { ...real.performanceApi, nudgePerson },
  };
});
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "d1", name: "Finance" },
      { id: "d2", name: "Sales" },
    ],
  }),
}));
vi.mock("@/app/(app)/performance/periods/[id]/ask-peers", () => ({
  AskPeersDialog: ({ open }: { open: boolean }) =>
    open ? <div role="dialog">Ask colleagues dialog</div> : null,
}));
vi.mock("@/components/performance/calibrate-dialog", () => ({
  CalibrateDialog: ({ open }: { open: boolean }) =>
    open ? <div role="dialog">Change the score dialog</div> : null,
}));
vi.mock("@/components/performance/revision-dialog", () => ({
  RevisionDialog: ({ open, target }: { open: boolean; target: string }) =>
    open ? <div role="dialog">Send back {target}</div> : null,
}));

import { ToastProvider } from "@/components/ui";
import { PeriodPeople } from "@/app/(app)/performance/periods/[id]/period-people";
import { ApiError } from "@/lib/api/client";
import type {
  ApiParticipant,
  ApiScoreRegister,
  ApiScoreRow,
} from "@/lib/api/performance";

/**
 * Everybody in a period on one list: who appraises them, where theirs stands and
 * their score, searched, narrowed, sorted and taken away as a file.
 *
 * What is pinned is what a person relies on: the name leads to their page, a person
 * with no score is never a nought and is last in either direction, the file is the
 * rows as narrowed, no file is made unless the server has recorded the intention,
 * and a row offers only what this reader may do to it.
 */

const participant = (
  id: string,
  name: string,
  departmentId: string | null,
  over: Partial<ApiParticipant> = {},
): ApiParticipant => ({
  employeeId: id,
  employeeName: name,
  departmentId,
  self: { reviewId: `s-${id}`, submitted: true },
  managers: [
    {
      reviewId: `m-${id}`,
      submitted: true,
      finalised: true,
      managerName: "Chidi Eze",
      rating: 4,
    },
  ],
  peers: { asked: 0, answered: 0 },
  ...over,
});

const row = (
  id: string,
  name: string,
  out: number | null,
  band: string | null,
  over: Record<string, unknown> = {},
): ApiScoreRow =>
  ({
    employeeId: id,
    employeeName: name,
    jobTitle: "Analyst",
    departmentId: null,
    departmentName: null,
    scoreBp: out === null ? null : 5000,
    scoreOutOf5: out,
    band,
    bandLabel:
      band === "EXCEEDS"
        ? "Exceeds Expectations"
        : band === "MEETS"
          ? "Meets Expectations"
          : null,
    calibration: null,
    signOff: {
      reviewId: null,
      submitted: band === "EXCEEDS",
      finalised: band === "EXCEEDS",
      finalisedAt: null,
      acknowledged: false,
      acknowledgedAt: null,
      disputed: false,
      disputedAt: null,
      employeeComment: null,
    },
    ...over,
  }) as unknown as ApiScoreRow;

const PEOPLE = [
  participant("e1", "Ada Obi", "d1"),
  participant("e2", "Bayo Ade", "d2", {
    self: { reviewId: "s2", submitted: false },
    managers: [
      {
        reviewId: "m2",
        submitted: false,
        finalised: false,
        managerName: "Femi Ola",
        rating: null,
      },
    ],
  }),
  participant("e3", "Zainab Musa", "d1", { self: null, managers: [] }),
];
const REGISTER = {
  weightsFrom: "frozen",
  weightsTotalBp: 10000,
  rows: [
    row("e1", "Ada Obi", 4, "EXCEEDS"),
    row("e2", "Bayo Ade", 3, "MEETS"),
    row("e3", "Zainab Musa", null, null),
  ],
} as unknown as ApiScoreRegister;

const NONE = {
  remind: false,
  askColleagues: false,
  changeScore: false,
  sendBack: false,
};
const ALL = {
  remind: true,
  askColleagues: true,
  changeScore: true,
  sendBack: true,
};

const open = (over: Partial<Parameters<typeof PeriodPeople>[0]> = {}) =>
  render(
    <ToastProvider>
      <PeriodPeople
        cycleId="cycle-1"
        periodName="H2 2026 Appraisal"
        participants={PEOPLE}
        register={REGISTER}
        published={false}
        revisionRequests={[]}
        canExport
        acts={NONE}
        onChanged={() => {}}
        {...over}
      />
    </ToastProvider>,
  );
/** The same people as one table. */
const mount = (over: Partial<Parameters<typeof PeriodPeople>[0]> = {}) => {
  open(over);
  fireEvent.click(screen.getByRole("radio", { name: "Table" }));
};

const names = () =>
  within(screen.getByRole("table"))
    .getAllByRole("link")
    .map((a) => a.textContent);
const rowOf = (name: string) =>
  screen.getByRole("link", { name }).closest("tr") as HTMLElement;
const search = () => screen.getByRole("textbox", { name: /^Search by name/ });

beforeEach(() => {
  exported.periodTableExported.mockReset();
  exported.periodTableExported.mockResolvedValue(undefined);
  nudgePerson.mockReset().mockResolvedValue({});
  push.mockClear();
  saved.downloads.length = 0;
});

describe("the cards", () => {
  const cards = () =>
    screen
      .getAllByRole("button", { name: /Finance|Sales/ })
      .map((card) => card.textContent);

  it("opens on the departments still to finish, with how much is in", () => {
    open();
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toContain("Sales1 of 1 still waiting");
    expect(
      screen.getByRole("progressbar", { name: "Sales progress" }),
    ).toHaveAttribute("aria-valuenow", "0");
  });

  it("shows every department on Everyone, and says when one is all in", async () => {
    open();
    await userEvent
      .setup()
      .click(screen.getByRole("radio", { name: "Everyone 3" }));
    expect(cards()).toHaveLength(2);
    expect(cards()[1]).toContain("Finance2 people, all in");
  });

  it("opens a department on its own people, and goes back to all of them", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("radio", { name: "Everyone 3" }));
    await user.click(screen.getByRole("button", { name: /^Finance/ }));
    expect(
      screen.getByRole("heading", { name: "Finance" }),
    ).toBeInTheDocument();
    expect(names()).toEqual(["Ada Obi", "Zainab Musa"]);
    await user.click(screen.getByRole("button", { name: "All departments" }));
    expect(screen.queryByRole("table")).toBeNull();
    expect(cards()).toHaveLength(2);
  });

  it("finds one person across the departments", async () => {
    open();
    await userEvent.setup().type(search(), "ada");
    expect(names()).toEqual(["Ada Obi"]);
  });

  it("says nobody is waiting in a finished period, and measures nothing", () => {
    open({ published: true });
    expect(screen.queryByText(/still waiting/)).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("radio", { name: /^Waiting/ })).toBeNull();
    expect(cards()).toHaveLength(2);
  });

  it("is the table straight away where there is one department", () => {
    open({ participants: [PEOPLE[0]!, PEOPLE[2]!], register: null });
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Cards" })).toBeNull();
  });
});

describe("the list", () => {
  it("has everybody, by department, and the name leads to them in this period", () => {
    mount();
    expect(names()).toEqual(["Ada Obi", "Zainab Musa", "Bayo Ade"]);
    expect(screen.getByRole("link", { name: "Ada Obi" })).toHaveAttribute(
      "href",
      "/performance/periods/cycle-1/people/e1",
    );
    expect(
      screen.getByRole("columnheader", { name: /Finance/ }),
    ).toHaveTextContent("Finance2");
    expect(
      screen.getByRole("columnheader", { name: /Sales/ }),
    ).toHaveTextContent("Sales1 of 1 waiting");
  });

  it("opens a person from anywhere on their row", async () => {
    mount();
    await userEvent
      .setup()
      .click(within(rowOf("Ada Obi")).getByText(/Exceeds Expectations/));
    expect(push).toHaveBeenCalledWith("/performance/periods/cycle-1/people/e1");
  });

  it("says who appraises them, where it stands and their score", () => {
    mount();
    expect(rowOf("Ada Obi")).toHaveTextContent("Chidi Eze");
    expect(rowOf("Ada Obi")).toHaveTextContent("Waiting for their answer");
    expect(rowOf("Ada Obi")).toHaveTextContent("Exceeds Expectations · 4.0");
    expect(rowOf("Bayo Ade")).toHaveTextContent(
      "Waiting for their self-appraisal",
    );
    expect(rowOf("Zainab Musa")).toHaveTextContent("Nobody to appraise them");
  });

  it("never draws a nought for a person with no score", () => {
    mount();
    expect(rowOf("Zainab Musa")).not.toHaveTextContent(/\d/);
  });

  it("says when a score was moved, and from what", () => {
    mount({
      register: {
        ...REGISTER,
        rows: [
          row("e1", "Ada Obi", 4, "EXCEEDS", {
            calibration: {
              originalBp: 5000,
              calibratedBp: 6200,
              reason: "Agreed",
            },
          }),
        ],
      } as unknown as ApiScoreRegister,
    });
    expect(rowOf("Ada Obi")).toHaveTextContent(/Moved from.*\d\.\d/);
  });

  it("says nothing of where they stand in an older period nobody signed off", () => {
    mount({
      published: true,
      register: {
        ...REGISTER,
        rows: [row("e2", "Bayo Ade", 3, "MEETS")],
      } as unknown as ApiScoreRegister,
    });
    expect(
      screen.queryByRole("columnheader", { name: "Where it stands" }),
    ).toBeNull();
    expect(screen.queryByLabelText("Who to show")).toBeNull();
  });

  it("has no score column when the register could not be read", () => {
    mount({ register: null });
    expect(screen.queryByRole("columnheader", { name: /Score/ })).toBeNull();
  });
});

describe("a department with its own weights", () => {
  const LESS = "Sales uses its own weights, so its scores are less comparable.";
  const ROW = "Scored on the weights set for Sales.";

  it("is said above the list and beside the person, in the server's words", async () => {
    mount({
      register: {
        ...REGISTER,
        departmentWeights: {
          keepStartingDepartment: true,
          differing: [{ departmentId: "d2", name: "Sales" }],
          sentence: LESS,
          mover: "The mover sentence.",
        },
        rows: [
          row("e1", "Ada Obi", 4, "EXCEEDS"),
          row("e2", "Bayo Ade", 3, "MEETS", {
            departmentWeights: {
              departmentId: "d2",
              name: "Sales",
              sentence: ROW,
            },
          }),
        ],
      } as unknown as ApiScoreRegister,
    });
    expect(screen.getByText(LESS)).toBeInTheDocument();
    expect(screen.queryByText("The mover sentence.")).toBeNull();
    await userEvent
      .setup()
      .click(within(rowOf("Bayo Ade")).getByRole("button", { name: ROW }));
    expect(screen.getAllByText(ROW).length).toBeGreaterThan(0);
    expect(
      within(rowOf("Ada Obi")).queryByRole("button", {
        name: /Scored on the weights/,
      }),
    ).toBeNull();
  });

  it("is not said where nothing differs", () => {
    mount();
    expect(screen.queryByText(/less comparable/)).toBeNull();
  });
});

describe("narrowing", () => {
  it("finds somebody by their appraiser, and says when nobody matches", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(search(), "femi");
    expect(names()).toEqual(["Bayo Ade"]);
    await user.clear(search());
    await user.type(search(), "zzz");
    expect(screen.getByText("Nobody matches")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show everyone" }));
    expect(names()).toHaveLength(3);
  });

  it("narrows to one standing, and counts each", async () => {
    mount();
    const who = screen.getByLabelText("Who to show");
    expect(
      within(who)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual([
      "Everyone (3)",
      "Nobody to appraise them (1)",
      "Waiting for their self-appraisal (1)",
      "Waiting for their answer (1)",
    ]);
    await userEvent.setup().selectOptions(who, "self");
    expect(names()).toEqual(["Bayo Ade"]);
  });

  it("narrows by department from the filters, and the chip says so and removes it", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.selectOptions(screen.getByLabelText("Department"), "d2");
    expect(names()).toEqual(["Bayo Ade"]);
    /* Outside the panel, always: a filter hiding rows must be visible. */
    await user.click(
      screen.getByRole("button", {
        name: /Department:\s*Sales\s*Remove this filter/,
      }),
    );
    expect(names()).toHaveLength(3);
  });

  it("offers each rating that is present, and no score as its own choice", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const score = screen.getByLabelText("Score");
    expect(
      within(score)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual([
      "Any score",
      "Exceeds Expectations",
      "Meets Expectations",
      "No score yet",
    ]);
    await user.selectOptions(score, "unscored");
    expect(names()).toEqual(["Zainab Musa"]);
  });
});

describe("sorting", () => {
  it("sorts by score, highest first, and keeps the unscored last both ways", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: /Score/ }));
    expect(names()).toEqual(["Ada Obi", "Bayo Ade", "Zainab Musa"]);
    expect(screen.getByRole("columnheader", { name: /Score/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    await user.click(screen.getByRole("button", { name: /Score/ }));
    expect(names()).toEqual(["Bayo Ade", "Ada Obi", "Zainab Musa"]);
  });

  it("sorts by name across departments", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: /Person/ }));
    expect(names()).toEqual(["Ada Obi", "Bayo Ade", "Zainab Musa"]);
    await user.click(screen.getByRole("button", { name: /Person/ }));
    expect(names()).toEqual(["Zainab Musa", "Bayo Ade", "Ada Obi"]);
  });
});

describe("what can be done to one person", () => {
  const menuOf = async (name: string) => {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: `More for ${name}` }));
    return {
      user,
      items: screen.getAllByRole("menuitem").map((item) => item.textContent),
    };
  };

  it("is nothing for a reader who may do nothing", () => {
    mount();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
  });

  it("reminds only somebody who still owes their self-appraisal", async () => {
    mount({ acts: ALL });
    expect((await menuOf("Ada Obi")).items).toEqual([
      "Ask colleagues",
      "Change the score",
      "Send back",
    ]);
  });

  it("sends the reminder to that person, and says the server's reason when it will not", async () => {
    nudgePerson.mockRejectedValue(
      new ApiError(409, "conflict", "They were reminded today."),
    );
    mount({ acts: ALL });
    const { user } = await menuOf("Bayo Ade");
    await user.click(screen.getByRole("menuitem", { name: "Remind them" }));
    expect(nudgePerson).toHaveBeenCalledWith("cycle-1", "e2");
    expect(
      await screen.findByText("They were reminded today."),
    ).toBeInTheDocument();
  });

  it("offers no change of score to somebody with none", async () => {
    mount({ acts: ALL });
    expect((await menuOf("Zainab Musa")).items).not.toContain(
      "Change the score",
    );
  });

  it.each([
    ["Ask colleagues", "Ask colleagues dialog"],
    ["Change the score", "Change the score dialog"],
    ["Send back", "Send back MANAGER"],
  ])("opens %s", async (label, dialog) => {
    mount({ acts: ALL });
    const { user } = await menuOf("Ada Obi");
    await user.click(screen.getByRole("menuitem", { name: label }));
    expect(screen.getByRole("dialog")).toHaveTextContent(dialog);
  });

  it("does not offer to send back what is already sent back", async () => {
    mount({
      acts: ALL,
      revisionRequests: [{ employeeId: "e2" }] as never,
    });
    expect(rowOf("Bayo Ade")).toHaveTextContent("Sent back");
    expect((await menuOf("Bayo Ade")).items).toEqual([
      "Ask colleagues",
      "Change the score",
    ]);
  });
});

describe("the file", () => {
  it("tells the server first and then saves exactly the rows on screen", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(search(), "ada");
    await user.click(screen.getByRole("button", { name: /Export/ }));
    await waitFor(() => expect(saved.downloads).toHaveLength(1));
    expect(exported.periodTableExported).toHaveBeenCalledWith(
      "cycle-1",
      "people",
      1,
    );
    const { filename, csv } = saved.downloads[0]!;
    expect(filename).toBe("h2-2026-appraisal-people.csv");
    expect(csv).toContain("Ada Obi");
    expect(csv).not.toContain("Bayo Ade");
    expect(csv).toContain("Exceeds Expectations");
  });

  it("makes no file, and shows the server's own sentence, when it refuses to record it", async () => {
    const user = userEvent.setup();
    exported.periodTableExported.mockRejectedValue(
      new ApiError(
        403,
        "forbidden",
        "You need the following to do that: Export.",
      ),
    );
    mount();
    await user.click(screen.getByRole("button", { name: /Export/ }));
    expect(
      await screen.findByText("You need the following to do that: Export."),
    ).toBeInTheDocument();
    expect(saved.downloads).toHaveLength(0);
  });

  it("is not on the page for somebody who may not export", () => {
    mount({ canExport: false });
    expect(screen.queryByRole("button", { name: /Export/ })).toBeNull();
  });

  it("is not offered when there is nothing to export", async () => {
    mount();
    await userEvent.setup().type(search(), "zzz");
    expect(screen.getByRole("button", { name: /Export/ })).toBeDisabled();
  });
});
