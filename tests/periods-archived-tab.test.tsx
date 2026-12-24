import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiCycle } from "@/lib/api/performance";

/**
 * The period cards: Open, History and Archived.
 *
 * It is for the people who can archive, it asks the server only while it is open, and the other two
 * views never hold a period that has been put away (the server leaves it out of them).
 */

let canManage: boolean;
let live: ApiCycle[];
let archived: ApiCycle[];
let archivedError: { message: string } | null;
const archivedAsked: boolean[] = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/permissions", () => ({
  useCan: () => canManage,
  usePermissions: () => ({ loading: false }),
}));
vi.mock("@/lib/store/performance", () => ({
  /* The bar follows the work, so the cards and the period page read the report. These tests are not
     about it, so there is none and the bar is the stage alone. */
  useCycleReport: () => ({
    cycle: null,
    report: null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useAppraisals: () => ({
    cycles: live,
    loading: false,
    error: null,
    mine: null,
    mineError: null,
    source: "api",
    reload: vi.fn(),
  }),
  useArchivedPeriods: (enabled: boolean) => {
    archivedAsked.push(enabled);
    return {
      periods: archived,
      loading: false,
      error: archivedError,
      reload: vi.fn(),
    };
  },
}));

const { PeriodCards } =
  await import("@/app/(app)/performance/overview/period-cards");
const Periods = () => <PeriodCards periods={live} today="2026-12-23" />;

const period = (id: string, stage: ApiCycle["stage"]) =>
  ({
    id,
    name: `Period ${id}`,
    stage,
    stageLabel: stage.toLowerCase(),
    dueDate: null,
    periodStart: null,
    periodEnd: null,
  }) as unknown as ApiCycle;

beforeEach(() => {
  canManage = true;
  live = [period("open", "SELF"), period("done", "PUBLISHED")];
  archived = [
    { ...period("old", "PUBLISHED"), archivedAt: "2026-12-01T09:00:00.000Z" },
  ];
  archivedError = null;
  archivedAsked.length = 0;
});

describe("the tab", () => {
  it("is there for somebody who can archive", () => {
    render(<Periods />);
    expect(screen.getByRole("tab", { name: /Archived/ })).toBeInTheDocument();
  });

  it("is not there for anybody else", () => {
    canManage = false;
    render(<Periods />);
    expect(
      screen.queryByRole("tab", { name: /Archived/ }),
    ).not.toBeInTheDocument();
  });

  it("asks the server for nothing until it is opened", () => {
    render(<Periods />);
    expect(archivedAsked).toEqual([]);
  });

  it("lists the periods that have been put away when opened", async () => {
    const user = userEvent.setup();
    render(<Periods />);
    await user.click(screen.getByRole("tab", { name: /Archived/ }));
    expect(archivedAsked).toContain(true);
    const link = screen.getByRole("link", { name: /Period old/ });
    expect(link).toHaveAttribute("href", "/performance/periods/old");
  });

  it("says nothing is archived when nothing is, and does not list the live periods there", async () => {
    archived = [];
    const user = userEvent.setup();
    render(<Periods />);
    await user.click(screen.getByRole("tab", { name: /Archived/ }));
    expect(screen.getByText("Nothing is archived")).toBeInTheDocument();
    expect(screen.queryByText("Period open")).not.toBeInTheDocument();
    expect(screen.queryByText("Period done")).not.toBeInTheDocument();
  });

  it("does not claim nothing is archived when the list could not be read", async () => {
    archived = [];
    archivedError = { message: "boom" };
    const user = userEvent.setup();
    render(<Periods />);
    await user.click(screen.getByRole("tab", { name: /Archived/ }));
    expect(screen.queryByText("Nothing is archived")).not.toBeInTheDocument();
  });
});

describe("the other tabs", () => {
  it("still hold the open periods and the published ones, as they did", async () => {
    const user = userEvent.setup();
    render(<Periods />);
    expect(screen.getByRole("link", { name: /Period open/ })).toHaveAttribute(
      "href",
      "/performance/periods/open",
    );
    expect(screen.queryByText("Period done")).toBeNull();
    await user.click(screen.getByRole("tab", { name: /History/ }));
    expect(screen.getByText("Period done")).toBeInTheDocument();
  });

  it("opens on the finished ones when nothing is open", () => {
    live = [period("done", "PUBLISHED")];
    render(<Periods />);
    expect(screen.getByText("Period done")).toBeInTheDocument();
  });

  it("draws a period as a card with its four stages", () => {
    render(<Periods />);
    expect(
      screen.getByRole("progressbar", { name: "Period open progress" }),
    ).toBeInTheDocument();
  });
});
