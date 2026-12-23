import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiApplicationDetail } from "@/lib/api/recruitment";

/**
 * A candidate's record, and the email, panel, score and deletion choices on it.
 *
 * The record is where a person moves, rejects, books and sends one candidate at a
 * time, so it carries the same rules as the board: nobody is emailed unless somebody
 * chose it, what the page says about an email is what the API said about it, and a
 * choice that is not offered (the server predates emails) is not faked.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/hiring/candidates/pa-1",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  usePermissions: () => ({ can: () => true, loading: false }),
}));
const who = vi.hoisted(() => ({ hasRecord: true }));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: true,
    isLoading: false,
    /* Null: an account with no employee record (a company without Core HR). */
    employeeId: who.hasRecord ? "me" : null,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({
    people: [
      {
        id: "p1",
        fullName: "Chidi Nwosu",
        jobTitle: "Engineer",
        department: null,
      },
      {
        id: "p2",
        fullName: "Emeka Anyanwu",
        jobTitle: "Designer",
        department: null,
      },
    ],
    loading: false,
  }),
}));

const rec = {
  listStages: vi.fn(),
  moveApplication: vi.fn(),
  scheduleInterview: vi.fn(),
  sendOffer: vi.fn(),
  submitScorecard: vi.fn(),
};
vi.mock("@/lib/api/recruitment", async (original) => {
  const real = await original<typeof import("@/lib/api/recruitment")>();
  return {
    ...real,
    recruitmentApi: new Proxy(real.recruitmentApi, {
      get: (target, name: string) =>
        name in rec
          ? (...args: unknown[]) =>
              (rec as Record<string, (...a: unknown[]) => unknown>)[name]?.(
                ...args,
              )
          : (target as Record<string, unknown>)[name],
    }),
  };
});

const pipe = { reject: vi.fn(), listReasons: vi.fn(), listTags: vi.fn() };
vi.mock("@/lib/api/pipeline", () => ({
  pipelineApi: new Proxy(
    {},
    {
      get:
        (_t, name: string) =>
        (...args: unknown[]) =>
          (pipe as Record<string, (...a: unknown[]) => unknown>)[name]?.(
            ...args,
          ),
    },
  ),
}));

const comms = { stages: vi.fn(), catalog: vi.fn(), readiness: vi.fn() };
vi.mock("@/lib/hiring/pipeline/api-comms", async (original) => {
  const real =
    await original<typeof import("@/lib/hiring/pipeline/api-comms")>();
  return {
    ...real,
    apiComms: {
      stages: { list: (...a: unknown[]) => comms.stages(...a) },
      emails: {
        catalog: (...a: unknown[]) => comms.catalog(...a),
        readiness: (...a: unknown[]) => comms.readiness(...a),
      },
    },
  };
});

const { InPipeline } =
  await import("@/app/(app)/hiring/candidates/[id]/in-pipeline");

const READY = {
  supported: true,
  enabled: true,
  willSend: true,
  blockedBy: [] as string[],
  sender: null,
};

const base = {
  id: "pa-1",
  requisitionId: "req-1",
  candidateId: "cand-1",
  candidateName: "Chioma Aduba",
  candidateEmail: "chioma@example.com",
  stageId: "s1",
  stageName: "Applied",
  stageEnteredAt: "2026-10-10T09:00:00.000Z",
  rejectionReason: null,
  outcome: "IN_PROGRESS",
  requisitionReference: "REQ-1",
  requisitionJobTitle: "Payroll Analyst",
  candidate: {
    id: "cand-1",
    email: "chioma@example.com",
    phone: null,
    cvStorageKey: null,
    source: null,
    noticeDays: null,
    currentSalaryKobo: null,
    expectedSalaryKobo: null,
    rightToWork: null,
    talentPool: false,
    tags: [],
  },
  interviews: [],
  history: [],
  offer: null,
};

const application = (over: Record<string, unknown> = {}) =>
  ({ ...base, ...over }) as unknown as ApiApplicationDetail;

const STAGES = [
  {
    stageId: "s1",
    name: "Applied",
    order: 0,
    type: "APPLIED",
    emailTemplateId: null,
    panel: null,
  },
  {
    stageId: "s2",
    name: "Test",
    order: 1,
    type: "TEST",
    emailTemplateId: "t1",
    panel: null,
  },
  {
    stageId: "s3",
    name: "Phone screen",
    order: 2,
    type: "SCREENING",
    emailTemplateId: null,
    panel: null,
  },
  {
    stageId: "s4",
    name: "Interview",
    order: 3,
    type: "INTERVIEW",
    emailTemplateId: null,
    panel: [{ employeeId: "p1", name: "Chidi Nwosu", jobTitle: "Engineer" }],
  },
];
const CATALOG = {
  fields: [],
  kinds: [],
  sender: null,
  templates: [
    {
      id: "t1",
      kind: "STAGE_UPDATE",
      kindLabel: "Update on their application",
      name: "Take the test",
      subject: "s",
      body: "b",
      isDefault: false,
      archived: false,
      usedByStages: 1,
    },
  ],
};

const open = (
  app: ApiApplicationDetail = application(),
  onChanged = vi.fn(),
) => {
  render(
    <ToastProvider>
      <InPipeline application={app} record={null} onChanged={onChanged} />
    </ToastProvider>,
  );
  return onChanged;
};

type User = ReturnType<typeof userEvent.setup>;

/** Everything that is not the page's one button is behind "…". */
const choose = async (user: User, item: string) => {
  await user.click(
    screen.getByRole("button", { name: "More actions for Chioma Aduba" }),
  );
  await user.click(await screen.findByRole("menuitem", { name: item }));
};

/** What the page says once something has been done, or nothing. */
const said = () => screen.queryByRole("status")?.textContent ?? null;

/** The stage emails have been read, so a move knows to ask. */
const knowsStages = () =>
  waitFor(() => expect(comms.catalog).toHaveBeenCalled()).then(
    () => new Promise((resolve) => setTimeout(resolve, 30)),
  );

beforeEach(() => {
  for (const fn of [
    ...Object.values(rec),
    ...Object.values(pipe),
    ...Object.values(comms),
  ])
    fn.mockReset();
  rec.listStages.mockResolvedValue([
    {
      id: "s1",
      requisitionId: "req-1",
      name: "Applied",
      order: 0,
      requiresScorecards: false,
      type: "APPLIED",
    },
    {
      id: "s2",
      requisitionId: "req-1",
      name: "Test",
      order: 1,
      requiresScorecards: false,
      type: "TEST",
      emailTemplateId: "t1",
    },
    {
      id: "s3",
      requisitionId: "req-1",
      name: "Phone screen",
      order: 2,
      requiresScorecards: false,
      type: "SCREENING",
    },
    {
      id: "s4",
      requisitionId: "req-1",
      name: "Interview",
      order: 3,
      requiresScorecards: true,
      type: "INTERVIEW",
    },
  ]);
  pipe.listReasons.mockResolvedValue([
    {
      id: "x1",
      label: "Over the band",
      order: 0,
      starter: true,
      archived: false,
    },
  ]);
  pipe.listTags.mockResolvedValue([]);
  comms.stages.mockResolvedValue(STAGES);
  comms.catalog.mockResolvedValue(CATALOG);
  comms.readiness.mockResolvedValue(READY);
});

describe("moving from the record", () => {
  /* Test is the next stage, so it is the page's own button. */
  const toTest = async (user: User) =>
    user.click(await screen.findByRole("button", { name: "Move to Test" }));

  it("asks first when the stage sends a message, and 'without' says outright not to send it", async () => {
    const user = userEvent.setup();
    rec.moveApplication.mockResolvedValue({ email: null });
    const onChanged = open();
    await knowsStages();
    await toTest(user);
    const dialog = await screen.findByRole("dialog", {
      name: "Move Chioma Aduba to Test?",
    });
    expect(dialog).toHaveTextContent("Take the test");
    expect(rec.moveApplication).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Move without emailing" }),
    );
    await waitFor(() =>
      expect(rec.moveApplication).toHaveBeenCalledWith("pa-1", "s2", false),
    );
    /* Where they are now is on the page once it is read again. */
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(said()).toBeNull();
  });

  it("sends only when 'Move and email' was pressed, and says queued, not sent", async () => {
    const user = userEvent.setup();
    rec.moveApplication.mockResolvedValue({
      email: { id: "e1", kind: "STAGE_UPDATE", status: "PENDING", note: null },
    });
    open();
    await knowsStages();
    await toTest(user);
    await user.click(
      await screen.findByRole("button", { name: "Move and email" }),
    );
    await waitFor(() =>
      expect(rec.moveApplication).toHaveBeenCalledWith("pa-1", "s2", true),
    );
    await waitFor(() =>
      expect(said()).toBe(
        "The email to Chioma Aduba is queued. It is not sent yet.",
      ),
    );
  });

  it("says so when the email was recorded as not sent, and why", async () => {
    const user = userEvent.setup();
    rec.moveApplication.mockResolvedValue({
      email: {
        id: "e1",
        kind: "STAGE_UPDATE",
        status: "SKIPPED",
        note: "not sent: emails to candidates are switched off for this company",
      },
    });
    open();
    await knowsStages();
    await toTest(user);
    await user.click(
      await screen.findByRole("button", { name: "Move and email" }),
    );
    await waitFor(() =>
      expect(said()).toMatch(
        /^The email to Chioma Aduba was not sent\. Emails to candidates are switched off for this company/,
      ),
    );
  });

  it("does not ask for a stage with no message, and says outright not to send", async () => {
    const user = userEvent.setup();
    rec.moveApplication.mockResolvedValue({ email: null });
    open();
    await knowsStages();
    await choose(user, "Move to Phone screen");
    await waitFor(() =>
      expect(rec.moveApplication).toHaveBeenCalledWith("pa-1", "s3", false),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not ask, and sends nothing, when the server predates emails", async () => {
    const user = userEvent.setup();
    comms.readiness.mockResolvedValue({ ...READY, supported: false });
    rec.moveApplication.mockResolvedValue({});
    open();
    await knowsStages();
    await toTest(user);
    await waitFor(() =>
      expect(rec.moveApplication).toHaveBeenCalledWith("pa-1", "s2", false),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the scheduling form once they are in an interview stage, and books nothing by itself", async () => {
    const user = userEvent.setup();
    rec.moveApplication.mockResolvedValue({ email: null });
    open();
    await knowsStages();
    await choose(user, "Move to Interview");
    await waitFor(() =>
      expect(rec.moveApplication).toHaveBeenCalledWith("pa-1", "s4", false),
    );
    expect(
      await screen.findByRole("dialog", { name: "Schedule an interview" }),
    ).toBeInTheDocument();
    expect(rec.scheduleInterview).not.toHaveBeenCalled();
  });

  it("does not open it when the move was refused, and says why in the API's words", async () => {
    const user = userEvent.setup();
    const { ApiError } = await import("@/lib/api/client");
    rec.moveApplication.mockRejectedValue(
      new ApiError(409, "conflict", "Interview needs a scorecard first."),
    );
    open();
    await knowsStages();
    await choose(user, "Move to Interview");
    await waitFor(() =>
      expect(said()).toBe("Interview needs a scorecard first."),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("never offers Hired or Turned down as a stage to move somebody to", async () => {
    const user = userEvent.setup();
    rec.listStages.mockResolvedValue([
      ...(await rec.listStages()),
      { id: "s8", name: "Hired", order: 8, type: "HIRED" },
      { id: "s9", name: "Rejected", order: 9, type: "REJECTED" },
    ]);
    open();
    await knowsStages();
    await user.click(
      screen.getByRole("button", { name: "More actions for Chioma Aduba" }),
    );
    expect(
      screen
        .getAllByRole("menuitem")
        .map((item) => item.textContent)
        .filter((label) => label?.startsWith("Move to")),
    ).toEqual(["Move to Phone screen", "Move to Interview"]);
  });
});

describe("turning down from the record", () => {
  const reject = async (user: User, tick: boolean) => {
    await choose(user, "Turn down");
    const dialog = await screen.findByRole("dialog", {
      name: "Turn Chioma Aduba down?",
    });
    /* Not without a reason, however it was opened. */
    expect(
      within(dialog).getByRole("button", { name: "Turn down" }),
    ).toBeDisabled();
    if (tick)
      await user.click(
        await within(dialog).findByRole("checkbox", {
          name: /Send them a decline email/,
        }),
      );
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: /Reason/ }),
      "Over the band",
    );
    await user.click(within(dialog).getByRole("button", { name: "Turn down" }));
  };

  it("sends nothing unless the decline was ticked, and says so", async () => {
    const user = userEvent.setup();
    pipe.reject.mockResolvedValue({ email: null });
    open();
    await knowsStages();
    await reject(user, false);
    await waitFor(() =>
      expect(said()).toBe("They have not been told. Write to them yourself."),
    );
    expect(pipe.reject).toHaveBeenCalledWith("pa-1", {
      reasonId: "x1",
      note: null,
      sendEmail: false,
    });
  });

  it("asks for the decline when ticked, and words what the API says it did", async () => {
    const user = userEvent.setup();
    pipe.reject.mockResolvedValue({
      email: { id: "e1", kind: "DECLINE", status: "PENDING", note: null },
    });
    open();
    await knowsStages();
    await reject(user, true);
    await waitFor(() =>
      expect(said()).toBe(
        "The email to Chioma Aduba is queued. It is not sent yet.",
      ),
    );
    expect(pipe.reject).toHaveBeenCalledWith("pa-1", {
      reasonId: "x1",
      note: null,
      sendEmail: true,
    });
  });
});

describe("what the record says", () => {
  it("lists the emails the application has had or is owed, and says why one was not sent", async () => {
    open(
      application({
        emails: [
          {
            id: "e1",
            kind: "STAGE_UPDATE",
            kindLabel: "Update on their application",
            trigger: "STAGE_ENTRY",
            status: "SENT",
            note: null,
            subject: "Schull: an update",
            stageName: "Test",
            templateName: "Take the test",
            sentAt: "2026-10-12T09:31:00.000Z",
            createdAt: "2026-10-12T09:30:00.000Z",
          },
          {
            id: "e2",
            kind: "DECLINE",
            kindLabel: "Not taking them forward",
            trigger: "REJECTION",
            status: "SKIPPED",
            note: "not sent: no reply-to address is set for this company (Careers settings). We do not send an email whose replies would go nowhere",
            subject: null,
            stageName: "Applied",
            templateName: "Kind decline",
            sentAt: null,
            createdAt: "2026-10-13T09:30:00.000Z",
          },
        ],
      }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Emails to them" }),
    );
    expect(screen.getByText("Sent")).toBeInTheDocument();
    expect(screen.getByText("Not sent")).toBeInTheDocument();
    expect(
      screen.getByText(/^No reply-to address is set for this company/),
    ).toBeInTheDocument();
  });

  it("shows no list of emails for a server that does not send emails", () => {
    open(application());
    expect(screen.queryByText("Emails to them")).not.toBeInTheDocument();
  });

  it("shows the interview score once there is one, and not while nobody has scored", async () => {
    const { rerender } = render(
      <ToastProvider>
        <InPipeline
          application={application()}
          record={null}
          onChanged={() => undefined}
        />
      </ToastProvider>,
    );
    await screen.findByText("About them");
    expect(screen.queryByText("Interview score")).not.toBeInTheDocument();
    rerender(
      <ToastProvider>
        <InPipeline
          record={null}
          application={application({
            scores: {
              outOf: 5,
              composite: 4.17,
              compositeBp: 41667,
              interviews: [],
              recommendations: { STRONG_YES: 1, YES: 0, NO: 0, STRONG_NO: 0 },
              byCompetency: [],
              scorecardsSubmitted: 1,
            },
          })}
          onChanged={() => undefined}
        />
      </ToastProvider>,
    );
    expect(screen.getByText("Interview score")).toBeInTheDocument();
    expect(screen.getByText("4.2")).toBeInTheDocument();
    expect(screen.getByText("out of 5, from 1 scorecard")).toBeInTheDocument();
    expect(screen.getByText("1 said strong yes")).toBeInTheDocument();
  });

  it("says the day a rejected person is scheduled to go, and nothing for somebody still in progress", async () => {
    const { unmount } = render(
      <ToastProvider>
        <InPipeline
          record={null}
          application={application({
            outcome: "REJECTED",
            retention: { scheduledDeletionOn: "2027-11-03", reason: null },
          })}
          onChanged={() => undefined}
        />
      </ToastProvider>,
    );
    expect(
      (await screen.findByText(/Scheduled for deletion on/)).textContent,
    ).toContain("3 Nov 2027");
    unmount();
    render(
      <ToastProvider>
        <InPipeline
          record={null}
          application={application({
            retention: { scheduledDeletionOn: "2027-11-03", reason: null },
          })}
          onChanged={() => undefined}
        />
      </ToastProvider>,
    );
    await screen.findByText("About them");
    expect(
      screen.queryByText(/Scheduled for deletion on/),
    ).not.toBeInTheDocument();
  });

  it("says how many of an interview's panel have handed a scorecard in", async () => {
    open(
      application({
        interviews: [
          {
            id: "i1",
            kind: "PANEL",
            scheduledFor: "2026-10-20T09:00:00.000Z",
            durationMins: 60,
            status: "SCHEDULED",
            location: "Lagos",
            stageName: "Interview",
            scorecards: [{ id: "sc1", interviewerId: "p1", submitted: true }],
            panelists: [
              { employeeId: "p1", name: "Chidi Nwosu", submitted: true },
              { employeeId: "p2", name: "Emeka Anyanwu", submitted: false },
            ],
          },
        ],
      }),
    );
    expect(await screen.findByText("1 of 2 scorecards in")).toBeInTheDocument();
    expect(screen.getByText(/^With/).textContent).toContain(
      "Chidi Nwosu (scorecard in), Emeka Anyanwu (waiting)",
    );
  });
});

describe("booking an interview", () => {
  /**
   * The clock, frozen nine days before the interview these tests book.
   *
   * The dialog refuses to send an invitation for a time already gone, and these
   * tests book 30 October, so against the real clock they began failing on the
   * day that date went by. Only `Date` is faked, as `loan-start-month` and
   * `holiday-banner` do, so the timers `waitFor` and `userEvent` rely on keep
   * running.
   */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-21T09:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** What the API answers a booking with: the interview, and what became of each message. */
  const booked = (over: Record<string, unknown> = {}) => ({
    id: "iv-1",
    applicationId: "pa-1",
    requisitionId: "req-1",
    requisitionReference: "REQ-1",
    candidateName: "Chioma Aduba",
    kind: "SCREEN",
    scheduledFor: "2026-10-30T09:00:00.000Z",
    durationMins: 60,
    status: "SCHEDULED",
    location: null,
    joinUrl: null,
    timeZone: "Africa/Lagos",
    timeZoneLabel: "Africa/Lagos (GMT+1)",
    calendarSequence: 0,
    scorecardsSubmitted: 0,
    stageId: "s4",
    stageName: "Interview",
    panelists: [],
    scorecards: [],
    email: null,
    notified: {
      asked: false,
      occasion: null,
      sendTo: "ALL",
      candidate: {
        state: "not_asked",
        emailId: null,
        emailKind: null,
        reason: null,
      },
      panelists: [],
    },
    ...over,
  });

  const book = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      await screen.findByRole("button", { name: "Schedule interview" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Schedule an interview",
    });
    fireEvent.change(
      dialog.querySelector("input[type=date]") as HTMLInputElement,
      {
        target: { value: "2026-10-30" },
      },
    );
    fireEvent.change(
      dialog.querySelector("input[type=time]") as HTMLInputElement,
      {
        target: { value: "10:00" },
      },
    );
    return dialog;
  };

  it("invites the stage's panel by default, and says outright that no invitation is sent unless chosen", async () => {
    const user = userEvent.setup();
    rec.scheduleInterview.mockResolvedValue(booked());
    open(application({ stageId: "s4", stageName: "Interview" }));
    await knowsStages();
    const dialog = await book(user);
    expect(dialog).toHaveTextContent("Chidi Nwosu");
    expect(
      within(dialog).getByRole("switch", { name: /^Email Chioma/ }),
    ).not.toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: /^Schedule/ }));
    await waitFor(() => expect(rec.scheduleInterview).toHaveBeenCalled());
    const [applicationId, body] = rec.scheduleInterview.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(applicationId).toBe("pa-1");
    expect(body).not.toHaveProperty("panelistIds");
    expect(body).toMatchObject({
      sendInvite: false,
      /* 10:00 on the company's clock, with the clock said outright. */
      scheduledFor: "2026-10-30T09:00:00.000Z",
      timeZone: "Africa/Lagos",
    });
    const done = await screen.findByRole("dialog", {
      name: "Interview booked",
    });
    expect(done).toHaveTextContent("Nothing was emailed.");
  });

  it("sends the join link and the place, and only when they were given", async () => {
    const user = userEvent.setup();
    rec.scheduleInterview.mockResolvedValue(booked());
    open(application({ stageId: "s4", stageName: "Interview" }));
    await knowsStages();
    const dialog = await book(user);
    await user.type(
      within(dialog).getByLabelText(/Join link/),
      "https://meet.google.com/abc-defg-hij",
    );
    await user.click(within(dialog).getByRole("radio", { name: "Both" }));
    await user.type(
      within(dialog).getByLabelText("Room or address"),
      "Boardroom",
    );
    await user.click(within(dialog).getByRole("button", { name: /^Schedule/ }));
    await waitFor(() => expect(rec.scheduleInterview).toHaveBeenCalled());
    expect(rec.scheduleInterview.mock.calls[0]?.[1]).toMatchObject({
      joinUrl: "https://meet.google.com/abc-defg-hij",
      location: "Boardroom",
    });
  });

  it("names the people when they were chosen for this interview, and sends the whole set", async () => {
    const user = userEvent.setup();
    rec.scheduleInterview.mockResolvedValue(booked());
    open(application({ stageId: "s4", stageName: "Interview" }));
    await knowsStages();
    const dialog = await book(user);
    await user.click(
      within(dialog).getByRole("combobox", {
        name: /Add somebody: Running this interview/,
      }),
    );
    await user.click(
      await screen.findByRole("option", { name: /Emeka Anyanwu/ }),
    );
    await user.click(within(dialog).getByRole("button", { name: /^Schedule/ }));
    await waitFor(() => expect(rec.scheduleInterview).toHaveBeenCalled());
    expect(rec.scheduleInterview.mock.calls[0]?.[1]).toMatchObject({
      panelistIds: ["p1", "p2"],
    });
  });

  it("emails an invitation only when chosen, and says what the API says it did: queued is not sent", async () => {
    const user = userEvent.setup();
    rec.scheduleInterview.mockResolvedValue(
      booked({
        notified: {
          asked: true,
          occasion: "INVITE",
          sendTo: "ALL",
          candidate: {
            state: "queued",
            emailId: "e1",
            emailKind: "INVITE",
            reason: null,
          },
          panelists: [
            {
              state: "skipped",
              emailId: "e2",
              emailKind: "PANELIST_INVITE",
              reason: "not sent: this panelist has no email address",
              employeeId: "p1",
              userId: null,
              seat: "EMPLOYEE",
              name: "Chidi Nwosu",
              inApp: "created",
            },
          ],
        },
      }),
    );
    open(application({ stageId: "s4", stageName: "Interview" }));
    await knowsStages();
    const dialog = await book(user);
    await user.click(
      within(dialog).getByRole("switch", { name: /^Email Chioma/ }),
    );
    await user.click(within(dialog).getByRole("button", { name: /^Schedule/ }));
    await waitFor(() => expect(rec.scheduleInterview).toHaveBeenCalled());
    expect(rec.scheduleInterview.mock.calls[0]?.[1]).toMatchObject({
      sendInvite: true,
    });
    const done = await screen.findByRole("dialog", {
      name: "Interview booked",
    });
    expect(done).toHaveTextContent("Chioma Aduba: queued, not sent yet.");
    expect(done).toHaveTextContent(
      "Chidi Nwosu: not sent. This panelist has no email address.",
    );
    expect(done).not.toHaveTextContent(": sent");
  });

  it("falls back to the candidate's own email when the server says nothing about the panel", async () => {
    const user = userEvent.setup();
    rec.scheduleInterview.mockResolvedValue(
      booked({
        notified: undefined,
        email: { id: "e1", kind: "INVITE", status: "PENDING", note: null },
      }),
    );
    open(application({ stageId: "s4", stageName: "Interview" }));
    await knowsStages();
    const dialog = await book(user);
    await user.click(
      within(dialog).getByRole("switch", { name: /^Email Chioma/ }),
    );
    await user.click(within(dialog).getByRole("button", { name: /^Schedule/ }));
    const done = await screen.findByRole("dialog", {
      name: "Interview booked",
    });
    expect(done).toHaveTextContent("Chioma Aduba: queued, not sent yet.");
  });
});

describe("sending an offer", () => {
  const approved = application({
    outcome: "IN_PROGRESS",
    offer: {
      id: "offer-1",
      applicationId: "pa-1",
      grossMonthlyKobo: 50_000_000,
      startDate: "2026-11-01",
      status: "PENDING_APPROVAL",
      outsideBand: false,
      approvedById: "u1",
      approvedAt: "2026-10-10T09:00:00.000Z",
      sentAt: null,
      respondedAt: null,
      employeeId: null,
    },
  });

  const toSend = async (user: User) => {
    await user.click(await screen.findByRole("button", { name: "Send offer" }));
    return screen.findByRole("dialog", {
      name: "Send Chioma Aduba the offer?",
    });
  };
  const TELL = "Also email them that an offer is on its way";

  it("asks first, says who sends the letter, and sends no notice unless ticked", async () => {
    const user = userEvent.setup();
    rec.sendOffer.mockResolvedValue({ email: null });
    open(approved);
    await knowsStages();
    const dialog = await toSend(user);
    expect(dialog).toHaveTextContent("Send the offer letter yourself");
    expect(rec.sendOffer).not.toHaveBeenCalled();
    expect(
      within(dialog).getByRole("checkbox", { name: TELL }),
    ).not.toBeChecked();
    await user.click(
      within(dialog).getByRole("button", { name: "Mark as sent" }),
    );
    await waitFor(() =>
      expect(rec.sendOffer).toHaveBeenCalledWith("offer-1", {}),
    );
    /* No email went, so none is spoken of. */
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(said()).toBeNull();
  });

  it("sends the notice when ticked, and says what happened to it", async () => {
    const user = userEvent.setup();
    rec.sendOffer.mockResolvedValue({
      email: {
        id: "e1",
        kind: "OFFER_SENT",
        status: "SKIPPED",
        note: "not sent: no reply-to address is set for this company (Careers settings). We do not send an email whose replies would go nowhere",
      },
    });
    open(approved);
    await knowsStages();
    const dialog = await toSend(user);
    await user.click(within(dialog).getByRole("checkbox", { name: TELL }));
    await user.click(
      within(dialog).getByRole("button", { name: "Mark as sent" }),
    );
    await waitFor(() =>
      expect(rec.sendOffer).toHaveBeenCalledWith("offer-1", {
        sendEmail: true,
      }),
    );
    await waitFor(() =>
      expect(said()).toMatch(
        /^The email to Chioma Aduba was not sent\. No reply-to address/,
      ),
    );
  });

  it("does not offer the notice when the server sends no emails", async () => {
    const user = userEvent.setup();
    comms.readiness.mockResolvedValue({ ...READY, supported: false });
    open(approved);
    await knowsStages();
    const dialog = await toSend(user);
    expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("does not offer it either when an email could not leave, and never asks for one", async () => {
    const user = userEvent.setup();
    comms.readiness.mockResolvedValue({
      ...READY,
      willSend: false,
      blockedBy: ["Emails to candidates are switched off."],
    });
    rec.sendOffer.mockResolvedValue({ email: null });
    open(approved);
    await knowsStages();
    const dialog = await toSend(user);
    expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: "Mark as sent" }),
    );
    await waitFor(() =>
      expect(rec.sendOffer).toHaveBeenCalledWith("offer-1", {}),
    );
  });

  it("keeps the dialog open with the API's reason when it is refused", async () => {
    const user = userEvent.setup();
    const { ApiError } = await import("@/lib/api/client");
    rec.sendOffer.mockRejectedValue(
      new ApiError(409, "conflict", "This job is on hold."),
    );
    open(approved);
    await knowsStages();
    const dialog = await toSend(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Mark as sent" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This job is on hold.",
    );
  });
});

describe("handing in a scorecard from the record", () => {
  const interviewed = (panelists: Record<string, unknown>[] = []) =>
    application({
      interviews: [
        {
          id: "i1",
          kind: "PANEL",
          scheduledFor: "2026-10-20T09:00:00.000Z",
          durationMins: 60,
          status: "COMPLETED",
          location: null,
          scorecards: [],
          panelists,
        },
      ],
    });

  it("offers no form the API would refuse to somebody without an employee record", async () => {
    who.hasRecord = false;
    try {
      open(interviewed());
      expect(
        await screen.findByText("0 of 1 scorecard in"),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /scorecard/i }),
      ).not.toBeInTheDocument();
    } finally {
      who.hasRecord = true;
    }
  });

  it("is the page's one button for somebody who still owes one", async () => {
    open(
      interviewed([{ employeeId: "me", name: "Ngozi Eze", submitted: false }]),
    );
    expect(
      await screen.findByRole("button", { name: "Add your scorecard" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add a scorecard" }),
    ).not.toBeInTheDocument();
  });

  it("sends each rating with its weight", async () => {
    const user = userEvent.setup();
    rec.submitScorecard.mockResolvedValue({});
    open(interviewed());
    await user.click(
      await screen.findByRole("button", { name: "Add a scorecard" }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(
      within(dialog).getByRole("combobox", {
        name: "Score for Technical depth",
      }),
      "5",
    );
    await user.click(within(dialog).getByRole("button", { name: "More" }));
    const weight = within(dialog).getByRole("textbox", {
      name: "Weight for Technical depth",
    });
    await user.clear(weight);
    await user.type(weight, "2");
    await user.click(within(dialog).getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(rec.submitScorecard).toHaveBeenCalled());
    expect(rec.submitScorecard).toHaveBeenCalledWith("i1", {
      recommendation: null,
      ratings: [{ competency: "Technical depth", score: 5, weight: 2 }],
    });
  });

  it("keeps the dialog, and what was written, when the API refuses it", async () => {
    const user = userEvent.setup();
    const { ApiError } = await import("@/lib/api/client");
    rec.submitScorecard.mockRejectedValue(
      new ApiError(403, "forbidden", "You were not on this panel."),
    );
    open(interviewed());
    await user.click(
      await screen.findByRole("button", { name: "Add a scorecard" }),
    );
    const dialog = await screen.findByRole("dialog");
    const score = within(dialog).getByRole("combobox", {
      name: "Score for Technical depth",
    });
    await user.selectOptions(score, "4");
    await user.click(within(dialog).getByRole("button", { name: "Submit" }));
    expect(
      await within(dialog).findByText("You were not on this panel."),
    ).toBeInTheDocument();
    expect(score).toHaveValue("4");
  });
});
