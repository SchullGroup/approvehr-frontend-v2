import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { demoPipeline } from "@/lib/hiring/pipeline/demo-store";
import { pipelineViewState } from "@/lib/hiring/pipeline/use-view";
import { demoScreening } from "@/lib/hiring/screening/demo-store";
import { column, renderInToasts } from "./pipeline-workspace-helpers";

/**
 * A score in the list of everybody, on the board and in its table.
 *
 * What these hold: the score is a number in text and somebody with none has a blank,
 * never a zero; the list and the board both sort and filter by score and by status the
 * way the API does (a range only ever matches people who have a score); and a job with
 * people below its pass mark says how many and where to look, with nobody turned down.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/hiring/candidates",
}));
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => true, loading: false }),
  useCan: () => true,
}));
vi.mock("@/lib/store/recruitment", () => ({
  useRequisitions: () => ({
    requisitions: [],
    total: 0,
    loading: false,
    error: null,
    connected: false,
    reload: () => undefined,
  }),
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    user: null,
    organization: undefined,
  }),
}));

const { CandidatesScreen } =
  await import("@/app/(app)/hiring/candidates/candidates-screen");
const { PipelineWorkspace } =
  await import("@/app/(app)/hiring/requisitions/[id]/pipeline-workspace");

const SEEDED = "demo-advert-req-01";

beforeEach(() => {
  window.localStorage?.clear?.();
  demoPipeline.reset();
  demoScreening.reset();
  pipelineViewState.reset();
});

/* -------------------------------------------------------------- the whole list */

const openList = (posting = SEEDED) =>
  render(
    <ToastProvider>
      <CandidatesScreen posting={posting} status="ALL" />
    </ToastProvider>,
  );

const table = () => screen.getByRole("table", { name: "Candidates" });

/** The fit figures in the table, in the order the rows are drawn; blank is null. */
const fits = (): (number | null)[] => {
  const headings = within(table())
    .getAllByRole("columnheader")
    .map((th) => th.textContent);
  const at = headings.indexOf("Fit");
  if (at === -1) return [];
  return within(table())
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelectorAll("th, td")[at]?.textContent ?? "")
    .map((cell) => (cell === "" ? null : Number(cell)));
};
const scoredOnly = () => fits().filter((n): n is number => n !== null);

const waitForRows = () =>
  waitFor(() => expect(fits().length).toBeGreaterThan(5));

const openFilters = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: /^Filters/ }));

describe("in the list of everybody", () => {
  it("is a number, and a blank for somebody who has none: never a zero", async () => {
    openList();
    await waitForRows();
    expect(scoredOnly().length).toBeGreaterThan(5);
    expect(fits()).toContain(null);
    expect(scoredOnly()).not.toContain(0);
  });

  it("sorts by the highest fit score, people with no score last", async () => {
    const user = userEvent.setup();
    openList();
    await waitForRows();
    await openFilters(user);
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Sort by" }),
      "Highest fit score",
    );
    await waitFor(() => {
      const scored = scoredOnly();
      expect(scored.length).toBeGreaterThan(3);
      expect(scored).toEqual([...scored].sort((a, b) => b - a));
      /* Nobody without a score sits above somebody with one. */
      expect(fits().indexOf(null)).toBeGreaterThanOrEqual(scored.length);
    });
  });

  it("sorts by the lowest fit score first", async () => {
    const user = userEvent.setup();
    openList();
    await waitForRows();
    await openFilters(user);
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Sort by" }),
      "Lowest fit score",
    );
    await waitFor(() => {
      const scored = scoredOnly();
      expect(scored.length).toBeGreaterThan(3);
      expect(scored).toEqual([...scored].sort((a, b) => a - b));
    });
  });

  it("filters by a score range, and only people with a score are in a range", async () => {
    const user = userEvent.setup();
    openList();
    await waitForRows();
    await openFilters(user);
    await user.type(
      screen.getByRole("textbox", { name: /Fit score from/ }),
      "60",
    );
    await waitFor(() => {
      expect(fits().length).toBeGreaterThan(0);
      expect(fits().every((n) => n !== null && n >= 60)).toBe(true);
    });
    expect(screen.getByText(/60 or more/)).toBeInTheDocument();
  });

  it("finds the people who need a person to read the CV", async () => {
    const user = userEvent.setup();
    openList();
    await waitForRows();
    await openFilters(user);
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Score status" }),
      "Needs a person to read it",
    );
    /* One person, with no score to show and so no column for it. */
    await waitFor(() =>
      expect(within(table()).getAllByRole("row")).toHaveLength(2),
    );
    expect(fits()).toEqual([]);
  });

  it("says a backwards range is, and applies neither end", async () => {
    const user = userEvent.setup();
    openList();
    await waitForRows();
    await openFilters(user);
    await user.type(
      screen.getByRole("textbox", { name: /Fit score from/ }),
      "80",
    );
    await user.type(
      screen.getByRole("textbox", { name: /Fit score to/ }),
      "20",
    );
    expect(
      screen.getByText("That is below the start, so no scores are applied."),
    ).toBeInTheDocument();
    expect(screen.queryByText("80 or more")).not.toBeInTheDocument();
  });

  it("refuses a bound that is not a number from 0 to 100", async () => {
    const user = userEvent.setup();
    openList();
    await waitForRows();
    await openFilters(user);
    await user.type(
      screen.getByRole("textbox", { name: /Fit score from/ }),
      "150",
    );
    expect(screen.getByText("0 to 100")).toBeInTheDocument();
  });

  it("holds a score back until one job is chosen: it is measured against one", async () => {
    const user = userEvent.setup();
    openList("");
    await waitForRows();
    await openFilters(user);
    expect(
      screen.getByRole("textbox", { name: /Fit score from/ }),
    ).toBeDisabled();
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Job" }),
      SEEDED,
    );
    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: /Fit score from/ }),
      ).toBeEnabled(),
    );
  });

  it("says how many are below the pass mark and where to look, and nothing about a verdict", async () => {
    openList();
    await waitForRows();
    const note = (
      await screen.findByText(/^\d+ people are below the pass mark$/)
    ).closest("p") as HTMLElement;
    expect(
      within(note).getByRole("link", { name: "Look at them" }),
    ).toHaveAttribute("href", `/hiring/postings/${SEEDED}/below-pass-mark`);
    expect(document.body.textContent ?? "").not.toMatch(
      /\bfailed\b|eliminated|disqualified|rejected/i,
    );
  });
});

/* ------------------------------------------------------------------- board */

const openBoard = () =>
  renderInToasts(<PipelineWorkspace requisitionId="req-01" />);

const boardReady = () =>
  waitFor(() =>
    expect(screen.getAllByRole("region").length).toBeGreaterThan(3),
  );

/** The fit figure on each card in a column, in order; `null` where there is none. */
const cardFits = (name: string): (number | null)[] =>
  within(column(name))
    .getAllByRole("article")
    .map((card) => {
      const shown = /Fit (\d+)/.exec(card.textContent ?? "");
      return shown ? Number(shown[1]) : null;
    });

describe("on the board", () => {
  it("is a number on the card, and nothing at all for somebody who has none", async () => {
    openBoard();
    await boardReady();
    const shown = cardFits("Sourced");
    expect(shown.length).toBeGreaterThan(5);
    expect(shown.some((n) => n !== null)).toBe(true);
    expect(shown).not.toContain(0);
  });

  it("sorts a column by fit score, highest first", async () => {
    const user = userEvent.setup();
    openBoard();
    await boardReady();
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Sort by" }),
      "Highest fit score",
    );
    await waitFor(() => {
      const scored = cardFits("Sourced").filter((n): n is number => n !== null);
      expect(scored.length).toBeGreaterThan(5);
      expect(scored).toEqual([...scored].sort((a, b) => b - a));
    });
  });

  it("narrows by a score range", async () => {
    const user = userEvent.setup();
    openBoard();
    await boardReady();
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.type(
      screen.getByRole("textbox", { name: /Fit score from/ }),
      "70",
    );
    await waitFor(() => {
      const fits = cardFits("Sourced");
      expect(fits.length).toBeGreaterThan(0);
      expect(fits.every((n) => n !== null && n >= 70)).toBe(true);
    });
  });

  it("narrows to people with flagged answers, and says how many answers", async () => {
    const user = userEvent.setup();
    openBoard();
    await boardReady();
    const before = within(column("Sourced")).getAllByRole("article").length;
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Flagged answers" }),
      "1 or more",
    );
    await waitFor(() => {
      const cards = within(column("Sourced")).queryAllByRole("article");
      expect(cards.length).toBeGreaterThan(0);
      expect(cards.length).toBeLessThan(before);
      for (const card of cards) {
        expect(within(card).getByText(/Needs a look/)).toBeInTheDocument();
      }
    });
    /* The option, and the chip under the bar that says it is on. */
    expect(screen.getAllByText("1 or more").length).toBeGreaterThan(1);
  });

  it("narrows to people below the pass mark, in those words", async () => {
    const user = userEvent.setup();
    openBoard();
    await boardReady();
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.click(
      screen.getByRole("checkbox", { name: /Below the pass mark/ }),
    );
    await waitFor(() => {
      const cards = within(column("Sourced")).queryAllByRole("article");
      for (const card of cards) {
        expect(
          within(card).getByText("Below the pass mark"),
        ).toBeInTheDocument();
      }
    });
  });

  it("is the same number in the list", async () => {
    const user = userEvent.setup();
    openBoard();
    await boardReady();
    const [person, score] = (() => {
      const cards = within(column("Sourced")).getAllByRole("article");
      const at = cardFits("Sourced").findIndex((n) => n !== null);
      return [
        within(cards[at]!).getByRole("link").textContent ?? "",
        cardFits("Sourced")[at],
      ];
    })();
    await user.click(screen.getByRole("radio", { name: "List" }));
    const list = await screen.findByRole("table", {
      name: "Candidates for this job",
    });
    const row = within(list)
      .getAllByRole("link", { name: person })[0]!
      .closest("tr") as HTMLElement;
    expect(within(row).getByText(String(score))).toBeInTheDocument();
  });
});
