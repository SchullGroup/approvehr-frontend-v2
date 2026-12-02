import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  map: null as unknown,
  loading: false,
  error: null as unknown,
  refusal: "Who appraises whom needs the API.",
}));
vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useAppraiserMap: () => ({
    map: state.map,
    loading: state.loading,
    error: state.error,
    editable: true,
    refusal: state.refusal,
    reload: () => {},
  }),
  useRatingScale: () => ({
    scale: {
      levels: [1, 2, 3, 4, 5].map((level) => ({
        level,
        label: ["Below", "Partly", "Meets", "Exceeds", "Outstanding"][
          level - 1
        ],
      })),
    },
  }),
}));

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
import { AppraisersTab } from "@/app/(app)/performance/periods/[id]/report/appraisers-tab";
import { ApiError } from "@/lib/api/client";

/**
 * The report's Appraisers tab: who wrote appraisals, what they sent, how they rated
 * their people and how those people came out, with each appraiser's people one
 * click away.
 */

const appraiser = (over: Record<string, unknown>) => ({
  assignmentId: "a",
  appraiserId: "m1",
  appraiserName: "Chidi Eze",
  jobTitle: "Head of Finance",
  role: "LINE_MANAGER",
  roleLabel: "Line manager",
  weightBp: 10_000,
  note: null,
  reviewId: "rev",
  submitted: true,
  rating: 4,
  unavailable: false,
  ...over,
});
const subject = (id: string, name: string, appraisers: unknown[]) => ({
  employeeId: id,
  employeeName: name,
  jobTitle: "Analyst",
  departmentId: "d1",
  departmentName: "Finance",
  lineManagerId: null,
  lineManagerName: null,
  appraisers,
  totalWeightBp: 10_000,
  submittedWeightBp: 10_000,
  weightedRating: null,
  exceptions: [],
});
const MAP = (started = true) => ({
  cycleId: "c1",
  cycleName: "H2",
  stage: "MANAGER",
  started,
  rows: [
    subject("e1", "Ada Obi", [appraiser({ rating: 4, reviewId: "r1" })]),
    subject("e2", "Bayo Ade", [appraiser({ rating: 2, reviewId: "r2" })]),
    subject("e3", "Cele Ngu", [
      appraiser({
        appraiserId: "m2",
        appraiserName: "Femi Ola",
        jobTitle: "HR",
        rating: null,
        submitted: false,
        reviewId: "r3",
      }),
    ]),
  ],
  counts: {
    people: 3,
    simple: 3,
    multiAppraiser: 0,
    unassigned: 0,
    blockers: 0,
    warnings: 0,
  },
});
const score = (id: string, out: number | null) => ({
  employeeId: id,
  scoreBp: out === null ? null : 5000,
  scoreOutOf5: out,
  band: out === null ? null : "MEETS",
  bandLabel: out === null ? null : "Meets Expectations",
  signOff: {
    reviewId: "r",
    submitted: true,
    finalised: false,
    finalisedAt: null,
    acknowledged: false,
    acknowledgedAt: null,
    disputed: false,
    disputedAt: null,
    employeeComment: null,
  },
});
const REGISTER = { rows: [score("e1", 4), score("e2", 3), score("e3", null)] };

const mount = (over: Partial<Parameters<typeof AppraisersTab>[0]> = {}) =>
  render(
    <ToastProvider>
      <AppraisersTab
        cycleId="c1"
        periodName="H2 2026 Appraisal"
        register={REGISTER as never}
        canExport
        {...over}
      />
    </ToastProvider>,
  );
const table = () => screen.getByRole("table");

beforeEach(() => {
  state.map = MAP();
  state.loading = false;
  state.error = null;
  exported.periodTableExported.mockReset();
  exported.periodTableExported.mockResolvedValue(undefined);
  saved.downloads.length = 0;
});

describe("the table", () => {
  it("has a row for each appraiser with what they were given and what they sent", () => {
    mount();
    const chidi = within(table())
      .getByRole("button", { name: "Chidi Eze" })
      .closest("tr")!;
    expect(chidi).toHaveTextContent("Head of Finance");
    expect(chidi).toHaveTextContent("2 of 2");
    const femi = within(table())
      .getByRole("button", { name: "Femi Ola" })
      .closest("tr")!;
    expect(femi).toHaveTextContent("0 of 1");
  });

  it("shows the two averages with what they are over, and Not rated where there is nothing to average", () => {
    mount();
    const chidi = within(table())
      .getByRole("button", { name: "Chidi Eze" })
      .closest("tr")!;
    expect(within(chidi).getByTitle("The mean of 2 ratings")).toHaveTextContent(
      "3.0 of 5",
    );
    expect(within(chidi).getByTitle("The mean of 2 scores")).toHaveTextContent(
      "3.5 of 5",
    );
    const femi = within(table())
      .getByRole("button", { name: "Femi Ola" })
      .closest("tr")!;
    expect(femi).toHaveTextContent("Not rated");
    expect(femi).toHaveTextContent("Not scored");
    expect(femi).not.toHaveTextContent("0.0");
  });

  it("marks an appraiser who has left", () => {
    state.map = {
      ...MAP(),
      rows: [subject("e1", "Ada Obi", [appraiser({ unavailable: true })])],
    };
    mount();
    expect(screen.getAllByText(/Has left/).length).toBeGreaterThan(0);
  });

  it("sorts by the average rating with the unrated last in both directions", async () => {
    const user = userEvent.setup();
    mount();
    const order = () =>
      within(table())
        .getAllByRole("button")
        .filter((b) => /Chidi|Femi/.test(b.textContent ?? ""))
        .map((b) => b.textContent);
    await user.click(
      within(table()).getByRole("button", { name: /Average overall rating/ }),
    );
    expect(order()).toEqual(["Chidi Eze", "Femi Ola"]);
    await user.click(
      within(table()).getByRole("button", { name: /Average overall rating/ }),
    );
    expect(order()).toEqual(["Chidi Eze", "Femi Ola"]);
  });
});

describe("searching", () => {
  it("finds an appraiser by the name of somebody they appraise", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      screen.getByRole("textbox", { name: /Search the appraisers/ }),
      "cele",
    );
    expect(
      within(table()).getByRole("button", { name: "Femi Ola" }),
    ).toBeInTheDocument();
    expect(
      within(table()).queryByRole("button", { name: "Chidi Eze" }),
    ).toBeNull();
  });

  it("says nobody matches, with a way out", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      screen.getByRole("textbox", { name: /Search the appraisers/ }),
      "zzz",
    );
    expect(screen.getByText("Nobody matches that")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear the search" }));
    expect(
      within(table()).getByRole("button", { name: "Chidi Eze" }),
    ).toBeInTheDocument();
  });
});

describe("one appraiser's people", () => {
  it("opens a drawer with each person, their form, the rating given and their score", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(
      within(table()).getByRole("button", { name: "Chidi Eze" }),
    );
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("Chidi Eze")).toBeInTheDocument();
    expect(
      within(drawer).getByRole("link", { name: "Ada Obi" }),
    ).toHaveAttribute("href", "/performance/periods/c1/people/e1");
    expect(within(drawer).getByText("Exceeds")).toBeInTheDocument();
    expect(within(drawer).getByText("Partly")).toBeInTheDocument();
    expect(
      within(drawer).getAllByText(/Meets Expectations|4/).length,
    ).toBeGreaterThan(0);
  });

  it("opens each review from the drawer, named for who wrote it and about whom", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(
      within(table()).getByRole("button", { name: "Chidi Eze" }),
    );
    const drawer = await screen.findByRole("dialog");
    const open = within(drawer).getByRole("link", {
      name: "Open, review of Ada Obi by Chidi Eze",
    });
    expect(open).toHaveAttribute("href", "/performance/reviews/r1");
  });

  it("gives no rating for a review that has not been sent", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(within(table()).getByRole("button", { name: "Femi Ola" }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("Not sent")).toBeInTheDocument();
    expect(within(drawer).queryByText("Overall rating given")).toBeNull();
    expect(within(drawer).getByText("Not recorded")).toBeInTheDocument();
  });
});

describe("exporting", () => {
  it("tells the server first, then saves the appraisers as shown", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: /Export/ }));
    await waitFor(() => expect(saved.downloads).toHaveLength(1));
    expect(exported.periodTableExported).toHaveBeenCalledWith(
      "c1",
      "appraisers",
      2,
    );
    expect(saved.downloads[0]?.filename).toBe(
      "h2-2026-appraisal-appraisers.csv",
    );
    expect(saved.downloads[0]?.csv).toContain("Chidi Eze");
  });

  it("makes no file when the server refuses", async () => {
    const user = userEvent.setup();
    exported.periodTableExported.mockRejectedValue(
      new ApiError(403, "forbidden", "You need Export."),
    );
    mount();
    await user.click(screen.getByRole("button", { name: /Export/ }));
    await waitFor(() =>
      expect(screen.getByText("You need Export.")).toBeInTheDocument(),
    );
    expect(saved.downloads).toHaveLength(0);
  });

  it("is not on the page without the permission", () => {
    mount({ canExport: false });
    expect(screen.queryByRole("button", { name: /Export/ })).toBeNull();
  });
});

describe("what it says when there is nothing to show", () => {
  it("says appraisals are handed out when the period starts, for a draft", () => {
    state.map = MAP(false);
    mount();
    expect(
      screen.getByText("Nobody has been given an appraisal yet"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says the read could not be made, and not that nobody wrote anything", () => {
    state.map = null;
    state.error = new ApiError(500, "http_error", "The server did not answer.");
    mount();
    expect(screen.queryByText("Nobody has written an appraisal")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("gives the offline sentence where the map is not read at all", () => {
    state.map = null;
    mount();
    expect(
      screen.getByText("Who appraises whom needs the API."),
    ).toBeInTheDocument();
  });

  it("shows no score and no average without a register, never a nought", () => {
    mount({ register: null });
    const chidi = within(table())
      .getByRole("button", { name: "Chidi Eze" })
      .closest("tr")!;
    expect(chidi).toHaveTextContent("Not scored");
  });
});
