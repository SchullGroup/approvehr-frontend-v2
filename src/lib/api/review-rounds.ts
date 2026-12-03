"use client";

import { request } from "@/lib/api/client";
import { fetchBinary } from "@/lib/api/download";

/**
 * HR sends a manager's appraisal to the person it is about, for a response, and it comes back to HR.
 *
 * The wire layer and the words. Read `docs/backend/send-to-employee-handover.md` in `approvehr-backend`
 * for the routes. **Nothing here works out a rule**: who may do what, whether a send is open, how many
 * rounds a company allows and every refusal are the server's, and arrive as it wrote them.
 *
 * ## One round, four readers
 *
 * A round is read by HR (everything), by the person it is about (their own note, response and files),
 * by the review's author (only a round HR forwarded, and the response only if HR chose to show it) and
 * by nobody else. The server sends each reader the fields that are theirs and **leaves the others
 * out**, so a field that is not there is not the reader's to read: it is never drawn as empty, never
 * as zero, and never inferred.
 *
 * ## Absent is not none
 *
 * - `can` is the server's list of what HR may do next. It is `null` for every other reader, and a
 *   screen offers nothing from it.
 * - `rating` is the figure the person was shown. `null` means they were not shown one.
 * - A list the server did not send is `null`, and is never "no rounds".
 * - An answer this side cannot read is `null` for the whole read, and a screen draws nothing.
 *
 * ## A file is a click, and a name stays in its row
 *
 * The bytes need the bearer token and every open is written to the audit trail **before** the bytes are
 * served, so a file is fetched inside a click, never on render and never as a prefetch. A file's name is
 * the person's own and is drawn in the file list and nowhere else.
 */

export type RoundStatus =
  "WITH_EMPLOYEE" | "RETURNED" | "FORWARDED" | "SENT_AGAIN" | "CLOSED";

/** Who the server took the caller to be for a round. */
export type RoundReader = "HR" | "MANAGER" | "EMPLOYEE" | "OTHER";

export type ApiRoundFile = {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
};

export type ApiRoundResponse = {
  /** The person's words, or `null` when they attached files and wrote nothing. */
  comment: string | null;
  respondedAt: string;
};

export type ApiRoundDecision = {
  at: string | null;
  byName: string | null;
  /** For a forward: whether the author is shown the response. `null` on every other outcome. */
  managerSeesResponse: boolean | null;
  note: string | null;
};

export type ApiRound = {
  id: string;
  /** HR only: the appraisal it belongs to. */
  reviewId: string | null;
  number: number;
  /** The one identifier a notice carries: `RR-4F2A91`. */
  reference: string;
  /** What the round is doing, in the server's words for this reader. */
  statusLabel: string;
  status: RoundStatus | null;
  /** Whether anything is waiting on somebody. */
  open: boolean;
  /** HR and the person: when it was sent. */
  sentAt: string | null;
  /** HR only. */
  sentByName: string | null;
  /** HR's note to the person. Not sent to the author. */
  note: string | null;
  /** HR only: whether the person was shown the manager's rating. */
  showRating: boolean | null;
  /** The figure the person was shown, or `null` when they were not shown one. */
  rating: number | null;
  /** The scale it was out of, for the person. */
  ratingMax: number | null;
  /** HR only. */
  holdScore: boolean | null;
  /** HR only: the server's sentence while the score is held. */
  holdSentence: string | null;
  response: ApiRoundResponse | null;
  files: ApiRoundFile[];
  decision: ApiRoundDecision | null;
};

export type RoundCan = {
  send: boolean;
  sendAgain: boolean;
  forward: boolean;
  close: boolean;
};

export type ApiReviewRounds = {
  reviewId: string;
  reader: RoundReader;
  /** HR only. */
  limit: number | null;
  used: number | null;
  openRoundId: string | null;
  /** HR only: what may be done next. `null` for every other reader. */
  can: RoundCan | null;
  /** HR only: why Send is not open, in the server's sentence. */
  sendBlockedBy: string | null;
  rounds: ApiRound[];
};

export type RoundLimits = {
  commentMax: number;
  files: number;
  fileBytes: number;
  types: string[];
};

export type ApiRoundDetail = {
  round: ApiRound;
  reader: RoundReader;
  period: {
    cycleId: string;
    cycleName: string;
    periodStart: string | null;
    periodEnd: string | null;
    subjectName: string | null;
  };
  limits: RoundLimits;
  can: {
    respond: boolean;
    addFile: boolean;
    removeFile: boolean;
    forward: boolean;
    sendAgain: boolean;
    close: boolean;
  };
};

/** One request waiting on the person, for the Overview. */
export type ApiMyRound = {
  id: string;
  number: number;
  reference: string;
  cycleId: string;
  cycleName: string;
  sentAt: string;
};

export type SendRoundBody = {
  note: string;
  showRating: boolean;
  holdScore: boolean;
};

export type ForwardRoundBody = {
  managerSeesResponse: boolean;
  note?: string;
};

/* -------------------------------------------------------------------------- */
/* The limits and the words. The server enforces every one of them.            */
/* -------------------------------------------------------------------------- */

/** HR's note to the person, in characters. */
export const ROUND_NOTE_MIN = 10;
export const ROUND_NOTE_MAX = 1000;
/** The person's comment, in characters: the same as a written answer. */
export const ROUND_COMMENT_MAX = 4000;
/** Files on one response, and the size of each. */
export const ROUND_FILES = 2;
export const ROUND_FILE_BYTES = 10 * 1024 * 1024;
/** What the file picker offers. The server reads the bytes and has the last word. */
export const ROUND_FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.docx";

/** The server's own sentences for the two lengths, so a counter and a refusal say the same thing. */
export const roundNoteProblem = (text: string): string | null => {
  const length = text.trim().length;
  if (length === 0) return null;
  if (length < ROUND_NOTE_MIN) {
    return `Write at least ${String(ROUND_NOTE_MIN)} characters, so the person knows what you are asking.`;
  }
  if (length > ROUND_NOTE_MAX) {
    return `Keep it to ${String(ROUND_NOTE_MAX)} characters.`;
  }
  return null;
};

export const roundCommentProblem = (
  text: string,
  max: number = ROUND_COMMENT_MAX,
): string | null =>
  text.trim().length > max ? `Keep it to ${String(max)} characters.` : null;

/** `1.2 MB`, `340 KB`. */
export function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

/* -------------------------------------------------------------------------- */
/* Reading what the server sent                                                */
/* -------------------------------------------------------------------------- */

type Raw = Record<string, unknown>;

const obj = (value: unknown): Raw =>
  value && typeof value === "object" ? (value as Raw) : {};
const str = (value: unknown): string | null =>
  typeof value === "string" ? value : null;
const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const bool = (value: unknown): boolean | null =>
  typeof value === "boolean" ? value : null;
const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? (value as unknown[]) : [];

const STATUSES: readonly RoundStatus[] = [
  "WITH_EMPLOYEE",
  "RETURNED",
  "FORWARDED",
  "SENT_AGAIN",
  "CLOSED",
];

const READERS: readonly RoundReader[] = ["HR", "MANAGER", "EMPLOYEE", "OTHER"];

/** One file, picked by name. A file with no id or no name is not one. */
export function toRoundFile(raw: unknown): ApiRoundFile | null {
  const row = obj(raw);
  const id = str(row["id"]);
  const filename = str(row["filename"]);
  if (id === null || id === "" || filename === null) return null;
  return {
    id,
    filename,
    contentType: str(row["contentType"]) ?? "",
    sizeBytes: num(row["sizeBytes"]) ?? 0,
  };
}

/** One round. `null` when it is not one: it has no id, no number or no reference to quote. */
export function toRound(raw: unknown): ApiRound | null {
  const row = obj(raw);
  const id = str(row["id"]);
  const number = num(row["number"]);
  const reference = str(row["reference"]);
  if (id === null || id === "" || number === null || reference === null) {
    return null;
  }
  const status = STATUSES.find((one) => one === row["status"]) ?? null;
  const responseRaw = row["response"];
  const response =
    responseRaw && typeof responseRaw === "object"
      ? {
          comment: str(obj(responseRaw)["comment"]),
          respondedAt: str(obj(responseRaw)["respondedAt"]) ?? "",
        }
      : null;
  const decisionRaw = row["decision"];
  const decision =
    decisionRaw && typeof decisionRaw === "object"
      ? {
          at: str(obj(decisionRaw)["at"]),
          byName: str(obj(decisionRaw)["byName"]),
          managerSeesResponse: bool(obj(decisionRaw)["managerSeesResponse"]),
          note: str(obj(decisionRaw)["note"]),
        }
      : null;
  return {
    id,
    reviewId: str(row["reviewId"]),
    number,
    reference,
    statusLabel: str(row["statusLabel"]) ?? "",
    status,
    open: row["open"] === true,
    sentAt: str(row["sentAt"]),
    sentByName: str(row["sentByName"]),
    note: str(row["note"]),
    showRating: bool(row["showRating"]),
    rating: num(row["rating"]),
    ratingMax: num(row["ratingMax"]),
    holdScore: bool(row["holdScore"]),
    holdSentence: str(row["holdSentence"]),
    response,
    files: list(row["files"]).flatMap((one) => toRoundFile(one) ?? []),
    decision,
  };
}

const toCan = (raw: unknown): RoundCan | null => {
  if (!raw || typeof raw !== "object") return null;
  const row = obj(raw);
  return {
    send: row["send"] === true,
    sendAgain: row["sendAgain"] === true,
    forward: row["forward"] === true,
    close: row["close"] === true,
  };
};

/** The rounds of one review. `null` for an answer this side cannot read. */
export function toReviewRounds(raw: unknown): ApiReviewRounds | null {
  const row = obj(raw);
  const reviewId = str(row["reviewId"]);
  const reader = READERS.find((one) => one === row["reader"]);
  if (
    reviewId === null ||
    reader === undefined ||
    !Array.isArray(row["rounds"])
  ) {
    return null;
  }
  return {
    reviewId,
    reader,
    limit: num(row["limit"]),
    used: num(row["used"]),
    openRoundId: str(row["openRoundId"]),
    can: toCan(row["can"]),
    sendBlockedBy: str(row["sendBlockedBy"]),
    rounds: list(row["rounds"]).flatMap((one) => toRound(one) ?? []),
  };
}

export function toRoundDetail(raw: unknown): ApiRoundDetail | null {
  const row = obj(raw);
  const round = toRound(row["round"]);
  const reader = READERS.find((one) => one === row["reader"]);
  if (round === null || reader === undefined) return null;
  const period = obj(row["period"]);
  const limits = obj(row["limits"]);
  const can = obj(row["can"]);
  return {
    round,
    reader,
    period: {
      cycleId: str(period["cycleId"]) ?? "",
      cycleName: str(period["cycleName"]) ?? "",
      periodStart: str(period["periodStart"]),
      periodEnd: str(period["periodEnd"]),
      subjectName: str(period["subjectName"]),
    },
    limits: {
      commentMax: num(limits["commentMax"]) ?? ROUND_COMMENT_MAX,
      files: num(limits["files"]) ?? ROUND_FILES,
      fileBytes: num(limits["fileBytes"]) ?? ROUND_FILE_BYTES,
      types: list(limits["types"]).flatMap((one) =>
        typeof one === "string" ? [one] : [],
      ),
    },
    can: {
      respond: can["respond"] === true,
      addFile: can["addFile"] === true,
      removeFile: can["removeFile"] === true,
      forward: can["forward"] === true,
      sendAgain: can["sendAgain"] === true,
      close: can["close"] === true,
    },
  };
}

export function toMyRounds(raw: unknown): ApiMyRound[] | null {
  const row = obj(raw);
  if (!Array.isArray(row["rounds"])) return null;
  return list(row["rounds"]).flatMap((one) => {
    const item = obj(one);
    const id = str(item["id"]);
    const number = num(item["number"]);
    const reference = str(item["reference"]);
    if (id === null || number === null || reference === null) return [];
    return [
      {
        id,
        number,
        reference,
        cycleId: str(item["cycleId"]) ?? "",
        cycleName: str(item["cycleName"]) ?? "",
        sentAt: str(item["sentAt"]) ?? "",
      },
    ];
  });
}

/* -------------------------------------------------------------------------- */
/* The calls                                                                    */
/* -------------------------------------------------------------------------- */

const base = "/performance";

export const reviewRoundsApi = {
  /** The rounds of one review, as the caller may see them. */
  forReview: async (
    reviewId: string,
    signal?: AbortSignal,
  ): Promise<ApiReviewRounds | null> =>
    toReviewRounds(
      await request<unknown>(`${base}/reviews/${reviewId}/rounds`, {
        ...(signal ? { signal } : {}),
      }),
    ),

  /** One round, for the page that reads it. */
  read: async (
    roundId: string,
    signal?: AbortSignal,
  ): Promise<ApiRoundDetail | null> =>
    toRoundDetail(
      await request<unknown>(`${base}/review-rounds/${roundId}`, {
        ...(signal ? { signal } : {}),
      }),
    ),

  /** What is waiting on the caller. `null` for an answer this side cannot read. */
  mine: async (signal?: AbortSignal): Promise<ApiMyRound[] | null> =>
    toMyRounds(
      await request<unknown>(`${base}/review-rounds/mine`, {
        ...(signal ? { signal } : {}),
      }),
    ),

  /** HR sends a manager review to the person it is about. */
  send: async (
    reviewId: string,
    body: SendRoundBody,
  ): Promise<ApiRound | null> =>
    toRound(
      await request<unknown>(`${base}/reviews/${reviewId}/send-to-employee`, {
        method: "POST",
        body,
      }),
    ),

  sendAgain: async (
    roundId: string,
    body: SendRoundBody,
  ): Promise<ApiRound | null> =>
    toRound(
      await request<unknown>(`${base}/review-rounds/${roundId}/send-again`, {
        method: "POST",
        body,
      }),
    ),

  forward: async (
    roundId: string,
    body: ForwardRoundBody,
  ): Promise<ApiRound | null> =>
    toRound(
      await request<unknown>(`${base}/review-rounds/${roundId}/forward`, {
        method: "POST",
        body,
      }),
    ),

  close: async (roundId: string, note?: string): Promise<ApiRound | null> =>
    toRound(
      await request<unknown>(`${base}/review-rounds/${roundId}/close`, {
        method: "POST",
        body: note === undefined ? {} : { note },
      }),
    ),

  /** The person sends their response. The files were added one at a time before. */
  respond: async (
    roundId: string,
    comment?: string,
  ): Promise<ApiRound | null> =>
    toRound(
      await request<unknown>(`${base}/review-rounds/${roundId}/respond`, {
        method: "POST",
        body: comment === undefined ? {} : { comment },
      }),
    ),

  addFile: async (
    roundId: string,
    body: { filename: string; contentBase64: string },
  ): Promise<ApiRoundFile | null> =>
    toRoundFile(
      await request<unknown>(`${base}/review-rounds/${roundId}/files`, {
        method: "POST",
        body,
      }),
    ),

  removeFile: async (roundId: string, fileId: string): Promise<void> => {
    await request<unknown>(`${base}/review-rounds/${roundId}/files/${fileId}`, {
      method: "DELETE",
    });
  },

  /**
   * The bytes of one file. **Call this from a click and nowhere else**: the server writes an audit
   * entry before it serves them and serves nothing if it cannot.
   */
  fileContent: (roundId: string, fileId: string) =>
    fetchBinary(
      `${base}/review-rounds/${roundId}/files/${fileId}/content`,
      "response",
      "bin",
    ),
};
