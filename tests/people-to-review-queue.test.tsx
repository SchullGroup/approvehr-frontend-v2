import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiReviewFlag, ApiReviewFlags } from "@/lib/api/performance";

/**
 * The scores to review are worked through one at a time: deciding one opens the
 * next, and the ones with an answer stay in the list where it can be seen and
 * taken back.
 */
const stands = vi.fn(() => Promise.resolve());
const reopen = vi.fn(() => Promise.resolve());
const reload = vi.fn();

vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/ai", () => ({
  useAutoReviewNote: () => ({
    loading: false,
    outcome: null,
    error: null,
    retry: vi.fn(),
  }),
}));
vi.mock("@/lib/store/performance", () => ({
  useFlagDecisions: () => ({ stands, reopen }),
  useReviewFlag: () => ({ claims: null, flag: null }),
  useEmployeeScore: () => ({ score: null }),
  useCycleMutations: () => ({}),
}));
vi.mock(
  "@/app/(app)/performance/periods/[id]/fairness/breakdown-modal",
  () => ({ BreakdownModal: () => null }),
);

const { ToastProvider } = await import("@/components/ui");
const { PeopleToReview } =
  await import("@/app/(app)/performance/periods/[id]/fairness/people-to-review");

const person = (
  id: string,
  name: string,
  over: Partial<ApiReviewFlag> = {},
): ApiReviewFlag => ({
  employeeId: id,
  name,
  firstName: name.split(" ")[0] ?? name,
  managerName: "Chidi Eze",
  jobTitle: "Engineer",
  department: "Engineering",
  markBp: 4000,
  expectedBp: 6800,
  gapBp: -2800,
  status: "below",
  evidence: {
    objectives: { agreed: 1, measured: 1, scoreBp: 6800 },
    peers: null,
    history: null,
  },
  patterns: [],
  resolution: { state: "open" },
  managerReviewSubmitted: true,
  ...over,
});

const flagsOf = (
  people: ApiReviewFlag[],
  unclear = 0,
  matches = 0,
): ApiReviewFlags =>
  ({
    cycle: { id: "c1", name: "H2 2026" },
    rules: { gapBp: 1000, peerFloor: 3 },
    counts: { below: people.length, above: 0, matches, unclear, open: 1 },
    people,
  }) as unknown as ApiReviewFlags;

const mount = (flags: ApiReviewFlags) =>
  render(
    <ToastProvider>
      <PeopleToReview
        cycleId="c1"
        flags={flags}
        loading={false}
        error={null}
        reload={reload}
        stage="CALIBRATION"
      />
    </ToastProvider>,
  );

beforeEach(() => {
  stands.mockClear();
  reopen.mockClear();
  reload.mockClear();
});
afterEach(cleanup);

const approved = {
  state: "stands",
  by: "Amara Nwachukwu",
  at: "2026-11-23T10:00:00.000Z",
  note: "Evidence checked",
} as const;

describe("the scores to review", () => {
  it("opens on the first one without an answer, and moves to the next when it is approved", async () => {
    mount(
      flagsOf([
        person("e0", "Kemi Ojo", { resolution: approved }),
        person("e1", "Ada Obi"),
        person("e2", "Tolu Ade"),
      ]),
    );
    expect(
      screen.getByRole("heading", { name: "Ada Obi" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "1.1 below the evidence" }),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Approve",
      }),
    );
    expect(stands).toHaveBeenCalledWith("c1", "e1", null);
    expect(reload).toHaveBeenCalled();
    expect(
      await screen.findByRole("heading", { name: "Tolu Ade" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Decided" })).getByRole(
        "button",
        { name: /Ada Obi.*Approved/ },
      ),
    ).toBeInTheDocument();
  });

  it("says so when every score has an answer, and points at the period", () => {
    mount(flagsOf([person("e0", "Kemi Ojo", { resolution: approved })]));
    expect(
      screen.getByRole("heading", { name: "Every score has an answer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to the period" }),
    ).toHaveAttribute("href", "/performance/periods/c1");
  });

  it("shows who approved one and why, and lets it be reopened", async () => {
    mount(flagsOf([person("e0", "Kemi Ojo", { resolution: approved })]));
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Kemi Ojo/ }));
    expect(screen.getByText("Evidence checked")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    expect(reopen).toHaveBeenCalledWith("c1", "e0");
  });

  it("is one calm line when nobody is flagged", () => {
    mount(flagsOf([], 2, 9));
    expect(
      screen.getByText("Every score matches the evidence"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("2 people have too little evidence to check"),
    ).toBeInTheDocument();
    cleanup();
    mount(flagsOf([], 2));
    expect(
      screen.getByText("Too little evidence to check anybody yet"),
    ).toBeInTheDocument();
  });
});
