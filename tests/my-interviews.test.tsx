import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoPipeline } from "@/lib/hiring/pipeline/demo-store";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * The narrow door: what an employee on an interview panel sees, in a demo.
 *
 * A panelist holds no hiring permission, and that is the point of the page. They see
 * the interviews they were invited to and the candidates behind them: a name, the
 * role, the stage and a CV. They do not see contact details, and they score blind: a
 * panelist reads their own scorecard and nobody else's. A candidate outside their
 * reach is not a candidate they are told exists.
 *
 * In the seeded demo the employee is on two interviews: one coming up, which owes a
 * scorecard, and one that took place, which has theirs in.
 */

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    user: null,
    organization: undefined,
    employeeId: null,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => false,
  usePermissions: () => ({ can: () => false, loading: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/hiring/my-interviews",
  useSearchParams: () => new URLSearchParams(),
}));

const { MyInterviewsScreen } =
  await import("@/app/(app)/hiring/my-interviews/my-interviews-screen");
const { MyApplicationScreen } =
  await import("@/app/(app)/hiring/my-interviews/[id]/my-application-screen");

beforeEach(() => {
  window.localStorage?.clear?.();
  demoPipeline.reset();
});

describe("my interviews", () => {
  it("shows a name and a job, and never contact details or pay", async () => {
    renderInToasts(<MyInterviewsScreen />);
    await screen.findByRole("table", { name: /waiting for your scorecard/ });
    const page = document.body.textContent ?? "";
    expect(page).not.toMatch(/@mail\.com/);
    expect(page).not.toMatch(/\+234/);
    expect(page).not.toMatch(/salary/i);
  });

  it("starts with the interviews that are waiting for the person's scorecard", async () => {
    renderInToasts(<MyInterviewsScreen />);
    const table = await screen.findByRole("table", {
      name: /waiting for your scorecard/,
    });
    const row = within(table).getAllByRole("row")[1] as HTMLElement;
    expect(
      within(row).getByRole("button", { name: "Add scorecard" }),
    ).toBeInTheDocument();
    expect(within(row).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/hiring\/my-interviews\/app-/),
    );
  });

  it("keeps the one still to come on its own tab, with the link to join", async () => {
    const user = userEvent.setup();
    renderInToasts(<MyInterviewsScreen />);
    await user.click(await screen.findByRole("tab", { name: /Coming up/ }));
    const table = await screen.findByRole("table", { name: /coming up/ });
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(
      within(table).getByRole("link", { name: /^Join the call with/ }),
    ).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
    /* Nothing is due before it happens. */
    expect(
      within(table).queryByRole("button", { name: "Add scorecard" }),
    ).toBeNull();
  });

  it("lists the candidates they can see, with why, and how many scorecards are owed", async () => {
    const user = userEvent.setup();
    renderInToasts(<MyInterviewsScreen />);
    await user.click(await screen.findByRole("tab", { name: /Candidates/ }));
    const table = await screen.findByRole("table", {
      name: "Candidates you can see",
    });
    expect(
      within(table).getAllByText("Invited to interview").length,
    ).toBeGreaterThan(0);
    /* One candidate for the interview still to come, one for the one that took place. */
    expect(within(table).getAllByText("1 to add")).toHaveLength(2);
  });
});

describe("one candidate", () => {
  const open = (id: string) => renderInToasts(<MyApplicationScreen id={id} />);

  it("shows a name, the role, the stage and the interviews, and no contact details", async () => {
    open("app-01");
    expect(
      await screen.findByRole("heading", { level: 1 }),
    ).toBeInTheDocument();
    const page = document.body.textContent ?? "";
    expect(page).toContain("Technical");
    /* Name, never an address or a number. */
    expect(page).not.toMatch(/@mail\.com/);
    expect(page).not.toMatch(/\+234/);
    expect(page).not.toMatch(/salary/i);
  });

  it("asks for their scorecard, and says who reads it", async () => {
    const user = userEvent.setup();
    open("app-01");
    await user.click(
      await screen.findByRole("button", { name: "Add my scorecard" }),
    );
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Only you and the hiring manager see what you write.",
    );
  });

  it("shows who else was invited and whether theirs is in, but never what they wrote", async () => {
    open("app-01");
    expect(await screen.findByText(/Invited to score it:/)).toBeInTheDocument();
    expect(screen.queryByText("Everyone's scorecards")).not.toBeInTheDocument();
  });

  it("takes the person's scorecard, shows it back, and stops saying it is owed", async () => {
    const user = userEvent.setup();
    open("app-01");
    await user.click(
      await screen.findByRole("button", { name: "Add my scorecard" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Submit a scorecard",
    });
    await user.selectOptions(
      within(dialog).getByRole("combobox", {
        name: "Score for Technical depth",
      }),
      "5",
    );
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: /Recommendation/ }),
      "Yes",
    );
    await user.click(within(dialog).getByRole("button", { name: "Submit" }));

    const mine = await screen.findByText("Your scorecard");
    expect(
      screen.getByText(/^Technical depth:/).closest("li"),
    ).toHaveTextContent("Technical depth: 5 / 5");
    expect(mine.parentElement).toHaveTextContent("Score 5.00");
    expect(
      screen.queryByRole("button", { name: "Add my scorecard" }),
    ).not.toBeInTheDocument();
    expect(demoPipeline.current().scorecards).toHaveLength(1);
  });

  it("shows one they have already handed in, with the weight where it is not 1", async () => {
    const user = userEvent.setup();
    open("app-01");
    await user.click(
      await screen.findByRole("button", { name: "Add my scorecard" }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Score for Communication" }),
      "4",
    );
    await user.click(within(dialog).getByRole("button", { name: "More" }));
    await user.clear(
      within(dialog).getByRole("textbox", { name: "Weight for Communication" }),
    );
    await user.type(
      within(dialog).getByRole("textbox", { name: "Weight for Communication" }),
      "2",
    );
    await user.click(within(dialog).getByRole("button", { name: "Submit" }));
    const line = (await screen.findByText(/^Communication:/)).closest("li");
    expect(line).toHaveTextContent("Communication: 4 / 5");
    expect(line).toHaveTextContent("counts 2 times");
  });

  it("says it is not a candidate they can see, the same way for one that does not exist", async () => {
    for (const id of ["app-07", "no-such-application"]) {
      const { unmount } = open(id);
      expect(
        await screen.findByText("That is not a candidate you can see"),
      ).toBeInTheDocument();
      unmount();
    }
  });

  it("has no CV link in a place that has no files, and says so", async () => {
    open("app-02");
    await waitFor(() =>
      expect(screen.getByText("No CV on file")).toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("button", { name: "Open CV" }),
    ).not.toBeInTheDocument();
  });
});
