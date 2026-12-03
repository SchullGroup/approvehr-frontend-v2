import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * HR sends a manager's appraisal to the person it is about, over the wire.
 *
 * What is proved: each reader's round is read by the names the server uses and nothing else is picked
 * up (a task title or a stray field is not carried); an absent field stays absent and is never turned
 * into a zero, an empty list or an "off"; `can` is the server's and is `null` for anybody who is not HR;
 * anything this side cannot read is `null`; the limits and the two lengths are the server's; and every
 * request goes to the address the contract note gives.
 */

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", () => ({ request }));
const fetchBinary = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/download", () => ({ fetchBinary }));

const {
  ROUND_COMMENT_MAX,
  ROUND_FILES,
  ROUND_FILE_ACCEPT,
  ROUND_FILE_BYTES,
  ROUND_NOTE_MAX,
  ROUND_NOTE_MIN,
  fileSize,
  reviewRoundsApi,
  roundCommentProblem,
  roundNoteProblem,
  toMyRounds,
  toReviewRounds,
  toRound,
  toRoundDetail,
  toRoundFile,
} = await import("@/lib/api/review-rounds");

const file = (over: Record<string, unknown> = {}) => ({
  id: "f1",
  filename: "evidence.pdf",
  contentType: "application/pdf",
  sizeBytes: 2048,
  ...over,
});

/** The round as HR reads it. */
const hrRound = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  reviewId: "rev1",
  number: 1,
  reference: "RR-4F2A91",
  status: "RETURNED",
  statusLabel: "Back with HR",
  open: true,
  sentAt: "2026-12-02T09:00:00.000Z",
  sentByName: "Hira Tester",
  note: "Please explain how this rating was reached for you.",
  showRating: true,
  rating: 2,
  holdScore: true,
  holdSentence: "Held out of the score.",
  response: {
    comment: "In my own words.",
    respondedAt: "2026-12-03T10:00:00.000Z",
  },
  files: [file()],
  decision: null,
  ...over,
});

beforeEach(() => vi.clearAllMocks());

describe("a round", () => {
  it("is read by the names the server uses, for HR", () => {
    expect(toRound(hrRound())).toEqual({
      id: "r1",
      reviewId: "rev1",
      number: 1,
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
      holdSentence: "Held out of the score.",
      response: {
        comment: "In my own words.",
        respondedAt: "2026-12-03T10:00:00.000Z",
      },
      files: [file()],
      decision: null,
    });
  });

  it("leaves absent what the server left out for this reader, and never invents it", () => {
    /* The person's view: no hold, no decision, no names, no review id. */
    const employee = toRound({
      id: "r1",
      number: 2,
      reference: "RR-AAAAAA",
      status: "WITH_EMPLOYEE",
      statusLabel: "Waiting for your response",
      open: true,
      sentAt: "2026-12-02T09:00:00.000Z",
      note: "A note.",
      rating: null,
      ratingMax: null,
      response: null,
      files: [],
    });
    expect(employee).toMatchObject({
      reviewId: null,
      sentByName: null,
      showRating: null,
      holdScore: null,
      holdSentence: null,
      decision: null,
      rating: null,
      response: null,
      files: [],
    });
  });

  it("does not carry a field it does not know: a title or a name that arrives anyway is dropped", () => {
    const round = toRound(
      hrRound({ title: "A task title", subjectName: "Somebody", secret: "x" }),
    );
    expect(JSON.stringify(round)).not.toContain("A task title");
    expect(JSON.stringify(round)).not.toContain("Somebody");
    expect(round).not.toHaveProperty("secret");
  });

  it("is not a round without an id, a number and a reference to quote", () => {
    expect(toRound({ ...hrRound(), id: "" })).toBeNull();
    expect(toRound({ ...hrRound(), number: undefined })).toBeNull();
    expect(toRound({ ...hrRound(), reference: undefined })).toBeNull();
    expect(toRound(null)).toBeNull();
    expect(toRound("r1")).toBeNull();
  });

  it("reads an unknown status as none, so a status this side does not know claims nothing", () => {
    expect(toRound(hrRound({ status: "SOMETHING_NEW" }))?.status).toBeNull();
  });

  it("reads a response with no comment as one with files and no words, never as no response", () => {
    expect(
      toRound(
        hrRound({
          response: { comment: null, respondedAt: "2026-12-03T10:00:00.000Z" },
        }),
      )?.response,
    ).toEqual({ comment: null, respondedAt: "2026-12-03T10:00:00.000Z" });
  });

  it("reads a forwarded decision with who is shown the response", () => {
    expect(
      toRound(
        hrRound({
          status: "FORWARDED",
          decision: {
            at: "2026-12-04T10:00:00.000Z",
            byName: "Hira Tester",
            managerSeesResponse: false,
            note: "Look again.",
          },
        }),
      )?.decision,
    ).toEqual({
      at: "2026-12-04T10:00:00.000Z",
      byName: "Hira Tester",
      managerSeesResponse: false,
      note: "Look again.",
    });
  });

  it("drops a file with no id or no name", () => {
    expect(toRoundFile(file({ id: "" }))).toBeNull();
    expect(toRoundFile({ id: "f2" })).toBeNull();
    expect(
      toRound(hrRound({ files: [file(), { id: "f2" }, "x"] }))?.files,
    ).toHaveLength(1);
  });
});

describe("the rounds of one review", () => {
  it("reads HR's, with what may be done next and why Send is closed", () => {
    expect(
      toReviewRounds({
        reviewId: "rev1",
        reader: "HR",
        limit: 2,
        used: 1,
        openRoundId: "r1",
        can: { send: false, sendAgain: true, forward: true, close: true },
        sendBlockedBy: "A sentence from the server.",
        rounds: [hrRound()],
      }),
    ).toMatchObject({
      reader: "HR",
      limit: 2,
      used: 1,
      openRoundId: "r1",
      can: { send: false, sendAgain: true, forward: true, close: true },
      sendBlockedBy: "A sentence from the server.",
    });
  });

  it("has no `can` for anybody who is not HR, and so offers nothing from it", () => {
    for (const reader of ["MANAGER", "EMPLOYEE", "OTHER"]) {
      const read = toReviewRounds({ reviewId: "rev1", reader, rounds: [] });
      expect(read?.can).toBeNull();
      expect(read?.limit).toBeNull();
      expect(read?.sendBlockedBy).toBeNull();
    }
  });

  it("is not a read when the reader, the review or the list is missing", () => {
    expect(toReviewRounds({ reader: "HR", rounds: [] })).toBeNull();
    expect(
      toReviewRounds({ reviewId: "rev1", reader: "SOMEBODY", rounds: [] }),
    ).toBeNull();
    expect(toReviewRounds({ reviewId: "rev1", reader: "HR" })).toBeNull();
    expect(toReviewRounds(null)).toBeNull();
  });

  it("reads an empty list as none, and a missing one as nothing known", () => {
    expect(
      toReviewRounds({ reviewId: "rev1", reader: "OTHER", rounds: [] })?.rounds,
    ).toEqual([]);
    expect(toReviewRounds({ reviewId: "rev1", reader: "OTHER" })).toBeNull();
  });
});

describe("one round, for the page that reads it", () => {
  it("reads the period, the limits and what the person may do", () => {
    const detail = toRoundDetail({
      round: hrRound(),
      reader: "EMPLOYEE",
      period: {
        cycleId: "c1",
        cycleName: "H2 2026",
        periodStart: "2026-07-01",
        periodEnd: "2026-12-31",
        subjectName: null,
      },
      limits: {
        commentMax: 4000,
        files: 2,
        fileBytes: 10485760,
        types: ["PDF", "JPEG"],
      },
      can: {
        respond: true,
        addFile: true,
        removeFile: false,
        forward: false,
        sendAgain: false,
        close: false,
      },
    });
    expect(detail).toMatchObject({
      reader: "EMPLOYEE",
      period: { cycleName: "H2 2026", subjectName: null },
      limits: {
        commentMax: 4000,
        files: 2,
        fileBytes: 10485760,
        types: ["PDF", "JPEG"],
      },
      can: { respond: true, addFile: true, removeFile: false },
    });
  });

  it("offers nothing the server did not say: a missing `can` is all false", () => {
    const detail = toRoundDetail({ round: hrRound(), reader: "EMPLOYEE" });
    expect(detail?.can).toEqual({
      respond: false,
      addFile: false,
      removeFile: false,
      forward: false,
      sendAgain: false,
      close: false,
    });
  });

  it("is not a read without a round or a reader", () => {
    expect(toRoundDetail({ reader: "EMPLOYEE" })).toBeNull();
    expect(toRoundDetail({ round: hrRound() })).toBeNull();
  });
});

describe("what is waiting on the person", () => {
  it("reads each request, and an empty list as none", () => {
    expect(
      toMyRounds({
        rounds: [
          {
            id: "r1",
            number: 1,
            reference: "RR-1",
            cycleId: "c1",
            cycleName: "H2",
            sentAt: "2026-12-02T09:00:00.000Z",
          },
          { id: "", number: 1 },
        ],
      }),
    ).toEqual([
      {
        id: "r1",
        number: 1,
        reference: "RR-1",
        cycleId: "c1",
        cycleName: "H2",
        sentAt: "2026-12-02T09:00:00.000Z",
      },
    ]);
    expect(toMyRounds({ rounds: [] })).toEqual([]);
  });

  it("is nothing known when the list is missing: never an empty list", () => {
    expect(toMyRounds({})).toBeNull();
    expect(toMyRounds(null)).toBeNull();
  });
});

describe("the limits and the words", () => {
  it("are the server's: a note of 10 to 1,000, a comment of 4,000, two files of 10 MB", () => {
    expect(ROUND_NOTE_MIN).toBe(10);
    expect(ROUND_NOTE_MAX).toBe(1000);
    expect(ROUND_COMMENT_MAX).toBe(4000);
    expect(ROUND_FILES).toBe(2);
    expect(ROUND_FILE_BYTES).toBe(10 * 1024 * 1024);
    expect(ROUND_FILE_ACCEPT).toBe(".pdf,.jpg,.jpeg,.png,.docx");
  });

  it("says a short and a long note in the server's own sentences, and nothing for a good one", () => {
    expect(roundNoteProblem("Why?")).toBe(
      "Write at least 10 characters, so the person knows what you are asking.",
    );
    expect(roundNoteProblem("x".repeat(1001))).toBe(
      "Keep it to 1000 characters.",
    );
    expect(roundNoteProblem("x".repeat(10))).toBeNull();
    expect(roundNoteProblem("x".repeat(1000))).toBeNull();
    /* Nothing typed yet is not a problem to shout about. */
    expect(roundNoteProblem("   ")).toBeNull();
  });

  it("counts a comment without its spaces, and never cuts it", () => {
    expect(roundCommentProblem("y".repeat(4001))).toBe(
      "Keep it to 4000 characters.",
    );
    expect(roundCommentProblem(`  ${"y".repeat(4000)}  `)).toBeNull();
    expect(roundCommentProblem("y".repeat(11), 10)).toBe(
      "Keep it to 10 characters.",
    );
  });

  it("says a size in the words people use", () => {
    expect(fileSize(2048)).toBe("2 KB");
    expect(fileSize(1)).toBe("1 KB");
    expect(fileSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});

describe("the requests", () => {
  it("send to the person: POST /performance/reviews/:id/send-to-employee with the note and both choices", async () => {
    request.mockResolvedValue(hrRound());
    const round = await reviewRoundsApi.send("rev1", {
      note: "A note to the person.",
      showRating: true,
      holdScore: false,
    });
    expect(request).toHaveBeenCalledWith(
      "/performance/reviews/rev1/send-to-employee",
      {
        method: "POST",
        body: {
          note: "A note to the person.",
          showRating: true,
          holdScore: false,
        },
      },
    );
    expect(round?.id).toBe("r1");
  });

  it("decide a round at its own address", async () => {
    request.mockResolvedValue(hrRound());
    await reviewRoundsApi.forward("r1", {
      managerSeesResponse: true,
      note: "Look again.",
    });
    await reviewRoundsApi.sendAgain("r1", {
      note: "Another go.",
      showRating: false,
      holdScore: true,
    });
    await reviewRoundsApi.close("r1", "Why.");
    await reviewRoundsApi.close("r1");
    expect(request.mock.calls).toEqual([
      [
        "/performance/review-rounds/r1/forward",
        {
          method: "POST",
          body: { managerSeesResponse: true, note: "Look again." },
        },
      ],
      [
        "/performance/review-rounds/r1/send-again",
        {
          method: "POST",
          body: { note: "Another go.", showRating: false, holdScore: true },
        },
      ],
      [
        "/performance/review-rounds/r1/close",
        { method: "POST", body: { note: "Why." } },
      ],
      ["/performance/review-rounds/r1/close", { method: "POST", body: {} }],
    ]);
  });

  it("answer, add a file and take it off at the round's address", async () => {
    request.mockResolvedValue(file());
    await reviewRoundsApi.addFile("r1", {
      filename: "a.pdf",
      contentBase64: "AAAA",
    });
    await reviewRoundsApi.removeFile("r1", "f1");
    request.mockResolvedValue(hrRound());
    await reviewRoundsApi.respond("r1", "My comment.");
    await reviewRoundsApi.respond("r1");
    expect(request.mock.calls).toEqual([
      [
        "/performance/review-rounds/r1/files",
        { method: "POST", body: { filename: "a.pdf", contentBase64: "AAAA" } },
      ],
      ["/performance/review-rounds/r1/files/f1", { method: "DELETE" }],
      [
        "/performance/review-rounds/r1/respond",
        { method: "POST", body: { comment: "My comment." } },
      ],
      ["/performance/review-rounds/r1/respond", { method: "POST", body: {} }],
    ]);
  });

  it("read the rounds of a review, one round and what is waiting", async () => {
    request.mockResolvedValue({
      reviewId: "rev1",
      reader: "OTHER",
      rounds: [],
    });
    await reviewRoundsApi.forReview("rev1");
    request.mockResolvedValue({ round: hrRound(), reader: "HR" });
    await reviewRoundsApi.read("r1");
    request.mockResolvedValue({ rounds: [] });
    await reviewRoundsApi.mine();
    expect(request.mock.calls.map((call) => call[0])).toEqual([
      "/performance/reviews/rev1/rounds",
      "/performance/review-rounds/r1",
      "/performance/review-rounds/mine",
    ]);
  });

  it("fetch a file from its own address, and only when asked", async () => {
    fetchBinary.mockResolvedValue({ filename: "a.pdf", blob: new Blob() });
    expect(fetchBinary).not.toHaveBeenCalled();
    await reviewRoundsApi.fileContent("r1", "f1");
    expect(fetchBinary).toHaveBeenCalledWith(
      "/performance/review-rounds/r1/files/f1/content",
      "response",
      "bin",
    );
  });

  it("claim nothing from an answer this side cannot read", async () => {
    request.mockResolvedValue("not an object");
    expect(await reviewRoundsApi.forReview("rev1")).toBeNull();
    expect(await reviewRoundsApi.read("r1")).toBeNull();
    expect(await reviewRoundsApi.mine()).toBeNull();
    expect(
      await reviewRoundsApi.send("rev1", {
        note: "x".repeat(10),
        showRating: false,
        holdScore: false,
      }),
    ).toBeNull();
  });
});
