import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoPipeline } from "@/lib/hiring/pipeline/demo-store";
import { pipelineViewState } from "@/lib/hiring/pipeline/use-view";
import {
  cardOf,
  choose,
  column,
  dragTo,
  escapeDrag,
  openMenu,
  peopleIn,
  renderInToasts,
} from "./pipeline-workspace-helpers";

/**
 * A role's board, in a demo (so the real demo gateway, not a stub).
 *
 * Columns, each paged on its own with the server's count, with three ways to move a
 * card — drag, the menu on it, the record — and an optimistic move that puts the card
 * back and says why when the API refuses. A move that worked is on the board, so
 * nothing else says so.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    user: null,
    organization: undefined,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  usePermissions: () => ({ can: () => true, loading: false }),
}));

const { PipelineWorkspace } =
  await import("@/app/(app)/hiring/requisitions/[id]/pipeline-workspace");

const open = () => renderInToasts(<PipelineWorkspace requisitionId="req-01" />);

/** The board has drawn its columns. */
const ready = () =>
  waitFor(() =>
    expect(screen.getAllByRole("region").length).toBeGreaterThan(3),
  );

beforeEach(() => {
  window.localStorage?.clear?.();
  demoPipeline.reset();
  pipelineViewState.reset();
});

describe("the columns", () => {
  it("are one per stage, in order, each with its own count", async () => {
    open();
    await ready();
    const names = screen
      .getAllByRole("region")
      .map((region) => region.getAttribute("aria-label") ?? "")
      .filter((label) => /\d+ (person|people)$/.test(label));
    expect(names.map((n) => n.split(",")[0])).toEqual([
      "Sourced",
      "Shortlisted",
      "Pre-screening",
      "Interview",
      "Selection",
      "Hired",
      "Rejected",
    ]);
    expect(names[0]).toBe("Sourced, 41 people");
  });

  it("show a page of the newest first, and the true count is more than the page", async () => {
    open();
    await ready();
    expect(peopleIn("Sourced")).toHaveLength(25);
    expect(
      screen.getByRole("button", { name: "Load more (16 left)" }),
    ).toBeInTheDocument();
  });

  it("page on their own: 'Load more' in one column leaves the others alone", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    const before = peopleIn("Shortlisted");
    await user.click(
      screen.getByRole("button", { name: "Load more (16 left)" }),
    );
    await waitFor(() => expect(peopleIn("Sourced")).toHaveLength(41));
    expect(peopleIn("Shortlisted")).toEqual(before);
    expect(
      screen.queryByRole("button", { name: /Load more/ }),
    ).not.toBeInTheDocument();
  });

  it("read the endings by outcome: Rejected holds who was rejected or withdrew", async () => {
    open();
    await ready();
    expect(
      screen.getByRole("region", { name: "Rejected, 12 people" }),
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Hired, 0 people" }),
    ).toBeVisible();
  });
});

describe("a card", () => {
  it("shows the name, where they came from, and how long they have waited once it is long", async () => {
    open();
    await ready();
    const card = cardOf("Jumoke Quadri");
    expect(within(card).getByText(/LinkedIn/)).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/ here/);
    /* Somebody who has been sitting there says so. */
    expect(screen.getAllByText(/\d+ (days|weeks) here/).length).toBeGreaterThan(
      0,
    );
  });

  it("says when somebody needs a look or may be a duplicate, and never says rejected", async () => {
    open();
    await ready();
    expect(screen.getAllByText("Needs a look").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Possible duplicate").length).toBeGreaterThan(0);
    const flagged = screen
      .getAllByText("Needs a look")[0]!
      .closest("article") as HTMLElement;
    expect(flagged).not.toHaveTextContent(/reject|turned down/i);
  });

  it("links to the person's record", async () => {
    open();
    await ready();
    const card = cardOf("Jumoke Quadri");
    expect(
      within(card).getByRole("link", { name: "Jumoke Quadri" }),
    ).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/hiring\/candidates\/app-/),
    );
  });
});

/** A stage that sends a message asks first; these tests are about the move. */
const withoutEmail = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(
    await screen.findByRole("button", { name: "Move without emailing" }),
  );

describe("moving with the menu", () => {
  it("moves the card at once, with both counts, and leaves it at that", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    const person = peopleIn("Sourced")[0] as string;

    /* Shortlisted sends a message to whoever is moved in, so it asks first. */
    await choose(user, person, "Move to Shortlisted");
    await withoutEmail(user);

    await waitFor(() => expect(peopleIn("Shortlisted")).toContain(person));
    expect(peopleIn("Sourced")).not.toContain(person);
    expect(
      screen.getByRole("region", { name: "Sourced, 40 people" }),
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Shortlisted, 12 people" }),
    ).toBeVisible();
    /* No email went, so there is nothing the board does not already show. */
    expect(screen.queryByText(/moved to/)).not.toBeInTheDocument();
  });

  it("is on every card, and offers neither the stage they are in nor Hired", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    for (const card of within(column("Sourced")).getAllByRole("article"))
      expect(
        within(card).getByRole("button", { name: /^Actions for / }),
      ).toBeInTheDocument();
    const items = (await openMenu(user, peopleIn("Sourced")[0] as string)).map(
      (item) => item.textContent,
    );
    /* An accepted offer puts people in Hired; Rejected is "Turn down", with a reason. */
    expect(items).toEqual([
      "Move to Shortlisted",
      "Move to Pre-screening",
      "Move to Interview",
      "Move to Selection",
      "Tags and talent pool",
      "Turn down",
    ]);
  });

  it("offers no move and no turning down for somebody already out of it", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    const out = within(column("Rejected")).getAllByRole("article")[0]!;
    await user.click(
      within(out).getByRole("button", { name: /^Actions for / }),
    );
    expect(
      (await screen.findAllByRole("menuitem")).map((item) => item.textContent),
    ).toEqual(["Tags and talent pool"]);
  });

  it("is reachable and operable from the keyboard", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    const person = peopleIn("Sourced")[0] as string;
    const trigger = within(cardOf(person)).getByRole("button", {
      name: `Actions for ${person}`,
    });
    trigger.focus();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    const first = await screen.findByRole("menuitem", {
      name: "Move to Shortlisted",
    });
    await waitFor(() => expect(first).toHaveFocus());
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(peopleIn("Pre-screening")).toContain(person));
  });

  it("opens the scheduling form once somebody is in an interview stage", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    const person = peopleIn("Sourced")[0] as string;
    await choose(user, person, "Move to Interview");
    await withoutEmail(user);
    expect(
      await screen.findByRole("dialog", { name: "Schedule an interview" }),
    ).toHaveTextContent(person);
    expect(peopleIn("Interview")).toContain(person);
  });

  it("puts the card back, and shows the API's own sentence, when the move is refused", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    /* The seed's first interviewee has an interview nobody has scored. */
    const person = "Ifeanyi Obi";
    expect(peopleIn("Interview")).toContain(person);

    await choose(user, person, "Move to Sourced");

    expect(
      await screen.findByText(`${person} was not moved`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `${person} has an interview with no scorecard yet. Submit it before they leave Interview.`,
      ),
    ).toBeInTheDocument();
    expect(peopleIn("Interview")).toContain(person);
    expect(
      screen.getByRole("region", { name: "Interview, 4 people" }),
    ).toBeVisible();
  });
});

describe("dragging", () => {
  it("drops a card on a column and moves it", async () => {
    open();
    await ready();
    const person = peopleIn("Sourced")[0] as string;
    dragTo(person, column("Pre-screening"));
    await waitFor(() => expect(peopleIn("Pre-screening")).toContain(person));
    expect(peopleIn("Sourced")).not.toContain(person);
  });

  it("does not light up Hired, and a drop there does nothing", async () => {
    open();
    await ready();
    const person = peopleIn("Sourced")[0] as string;
    dragTo(person, column("Hired"), { release: false });
    expect(column("Hired").className).not.toMatch(/bg-accent-soft/);
    escapeDrag();
    dragTo(person, column("Hired"));
    expect(peopleIn("Sourced")).toContain(person);
    expect(peopleIn("Hired")).toEqual([]);
  });

  it("asks for a reason when a card is dropped on Rejected", async () => {
    open();
    await ready();
    const person = peopleIn("Sourced")[0] as string;
    dragTo(person, column("Rejected"));
    expect(
      await screen.findByRole("dialog", { name: `Turn down ${person}?` }),
    ).toBeInTheDocument();
    /* Nothing has happened to them yet. */
    expect(peopleIn("Sourced")).toContain(person);
  });

  it("is abandoned by Escape", async () => {
    open();
    await ready();
    const person = peopleIn("Sourced")[0] as string;
    dragTo(person, column("Shortlisted"), { release: false });
    escapeDrag();
    expect(peopleIn("Sourced")).toContain(person);
  });
});

describe("filters", () => {
  it("search asks the board, not the cards on screen", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    await user.type(
      screen.getByRole("textbox", { name: /Find a candidate/ }),
      "ifeanyi",
    );
    /* The search settles after a pause and the board is read again: a busy
       machine needs longer than the default second, as the test below does. */
    await waitFor(
      () => expect(peopleIn("Interview")).toEqual(["Ifeanyi Obi"]),
      { timeout: 5000 },
    );
    expect(
      screen.getByRole("region", { name: "Sourced, 0 people" }),
    ).toBeVisible();
  });

  it("'Needs a look' narrows every column and shows as a chip that can be taken off", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    const before = peopleIn("Sourced").length;
    await user.click(screen.getByRole("button", { name: /Filters/ }));
    await user.click(screen.getByRole("checkbox", { name: /Needs a look/ }));
    await waitFor(() =>
      expect(peopleIn("Sourced").length).toBeLessThan(before),
    );
    for (const label of ["Sourced", "Shortlisted"]) {
      for (const card of within(column(label)).queryAllByRole("article")) {
        expect(within(card).getByText("Needs a look")).toBeInTheDocument();
      }
    }
    await user.click(screen.getByRole("button", { name: /Needs a look/ }));
    await waitFor(() => expect(peopleIn("Sourced")).toHaveLength(before));
  });

  it("tag, source and duplicates are filters too", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    await user.click(screen.getByRole("button", { name: /Filters/ }));
    await user.selectOptions(screen.getByLabelText("Heard via"), "referral");
    await waitFor(() => {
      for (const card of screen.getAllByRole("article")) {
        expect(within(card).getByText(/Referral/)).toBeInTheDocument();
      }
    });
    await user.selectOptions(screen.getByLabelText("Heard via"), "");
    await user.selectOptions(screen.getByLabelText("Tag"), "Strong CV");
    await waitFor(() => {
      for (const card of screen.getAllByRole("article")) {
        expect(within(card).getByText(/Strong CV/)).toBeInTheDocument();
      }
    });
  });

  it("a date range is the day they entered, and backwards is said, not sent", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    await user.click(screen.getByRole("button", { name: /Filters/ }));
    await user.type(screen.getByLabelText(/Entered from/), "2026-08-10");
    await user.type(screen.getByLabelText(/Entered to/), "2026-08-01");
    expect(
      await screen.findByText(
        "That is before the start date, so no dates are applied.",
      ),
    ).toBeInTheDocument();
  });

  it("says nobody matches, rather than 'no candidates yet', when a filter is why", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    await user.type(
      screen.getByRole("textbox", { name: /Find a candidate/ }),
      "zzzz",
    );
    /* The search settles after a pause and the board is read again: a busy machine
       needs longer than the default second. */
    expect(
      await screen.findByText("Nobody matches", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText("No candidates yet")).not.toBeInTheDocument();
  });
});

describe("the list", () => {
  const list = () =>
    screen.findByRole("table", { name: "Candidates for this job" });
  /** Each person's line, past the heading. */
  const lines = async () =>
    within(await list())
      .getAllByRole("row")
      .slice(1);

  it("is a switch, it is remembered, and it draws what the board already holds", async () => {
    const user = userEvent.setup();
    const first = open();
    await ready();
    const onBoard = screen.getAllByRole("article").length;
    await user.click(screen.getByRole("radio", { name: "List" }));
    expect(await lines()).toHaveLength(onBoard);

    first.unmount();
    open();
    expect(await list()).toBeInTheDocument();
  });

  it("says each person's stage, and brings the rest of one stage without the others", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    await user.click(screen.getByRole("radio", { name: "List" }));
    const inStage = async (stage: string) =>
      (await lines()).filter((line) => within(line).queryByText(stage)).length;
    expect(await inStage("Sourced")).toBe(25);
    const shortlisted = await inStage("Shortlisted");
    await user.click(
      screen.getByRole("button", { name: "More in Sourced (16)" }),
    );
    await waitFor(async () => expect(await inStage("Sourced")).toBe(41));
    expect(await inStage("Shortlisted")).toBe(shortlisted);
    expect(
      screen.queryByRole("button", { name: /^More in Sourced/ }),
    ).not.toBeInTheDocument();
  });

  it("moves people with the same menu", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    const person = peopleIn("Sourced")[0] as string;
    await user.click(screen.getByRole("radio", { name: "List" }));
    const stages = async () =>
      (await lines())
        .filter((line) => within(line).queryByRole("link", { name: person }))
        .map((line) => within(line).getAllByRole("cell")[1]?.textContent);
    expect(await stages()).not.toContain("Pre-screening");
    await choose(user, person, "Move to Pre-screening");
    await waitFor(async () =>
      expect(await stages()).toContain("Pre-screening"),
    );
  });

  it("gives the same refusal", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    await user.click(screen.getByRole("radio", { name: "List" }));
    await list();
    await choose(user, "Ifeanyi Obi", "Move to Sourced");
    expect(
      await screen.findByText("Ifeanyi Obi was not moved"),
    ).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("link", { name: "Ifeanyi Obi" }).closest("tr")!,
      ).getByText("Interview"),
    ).toBeInTheDocument();
  });
});
