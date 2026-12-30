import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiReviewRounds, ApiRound } from "@/lib/api/review-rounds";

/**
 * The rounds on a review: every time a manager's appraisal was sent to the person it is about.
 *
 * What is proved: HR reads everything the server sent and the buttons are exactly the server's `can`,
 * and only on the open round; the review's author reads a forwarded round, HR's note to them and the
 * response only if HR chose to show it, and nothing of HR's own; the sentence that says the score is
 * held is drawn as the server wrote it; a file is fetched only when its Download is pressed and its name
 * is drawn in its row and nowhere else; and each decision calls the round's own address with what was
 * chosen and says what was done.
 */

const actions = vi.hoisted(() => ({
  readOnly: false,
  send: vi.fn(),
  sendAgain: vi.fn(),
  forward: vi.fn(),
  close: vi.fn(),
  respond: vi.fn(),
  addFile: vi.fn(),
  removeFile: vi.fn(),
  fileContent: vi.fn(),
}));
vi.mock("@/lib/store/review-rounds", () => ({
  useRoundActions: () => actions,
}));
const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/download", () => ({ downloadBlob: download }));

const { RoundsPanel } =
  await import("@/components/performance/rounds/rounds-panel");

const HOLD =
  "Chidi's manager review is held out of the score while it is with Chidi for a response, as if it had not been sent yet.";

const hrRound = (over: Partial<ApiRound> = {}): ApiRound => ({
  id: "r2",
  reviewId: "rev1",
  number: 2,
  reference: "RR-4F2A91",
  statusLabel: "Back with HR",
  status: "RETURNED",
  open: true,
  sentAt: "2026-12-02T09:00:00.000Z",
  sentByName: "Hira Tester",
  note: "Please explain how this rating was reached for you.",
  showRating: true,
  rating: 2,
  ratingMax: null,
  holdScore: true,
  holdSentence: HOLD,
  response: {
    comment: "In my own words.",
    respondedAt: "2026-12-03T10:00:00.000Z",
  },
  files: [
    {
      id: "f1",
      filename: "evidence-letter.pdf",
      contentType: "application/pdf",
      sizeBytes: 2048,
    },
  ],
  decision: null,
  ...over,
});

const forRounds = (over: Partial<ApiReviewRounds> = {}): ApiReviewRounds => ({
  reviewId: "rev1",
  reader: "HR",
  limit: 3,
  used: 2,
  openRoundId: "r2",
  can: { send: false, sendAgain: true, forward: true, close: true },
  sendBlockedBy: null,
  rounds: [hrRound()],
  ...over,
});

const words = (level: number | null | undefined) =>
  level === 2 ? "Below Expectations" : null;

const onChanged = vi.fn();

const mount = (rounds: ApiReviewRounds) =>
  render(
    <ToastProvider>
      <RoundsPanel
        rounds={rounds}
        subjectName="Chidi Nwosu"
        ratingLabelNow="Below Expectations"
        ratingWords={words}
        onChanged={onChanged}
      />
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  actions.forward.mockResolvedValue(hrRound());
  actions.sendAgain.mockResolvedValue(hrRound());
  actions.close.mockResolvedValue(hrRound());
  actions.fileContent.mockResolvedValue({
    filename: "x",
    blob: new Blob(["x"]),
  });
});

describe("HR reads a round", () => {
  it("shows what was sent, what came back and where it stands, as the server wrote it", () => {
    mount(forRounds());
    expect(
      screen.getByRole("heading", { name: "Request 2" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Reference RR-4F2A91")).toBeInTheDocument();
    expect(screen.getByText("Back with HR")).toBeInTheDocument();
    expect(
      screen.getByText("Sent 2 Dec 2026 by Hira Tester"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Please explain how this rating was reached for you."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Chidi saw the manager's rating, Below Expectations"),
    ).toBeInTheDocument();
    expect(screen.getByText(HOLD)).toBeInTheDocument();
    expect(screen.getByText("In my own words.")).toBeInTheDocument();
    expect(
      screen.getByText("Chidi's response · 3 Dec 2026"),
    ).toBeInTheDocument();
  });

  it("says the person was not shown the rating when HR chose not to", () => {
    mount(
      forRounds({
        rounds: [
          hrRound({
            showRating: false,
            rating: null,
            holdScore: false,
            holdSentence: null,
          }),
        ],
      }),
    );
    expect(
      screen.getByText("Chidi did not see the manager's rating"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/held out of the score/)).not.toBeInTheDocument();
  });

  it("says it is waiting on the person while it is with them", () => {
    mount(
      forRounds({
        rounds: [
          hrRound({
            status: "WITH_EMPLOYEE",
            statusLabel: "With the employee",
            response: null,
            files: [],
          }),
        ],
        can: { send: false, sendAgain: false, forward: false, close: true },
      }),
    );
    /* The server's own status, once. */
    expect(screen.getByText("With the employee")).toBeInTheDocument();
    expect(screen.queryByText(/^Chidi's response/)).not.toBeInTheDocument();
  });

  it("says a response of files alone is one, and never shows it as no response", () => {
    mount(
      forRounds({
        rounds: [
          hrRound({
            response: {
              comment: null,
              respondedAt: "2026-12-03T10:00:00.000Z",
            },
          }),
        ],
      }),
    );
    expect(screen.getByText("Chidi wrote no comment.")).toBeInTheDocument();
  });

  it("lists the rounds newest first, as the server sent them", () => {
    mount(
      forRounds({
        rounds: [
          hrRound({ id: "r2", number: 2 }),
          hrRound({
            id: "r1",
            number: 1,
            status: "SENT_AGAIN",
            statusLabel: "Sent to the employee again",
            open: false,
            holdScore: false,
            holdSentence: null,
          }),
        ],
      }),
    );
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((one) => one.textContent);
    expect(headings).toEqual(["Request 2", "Request 1"]);
  });

  it("says what HR decided on a round that is over, and who was shown the response", () => {
    mount(
      forRounds({
        openRoundId: null,
        can: { send: true, sendAgain: false, forward: false, close: false },
        rounds: [
          hrRound({
            open: false,
            status: "FORWARDED",
            statusLabel: "Forwarded to the manager",
            holdScore: false,
            holdSentence: null,
            decision: {
              at: "2026-12-04T10:00:00.000Z",
              byName: "Hira Tester",
              managerSeesResponse: false,
              note: "Please look again at the second half.",
            },
          }),
        ],
      }),
    );
    expect(
      screen.getByText(
        /Forwarded to the manager by Hira Tester on 4 Dec 2026\. The manager was not shown Chidi's response\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Please look again at the second half."),
    ).toBeInTheDocument();
    expect(screen.getByText("Your note to the manager")).toBeInTheDocument();
  });
});

const openMenu = () =>
  userEvent.click(
    screen.getByRole("button", { name: "More for this request" }),
  );

describe("what HR may do next", () => {
  it("offers exactly what the server says, on the open round: one button and the rest in its menu", async () => {
    mount(forRounds());
    expect(
      screen.getByRole("button", { name: "Forward to the manager" }),
    ).toBeInTheDocument();
    await openMenu();
    expect(
      screen.getAllByRole("menuitem").map((one) => one.textContent),
    ).toEqual(["Send to Chidi again", "Close this request"]);
  });

  it("puts what is left in the open where there is nothing to forward", () => {
    mount(
      forRounds({
        can: { send: false, sendAgain: false, forward: false, close: true },
      }),
    );
    expect(
      screen.getByRole("button", { name: "Close this request" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More for this request" }),
    ).not.toBeInTheDocument();
  });

  it("does not offer what the server did not say, and says why a second send is closed", () => {
    mount(
      forRounds({
        can: { send: false, sendAgain: false, forward: true, close: true },
        sendBlockedBy:
          "This review has already been sent to Chidi 2 times, which is the most this company allows (2). The limit is set in Settings, under Appraisal scoring.",
      }),
    );
    expect(
      screen.queryByRole("button", { name: /again/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Forward to the manager" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/which is the most this company allows \(2\)/),
    ).toBeInTheDocument();
  });

  it("offers nothing at all when `can` is absent, or on a round that is not the open one", () => {
    const { unmount } = mount(forRounds({ can: null }));
    /* The files can still be downloaded: that is the reader's, not HR's decision to make. */
    for (const name of [
      "Forward to the manager",
      "More for this request",
      "Send to Chidi again",
      "Close this request",
    ]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    unmount();
    mount(forRounds({ openRoundId: "somebody-else" }));
    expect(
      screen.queryByRole("button", { name: "Forward to the manager" }),
    ).not.toBeInTheDocument();
  });

  it("forwards with the choice and the note, then closes and reads again: the request says the rest", async () => {
    mount(forRounds());
    await userEvent.click(
      screen.getByRole("button", { name: "Forward to the manager" }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: /Show the manager Chidi's response/,
      }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: /A note to the manager/ }),
      "Look again.",
    );
    await userEvent.click(
      screen
        .getAllByRole("button", { name: "Forward to the manager" })
        .at(-1) as HTMLElement,
    );
    expect(actions.forward).toHaveBeenCalledWith("r2", {
      managerSeesResponse: true,
      note: "Look again.",
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("sends it again with the choices, and closes with a reason", async () => {
    mount(forRounds());
    await openMenu();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Send to Chidi again" }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: /Your note to Chidi/ }),
      "Please add detail to the second half.",
    );
    await userEvent.click(
      screen
        .getAllByRole("button", { name: "Send to Chidi again" })
        .at(-1) as HTMLElement,
    );
    expect(actions.sendAgain).toHaveBeenCalledWith("r2", {
      note: "Please add detail to the second half.",
      showRating: false,
      holdScore: false,
    });

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await openMenu();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Close this request" }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: /Why\?/ }),
      "Settled.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Close it" }));
    expect(actions.close).toHaveBeenCalledWith("r2", "Settled.");
  });

  it("shows the server's own sentence when a decision is refused, and does not read again", async () => {
    actions.forward.mockRejectedValue(
      new ApiError(409, "conflict", "That request is not waiting on HR."),
    );
    mount(forRounds());
    await userEvent.click(
      screen.getByRole("button", { name: "Forward to the manager" }),
    );
    await userEvent.click(
      screen
        .getAllByRole("button", { name: "Forward to the manager" })
        .at(-1) as HTMLElement,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /not waiting on HR/,
    );
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe("the files", () => {
  it("are fetched only when Download is pressed, and the name is drawn in its row alone", async () => {
    mount(forRounds());
    expect(actions.fileContent).not.toHaveBeenCalled();
    const row = screen
      .getByText("evidence-letter.pdf")
      .closest("li") as HTMLElement;
    await userEvent.click(
      within(row).getByRole("button", { name: /Download/ }),
    );
    expect(actions.fileContent).toHaveBeenCalledTimes(1);
    expect(actions.fileContent).toHaveBeenCalledWith("r2", "f1");
    expect(download).toHaveBeenCalledWith(
      "evidence-letter.pdf",
      expect.any(Blob),
    );
    /* The name is in the file list and nowhere else: no toast, no heading, no button name. */
    expect(screen.getAllByText("evidence-letter.pdf")).toHaveLength(1);
  });

  it("keeps a line of its own for the name on a phone: the row wraps, and the name is the part that may shrink", () => {
    mount(forRounds());
    const row = screen
      .getByText("evidence-letter.pdf")
      .closest("li") as HTMLElement;
    /* Beside two buttons a long name was left four letters wide and broke mid-word at 375px. */
    expect(row.className).toContain("flex-wrap");
    const name = row.querySelector("span") as HTMLElement;
    expect(name.className).toContain("min-w-0");
    expect(name.className).toContain("flex-1");
    expect(name.className).toContain("basis-40");
  });

  it("shows the server's sentence when a file is refused, as it came", async () => {
    actions.fileContent.mockRejectedValue(
      new ApiError(403, "forbidden", "That file is not available to you."),
    );
    mount(forRounds());
    await userEvent.click(screen.getByRole("button", { name: /Download/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That file is not available to you.",
    );
  });

  it("says a file that is not there any more is gone, in the web's own words for a missing record", async () => {
    actions.fileContent.mockRejectedValue(
      new ApiError(404, "not_found", "That file could not be found."),
    );
    mount(forRounds());
    await userEvent.click(screen.getByRole("button", { name: /Download/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /not there any more/,
    );
  });
});

describe("the review's author reads what HR forwarded to them", () => {
  const managerRound = (over: Partial<ApiRound> = {}): ApiRound => ({
    id: "r1",
    reviewId: null,
    number: 1,
    reference: "RR-4F2A91",
    statusLabel: "Returned to you by HR",
    status: "FORWARDED",
    open: false,
    sentAt: null,
    sentByName: null,
    note: null,
    showRating: null,
    rating: null,
    ratingMax: null,
    holdScore: null,
    holdSentence: null,
    response: null,
    files: [],
    decision: {
      at: "2026-12-04T10:00:00.000Z",
      byName: null,
      managerSeesResponse: false,
      note: "Please look again at the second half of the year.",
    },
    ...over,
  });
  const forManager = (round: ApiRound): ApiReviewRounds => ({
    reviewId: "rev1",
    reader: "MANAGER",
    limit: null,
    used: null,
    openRoundId: null,
    can: null,
    sendBlockedBy: null,
    rounds: [round],
  });

  it("reads HR's note to them, and nothing of HR's own", () => {
    mount(forManager(managerRound()));
    expect(
      screen.getByText("HR returned this to you on 4 Dec 2026."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Please look again at the second half of the year."),
    ).toBeInTheDocument();
    expect(screen.getByText("Returned to you by HR")).toBeInTheDocument();
    expect(screen.queryByText(/Sent by/)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/shown the manager's rating/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/held out of the score/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("reads the response and the files only when HR sent them", () => {
    const { unmount } = mount(forManager(managerRound()));
    expect(screen.queryByText(/response/i)).not.toBeInTheDocument();
    expect(screen.queryByText("evidence-letter.pdf")).not.toBeInTheDocument();
    unmount();
    mount(
      forManager(
        managerRound({
          response: {
            comment: "What the person said.",
            respondedAt: "2026-12-03T10:00:00.000Z",
          },
          files: [
            {
              id: "f9",
              filename: "evidence-letter.pdf",
              contentType: "application/pdf",
              sizeBytes: 1,
            },
          ],
          decision: {
            at: "2026-12-04T10:00:00.000Z",
            byName: null,
            managerSeesResponse: true,
            note: null,
          },
        }),
      ),
    );
    expect(screen.getByText("What the person said.")).toBeInTheDocument();
    expect(screen.getByText("evidence-letter.pdf")).toBeInTheDocument();
    expect(screen.queryByText("HR's note to you")).not.toBeInTheDocument();
  });

  it("reads that a response with only files wrote no comment, without a name", () => {
    mount(
      forManager(
        managerRound({
          response: { comment: null, respondedAt: "2026-12-03T10:00:00.000Z" },
          files: [
            {
              id: "f9",
              filename: "evidence-letter.pdf",
              contentType: "application/pdf",
              sizeBytes: 1,
            },
          ],
          decision: {
            at: "2026-12-04T10:00:00.000Z",
            byName: null,
            managerSeesResponse: true,
            note: null,
          },
        }),
      ),
    );
    expect(screen.getByText("They wrote no comment.")).toBeInTheDocument();
  });

  it("reads what HR said to them before the response it is about, and HR reads it after", () => {
    const answered = managerRound({
      response: {
        comment: "What the person said.",
        respondedAt: "2026-12-03T10:00:00.000Z",
      },
      decision: {
        at: "2026-12-04T10:00:00.000Z",
        byName: null,
        managerSeesResponse: true,
        note: "Please look again at the second half of the year.",
      },
    });
    const { unmount } = mount(forManager(answered));
    const note = screen.getByText(
      "Please look again at the second half of the year.",
    );
    const said = screen.getByText("What the person said.");
    expect(
      note.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    unmount();
    mount(
      forRounds({
        rounds: [
          hrRound({
            status: "FORWARDED",
            statusLabel: "Forwarded to the manager",
            open: false,
            decision: {
              at: "2026-12-04T10:00:00.000Z",
              byName: "Hira Tester",
              managerSeesResponse: true,
              note: "Please look again.",
            },
          }),
        ],
        openRoundId: null,
      }),
    );
    const hrSaid = screen.getByText("In my own words.");
    const hrNote = screen.getByText("Please look again.");
    expect(
      hrSaid.compareDocumentPosition(hrNote) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("draws nothing for a list with no rounds in it", () => {
    const { container } = mount(forManager(managerRound()));
    expect(container).not.toBeEmptyDOMElement();
    const empty = render(
      <ToastProvider>
        <RoundsPanel
          rounds={{ ...forManager(managerRound()), rounds: [] }}
          subjectName="Chidi Nwosu"
          ratingLabelNow={null}
          ratingWords={words}
          onChanged={onChanged}
        />
      </ToastProvider>,
    );
    expect(empty.container.querySelectorAll("h3")).toHaveLength(0);
  });
});
