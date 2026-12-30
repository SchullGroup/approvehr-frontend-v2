import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { PermissionKey } from "@/lib/permission-keys";
import {
  CONSENT_VERSION,
  challenge,
  consents,
  detail,
  paged,
  settings,
} from "./wellness-fixtures";

/**
 * Challenges: joining is a consent, the board is for people who joined, and the
 * results are counts above a floor.
 *
 * The three things pinned hardest are the ones a privacy review would ask about.
 * A join sends back the wording it showed and a team the person named. Nothing a
 * row says counts anybody. And what an administrator sees on a challenge's page is
 * a results section with held-back figures and no person in it, however the API's
 * answer is shaped.
 */

const api = vi.hoisted(() => ({
  challenges: vi.fn(),
  challenge: vi.fn(),
  createChallenge: vi.fn(),
  updateChallenge: vi.fn(),
  cancelChallenge: vi.fn(),
  joinChallenge: vi.fn(),
  leaveChallenge: vi.fn(),
  board: vi.fn(),
  results: vi.fn(),
  consents: vi.fn(),
  grantConsent: vi.fn(),
  settings: vi.fn(),
}));

vi.mock("@/lib/api/wellness", async (original) => ({
  ...(await original<typeof import("@/lib/api/wellness")>()),
  wellnessApi: api,
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: true, employeeId: "e-me" }),
  useOrgTimezone: () => "Africa/Lagos",
}));

vi.mock("@/lib/use-today", () => ({ useToday: () => "2026-10-21" }));

let held = new Set<PermissionKey>();
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: PermissionKey) => held.has(permission),
}));

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push }),
}));

vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({
    title,
    subline,
    action,
  }: {
    title: string;
    subline?: React.ReactNode;
    action?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {subline}
      {action}
    </header>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));

import { ChallengeScreen } from "@/app/(app)/wellness/challenge-screen";
import { ChallengesScreen } from "@/app/(app)/wellness/challenges-screen";

const OPEN = challenge();
const JOINED = challenge({
  id: "c3",
  title: "Water week",
  metric: "WATER_ML",
  joined: true,
});
const ENDED = challenge({
  id: "c4",
  title: "September steps",
  status: "ENDED",
  startsOn: "2026-09-01",
  endsOn: "2026-09-30",
});
const CANCELLED = challenge({
  id: "c5",
  title: "Cancelled one",
  status: "CANCELLED",
  cancelledAt: "2026-10-19T09:00:00.000Z",
});

const rowOf = (title: string) =>
  screen.getByText(title).closest("tr") as HTMLElement;
/** The names in the list, in the order they are drawn. */
const titles = () =>
  screen
    .getAllByRole("rowheader")
    .map((th) => th.querySelector("a")?.textContent);
const show = (view: "Open" | "Joined" | "Over") =>
  userEvent.click(screen.getByRole("radio", { name: view }));
const menuOf = async (title: string): Promise<(string | null)[]> => {
  await userEvent.click(
    screen.getByRole("button", { name: `Actions for ${title}` }),
  );
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
};

beforeEach(() => {
  vi.resetAllMocks();
  held = new Set();
  api.challenges.mockResolvedValue(paged([OPEN, JOINED, ENDED, CANCELLED]));
  api.consents.mockResolvedValue(consents(true));
  api.challenge.mockResolvedValue(detail());
});

describe("the list", () => {
  it("says what each challenge is and whether you joined, and counts nobody", async () => {
    render(<ChallengesScreen />);

    await screen.findByText("October steps");
    const open = rowOf("October steps");
    expect(
      within(open).getByText("Steps, individual, 19 Oct to 1 Nov"),
    ).toBeInTheDocument();
    expect(within(open).getAllByText("Ends in 11 days").length).toBeGreaterThan(
      0,
    );
    expect(within(open).queryByText("Joined")).not.toBeInTheDocument();

    const joined = rowOf("Water week");
    expect(within(joined).getByText("Joined")).toBeInTheDocument();
    expect(within(joined).getByText(/^Water, individual/)).toBeInTheDocument();

    /* No row carries a number of people. */
    expect(
      screen.queryByText(/taking part|participants|joined this/i),
    ).not.toBeInTheDocument();
  });

  it("opens on what can be joined, yours first, and keeps what is over apart", async () => {
    render(<ChallengesScreen />);
    await screen.findByText("October steps");

    expect(screen.getByRole("radio", { name: "Open" })).toBeChecked();
    expect(titles()).toEqual(["Water week", "October steps"]);

    await show("Over");
    expect(titles()).toEqual(["September steps", "Cancelled one"]);
    expect(rowOf("Cancelled one")).toHaveTextContent("Cancelled");
  });

  it("offers Join on an open challenge you are not in, and on no other", async () => {
    render(<ChallengesScreen />);
    await screen.findByText("October steps");

    expect(
      within(rowOf("October steps")).getByRole("button", {
        name: "Join October steps",
      }),
    ).toBeInTheDocument();
    expect(
      within(rowOf("Water week")).queryByRole("button", { name: /^Join/ }),
    ).not.toBeInTheDocument();

    await show("Over");
    expect(
      screen.queryByRole("button", { name: /^Join/ }),
    ).not.toBeInTheDocument();
  });

  it("opens the challenge from its name or anywhere on the row, and not from Join", async () => {
    render(<ChallengesScreen />);
    await screen.findByText("Water week");

    expect(screen.getByRole("link", { name: "Water week" })).toHaveAttribute(
      "href",
      "/wellness/challenges/c3",
    );
    await userEvent.click(
      within(rowOf("Water week")).getByText(/^Water, individual/),
    );
    expect(push).toHaveBeenCalledWith("/wellness/challenges/c3");

    push.mockClear();
    await userEvent.click(
      screen.getByRole("button", { name: "Join October steps" }),
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("filters to the ones you joined, which is all it knows about you", async () => {
    render(<ChallengesScreen />);
    await screen.findByText("October steps");

    await show("Joined");
    expect(titles()).toEqual(["Water week"]);
  });

  it("has no popular or recommended filter: both would need a count of other people", async () => {
    render(<ChallengesScreen />);
    await screen.findByText("October steps");

    expect(
      screen.getAllByRole("radio").map((radio) => radio.textContent),
    ).toEqual(["Open", "Joined", "Over"]);
  });

  it("says nothing matches rather than that there are none", async () => {
    api.challenges.mockResolvedValue(paged([OPEN]));
    render(<ChallengesScreen />);
    await screen.findByText("October steps");

    await show("Over");
    expect(screen.getByText("None have finished yet")).toBeInTheDocument();
    expect(screen.queryByText("No challenges yet")).not.toBeInTheDocument();
  });

  it("says it did not load, and not that there are no challenges", async () => {
    api.challenges.mockRejectedValue(new ApiError(500, "internal", "Broke."));
    render(<ChallengesScreen />);

    expect(
      await screen.findByText("The challenges did not load"),
    ).toBeInTheDocument();
    expect(screen.queryByText("No challenges yet")).not.toBeInTheDocument();
  });
});

describe("joining", () => {
  const openJoin = async () => {
    render(<ChallengesScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Join October steps" }),
    );
  };

  it("shows the whole statement the API wrote and sends back the version it showed", async () => {
    api.joinChallenge.mockResolvedValue({ ...OPEN, joined: true, team: null });
    await openJoin();

    expect(
      await screen.findByText(
        /Everybody who joins this challenge sees your name/,
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Join challenge" }),
    );

    expect(api.joinChallenge).toHaveBeenCalledWith(
      "c1",
      CONSENT_VERSION,
      undefined,
    );
    /* It says so itself, with who sees what, and leads to the board. */
    expect(await screen.findByText("You have joined")).toBeInTheDocument();
    expect(
      screen.getByText(/can see your name and your total on the board/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the board" })).toHaveAttribute(
      "href",
      "/wellness/challenges/c1",
    );
  });

  it("asks for tracking first, as its own agreement, and only then to join", async () => {
    api.consents.mockResolvedValue(consents(false));
    api.grantConsent.mockResolvedValue(consents(true));
    api.settings.mockResolvedValue(settings());
    await openJoin();

    /* The whole of the tracking statement, with the floor, and no way to join
       yet: they are two agreements and never one press for both. */
    expect(await screen.findByText("Step 1 of 2")).toBeInTheDocument();
    expect(
      await screen.findByText(/Nobody at your company can see these entries/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/totals only once at least 3 people take part/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Join challenge" }),
    ).not.toBeInTheDocument();

    api.consents.mockResolvedValue(consents(true));
    await userEvent.click(
      screen.getByRole("button", { name: "Turn on tracking" }),
    );

    expect(api.grantConsent).toHaveBeenCalledWith(
      "SELF_TRACKING",
      CONSENT_VERSION,
    );
    expect(await screen.findByText("Step 2 of 2")).toBeInTheDocument();
    expect(
      screen.getByText(/Everybody who joins this challenge sees your name/),
    ).toBeInTheDocument();
    expect(api.joinChallenge).not.toHaveBeenCalled();
  });

  it("can be left at the first step, and then nothing was agreed to", async () => {
    api.consents.mockResolvedValue(consents(false));
    api.settings.mockResolvedValue(settings());
    await openJoin();

    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.grantConsent).not.toHaveBeenCalled();
    expect(api.joinChallenge).not.toHaveBeenCalled();
  });

  it("asks for the wording again when it has changed under them", async () => {
    api.joinChallenge.mockRejectedValue(
      new ApiError(409, "conflict", "The wording has changed.", {
        reason: "consent_stale",
      }),
    );
    await openJoin();

    await userEvent.click(
      await screen.findByRole("button", { name: "Join challenge" }),
    );

    await waitFor(() => expect(api.challenge).toHaveBeenCalledTimes(2));
  });

  it("shows the API's refusal in the dialog", async () => {
    api.joinChallenge.mockRejectedValue(
      new ApiError(422, "unprocessable", "That challenge has ended."),
    );
    await openJoin();

    await userEvent.click(
      await screen.findByRole("button", { name: "Join challenge" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That challenge has ended.",
    );
  });

  describe("a team challenge", () => {
    const team = challenge({ id: "c2", title: "Team steps", mode: "TEAM" });

    beforeEach(() => {
      api.challenges.mockResolvedValue(paged([team]));
    });

    it("makes the person name their team, even when they are on only one", async () => {
      api.challenge.mockResolvedValue(
        detail({
          ...team,
          myTeams: [{ id: "t1", name: "Squad", members: 4 }],
          joinStatement: "Your total counts toward the team you choose.",
        }),
      );
      api.joinChallenge.mockResolvedValue({
        ...team,
        joined: true,
        team: null,
      });
      render(<ChallengesScreen />);
      await userEvent.click(
        await screen.findByRole("button", { name: "Join Team steps" }),
      );

      const join = await screen.findByRole("button", {
        name: "Join challenge",
      });
      await userEvent.click(join);
      expect(screen.getByText("Choose your team.")).toBeInTheDocument();
      expect(api.joinChallenge).not.toHaveBeenCalled();

      await userEvent.selectOptions(
        screen.getByLabelText(/The team you compete for/),
        "t1",
      );
      await userEvent.click(join);

      expect(api.joinChallenge).toHaveBeenCalledWith(
        "c2",
        CONSENT_VERSION,
        "t1",
      );
    });

    it("says so when they are on no team, and does not offer a join", async () => {
      api.challenge.mockResolvedValue(detail({ ...team, myTeams: [] }));
      render(<ChallengesScreen />);
      await userEvent.click(
        await screen.findByRole("button", { name: "Join Team steps" }),
      );

      expect(
        await screen.findByText(/You are not on a team/),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Join challenge" }),
      ).not.toBeInTheDocument();
    });
  });
});

const MINE = {
  id: "c3",
  title: "Water week",
  metric: "WATER_ML" as const,
  joined: true,
};

const individualBoard = (over: Record<string, unknown> = {}) => ({
  challengeId: "c3",
  status: "ACTIVE",
  mode: "INDIVIDUAL",
  metric: "WATER_ML",
  participants: 3,
  entries: [
    { rank: 1, name: "Ada Obi", total: 4500, mine: false },
    { rank: 2, name: "Me Myself", total: 3000, mine: true },
    { rank: 3, name: "Tunde Bello", total: 500, mine: false },
  ],
  me: { rank: 2, total: 3000 },
  ...over,
});

describe("a challenge's page", () => {
  it("says what it measures, how long it runs and who it is for", async () => {
    api.challenge.mockResolvedValue(detail({ ...MINE, description: "Sip." }));
    api.board.mockResolvedValue(individualBoard());
    render(<ChallengeScreen id="c3" />);

    expect(await screen.findByText("Sip.")).toBeInTheDocument();
    expect(screen.getByText("Water, individual")).toBeInTheDocument();
    expect(screen.getByText("19 Oct to 1 Nov")).toBeInTheDocument();
    expect(screen.getByText("Ends in 11 days")).toBeInTheDocument();
  });

  it("never asks for the board of a challenge you have not joined", async () => {
    api.challenge.mockResolvedValue(detail({ id: "c1", joined: false }));
    render(<ChallengeScreen id="c1" />);

    expect(
      await screen.findByText("The board is for people taking part"),
    ).toBeInTheDocument();
    expect(api.board).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Join challenge" }),
    ).toBeInTheDocument();
  });

  it("does not offer a join, or a board, for a cancelled challenge", async () => {
    api.challenge.mockResolvedValue(
      detail({ id: "c5", status: "CANCELLED", joined: false }),
    );
    render(<ChallengeScreen id="c5" />);

    expect(
      await screen.findByText("This challenge was cancelled."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Join challenge" })).toBeNull();
    expect(api.board).not.toHaveBeenCalled();
  });
});

describe("the board", () => {
  it("shows people who joined to each other, with a mark on yourself", async () => {
    api.challenge.mockResolvedValue(detail(MINE));
    api.board.mockResolvedValue(individualBoard());
    render(<ChallengeScreen id="c3" />);

    /* Three people: a podium, read first to third whatever the drawing order. */
    const podium = await screen.findByRole("list", { name: "Top three" });
    expect(
      within(podium)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringMatching(/^1st: Ada Obi, 4,500 ml\./),
      expect.stringMatching(/^2nd: Me Myself, 3,000 ml, you\./),
      expect.stringMatching(/^3rd: Tunde Bello, 500 ml\./),
    ]);
    expect(screen.getByText("3 taking part")).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Your place: 2nd, 3,000 ml" }),
    ).toBeInTheDocument();
  });

  it("pins your place even when you are further down than the list the API sent", async () => {
    api.challenge.mockResolvedValue(detail(MINE));
    api.board.mockResolvedValue(
      individualBoard({
        participants: 60,
        entries: Array.from({ length: 5 }, (_, index) => ({
          rank: index + 1,
          name: `Person ${String(index + 1)}`,
          total: 5000 - index * 100,
          mine: false,
        })),
        me: { rank: 58, total: 40 },
      }),
    );
    render(<ChallengeScreen id="c3" />);

    expect(
      await screen.findByRole("group", { name: "Your place: 58th, 40 ml" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/The top 5 are shown/)).toBeInTheDocument();
    /* Rows from fourth place down are listed in order. */
    const rows = screen.getByRole("list", {
      name: /board, from fourth place/,
    });
    expect(within(rows).getAllByRole("listitem")).toHaveLength(2);
  });

  it("draws a shared rank as shared, for the screen reader and the eye", async () => {
    api.challenge.mockResolvedValue(detail(MINE));
    api.board.mockResolvedValue(
      individualBoard({
        participants: 5,
        entries: [
          { rank: 1, name: "Ada Obi", total: 900, mine: false },
          { rank: 2, name: "Tunde Bello", total: 800, mine: false },
          { rank: 3, name: "Kemi Ade", total: 700, mine: false },
          { rank: 4, name: "Sam Dee", total: 600, mine: false },
          { rank: 4, name: "Zed Lee", total: 600, mine: true },
        ],
        me: { rank: 4, total: 600 },
      }),
    );
    render(<ChallengeScreen id="c3" />);

    expect(
      await screen.findByText(/joint 4th: Sam Dee, 600 ml\./),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Your place: joint 4th, 600 ml" }),
    ).toBeInTheDocument();
    /* Two rows, and your own place over them. */
    expect(screen.getAllByText("Joint 4th")).toHaveLength(2);
    expect(screen.getByText("shared place")).toBeInTheDocument();
  });

  it("draws the empty places on the podium as open seats, kindly, when fewer than three joined", async () => {
    api.challenge.mockResolvedValue(detail(MINE));
    api.board.mockResolvedValue(
      individualBoard({
        participants: 1,
        entries: [{ rank: 1, name: "Me Myself", total: 3000, mine: true }],
        me: { rank: 1, total: 3000 },
      }),
    );
    render(<ChallengeScreen id="c3" />);

    expect(
      await screen.findByText(
        /You are the first one here\. Others can join until/,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Room for you")).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ranks nobody while nobody has logged: it lists who is in", async () => {
    api.challenge.mockResolvedValue(
      detail({ ...MINE, status: "UPCOMING", startsOn: "2026-10-26" }),
    );
    api.board.mockResolvedValue(
      individualBoard({
        status: "UPCOMING",
        entries: [
          { rank: 1, name: "Ada Obi", total: 0, mine: false },
          { rank: 1, name: "Me Myself", total: 0, mine: true },
          { rank: 1, name: "Tunde Bello", total: 0, mine: false },
        ],
        me: { rank: 1, total: 0 },
      }),
    );
    render(<ChallengeScreen id="c3" />);

    const list = await screen.findByRole("list", {
      name: "People taking part",
    });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Ada Obi", "Me Myself, you", "Tunde Bello"]);
    expect(screen.getByText("It counts from 26 Oct.")).toBeInTheDocument();
    expect(screen.queryByText(/1st/)).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Top three" })).toBeNull();
  });

  it("says no points: a board ranks the challenge's own measure and nothing else", async () => {
    api.challenge.mockResolvedValue(detail(MINE));
    api.board.mockResolvedValue(individualBoard());
    render(<ChallengeScreen id="c3" />);

    await screen.findByText("3 taking part");
    expect(document.body).not.toHaveTextContent(/\bpoints?\b/i);
  });

  it("ranks teams by average, holds a small team's number back and gives the reason", async () => {
    api.challenge.mockResolvedValue(
      detail({ ...MINE, mode: "TEAM", team: { id: "t1", name: "Squad" } }),
    );
    api.board.mockResolvedValue({
      challengeId: "c3",
      status: "ACTIVE",
      mode: "TEAM",
      metric: "WATER_ML",
      floor: 3,
      teams: [
        {
          teamId: "t2",
          name: "Platform",
          mine: false,
          withheld: false,
          participants: 4,
          total: 8000,
          average: 2000,
        },
        {
          teamId: "t1",
          name: "Squad",
          mine: true,
          withheld: true,
          note: "Results appear once 3 people have joined.",
        },
      ],
      mine: { total: 1200 },
    });
    render(<ChallengeScreen id="c3" />);

    expect(
      await screen.findByText("Results appear once 3 people have joined."),
    ).toBeInTheDocument();
    expect(screen.getByText("Squad").closest("li")).toHaveTextContent(
      "Squad, your team",
    );
    expect(
      screen.getByText(/1st: Platform, average 2,000 ml/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Your total, 1,200 ml" }),
    ).toBeInTheDocument();
  });

  it("is kind when no team is on the board yet, and says why", async () => {
    api.challenge.mockResolvedValue(
      detail({ ...MINE, mode: "TEAM", team: { id: "t1", name: "Squad" } }),
    );
    api.board.mockResolvedValue({
      challengeId: "c3",
      status: "ACTIVE",
      mode: "TEAM",
      metric: "WATER_ML",
      floor: 3,
      teams: [],
      mine: { total: 0 },
    });
    render(<ChallengeScreen id="c3" />);

    expect(
      await screen.findByText("No team is on the board yet"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the API's refusal if it comes", async () => {
    api.challenge.mockResolvedValue(detail(MINE));
    api.board.mockRejectedValue(
      new ApiError(
        403,
        "forbidden",
        "Only people taking part can see this board.",
      ),
    );
    render(<ChallengeScreen id="c3" />);

    expect(
      await screen.findByText(/Only people taking part can see this board/),
    ).toBeInTheDocument();
  });
});

describe("leaving", () => {
  it("asks, and says what is kept", async () => {
    api.leaveChallenge.mockResolvedValue({
      ...JOINED,
      joined: false,
      team: null,
    });
    render(<ChallengesScreen />);
    await screen.findByText("Water week");

    expect(await menuOf("Water week")).toEqual(["Leave challenge"]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Leave challenge" }),
    );

    expect(
      await screen.findByText(/What you logged stays yours/),
    ).toBeInTheDocument();
    expect(api.leaveChallenge).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(api.leaveChallenge).toHaveBeenCalledWith("c3");
  });

  it("is offered on the challenge's own page too, for as long as you are on its board", async () => {
    api.challenge.mockResolvedValue(detail({ ...MINE, status: "ENDED" }));
    api.board.mockResolvedValue(individualBoard({ status: "ENDED" }));
    render(<ChallengeScreen id="c3" />);
    await screen.findByText("3 taking part");

    expect(await menuOf("Water week")).toEqual(["Leave challenge"]);
  });
});

describe("running them", () => {
  it("is for whoever holds MANAGE_SETTINGS and nobody else", async () => {
    render(<ChallengesScreen />);
    await screen.findByText("October steps");

    expect(
      screen.queryByRole("button", { name: /New challenge/ }),
    ).not.toBeInTheDocument();
    /* An employee who has not joined has no menu on that row at all. */
    expect(
      within(rowOf("October steps")).queryByRole("button", {
        name: /Actions for/,
      }),
    ).not.toBeInTheDocument();
  });

  it("gives an administrator edit and cancel in the row menu", async () => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    render(<ChallengesScreen />);
    await screen.findByText("October steps");

    expect(
      screen.getByRole("button", { name: /New challenge/ }),
    ).toBeInTheDocument();
    expect(await menuOf("October steps")).toEqual(["Edit", "Cancel challenge"]);
  });

  it("does not offer to edit or cancel one that is already cancelled", async () => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    render(<ChallengesScreen />);
    await screen.findByText("October steps");
    await show("Over");

    expect(
      screen.getByRole("button", { name: "Actions for September steps" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Actions for Cancelled one" }),
    ).not.toBeInTheDocument();
  });

  it("cancels only after saying that it cannot be undone", async () => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    api.cancelChallenge.mockResolvedValue({
      ...OPEN,
      status: "CANCELLED",
      team: null,
    });
    render(<ChallengesScreen />);
    await screen.findByText("October steps");

    await menuOf("October steps");
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Cancel challenge" }),
    );

    expect(
      await screen.findByText(/This cannot be undone/),
    ).toBeInTheDocument();
    expect(api.cancelChallenge).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getAllByRole("button", { name: "Cancel challenge" }).at(-1)!,
    );
    expect(api.cancelChallenge).toHaveBeenCalledWith("c1");
  });

  describe("starting one", () => {
    beforeEach(() => {
      held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    });

    const open = async () => {
      render(<ChallengesScreen />);
      await userEvent.click(
        await screen.findByRole("button", { name: /New challenge/ }),
      );
      return screen.findByRole("dialog");
    };

    it("sends what was filled in, with dates as plain days", async () => {
      api.createChallenge.mockResolvedValue(detail());
      const dialog = await open();

      await userEvent.type(
        within(dialog).getByLabelText(/Name/),
        "Autumn walk",
      );
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Create challenge" }),
      );

      expect(api.createChallenge).toHaveBeenCalledWith({
        title: "Autumn walk",
        metric: "STEPS",
        mode: "INDIVIDUAL",
        startsOn: "2026-10-21",
        endsOn: "2026-10-27",
      });
    });

    it("wants a name, and a window the API would accept", async () => {
      const dialog = await open();

      await userEvent.click(
        within(dialog).getByRole("button", { name: "Create challenge" }),
      );
      expect(
        await within(dialog).findByText("Give it a name."),
      ).toBeInTheDocument();

      await userEvent.type(within(dialog).getByLabelText(/Name/), "Long one");
      const ends = within(dialog).getByLabelText(/Ends on/);
      await userEvent.clear(ends);
      await userEvent.type(ends, "2027-03-01");
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Create challenge" }),
      );

      expect(
        await within(dialog).findByText(/at most 90 days/),
      ).toBeInTheDocument();
      expect(api.createChallenge).not.toHaveBeenCalled();
    });
  });
});

describe("results", () => {
  const openResults = async () => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    render(<ChallengeScreen id="c1" />);
    const heading = await screen.findByRole("heading", { name: "Results" });
    return heading.closest("section") as HTMLElement;
  };

  it("is not there for anybody else, and the API is not asked", async () => {
    render(<ChallengeScreen id="c1" />);
    await screen.findByText("The board is for people taking part");

    expect(
      screen.queryByRole("heading", { name: "Results" }),
    ).not.toBeInTheDocument();
    expect(api.results).not.toHaveBeenCalled();
  });

  it("does not open the board to an administrator who has not joined", async () => {
    api.results.mockImplementation(() => new Promise(() => {}));
    await openResults();
    expect(api.board).not.toHaveBeenCalled();
    expect(
      screen.getByText("The board is for people taking part"),
    ).toBeInTheDocument();
  });

  const header = {
    id: "c1",
    title: "October steps",
    mode: "INDIVIDUAL" as const,
    metric: "STEPS" as const,
    status: "ACTIVE" as const,
    startsOn: "2026-10-19",
    endsOn: "2026-11-01",
  };

  it("holds back a count below the floor and gives the reason, not a number", async () => {
    api.results.mockResolvedValue({
      challenge: header,
      floor: 3,
      participation: {
        withheld: true,
        participants: null,
        note: "Results appear once 3 people have joined.",
      },
      totals: {
        released: false,
        withheld: false,
        total: null,
        average: null,
        note: "Totals are released 7 days after the challenge ends.",
      },
    });
    const results = await openResults();

    expect(await within(results).findByText("Held back")).toBeInTheDocument();
    expect(
      within(results).getByText("Results appear once 3 people have joined."),
    ).toBeInTheDocument();
    expect(within(results).getAllByText("Not yet").length).toBeGreaterThan(0);
    expect(within(results).queryByText(/\d steps/)).not.toBeInTheDocument();
  });

  it("shows the total and average once they are released, and no person", async () => {
    api.results.mockResolvedValue({
      challenge: { ...header, status: "ENDED" },
      floor: 3,
      participation: { withheld: false, participants: 7, note: null },
      totals: {
        released: true,
        withheld: false,
        total: 91000,
        average: 13000,
        note: null,
      },
    });
    const results = await openResults();

    expect(await within(results).findByText("7")).toBeInTheDocument();
    expect(within(results).getByText("91,000 steps")).toBeInTheDocument();
    expect(within(results).getByText("13,000 steps")).toBeInTheDocument();
    expect(within(results).queryByRole("table")).not.toBeInTheDocument();
  });

  it("says a released total was held back when too few logged anything", async () => {
    api.results.mockResolvedValue({
      challenge: { ...header, status: "ENDED" },
      floor: 3,
      participation: { withheld: false, participants: 4, note: null },
      totals: {
        released: true,
        withheld: true,
        total: null,
        average: null,
        note: "Totals appear once at least 3 people have logged something.",
      },
    });
    const results = await openResults();

    expect((await within(results).findAllByText("Held back")).length).toBe(2);
    expect(
      within(results).getByText(/at least 3 people have logged something/),
    ).toBeInTheDocument();
  });

  it("lists teams with no overall count, and holds a thin team's figures back", async () => {
    api.results.mockResolvedValue({
      challenge: { ...header, mode: "TEAM", status: "ENDED" },
      floor: 3,
      participation: null,
      totals: {
        released: true,
        note: "Teams with fewer than 3 participants are not shown.",
        teams: [
          {
            teamId: "t1",
            name: "Platform",
            participants: 4,
            withheld: false,
            total: 40000,
            average: 10000,
          },
          {
            teamId: "t2",
            name: "Support",
            participants: 3,
            withheld: true,
            total: null,
            average: null,
          },
        ],
      },
    });
    const results = await openResults();

    expect(await within(results).findByText("Platform")).toBeInTheDocument();
    expect(within(results).getByText("40,000 steps")).toBeInTheDocument();
    expect(within(results).getAllByText("Held back")).toHaveLength(2);
    /* Two teams of 4 and 3 would sum to a participant count; there is none. */
    expect(within(results).queryByText("7")).not.toBeInTheDocument();
  });

  it("shows the API's refusal if somebody without the right opens it", async () => {
    api.results.mockRejectedValue(
      new ApiError(
        403,
        "forbidden",
        "Only an administrator can see a challenge's results.",
      ),
    );
    const results = await openResults();

    expect(
      await within(results).findByText(/Only an administrator can see/),
    ).toBeInTheDocument();
  });
});
