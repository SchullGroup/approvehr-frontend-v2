import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CorrectionOutcome,
  MyAttendanceHistoryPanel,
} from "@/app/(app)/people/attendance/my-attendance-history";
import { ApiError } from "@/lib/api/client";
import type { ApiCorrectionRequest, ApiHistoryRow } from "@/lib/api/attendance";

/**
 * What an employee sees about a correction they asked for.
 *
 * Until now the screen said "Correction pending" and nothing else: a request
 * that was approved, declined or taken back simply stopped being mentioned, so
 * the reason the approver wrote (the one thing a refused employee needs) was
 * never shown, and a request raised by mistake could not be taken back.
 *
 * The store is mocked at its seam, so these pin what the panel does with what
 * the API says: the latest request per day wins, a refusal shows its reason, a
 * waiting one can be withdrawn and the screen says what happened, and somebody
 * who can decide corrections is told another person will decide theirs.
 */

const day = (
  date: string,
  over: Partial<ApiHistoryRow> = {},
): ApiHistoryRow => ({
  date,
  status: "LATE",
  clockIn: "09:30",
  clockOut: "17:00",
  lateByMinutes: 75,
  earlyByMinutes: 0,
  workLocation: null,
  leave: null,
  correctionNote: null,
  ...over,
});

const request = (
  over: Partial<ApiCorrectionRequest> & Pick<ApiCorrectionRequest, "id">,
): ApiCorrectionRequest => ({
  employeeId: "e1",
  workDate: "2026-06-10",
  requestedAt: "2026-06-11T08:00:00.000Z",
  clockInBefore: "09:30",
  clockOutBefore: "17:00",
  clockInAfter: "08:00",
  clockOutAfter: null,
  reason: "My phone died and I clocked in late by mistake.",
  status: "PENDING",
  decidedAt: null,
  decisionNote: null,
  ...over,
});

const current = vi.hoisted(() => ({
  rows: [] as unknown[],
  requests: [] as unknown[],
  can: new Set<string>(),
  reload: vi.fn(),
  requestCorrection: vi.fn(),
  withdrawCorrection: vi.fn(),
}));

vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => current.can.has(permission),
  usePermissions: () => ({ can: () => false, loading: false }),
}));
vi.mock("@/lib/store/attendance", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/store/attendance")>();
  return {
    ...real,
    useAttendanceHistory: () => ({
      rows: current.rows,
      loading: false,
      error: null,
      from: "",
      to: "",
      source: "api",
      reload: vi.fn(),
    }),
    useMyCorrections: () => ({
      requests: current.requests,
      loading: false,
      error: null,
      available: true,
      reload: current.reload,
    }),
    useCorrectionActions: () => ({
      editable: true,
      requestCorrection: current.requestCorrection,
      withdrawCorrection: current.withdrawCorrection,
    }),
  };
});

beforeEach(() => {
  current.rows = [];
  current.requests = [];
  current.can = new Set();
  current.reload.mockReset();
  current.requestCorrection.mockReset();
  current.withdrawCorrection.mockReset();
});

const panel = () => render(<MyAttendanceHistoryPanel />);

/** Opens a day's menu and says what is in it. */
const menuFor = async (day: string) => {
  await userEvent.click(
    within(row(day)).getByRole("button", { name: `Actions for ${day}` }),
  );
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
};

const choose = async (day: string, name: string) => {
  await menuFor(day);
  await userEvent.click(screen.getByRole("menuitem", { name }));
};

const ASK = "Ask for a correction";
const WITHDRAW = "Withdraw your request";

/** The phone list and the table both render; the table is the one with rows named by date. */
const row = (name: RegExp | string) =>
  screen
    .getAllByRole("row")
    .find((tr) =>
      typeof name === "string"
        ? tr.textContent?.includes(name)
        : name.test(tr.textContent ?? ""),
    )!;

describe("the outcome of a correction", () => {
  it("shows a refusal with the reason the approver gave, and still lets them ask again", async () => {
    current.rows = [day("2026-06-10")];
    current.requests = [
      request({
        id: "r1",
        status: "DECLINED",
        decisionNote: "The gate log shows 9:30.",
      }),
    ];
    panel();

    const tr = row("10 Jun");
    expect(within(tr).getByText("Correction declined")).toBeTruthy();
    expect(within(tr).getByText(/The gate log shows 9:30\./)).toBeTruthy();
    expect(within(tr).getByText(/Reason:/)).toBeTruthy();
    expect(within(tr).queryByText("Correction pending")).toBeNull();
    expect(await menuFor("10 Jun")).toEqual([ASK]);
  });

  it("shows an approval, with the note when there is one", () => {
    current.rows = [day("2026-06-10")];
    current.requests = [
      request({
        id: "r1",
        status: "APPROVED",
        decisionNote: "Checked against the gate log.",
      }),
    ];
    panel();

    const tr = row("10 Jun");
    expect(within(tr).getByText("Correction approved")).toBeTruthy();
    expect(within(tr).getByText(/Checked against the gate log\./)).toBeTruthy();
  });

  it("says a request was withdrawn without quoting the server's own line as a person's words", () => {
    current.rows = [day("2026-06-10")];
    current.requests = [
      request({
        id: "r1",
        status: "WITHDRAWN",
        decisionNote: "Withdrawn by the person who asked.",
      }),
    ];
    panel();

    const tr = row("10 Jun");
    expect(within(tr).getByText("You withdrew this request.")).toBeTruthy();
    expect(
      within(tr).queryByText(/Withdrawn by the person who asked/),
    ).toBeNull();
    expect(within(tr).queryByText("Correction declined")).toBeNull();
  });

  it("shows only the newest request for a day, so a replaced one never hides a waiting one", () => {
    current.rows = [day("2026-06-10")];
    /* Newest first, as the API sends them: a waiting request, then the one it replaced. */
    current.requests = [
      request({
        id: "new",
        status: "PENDING",
        requestedAt: "2026-06-12T08:00:00.000Z",
      }),
      request({
        id: "old",
        status: "WITHDRAWN",
        decisionNote: "Replaced by a newer request for the same day.",
      }),
    ];
    panel();

    const tr = row("10 Jun");
    expect(within(tr).getByText("Correction pending")).toBeTruthy();
    expect(within(tr).queryByText("You withdrew this request.")).toBeNull();
  });

  it("says nothing about a day nobody asked about, and offers the way to ask", async () => {
    current.rows = [day("2026-06-10"), day("2026-06-11")];
    current.requests = [
      request({ id: "r1", workDate: "2026-06-10", status: "APPROVED" }),
    ];
    panel();

    const other = row("11 Jun");
    expect(within(other).queryByText(/Correction/)).toBeNull();
    expect(await menuFor("11 Jun")).toEqual([ASK]);
  });

  it("CorrectionOutcome renders nothing for a request still waiting", () => {
    const { container } = render(
      <CorrectionOutcome request={{ status: "PENDING", decisionNote: null }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("withdrawing", () => {
  it("offers to withdraw a waiting request, and not to ask again", async () => {
    current.rows = [day("2026-06-10")];
    current.requests = [request({ id: "r1" })];
    panel();

    const tr = row("10 Jun");
    expect(within(tr).getByText("Correction pending")).toBeTruthy();
    expect(await menuFor("10 Jun")).toEqual([WITHDRAW]);
  });

  it("sends the request's id", async () => {
    current.rows = [day("2026-06-10")];
    current.requests = [request({ id: "r-77" })];
    current.withdrawCorrection.mockResolvedValue(
      request({ id: "r-77", status: "WITHDRAWN" }),
    );
    panel();

    await choose("10 Jun", WITHDRAW);

    expect(current.withdrawCorrection).toHaveBeenCalledTimes(1);
    expect(current.withdrawCorrection).toHaveBeenCalledWith("r-77");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the server's sentence when somebody decided it first, and asks the list again", async () => {
    current.rows = [day("2026-06-10")];
    current.requests = [request({ id: "r1" })];
    current.withdrawCorrection.mockRejectedValue(
      new ApiError(409, "conflict", "That was already approved."),
    );
    panel();

    await choose("10 Jun", WITHDRAW);

    /* On the day it was about, in the table and in the phone list. */
    const [said] = await screen.findAllByRole("alert");
    expect(said).toHaveTextContent("That was already approved.");
    expect(within(row("10 Jun")).getByRole("alert")).toBeTruthy();
    await waitFor(() => expect(current.reload).toHaveBeenCalled());
  });
});

describe("a request from somebody who can decide corrections", () => {
  const open = async () => {
    current.rows = [day("2026-06-10")];
    panel();
    await choose("10 Jun", ASK);
    return screen.getByRole("dialog");
  };

  it("tells them somebody else decides, and sends it as 'Send'", async () => {
    current.can = new Set(["EDIT_RECORDS"]);
    const dialog = await open();
    expect(
      within(dialog).getByText(/Somebody else in HR decides/),
    ).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Send" })).toBeTruthy();
    expect(
      within(dialog).queryByRole("button", { name: "Send to HR" }),
    ).toBeNull();
  });

  it("keeps the ordinary wording for everybody else", async () => {
    const dialog = await open();
    expect(
      within(dialog).getByText(/HR decides\. Nothing changes until they agree/),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole("button", { name: "Send to HR" }),
    ).toBeTruthy();
  });
});

describe("the form leaves the order of the two times to the server", () => {
  /* On a night shift a clock-out that reads earlier than the clock-in is the
     next morning, and a history row does not say which kind of day it was, so
     the form cannot refuse it first. The server knows, and says the same words
     it always did on a day that is not one. */
  it("sends a clock-out earlier than the clock-in, and shows the server's refusal", async () => {
    current.rows = [day("2026-06-10", { clockIn: "09:30", clockOut: "17:00" })];
    current.requestCorrection.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "The clock-out (07:00) is earlier than the clock-in (09:30). Check the times.",
      ),
    );
    panel();
    await choose("10 Jun", ASK);
    const dialog = screen.getByRole("dialog");

    const clockOut = within(dialog).getByLabelText("Clock out should be");
    await userEvent.clear(clockOut);
    await userEvent.type(clockOut, "07:00");
    await userEvent.type(
      within(dialog).getByRole("textbox"),
      "I left at seven in the morning, not the evening.",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send to HR" }),
    );

    expect(
      await within(dialog).findByText(
        /The clock-out \(07:00\) is earlier than the clock-in \(09:30\)/,
      ),
    ).toBeTruthy();
    expect(current.requestCorrection).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-06-10", clockOut: "07:00" }),
    );
  });

  it("sends a night shift's clock-out the next morning", async () => {
    current.rows = [day("2026-06-10", { clockIn: "22:03", clockOut: null })];
    current.requestCorrection.mockResolvedValue(request({ id: "r2" }));
    panel();
    await choose("10 Jun", ASK);
    const dialog = screen.getByRole("dialog");

    await userEvent.type(
      within(dialog).getByLabelText("Clock out should be"),
      "06:01",
    );
    await userEvent.type(
      within(dialog).getByRole("textbox"),
      "I forgot to clock out when I left at six.",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send to HR" }),
    );

    await waitFor(() =>
      expect(current.requestCorrection).toHaveBeenCalledWith(
        expect.objectContaining({ date: "2026-06-10", clockOut: "06:01" }),
      ),
    );
  });

  it("sends a sensible change, with only the side that changed", async () => {
    current.rows = [day("2026-06-10", { clockIn: "09:30", clockOut: "17:00" })];
    current.requestCorrection.mockResolvedValue(request({ id: "r1" }));
    panel();
    await choose("10 Jun", ASK);
    const dialog = screen.getByRole("dialog");

    const clockIn = within(dialog).getByLabelText("Clock in should be");
    await userEvent.clear(clockIn);
    await userEvent.type(clockIn, "08:00");
    await userEvent.type(
      within(dialog).getByRole("textbox"),
      "My phone died and I clocked in late.",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send to HR" }),
    );

    expect(current.requestCorrection).toHaveBeenCalledWith({
      date: "2026-06-10",
      clockIn: "08:00",
      reason: "My phone died and I clocked in late.",
    });
  });
});

/* The app closes a forgotten day at the end of its hours, so every one said 17:00
   and read as somebody leaving on the dot. */
describe("a day the app closed", () => {
  it("says so beside the time, and says nothing on a day they clocked out of", () => {
    current.rows = [
      day("2026-06-10", { clockOutByApp: true }),
      day("2026-06-09"),
    ];
    panel();
    const [closed, own] = within(screen.getByRole("table"))
      .getAllByRole("row")
      .slice(1);
    expect(closed).toHaveTextContent("17:00Closed by the app");
    expect(own).toHaveTextContent("17:00");
    expect(own).not.toHaveTextContent("Closed by the app");
  });

  it("says it on a phone too", () => {
    current.rows = [day("2026-06-10", { clockOutByApp: true })];
    panel();
    expect(screen.getByRole("listitem")).toHaveTextContent("Closed by the app");
  });
});
