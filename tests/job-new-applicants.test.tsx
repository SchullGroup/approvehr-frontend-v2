import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ScreeningRow } from "@/lib/api/hiring";
import { demoPipeline } from "@/lib/hiring/pipeline/demo-store";
import { pipelineViewState } from "@/lib/hiring/pipeline/use-view";
import type { RoleQueue } from "@/lib/store/hiring";
import {
  cardOf,
  choose,
  column,
  dragTo,
  openMenu,
  peopleIn,
  renderInToasts,
} from "./pipeline-workspace-helpers";

/**
 * People who applied through the advert and nobody has looked at, on the job's own
 * board.
 *
 * They stand at the top of the first column, so deciding about somebody is one place.
 * They are not on the job yet: moving one asks the API to take them in at that stage,
 * turning one down asks first and says outright that nobody has told them, and neither
 * can happen to them as part of a bulk action.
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
let canManage = true;
vi.mock("@/lib/permissions", () => ({
  useCan: () => canManage,
  usePermissions: () => ({ can: () => canManage, loading: false }),
}));

const { PipelineWorkspace } =
  await import("@/app/(app)/hiring/requisitions/[id]/pipeline-workspace");

const NEW = "Adaora Nnaji";

const row = (id: string, name: string): ScreeningRow =>
  ({
    id,
    name,
    email: `${id}@example.com`,
    appliedOn: "2026-08-18",
    source: "LinkedIn",
    waiting: true,
  }) as unknown as ScreeningRow;

const screenIn = vi.fn();
const screenOut = vi.fn();
const queue = (rows: ScreeningRow[]): RoleQueue =>
  ({
    rows,
    waiting: rows.length,
    hasMore: false,
    loadingMore: false,
    moreError: null,
    loadMore: vi.fn(),
    loading: false,
    screenIn,
    screenOut,
  }) as unknown as RoleQueue;

const open = async (rows = [row("n1", NEW), row("n2", "Bode Alabi")]) => {
  renderInToasts(
    <PipelineWorkspace requisitionId="req-01" queue={queue(rows)} />,
  );
  await waitFor(() =>
    expect(screen.getAllByRole("region").length).toBeGreaterThan(3),
  );
};

const stageCalled = (name: string) =>
  demoPipeline
    .current()
    .stages.find((s) => s.name === name && s.id.startsWith("req-01:"))?.id;

beforeEach(() => {
  window.localStorage?.clear?.();
  demoPipeline.reset();
  pipelineViewState.reset();
  canManage = true;
  screenIn.mockReset().mockResolvedValue({ note: "", candidateId: "c1" });
  screenOut.mockReset().mockResolvedValue({ note: "" });
});

describe("new applicants on the board", () => {
  it("stand at the top of the first column and are in its count", async () => {
    await open();
    expect(peopleIn("Sourced").slice(0, 2)).toEqual([NEW, "Bode Alabi"]);
    /* Forty-one on the job, and these two. */
    expect(
      screen.getByRole("region", { name: "Sourced, 43 people" }),
    ).toBeVisible();
    expect(within(cardOf(NEW)).getByText(/^New/)).toBeInTheDocument();
  });

  it("cannot be ticked, so a bulk action never reaches somebody nobody has looked at", async () => {
    const user = userEvent.setup();
    await open();
    expect(within(cardOf(NEW)).queryByRole("checkbox")).not.toBeInTheDocument();
    await user.click(
      within(column("Sourced")).getByRole("checkbox", {
        name: "Select everyone shown in Sourced",
      }),
    );
    /* The twenty-five shown who are on the job, not twenty-seven. */
    expect(screen.getByText("25 people selected")).toBeInTheDocument();
  });

  it("are taken in at the stage they are moved to", async () => {
    const user = userEvent.setup();
    await open();
    expect((await openMenu(user, NEW)).map((item) => item.textContent)).toEqual(
      [
        "Move to Shortlisted",
        "Move to Pre-screening",
        "Move to Interview",
        "Move to Selection",
        "Turn down",
      ],
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Move to Pre-screening" }),
    );
    await waitFor(() =>
      expect(screenIn).toHaveBeenCalledWith("n1", {
        stageId: stageCalled("Pre-screening"),
      }),
    );
  });

  it("can be dragged to a stage too, and never to Hired", async () => {
    await open();
    dragTo(NEW, column("Hired"));
    expect(screenIn).not.toHaveBeenCalled();
    dragTo(NEW, column("Pre-screening"));
    await waitFor(() =>
      expect(screenIn).toHaveBeenCalledWith("n1", {
        stageId: stageCalled("Pre-screening"),
      }),
    );
  });

  it("go straight on to arranging the interview when that is the stage", async () => {
    const user = userEvent.setup();
    const stageId = stageCalled("Interview");
    screenIn.mockResolvedValue({
      note: "",
      candidateId: "c1",
      pipelineId: "p1",
      stageId,
    });
    await open();
    await choose(user, NEW, "Move to Interview");
    expect(
      await screen.findByRole("dialog", { name: /interview/i }),
    ).toHaveTextContent(NEW);
  });

  it("do not, for somebody who was on the job already and stayed where they were", async () => {
    const user = userEvent.setup();
    screenIn.mockResolvedValue({
      note: "",
      candidateId: "c1",
      pipelineId: "p1",
      stageId: stageCalled("Pre-screening"),
    });
    await open();
    await choose(user, NEW, "Move to Interview");
    await waitFor(() => expect(screenIn).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("say why, in the API's words, when they could not be taken in", async () => {
    const user = userEvent.setup();
    screenIn.mockRejectedValue(
      new ApiError(409, "conflict", "This job is on hold."),
    );
    await open();
    await choose(user, NEW, "Move to Pre-screening");
    expect(await screen.findByText(`${NEW} was not moved`)).toBeInTheDocument();
    expect(screen.getByText("This job is on hold.")).toBeInTheDocument();
  });

  it("are turned down only once it has been confirmed, and it says nobody has told them", async () => {
    const user = userEvent.setup();
    await open();
    await choose(user, NEW, "Turn down");
    const dialog = await screen.findByRole("dialog", {
      name: `Turn down ${NEW}?`,
    });
    expect(screenOut).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole("textbox"), "Wrong city");
    await user.click(within(dialog).getByRole("button", { name: "Turn down" }));
    await waitFor(() =>
      expect(screenOut).toHaveBeenCalledWith("n1", "Wrong city"),
    );
    expect(await screen.findByText(`${NEW} turned down`)).toBeInTheDocument();
    expect(
      screen.getByText("They have not been told. Write to them yourself."),
    ).toBeInTheDocument();
  });

  it("asks the same of one dropped on Rejected", async () => {
    await open();
    dragTo(NEW, column("Rejected"));
    expect(
      await screen.findByRole("dialog", { name: `Turn down ${NEW}?` }),
    ).toBeInTheDocument();
    expect(screenOut).not.toHaveBeenCalled();
  });

  it("are left out while the board is narrowed: the filter was not asked of them", async () => {
    const user = userEvent.setup();
    await open();
    await user.type(
      screen.getByRole("textbox", { name: /Find a candidate/ }),
      "ifeanyi",
    );
    await waitFor(
      () => expect(peopleIn("Interview")).toEqual(["Ifeanyi Obi"]),
      { timeout: 5000 },
    );
    expect(screen.queryByRole("link", { name: NEW })).not.toBeInTheDocument();
  });

  it("are there to read, and nothing more, for somebody who only approves", async () => {
    canManage = false;
    await open();
    expect(
      screen.queryByRole("button", { name: /^Actions for / }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
});

describe("a job whose first stage is already work", () => {
  it("gives them a column of their own, so nobody reads as being screened", async () => {
    const book = demoPipeline.current();
    demoPipeline.commit({
      ...book,
      stages: book.stages.map((stage) =>
        stage.id === "req-01:sourced"
          ? { ...stage, name: "Phone screen", type: "SCREENING" as const }
          : stage,
      ),
    });
    await open();
    expect(peopleIn("New")).toEqual([NEW, "Bode Alabi"]);
    expect(peopleIn("Phone screen")).not.toContain(NEW);
  });
});
