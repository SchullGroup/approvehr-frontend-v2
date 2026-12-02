import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

import { ToastProvider } from "@/components/ui";
import { PeriodPeopleTable } from "@/app/(app)/performance/periods/[id]/period-people-table";
import { ApiError } from "@/lib/api/client";
import type { ApiParticipant, ApiScoreRow } from "@/lib/api/performance";

/**
 * The People tab's table: everyone in the period on one grid that can be searched,
 * narrowed, sorted and taken away as a file.
 *
 * What is pinned is what a person relies on: the name leads to their page, a person
 * with no score is "Not recorded" and last in either direction, the file is the rows
 * as narrowed, and no file is made unless the server has recorded the intention.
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
const REGISTER = [
  row("e1", "Ada Obi", 4, "EXCEEDS"),
  row("e2", "Bayo Ade", 3, "MEETS"),
  row("e3", "Zainab Musa", null, null),
];
const DEPARTMENTS = [
  { id: "d1", name: "Finance" },
  { id: "d2", name: "Sales" },
];
const nameOfDepartment = (id: string | null) =>
  DEPARTMENTS.find((d) => d.id === id)?.name ?? null;

const mount = (over: Partial<Parameters<typeof PeriodPeopleTable>[0]> = {}) =>
  render(
    <ToastProvider>
      <PeriodPeopleTable
        cycleId="cycle-1"
        periodName="H2 2026 Appraisal"
        participants={PEOPLE}
        register={REGISTER}
        nameOfDepartment={nameOfDepartment}
        departments={DEPARTMENTS}
        canExport
        viewSwitch={null}
        {...over}
      />
    </ToastProvider>,
  );

/** The table, not the phone cards that sit beside it in the page and are hidden by CSS. */
const table = () => screen.getByRole("table");
beforeEach(() => {
  exported.periodTableExported.mockReset();
  exported.periodTableExported.mockResolvedValue(undefined);
  saved.downloads.length = 0;
});

describe("the table", () => {
  it("lists everybody, and the name is the way to their page", () => {
    mount();
    const rows = within(table()).getAllByRole("row");
    expect(rows).toHaveLength(4);
    const link = within(table()).getByRole("link", { name: "Ada Obi" });
    expect(link).toHaveAttribute(
      "href",
      "/performance/periods/cycle-1/people/e1",
    );
  });

  it("shows each person's forms, appraiser, score and sign-off", () => {
    mount();
    const ada = within(table())
      .getByRole("link", { name: "Ada Obi" })
      .closest("tr")!;
    expect(ada).toHaveTextContent("Chidi Eze");
    expect(ada).toHaveTextContent("Sent");
    expect(ada).toHaveTextContent("Exceeds Expectations");
    expect(ada).toHaveTextContent("Final");
    const bayo = within(table())
      .getByRole("link", { name: "Bayo Ade" })
      .closest("tr")!;
    expect(bayo).toHaveTextContent("Not sent");
    expect(bayo).toHaveTextContent("None yet");
  });

  it("says Not recorded for a person with no score, never a nought", () => {
    mount();
    const zainab = within(table())
      .getByRole("link", { name: "Zainab Musa" })
      .closest("tr")!;
    expect(zainab).toHaveTextContent("Not recorded");
    expect(zainab).not.toHaveTextContent(/0\.0/);
  });

  it("has no score or sign-off column when the register could not be read", () => {
    mount({ register: null });
    expect(
      within(table()).queryByRole("columnheader", { name: /Score/ }),
    ).toBeNull();
    expect(
      within(table()).queryByRole("columnheader", { name: /Sign-off/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Filters/ }),
    ).toBeInTheDocument();
  });

  it("draws a phone card for each person as well", () => {
    mount();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });
});

describe("searching", () => {
  it("narrows to the people who match and says so", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      screen.getByRole("textbox", { name: /Search the people/ }),
      "bayo",
    );
    expect(within(table()).getAllByRole("row")).toHaveLength(2);
    expect(
      within(table()).getByRole("link", { name: "Bayo Ade" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "P" &&
          /^1\s+person$/.test(element.textContent ?? ""),
      ),
    ).toBeInTheDocument();
  });

  it("finds somebody by their appraiser", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      screen.getByRole("textbox", { name: /Search the people/ }),
      "femi",
    );
    expect(
      within(table()).getByRole("link", { name: "Bayo Ade" }),
    ).toBeInTheDocument();
    expect(within(table()).queryByRole("link", { name: "Ada Obi" })).toBeNull();
  });

  it("says nobody matches, and clears the filters from there", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      screen.getByRole("textbox", { name: /Search the people/ }),
      "zzz",
    );
    expect(screen.getByText("Nobody matches that")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear the filters" }));
    expect(within(table()).getAllByRole("row")).toHaveLength(4);
  });
});

describe("filtering", () => {
  it("narrows by department from the filter panel, and the chip says so and removes it", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.selectOptions(screen.getByLabelText("Department"), "d2");
    expect(within(table()).getAllByRole("row")).toHaveLength(2);
    /* Outside the panel, always: a filter hiding rows must be visible. */
    const chip = screen.getByRole("button", {
      name: /Department:\s*Sales\s*Remove this filter/,
    });
    await user.click(chip);
    expect(within(table()).getAllByRole("row")).toHaveLength(4);
  });

  it("narrows to people with something still to send", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.selectOptions(screen.getByLabelText("Reviews"), "waiting");
    expect(within(table()).getAllByRole("row")).toHaveLength(2);
    expect(
      within(table()).getByRole("link", { name: "Bayo Ade" }),
    ).toBeInTheDocument();
  });

  it("offers a rating for each band that is present, and Not recorded for the rest", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const rating = screen.getByLabelText("Rating");
    expect(
      within(rating)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual([
      "Any",
      "Exceeds Expectations",
      "Meets Expectations",
      "Not recorded",
    ]);
    await user.selectOptions(rating, "unscored");
    expect(within(table()).getAllByRole("row")).toHaveLength(2);
    expect(
      within(table()).getByRole("link", { name: "Zainab Musa" }),
    ).toBeInTheDocument();
  });

  it("does not offer the score filters without a register", async () => {
    const user = userEvent.setup();
    mount({ register: null });
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.queryByLabelText("Rating")).toBeNull();
    expect(screen.queryByLabelText("Sign-off")).toBeNull();
    expect(screen.getByLabelText("Department")).toBeInTheDocument();
  });
});

describe("sorting", () => {
  const order = () =>
    within(table())
      .getAllByRole("link")
      .map((a) => a.textContent);

  it("opens by name, ascending, and says so to a screen reader", () => {
    mount();
    expect(order()).toEqual(["Ada Obi", "Bayo Ade", "Zainab Musa"]);
    expect(
      within(table()).getByRole("columnheader", { name: /Person/ }),
    ).toHaveAttribute("aria-sort", "ascending");
  });

  it("sorts by score, highest first on the first press, and keeps the unscored last on the second", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(within(table()).getByRole("button", { name: /Score/ }));
    expect(order()).toEqual(["Ada Obi", "Bayo Ade", "Zainab Musa"]);
    await user.click(within(table()).getByRole("button", { name: /Score/ }));
    expect(order()).toEqual(["Bayo Ade", "Ada Obi", "Zainab Musa"]);
    expect(
      within(table()).getByRole("columnheader", { name: /Score/ }),
    ).toHaveAttribute("aria-sort", "ascending");
  });

  it("sorts the manager review column by what is still to send, most first, and names the column it sorts", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(
      within(table()).getByRole("button", { name: /Manager review/ }),
    );
    expect(order()).toEqual(["Bayo Ade", "Ada Obi", "Zainab Musa"]);
    expect(
      within(table()).getByRole("columnheader", { name: /Manager review/ }),
    ).toHaveAttribute("aria-sort", "descending");
    expect(
      within(table()).getByRole("columnheader", { name: /Person/ }),
    ).toHaveAttribute("aria-sort", "none");
  });

  it("sorts the self review column too", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(
      within(table()).getByRole("button", { name: /Self review/ }),
    );
    expect(order()).toEqual(["Bayo Ade", "Ada Obi", "Zainab Musa"]);
  });

  it("reverses the name order on a second press", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(within(table()).getByRole("button", { name: /Person/ }));
    expect(order()).toEqual(["Zainab Musa", "Bayo Ade", "Ada Obi"]);
  });
});

describe("exporting", () => {
  it("tells the server first and then saves exactly the rows on screen", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      screen.getByRole("textbox", { name: /Search the people/ }),
      "ada",
    );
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

  it("writes the order the table is in", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(within(table()).getByRole("button", { name: /Person/ }));
    await user.click(screen.getByRole("button", { name: /Export/ }));
    await waitFor(() => expect(saved.downloads).toHaveLength(1));
    const names = saved.downloads[0]!.csv.split("\r\n")
      .slice(1, 4)
      .map((l) => l.split(",")[0]);
    expect(names).toEqual(["Zainab Musa", "Bayo Ade", "Ada Obi"]);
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
    await waitFor(() =>
      expect(
        screen.getByText("You need the following to do that: Export."),
      ).toBeInTheDocument(),
    );
    expect(saved.downloads).toHaveLength(0);
  });

  it("is not on the page for somebody who may not export", () => {
    mount({ canExport: false });
    expect(screen.queryByRole("button", { name: /Export/ })).toBeNull();
  });

  it("is not offered when there is nothing to export", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      screen.getByRole("textbox", { name: /Search the people/ }),
      "zzz",
    );
    expect(screen.getByRole("button", { name: /Export/ })).toBeDisabled();
  });
});
