import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  actorOf,
  describeEvent,
  type ApiHistoryEvent,
} from "@/lib/api/application-history";
import type { ApplicantRecord } from "@/lib/api/hiring";
import type { ApiApplicationDetail } from "@/lib/api/recruitment";
import { onAJob } from "./candidate-record-helpers";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * The record of what happened to an application, and the CV on the pipeline side
 * of a candidate's page.
 *
 * The history arrives with the application's own detail, so there is nothing to
 * load: what these pin is the sentence each kind of event becomes, who it names
 * when nobody pressed anything, and that a page with no history claims nothing
 * about it.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/hiring/candidates/pa-1",
}));

vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({ isConnected: true, isLoading: false, employeeId: null }),
}));

let granted = new Set<string>();
vi.mock("@/lib/permissions", () => ({
  useCan: (key: string) => granted.has(key),
  usePermissions: () => ({
    can: (key: string) => granted.has(key),
    loading: false,
  }),
}));

const openCandidateCv = vi.fn();
vi.mock("@/lib/api/recruitment", async (original) => {
  const real = await original<typeof import("@/lib/api/recruitment")>();
  return {
    ...real,
    recruitmentApi: {
      ...real.recruitmentApi,
      listStages: async () => [],
      openCandidateCv: (...a: unknown[]) => openCandidateCv(...a),
    },
  };
});

const { StageHistory } = await import("@/components/hiring/stage-history");
const { InPipeline } =
  await import("@/app/(app)/hiring/candidates/[id]/in-pipeline");

const event = (over: Partial<ApiHistoryEvent> = {}): ApiHistoryEvent => ({
  id: "e1",
  kind: "STAGE_MOVED",
  fromStage: "Screening",
  toStage: "Interview",
  fromStatus: "IN_PROGRESS",
  toStatus: "IN_PROGRESS",
  byUserId: "u1",
  by: "Fatima Bello",
  note: null,
  at: "2026-10-14T08:12:00.000Z",
  ...over,
});

describe("one event, in words", () => {
  it("says a stage move from where to where", () => {
    expect(describeEvent(event())).toMatchObject({
      title: "Moved from Screening to Interview",
      actor: "Fatima Bello",
      tone: "accent",
    });
  });

  it("says where somebody was placed when they were screened in", () => {
    expect(
      describeEvent(
        event({ kind: "SCREENED_IN", fromStage: null, toStage: "Screening" }),
      ),
    ).toMatchObject({
      title: "Screened in",
      detail: "Placed in Screening",
      tone: "success",
    });
  });

  it("keeps the reason a person was turned down, and says whose it is", () => {
    expect(
      describeEvent(
        event({
          kind: "DECLINED",
          fromStage: null,
          toStage: null,
          note: "Wants twice the band.",
        }),
      ),
    ).toMatchObject({
      title: "Turned down at screening",
      detail: "Reason kept on file: Wants twice the band.",
      tone: "danger",
    });
  });

  it.each([
    ["REJECTED", "Rejected in Screening"],
    ["AUTO_REJECTED", "Rejected in Screening, automatically"],
    ["WITHDRAWN", "Withdrew from the process"],
    ["OFFER_SENT", "Offer sent"],
    ["OFFER_DECLINED", "Declined the offer"],
    ["OFFER_WITHDRAWN", "Offer withdrawn"],
    ["HIRED", "Hired"],
  ])("names %s", (kind, title) => {
    expect(describeEvent(event({ kind })).title).toBe(title);
  });

  it("does not stumble on a kind this build has never heard of", () => {
    expect(
      describeEvent(
        event({ kind: "TALENT_POOLED", fromStage: null, toStage: "Pool" }),
      ),
    ).toMatchObject({ title: "Talent pooled", detail: "Into Pool" });
  });

  it("tells a named person, a removed account and the system apart, never a blank", () => {
    expect(actorOf(event())).toBe("Fatima Bello");
    expect(actorOf(event({ by: null, byUserId: "gone" }))).toBe(
      "An account that has since been removed",
    );
    expect(actorOf(event({ by: null, byUserId: null }))).toBe(
      "ApproveHR, automatically",
    );
  });
});

describe("the history card", () => {
  it("lists every move, oldest first, with who made it and when in the company's own time", () => {
    render(
      <StageHistory
        events={[
          event({
            id: "e1",
            kind: "SCREENED_IN",
            fromStage: null,
            toStage: "Screening",
            at: "2026-10-12T08:00:00.000Z",
          }),
          event({ id: "e2", at: "2026-10-14T08:12:00.000Z" }),
          event({
            id: "e3",
            kind: "AUTO_REJECTED",
            by: null,
            byUserId: null,
            fromStage: "Interview",
            toStage: null,
            note: "Role filled by Ada Obi.",
            at: "2026-10-15T09:30:00.000Z",
          }),
        ]}
      />,
    );

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Screened in");
    expect(items[1]).toHaveTextContent("Moved from Screening to Interview");
    expect(items[1]).toHaveTextContent("by Fatima Bello");
    /* 08:12 UTC is 09:12 in Lagos. */
    expect(items[1]).toHaveTextContent("14 Oct 2026, 09:12");
    expect(items[2]).toHaveTextContent("Rejected in Interview, automatically");
    expect(items[2]).toHaveTextContent("by ApproveHR, automatically");
    expect(items[2]).toHaveTextContent("Role filled by Ada Obi.");
  });
});

/* ------------------------------------------------- the CV on the pipeline side */

const application = (
  cvStorageKey: string | null,
  history?: ApiHistoryEvent[],
): ApiApplicationDetail =>
  onAJob({ history }, { cvStorageKey, source: "LinkedIn" });

const open = (app: ApiApplicationDetail, record: ApplicantRecord | null) =>
  renderInToasts(
    <InPipeline application={app} record={record} onChanged={() => {}} />,
  );

/** The form they filled in, when they came through the careers page. */
const applied = (over: Partial<ApplicantRecord> = {}): ApplicantRecord =>
  ({
    applicationId: "app-1",
    candidateId: "cand-1",
    name: "Chioma Aduba",
    email: "chioma@example.com",
    phone: null,
    postingId: "p1",
    postingTitle: "Payroll Analyst",
    appliedOn: "2026-10-10",
    status: "ADVANCED",
    waiting: false,
    source: "LinkedIn",
    coverNote: null,
    hasCv: false,
    cvFlagged: false,
    declineReason: null,
    otherApplications: [],
    extras: {
      reference: null,
      source: null,
      answers: [],
      consent: null,
      flagCount: 0,
      duplicate: null,
    },
    ...over,
  }) as ApplicantRecord;

describe("the history on a record", () => {
  beforeEach(() => {
    granted = new Set(["MANAGE_HIRING", "APPROVE_HIRING"]);
  });

  it("is folded away, and opens to the moves", async () => {
    const user = userEvent.setup();
    open(application(null, [event()]), null);
    const fold = await screen.findByRole("button", { name: "History" });
    expect(
      screen.queryByText("Moved from Screening to Interview"),
    ).not.toBeInTheDocument();
    await user.click(fold);
    expect(
      await screen.findByText("Moved from Screening to Interview"),
    ).toBeInTheDocument();
  });

  it.each([
    ["none", []],
    ["an API that sends no history", undefined],
  ])("is not on the page when there is %s", async (_name, history) => {
    open(application(null, history as ApiHistoryEvent[] | undefined), null);
    await screen.findByText("About them");
    expect(
      screen.queryByRole("button", { name: "History" }),
    ).not.toBeInTheDocument();
  });
});

describe("the CV on their candidate record", () => {
  beforeEach(() => {
    granted = new Set(["MANAGE_HIRING", "APPROVE_HIRING"]);
    openCandidateCv.mockReset();
  });

  it("opens through the API, on request, and never shows the storage key", async () => {
    openCandidateCv.mockResolvedValue({
      url: "https://files.example/cv.pdf?sig=2",
      note: null,
    });
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    vi.stubGlobal(
      "open",
      vi.fn(() => tab),
    );
    const user = userEvent.setup();
    open(application("k/cv"), null);

    const button = await screen.findByRole("button", { name: "Open CV" });
    expect(document.body.innerHTML).not.toContain("k/cv");
    expect(openCandidateCv).not.toHaveBeenCalled();
    await user.click(button);
    await waitFor(() =>
      expect(tab.location.href).toBe("https://files.example/cv.pdf?sig=2"),
    );
    expect(openCandidateCv).toHaveBeenCalledWith("cand-1");
    vi.unstubAllGlobals();
  });

  it("is still offered when the form they filled in came without one", async () => {
    open(application("k/cv"), applied({ hasCv: false }));
    expect(
      await screen.findByRole("button", { name: "Open CV" }),
    ).toBeInTheDocument();
  });

  it("is offered once when the form carried one, and not at all past a failed virus check", async () => {
    const { unmount } = open(application("k/cv"), applied({ hasCv: true }));
    expect(
      await screen.findAllByRole("button", { name: "Open CV" }),
    ).toHaveLength(1);
    unmount();
    open(application("k/cv"), applied({ hasCv: true, cvFlagged: true }));
    expect(
      await screen.findByText(/CV failed the virus check/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Open CV" }),
    ).not.toBeInTheDocument();
  });

  it("is not offered to somebody who may not read it", async () => {
    granted = new Set();
    open(application("k/cv"), null);
    await screen.findByText("About them");
    expect(
      screen.queryByRole("button", { name: "Open CV" }),
    ).not.toBeInTheDocument();
  });

  it("is not mentioned when none was attached", async () => {
    open(application(null), null);
    expect(await screen.findByText("LinkedIn")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Open CV" }),
    ).not.toBeInTheDocument();
  });
});
