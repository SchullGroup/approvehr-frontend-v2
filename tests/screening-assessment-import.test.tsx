import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  assessmentTemplate,
  parseScoreCell,
  readAssessmentText,
} from "@/lib/hiring/screening/assessment-file";
import type {
  AssessmentCheck,
  AssessmentHistory,
} from "@/lib/hiring/screening/model";
import { fakeGateway } from "./screening-helpers";

/**
 * Bringing a test's results in, and typing one result by hand.
 *
 * What these hold: the file's own headings are found whatever they are called, a
 * wrong file says which column is missing, nothing is saved before the check has
 * said how many rows can be and why the others cannot, every refusal is a sentence
 * on its row, there is no save button when there is nothing to save, a mark is read
 * with what it is out of, and what was saved is on the person's record with where it
 * came from.
 */

const current = { gateway: fakeGateway() };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/hiring/postings/demo-advert-req-01/assessment-scores",
}));
vi.mock("@/lib/hiring/screening/use-gateway", () => ({
  useScreeningGateway: () => current.gateway,
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: false, isLoading: false, user: null }),
  useOrgTimezone: () => "Africa/Lagos",
}));
let mayManage = true;
vi.mock("@/lib/permissions", () => ({
  useCan: () => mayManage,
  usePermissions: () => ({ can: () => true, loading: false }),
}));
const downloadCsv = vi.fn();
vi.mock("@/lib/csv", async (original) => {
  const real = await original<typeof import("@/lib/csv")>();
  return { ...real, downloadCsv: (...a: unknown[]) => downloadCsv(...a) };
});

const { AssessmentImportScreen } =
  await import("@/app/(app)/hiring/postings/[id]/assessment-scores/assessment-import-screen");
const { ScreeningCard } =
  await import("@/components/hiring/screening/screening-card");

const checkOf = (over: Partial<AssessmentCheck> = {}): AssessmentCheck => ({
  filename: "bootcamp.csv",
  token: "t",
  total: 4,
  usable: 2,
  refused: 2,
  replacing: 0,
  unchanged: 0,
  rows: [
    {
      row: 1,
      email: "ada@example.test",
      name: "Ada Okafor",
      score: 72,
      max: null,
      refusal: null,
      message: null,
      effect: "new",
    },
    {
      row: 2,
      email: "tunde@example.test",
      name: "Tunde Bello",
      score: 58.5,
      max: null,
      refusal: null,
      message: null,
      effect: "new",
    },
    {
      row: 3,
      email: "nobody@example.test",
      name: null,
      score: 40,
      max: null,
      refusal: "unmatched_email",
      message: "No applicant for this advert has that email.",
      effect: null,
    },
    {
      row: 4,
      email: "ada@example.test",
      name: null,
      score: 130,
      max: null,
      refusal: "out_of_range",
      message:
        "130 is over 100 and no maximum was given, so it cannot be read as a percentage.",
      effect: null,
    },
  ],
  ...over,
});

const file = (text: string, name = "bootcamp.csv") =>
  new File([text], name, { type: "text/csv" });

const open = () =>
  render(
    <ToastProvider>
      <AssessmentImportScreen id="demo-advert-req-01" />
    </ToastProvider>,
  );

/** The file has been checked and the report is on the page. */
const checkedFile = () =>
  screen.findByRole("button", { name: "Choose another file" });

const rowsUnder = (title: string) =>
  within(
    screen
      .getByRole("heading", { name: title })
      .closest("section") as HTMLElement,
  ).getAllByRole("listitem");

beforeEach(() => {
  mayManage = true;
  current.gateway = fakeGateway();
  current.gateway.assessment.check.mockImplementation(async () => checkOf());
  current.gateway.assessment.commit.mockImplementation(async () => ({
    saved: 2,
    unchanged: 0,
    refused: 2,
    movedBelow: 5,
  }));
  downloadCsv.mockReset();
});

describe("the file", () => {
  it("finds the email and score columns whatever they are called", () => {
    const read = readAssessmentText("E-mail Address;Marks\nada@x.test;72\n");
    expect(read).toMatchObject({ ok: true });
    if (read.ok) {
      expect(read.rows).toEqual([
        {
          row: 1,
          email: "ada@x.test",
          reference: "",
          score: "72",
          max: "",
          test: "",
          date: "",
        },
      ]);
    }
  });

  it("reads an application reference, what it is out of, the test and the day", () => {
    const read = readAssessmentText(
      "Reference,Marks,Out of,Test name,Date taken\nAPP-J7ET3745,42,60,Aptitude,2026-10-12\n",
    );
    expect(read).toMatchObject({ ok: true });
    if (read.ok) {
      expect(read.rows).toEqual([
        {
          row: 1,
          email: "",
          reference: "APP-J7ET3745",
          score: "42",
          max: "60",
          test: "Aptitude",
          date: "2026-10-12",
        },
      ]);
    }
  });

  it("says which column is missing, not that every row is wrong", () => {
    expect(readAssessmentText("Name,Score\nAda,72\n")).toEqual({
      ok: false,
      problem:
        'There is no column called "Email" or "Reference". Add one, or start from the template.',
    });
    expect(readAssessmentText("Email,Name\nada@x.test,Ada\n")).toEqual({
      ok: false,
      problem:
        'There is no column called "Score". Add one, or start from the template.',
    });
    expect(readAssessmentText("Email,Score\n")).toEqual({
      ok: false,
      problem: "The file has no rows to read.",
    });
  });

  it("reads a score as a number, a percentage or a mark out of something", () => {
    expect(parseScoreCell("72")).toEqual({ score: 72, max: null });
    expect(parseScoreCell(" 58.5 ")).toEqual({ score: 58.5, max: null });
    expect(parseScoreCell("64%")).toEqual({ score: 64, max: null });
    expect(parseScoreCell("42/60")).toEqual({ score: 42, max: 60 });
    expect(parseScoreCell("seven")).toBeNull();
    expect(parseScoreCell("")).toBeNull();
    expect(parseScoreCell("4/x")).toBeNull();
  });

  it("has a template with the columns the API reads and an example row", () => {
    const template = assessmentTemplate();
    expect(template.filename).toBe("assessment-scores-template.csv");
    expect(template.body).toContain(
      "Applicant email,Application reference,Score,Out of,Test,Date taken",
    );
    expect(template.body).toContain("ada.okafor@example.com");
  });
});

describe("the three steps", () => {
  it("offers the template, and says what each column is to anybody with their own file", async () => {
    const user = userEvent.setup();
    open();
    await user.click(
      screen.getByRole("button", { name: "Download a template" }),
    );
    expect(downloadCsv).toHaveBeenCalledWith("t.csv", "Email,Score\n");
    await user.click(
      screen.getByRole("button", { name: "Using your own spreadsheet" }),
    );
    expect(screen.getByText(/Out of 100, unless/)).toBeInTheDocument();
  });

  it("checks the file before anything is saved, and says how many can be", async () => {
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file(
        "Email,Score\nada@example.test,72\ntunde@example.test,58.5\nnobody@example.test,40\nada@example.test,130\n",
      ),
    );
    await checkedFile();
    expect(current.gateway.assessment.check).toHaveBeenCalledTimes(1);
    const [, name, rows, options] = current.gateway.assessment.check.mock
      .calls[0] as unknown as [string, string, unknown[], { test: string }];
    expect(name).toBe("bootcamp.csv");
    expect(rows).toHaveLength(4);
    expect(options).toEqual({ test: "" });
    expect(current.gateway.assessment.commit).not.toHaveBeenCalled();
    expect(screen.getByText("2 scores to save")).toBeInTheDocument();
    expect(screen.getByText("2 rows left out.")).toBeInTheDocument();
  });

  it("lists each row it cannot use, with its number, its email and the reason", async () => {
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Email,Score\na@x.test,1\n"),
    );
    await checkedFile();
    const rows = rowsUnder("Left out");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Row 3");
    expect(rows[0]).toHaveTextContent("nobody@example.test");
    expect(rows[0]).toHaveTextContent(
      "No applicant for this advert has that email.",
    );
    expect(rows[1]).toHaveTextContent("Row 4");
    expect(rows[1]).toHaveTextContent("no maximum was given");
  });

  it("sends the test's name chosen on screen with both the check and the save", async () => {
    const user = userEvent.setup();
    open();
    await user.type(
      screen.getByRole("textbox", { name: /Name of the test/ }),
      "Aptitude test",
    );
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Email,Score\na@x.test,1\n"),
    );
    await checkedFile();
    await user.click(screen.getByRole("button", { name: "Save scores" }));
    await waitFor(() =>
      expect(current.gateway.assessment.commit).toHaveBeenCalledTimes(1),
    );
    const checked = current.gateway.assessment.check.mock
      .calls[0] as unknown as [string, string, unknown[], { test: string }];
    const saved = current.gateway.assessment.commit.mock
      .calls[0] as unknown as [string, unknown, unknown[], { test: string }];
    expect(checked[3]).toEqual({ test: "Aptitude test" });
    expect(saved[3]).toEqual({ test: "Aptitude test" });
  });

  it("says nothing would change when every usable row is already on file", async () => {
    current.gateway.assessment.check.mockImplementation(async () =>
      checkOf({
        usable: 2,
        refused: 0,
        unchanged: 2,
        total: 2,
        rows: [
          { ...checkOf().rows[0]!, effect: "unchanged" as const },
          { ...checkOf().rows[1]!, effect: "unchanged" as const },
        ],
      }),
    );
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Email,Score\na@x.test,1\n"),
    );
    await checkedFile();
    expect(screen.getByText("Nothing to save")).toBeInTheDocument();
    expect(screen.getByText("2 already on file.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
  });

  it("says how many replace a result and how many change nothing", async () => {
    current.gateway.assessment.check.mockImplementation(async () =>
      checkOf({
        usable: 3,
        refused: 1,
        replacing: 1,
        unchanged: 1,
        rows: [
          { ...checkOf().rows[0]!, effect: "replaces" as const },
          {
            ...checkOf().rows[1]!,
            max: 60,
            score: 42,
            effect: "unchanged" as const,
          },
          checkOf().rows[0]!,
          checkOf().rows[2]!,
        ].map((row, index) => ({ ...row, row: index + 1 })),
      }),
    );
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Email,Score\na@x.test,1\n"),
    );
    await checkedFile();
    expect(
      screen.getByText(
        "1 already on file. 1 replaces an earlier score. 1 row left out.",
      ),
    ).toBeInTheDocument();
    /* The one that changes nothing is not counted as something to save. */
    expect(screen.getByText("2 scores to save")).toBeInTheDocument();
    const rows = rowsUnder("To save");
    expect(rows[0]).toHaveTextContent("72, replaces the one on file");
    expect(rows[1]).toHaveTextContent("42 of 60, already on file");
  });

  it("offers the rows to fix as a file", async () => {
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Email,Score\na@x.test,1\n"),
    );
    await checkedFile();
    await user.click(
      screen.getByRole("button", { name: "Download these rows" }),
    );
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [filename, body] = downloadCsv.mock.calls[0] as [string, string];
    expect(filename).toBe("assessment-rows-to-fix.csv");
    expect(body).toContain("Row,Email or reference,Score,Problem");
    expect(body).toContain("nobody@example.test");
  });

  it("saves once, says how many were, and points at anybody it put below the pass mark", async () => {
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Email,Score\na@x.test,1\n"),
    );
    await checkedFile();
    await user.click(screen.getByRole("button", { name: "Save scores" }));
    await waitFor(() =>
      expect(current.gateway.assessment.commit).toHaveBeenCalledTimes(1),
    );
    expect(await screen.findByText("2 scores saved")).toBeInTheDocument();
    expect(
      screen.getByText("5 people are now below the pass mark. 2 rows left out"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Look at them" })).toHaveAttribute(
      "href",
      "/hiring/postings/demo-advert-req-01/below-pass-mark",
    );
  });

  it("cannot save a file with nothing usable in it", async () => {
    current.gateway.assessment.check.mockImplementation(async () =>
      checkOf({
        usable: 0,
        refused: 4,
        rows: checkOf().rows.map((row) => ({
          ...row,
          score: null,
          refusal: "unmatched_email" as const,
        })),
      }),
    );
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Email,Score\na@x.test,1\n"),
    );
    await checkedFile();
    expect(
      screen.getByText("None of these rows can be used."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
  });

  it("says a file with a missing column is not the one it wanted, and checks nothing", async () => {
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Name,Result\nAda,72\n"),
    );
    expect(
      await screen.findByText(
        /There is no column called "Email" or "Reference"/,
      ),
    ).toBeInTheDocument();
    expect(current.gateway.assessment.check).not.toHaveBeenCalled();
  });

  it("says why when the check itself is refused", async () => {
    current.gateway.assessment.check.mockImplementation(async () => {
      throw new ApiError(503, "unavailable", "Scoring is busy. Try again.");
    });
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Email,Score\na@x.test,1\n"),
    );
    expect(
      await screen.findByText("Scoring is busy. Try again."),
    ).toBeInTheDocument();
  });

  it("keeps the check on screen and says why when the save is refused", async () => {
    current.gateway.assessment.commit.mockImplementation(async () => {
      throw new ApiError(
        409,
        "conflict",
        "The file is not the one that was checked. Check it again.",
      );
    });
    const user = userEvent.setup();
    open();
    await user.upload(
      screen.getByLabelText("Test scores file"),
      file("Email,Score\na@x.test,1\n"),
    );
    await checkedFile();
    await user.click(screen.getByRole("button", { name: "Save scores" }));
    expect(
      await screen.findByText(/The file is not the one that was checked/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save scores" })).toBeEnabled();
  });
});

describe("a person's assessment results", () => {
  const subject = { kind: "application" as const, id: "a1" };

  const history = (
    over: Partial<AssessmentHistory> = {},
  ): AssessmentHistory => ({
    current: [
      {
        test: "Aptitude test",
        score: 42,
        max: 60,
        percent: 70,
        takenOn: "2026-10-12",
        source: "MANUAL",
        enteredAt: "2026-10-12T09:00:00Z",
      },
    ],
    entries: [
      {
        id: "3",
        at: "2026-10-12T09:00:00Z",
        by: "Fatima Bello",
        source: "MANUAL",
        test: "Aptitude test",
        score: 42,
        max: 60,
        percent: 70,
        takenOn: "2026-10-12",
        cleared: false,
      },
      {
        id: "2",
        at: "2026-10-05T09:00:00Z",
        by: "Fatima Bello",
        source: "IMPORT",
        test: "Aptitude test",
        score: 64,
        max: null,
        percent: 64,
        takenOn: null,
        cleared: false,
      },
    ],
    ...over,
  });

  /** The part of a record that shows them, with the dialog the page's menu opens. */
  function Card({ opened = false }: { opened?: boolean }) {
    const [adding, setAdding] = useState(opened);
    return (
      <ToastProvider>
        <ScreeningCard subject={subject} adding={adding} onAdding={setAdding} />
      </ToastProvider>
    );
  }
  const typing = async () => {
    const user = userEvent.setup();
    render(<Card opened />);
    const dialog = await screen.findByRole("dialog", {
      name: "Add a test result",
    });
    const box = (name: RegExp) => within(dialog).getByRole("textbox", { name });
    const save = within(dialog).getByRole("button", { name: "Save" });
    return { user, dialog, box, save };
  };

  it("shows each test's result with what it was out of, and where every value came from", async () => {
    current.gateway.assessment.history.mockImplementation(async () =>
      history(),
    );
    const user = userEvent.setup();
    render(<Card />);
    const results = await screen.findByRole("region", { name: "Test results" });
    expect(results).toHaveTextContent("42 out of 60 (70%) on 12 Oct 2026");
    await user.click(
      within(results).getByRole("button", { name: "Earlier results" }),
    );
    expect(results).toHaveTextContent(
      "Aptitude test: 64%, imported by Fatima Bello",
    );
    expect(results).toHaveTextContent("typed in by Fatima Bello");
  });

  it("says a removed result was removed, and shows no result in use", async () => {
    current.gateway.assessment.history.mockImplementation(async () =>
      history({
        current: [],
        entries: [
          {
            id: "4",
            at: "2026-10-13T09:00:00Z",
            by: "Fatima Bello",
            source: "MANUAL",
            test: "Aptitude test",
            score: null,
            max: null,
            percent: null,
            takenOn: null,
            cleared: true,
          },
        ],
      }),
    );
    const user = userEvent.setup();
    render(<Card />);
    const results = await screen.findByRole("region", { name: "Test results" });
    expect(within(results).queryByText(/%/)).toBeNull();
    await user.click(
      within(results).getByRole("button", { name: "Earlier results" }),
    );
    expect(results).toHaveTextContent("Aptitude test: removed by Fatima Bello");
  });

  it("says nothing about a test when they sat none, rather than showing 0", async () => {
    render(<Card />);
    expect(
      await screen.findByRole("heading", { name: "How they measure up" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(current.gateway.assessment.history).toHaveBeenCalled(),
    );
    expect(screen.queryByRole("region", { name: "Test results" })).toBeNull();
    expect(screen.queryByText(/^0/)).toBeNull();
  });

  it("types a result in with what it is out of, the test and the day, and reads it back", async () => {
    const { user, dialog, box, save } = await typing();
    expect(save).toBeDisabled();
    await user.type(box(/^Score/), "42");
    await user.type(box(/Out of/), "60");
    await user.type(box(/Which test/), "Aptitude test");
    await user.type(within(dialog).getByLabelText(/Date taken/), "2026-10-12");
    await user.click(save);
    await waitFor(() =>
      expect(current.gateway.assessment.enter).toHaveBeenCalledWith(subject, {
        test: "Aptitude test",
        score: 42,
        max: 60,
        takenOn: "2026-10-12",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(current.gateway.assessment.history).toHaveBeenCalledTimes(2);
  });

  it("sends nothing for the test or the day when they are left empty", async () => {
    const { user, box, save } = await typing();
    await user.type(box(/^Score/), "64");
    await user.click(save);
    await waitFor(() =>
      expect(current.gateway.assessment.enter).toHaveBeenCalledWith(subject, {
        test: null,
        score: 64,
        max: null,
        takenOn: null,
      }),
    );
  });

  it("refuses a score over 100 with no maximum, and one over its maximum, before asking", async () => {
    const { user, box, save } = await typing();
    await user.type(box(/^Score/), "130");
    expect(screen.getByText("A number from 0 to 100.")).toBeInTheDocument();
    expect(save).toBeDisabled();
    await user.type(box(/Out of/), "200");
    expect(screen.queryByText("A number from 0 to 100.")).toBeNull();
    expect(save).toBeEnabled();
    await user.clear(box(/Out of/));
    await user.type(box(/Out of/), "100");
    expect(screen.getByText("A number from 0 to 100.")).toBeInTheDocument();
    expect(save).toBeDisabled();
    expect(current.gateway.assessment.enter).not.toHaveBeenCalled();
  });

  it("keeps what was typed and says why when it is refused", async () => {
    current.gateway.assessment.enter.mockImplementation(async () => {
      throw new ApiError(422, "unprocessable", "That test is already closed.");
    });
    const { user, dialog, box, save } = await typing();
    await user.type(box(/^Score/), "64");
    await user.click(save);
    expect(
      await within(dialog).findByText("That test is already closed."),
    ).toHaveAttribute("role", "alert");
    expect(box(/^Score/)).toHaveValue("64");
  });

  it("offers no box to somebody who may only read", async () => {
    mayManage = false;
    current.gateway.assessment.history.mockImplementation(async () =>
      history(),
    );
    render(<Card opened />);
    await screen.findByRole("region", { name: "Test results" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Add a test result" }),
    ).toBeNull();
  });
});
