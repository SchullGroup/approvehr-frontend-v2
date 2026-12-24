import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiRound, ApiRoundDetail } from "@/lib/api/review-rounds";

/**
 * The page where the person an appraisal is about reads HR's request and answers it.
 *
 * What is proved: they read HR's note and, only if HR chose, the manager's rating in the company's
 * words, and nothing else of HR's or the manager's; they can write a comment within the
 * server's limit and attach files; nothing is sent without a comment or a file; sending asks first
 * and says it cannot be changed; a refusal is the server's own sentence and what was typed is kept;
 * after it is sent the page shows what they sent, read only; and a request that was closed, or that is
 * read by somebody who is not the person, says so and offers nothing.
 */

const state = vi.hoisted(() => ({
  detail: null as unknown,
  loading: false,
  error: null as unknown,
  unavailable: false,
  reload: vi.fn(),
  respond: vi.fn(),
  addFile: vi.fn(),
  removeFile: vi.fn(),
  fileContent: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/performance/review-rounds/round-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useRatingScale: () => ({
    scale: {
      levels: [
        { level: 1, label: "Unsatisfactory" },
        { level: 2, label: "Below Expectations" },
      ],
    },
    loading: false,
  }),
  useAppraisals: () => ({
    mine: { toComplete: [{ id: "next-1", kind: "SELF", submitted: false }] },
    loading: false,
  }),
}));
vi.mock("@/lib/store/review-rounds", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/review-rounds")>()),
  useRoundDetail: () => ({
    detail: state.detail,
    loading: state.loading,
    error: state.error,
    unavailable: state.unavailable,
    reload: state.reload,
  }),
  useRoundActions: () => ({
    readOnly: false,
    respond: state.respond,
    addFile: state.addFile,
    removeFile: state.removeFile,
    fileContent: state.fileContent,
  }),
}));
vi.mock("@/lib/api/download", () => ({ downloadBlob: vi.fn() }));
/* The picker reads a real file; the attach itself is proved by the file test below. */
vi.mock("@/components/ui", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/ui")>();
  return {
    ...original,
    FileField: ({
      label,
      onAttached,
    }: {
      label: string;
      onAttached: (file: { filename: string; contentBase64: string }) => void;
    }) => (
      <button
        type="button"
        onClick={() =>
          onAttached({ filename: "scan.pdf", contentBase64: "AAAA" })
        }
      >
        {label}
      </button>
    ),
  };
});

const { RoundScreen } =
  await import("@/app/(app)/performance/review-rounds/[id]/round-screen");

const round = (over: Partial<ApiRound> = {}): ApiRound => ({
  id: "round-1",
  reviewId: null,
  number: 1,
  reference: "RR-4F2A91",
  statusLabel: "Waiting for your response",
  status: "WITH_EMPLOYEE",
  open: true,
  sentAt: "2026-12-02T09:00:00.000Z",
  sentByName: null,
  note: "Please explain how this rating was reached for you.",
  showRating: null,
  rating: null,
  ratingMax: null,
  holdScore: null,
  holdSentence: null,
  response: null,
  files: [],
  decision: null,
  ...over,
});

const detail = (
  over: Partial<ApiRoundDetail> = {},
  roundOver: Partial<ApiRound> = {},
): ApiRoundDetail => ({
  round: round(roundOver),
  reader: "EMPLOYEE",
  period: {
    cycleId: "c-1",
    cycleName: "H2 2026 Appraisal",
    periodStart: null,
    periodEnd: null,
    subjectName: null,
  },
  limits: {
    commentMax: 4000,
    files: 2,
    fileBytes: 10485760,
    types: ["PDF", "JPEG", "PNG", "Word (.docx)"],
  },
  can: {
    respond: true,
    addFile: true,
    removeFile: false,
    forward: false,
    sendAgain: false,
    close: false,
  },
  ...over,
});

const mount = () =>
  render(
    <ToastProvider>
      <RoundScreen roundId="round-1" />
    </ToastProvider>,
  );

const comment = () => screen.getByRole("textbox", { name: /Your response/ });
const send = () => screen.getByRole("button", { name: "Send to HR" });

beforeEach(() => {
  vi.clearAllMocks();
  state.detail = detail();
  state.loading = false;
  state.error = null;
  state.unavailable = false;
  state.respond.mockResolvedValue(round());
  state.addFile.mockResolvedValue({
    id: "f1",
    filename: "scan.pdf",
    contentType: "application/pdf",
    sizeBytes: 100,
  });
});
afterEach(cleanup);

describe("what the person reads", () => {
  it("is HR's note, the period and the reference, and nothing about the manager's rating", () => {
    mount();
    expect(
      screen.getByRole("heading", { name: "HR asked about your appraisal" }),
    ).toBeInTheDocument();
    expect(screen.getByText("H2 2026 Appraisal")).toBeInTheDocument();
    expect(
      screen.getByText("Please explain how this rating was reached for you."),
    ).toBeInTheDocument();
    expect(screen.getByText(/RR-4F2A91/)).toBeInTheDocument();
    expect(screen.queryByText(/manager's rating/i)).not.toBeInTheDocument();
  });

  it("is the manager's rating, in the company's words, when HR chose to show it", () => {
    state.detail = detail({}, { rating: 2, ratingMax: 5 });
    mount();
    expect(screen.getByText("Your manager's rating")).toBeInTheDocument();
    expect(screen.getByText("Below Expectations")).toBeInTheDocument();
  });

  it("does not say what HR may do next, whether the score is held or who is told", () => {
    mount();
    expect(screen.queryByText(/held/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/forward/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/The manager is not told/),
    ).not.toBeInTheDocument();
  });
});

describe("writing the response", () => {
  it("cannot be sent until there is a comment or a file", async () => {
    mount();
    await userEvent.click(send());
    expect(
      screen.getByText("Write a comment or attach a file."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.type(comment(), "My side of it.");
    await userEvent.click(send());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(state.respond).not.toHaveBeenCalled();
  });

  it("can be sent with a file alone, and then sends no comment at all", async () => {
    state.detail = detail(
      {},
      {
        files: [
          {
            id: "f1",
            filename: "scan.pdf",
            contentType: "application/pdf",
            sizeBytes: 100,
          },
        ],
      },
    );
    mount();
    await userEvent.click(send());
    await userEvent.click(screen.getByRole("button", { name: "Send it" }));
    expect(state.respond).toHaveBeenCalledWith("round-1", undefined);
  });

  it("says a comment that is too long in the server's sentence, without cutting it", async () => {
    mount();
    await userEvent.click(comment());
    await userEvent.paste("y".repeat(4001));
    expect(screen.getByText("Keep it to 4000 characters.")).toBeInTheDocument();
    expect(comment()).toHaveValue("y".repeat(4001));
    await userEvent.click(send());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks first and says it cannot be changed, then ends on what was done with what is next", async () => {
    mount();
    await userEvent.type(comment(), "  My side of it.  ");
    await userEvent.click(send());
    expect(
      screen.getByRole("heading", { name: "Send this to HR?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("You cannot change it after you send it."),
    ).toBeInTheDocument();
    expect(state.respond).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Send it" }));
    expect(state.respond).toHaveBeenCalledWith("round-1", "My side of it.");
    await waitFor(() => expect(state.reload).toHaveBeenCalled());
    expect(
      await screen.findByRole("heading", { name: "Sent to HR" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Write your self-appraisal" }),
    ).toHaveAttribute("href", "/performance/reviews/next-1/answer");
  });

  it("shows the server's own sentence when it refuses, and keeps what was typed", async () => {
    state.respond.mockRejectedValue(
      new ApiError(
        409,
        "conflict",
        "That request is not waiting for an answer any more.",
      ),
    );
    mount();
    await userEvent.type(comment(), "My side of it.");
    await userEvent.click(send());
    await userEvent.click(screen.getByRole("button", { name: "Send it" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /not waiting for an answer any more/,
    );
    expect(comment()).toHaveValue("My side of it.");
  });

  it("attaches a file as soon as it is chosen, and reads the request again so it shows", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "Attach a file" }),
    );
    expect(state.addFile).toHaveBeenCalledWith("round-1", {
      filename: "scan.pdf",
      contentBase64: "AAAA",
    });
    await waitFor(() => expect(state.reload).toHaveBeenCalled());
  });

  it("can take a draft file off while it is still theirs, and only then", () => {
    state.detail = detail(
      {
        can: {
          respond: true,
          addFile: true,
          removeFile: true,
          forward: false,
          sendAgain: false,
          close: false,
        },
      },
      {
        files: [
          {
            id: "f1",
            filename: "scan.pdf",
            contentType: "application/pdf",
            sizeBytes: 100,
          },
        ],
      },
    );
    mount();
    expect(
      screen.getByRole("button", { name: "Remove scan.pdf" }),
    ).toBeInTheDocument();
  });

  it("offers no picker once the files are all there is room for", () => {
    state.detail = detail(
      {
        can: {
          respond: true,
          addFile: false,
          removeFile: true,
          forward: false,
          sendAgain: false,
          close: false,
        },
      },
      {
        files: [
          {
            id: "f1",
            filename: "a.pdf",
            contentType: "application/pdf",
            sizeBytes: 100,
          },
          {
            id: "f2",
            filename: "b.pdf",
            contentType: "application/pdf",
            sizeBytes: 100,
          },
        ],
      },
    );
    mount();
    expect(
      screen.queryByRole("button", { name: "Attach a file" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("a.pdf")).toBeInTheDocument();
    expect(screen.getByText("b.pdf")).toBeInTheDocument();
  });
});

describe("after it is sent", () => {
  it("shows what they sent, read only, with the files, and no box to write in", () => {
    state.detail = detail(
      {
        can: {
          respond: false,
          addFile: false,
          removeFile: false,
          forward: false,
          sendAgain: false,
          close: false,
        },
      },
      {
        status: "RETURNED",
        statusLabel: "With HR",
        open: false,
        response: {
          comment: "My side of it.",
          respondedAt: "2026-12-03T10:00:00.000Z",
        },
        files: [
          {
            id: "f1",
            filename: "scan.pdf",
            contentType: "application/pdf",
            sizeBytes: 100,
          },
        ],
      },
    );
    mount();
    expect(screen.getByText("My side of it.")).toBeInTheDocument();
    expect(screen.getByText("Sent 3 Dec 2026")).toBeInTheDocument();
    expect(screen.getByText("scan.pdf")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Send to HR" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("With HR")).toBeInTheDocument();
  });

  it("says nothing more is needed when HR closed it before they answered", () => {
    state.detail = detail(
      {
        can: {
          respond: false,
          addFile: false,
          removeFile: false,
          forward: false,
          sendAgain: false,
          close: false,
        },
      },
      { status: "CLOSED", statusLabel: "Closed", open: false },
    );
    mount();
    expect(screen.getByText("Closed")).toBeInTheDocument();
    expect(
      screen.getByText(/nothing more is needed from you/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});

describe("when it is not the person reading it", () => {
  it("sends HR to the appraisal and draws no form", () => {
    state.detail = detail({ reader: "HR" }, { reviewId: "rev-9" });
    mount();
    expect(
      screen.getByText("This request is read on the appraisal it belongs to."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open the appraisal" }),
    ).toHaveAttribute("href", "/performance/reviews/rev-9");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});

describe("what is not there", () => {
  it("says so plainly while there is no server, and offers nothing", () => {
    state.unavailable = true;
    state.detail = null;
    mount();
    expect(
      screen.getByText("Sending an appraisal to the employee needs the API"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("says a request that could not be read could not be read, and never an empty form", () => {
    state.detail = null;
    mount();
    expect(
      screen.getByText("This request could not be read here."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
