import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import type { ImportRow } from "@/lib/api/imports";

/**
 * The import, from a file to the finish, one thing on the page at a time.
 *
 * The API is stood in for by one rule (a job title is required) so that what is typed on the page can be
 * followed into what is sent. The two that matter most: a correction changed after a check is checked
 * again before anything is written, and what is written is what the page shows.
 */

const { validate, apply, list, rows } = vi.hoisted(() => ({
  rows: vi.fn(),
  validate: vi.fn(),
  apply: vi.fn(),
  list: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/people/import",
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/imports", async (original) => ({
  ...(await original<typeof import("@/lib/api/imports")>()),
  imports: {
    template: () => Promise.reject(new Error("not needed")),
    validate,
    apply,
    list,
    get: vi.fn(),
    rows,
  },
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, can: () => true }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ create: vi.fn(), flat: [] }),
}));

import { useEmployeeImport } from "@/lib/store/imports";
import { ImportFlow } from "@/components/imports/import-flow";
import { EMPLOYEE_IMPORT_SURFACE } from "@/app/(app)/people/import/surface";

const nameOf = (row: ImportRow): string =>
  `${String(row["First name"])} ${String(row["Last name"])}`;

/** What the check says about each row: a job title is required, and nothing else is. */
const report = (rows: ImportRow[]) =>
  rows.map((row, index) => ({
    row: index + 1,
    employeeNo: null,
    name: nameOf(row),
    action: row["Job title"] ? "create" : "skip",
    errors: row["Job title"]
      ? []
      : [
          {
            row: index + 1,
            column: "Job title",
            value: null,
            problem: "A job title is required.",
          },
        ],
    warnings: [],
    duplicate: null,
    missing: [],
    employeeNoGenerated: false,
  }));

const counted = (rows: ImportRow[]) => {
  const skipped = report(rows).filter((one) => one.action === "skip");
  return {
    batchId: "batch-1",
    filename: "staff.csv",
    totalRows: rows.length,
    summary: "",
    notes: [],
    skipped,
    landed: rows.length - skipped.length,
    duplicates: { undecided: 0, skipping: 0, updating: 0 },
    flagged: 0,
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  list.mockResolvedValue({ data: [], meta: {} });
  validate.mockImplementation(
    async (_entity: string, { rows }: { rows: ImportRow[] }) => {
      const { skipped, landed, ...rest } = counted(rows);
      return {
        ...rest,
        status: "VALIDATED",
        toCreate: landed,
        toUpdate: 0,
        toSkip: skipped.length,
        toInvite: 0,
        missing: {},
        unmappedColumns: [],
        rows: report(rows),
        missingOrgTaxState: false,
      };
    },
  );
  apply.mockImplementation(
    async (
      _entity: string,
      _batch: string,
      { rows }: { rows: ImportRow[] },
    ) => {
      const { skipped, landed, ...rest } = counted(rows);
      return {
        ...rest,
        status: "COMPLETED",
        created: landed,
        updated: 0,
        skipped: skipped.length,
        skippedRows: skipped,
      };
    },
  );
});

const choose = (text: string) => {
  render(<ImportFlow surface={EMPLOYEE_IMPORT_SURFACE} />);
  fireEvent.change(screen.getByLabelText("Choose a file"), {
    target: { files: [new File([text], "staff.csv", { type: "text/csv" })] },
  });
};

const HEADINGS = "First name *,Last name *,Job title *,Start date *";
const heading = (name: string | RegExp) =>
  screen.findByRole("heading", { level: 2, name });
const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));

describe("the import", () => {
  it("takes a file made from the template straight to what it will do", async () => {
    choose(`${HEADINGS}\nAda,Test,Clerk,2026-01-05\n`);
    await heading("Ready to import");
    expect(screen.queryByText("Are these right?")).not.toBeInTheDocument();
    await press("Add 1 person");
    await heading("1 person added");
    expect(
      screen.getByRole("link", { name: "See your people" }),
    ).toHaveAttribute("href", "/people");
    expect(apply).toHaveBeenCalledOnce();
  });

  it("shows only the columns that need somebody", async () => {
    choose(
      "First name,Surname,Job title,Start date,Shoe size\nAda,Test,Clerk,2026-01-05,41\n",
    );
    await heading("Are these right?");
    expect(
      screen
        .getAllByRole("combobox")
        .map((one) => one.getAttribute("aria-label")),
    ).toEqual(["What Surname is", "What Shoe size is"]);
    expect(validate).not.toHaveBeenCalled();

    /* Changed by hand, and put back by the menu. */
    const surname = screen.getByLabelText("What Surname is");
    await userEvent.selectOptions(surname, "");
    await press("More for this import");
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Guess the columns again" }),
    );
    expect(screen.getByLabelText("What Surname is")).toHaveDisplayValue(
      "Last name",
    );
  });

  it("keeps the spaces in what is typed, and sends it", async () => {
    choose(`${HEADINGS}\nAda,Test,,2026-01-05\n`);
    await heading("Job title is empty in 1 row");
    const box = screen.getByRole("textbox", { name: /Job title for Ada Test/ });
    await userEvent.type(box, "Site Manager");
    expect(box).toHaveValue("Site Manager");
    await press("Check again");
    await heading("Ready to import");
    await press("Add 1 person");
    await heading("1 person added");
    expect(apply.mock.calls[0]?.[2].rows[0]["Job title"]).toBe("Site Manager");
  });

  it("will not import over a correction the check has not seen", async () => {
    choose(`${HEADINGS}\nAda,Test,,2026-01-05\nBola,Test,,2026-01-05\n`);
    await heading("Job title is empty in 2 rows");
    const ada = () => screen.getByRole("textbox", { name: /for Ada Test/ });
    await userEvent.type(ada(), "Clerk");
    await press("Check again");
    /* One is right now, so only the other is still asked about. */
    await heading("Job title is empty in 1 row");
    expect(screen.queryByRole("textbox", { name: /for Ada/ })).toBeNull();
    const bola = screen.getByRole("textbox", { name: /for Bola Test/ });
    await userEvent.type(bola, "Drivr");
    const checks = validate.mock.calls.length;
    /* Left out with something typed: checked first, and it goes in after all. */
    await press("Leave 1 row out");
    await heading("Ready to import");
    expect(validate.mock.calls.length).toBe(checks + 1);
    expect(
      screen.getByRole("button", { name: "Add 2 people" }),
    ).toBeInTheDocument();
  });

  it("counts what it leaves out on the button, and offers those rows again", async () => {
    choose(`${HEADINGS}\nAda,Test,Clerk,2026-01-05\nBola,Test,,2026-01-05\n`);
    await heading("Job title is empty in 1 row");
    await press("Leave 1 row out");
    await heading("Ready to import");
    await press("Add 1 person, leave 1 out");
    await heading("1 person added");
    expect(screen.getByText("1 row was left out.")).toBeInTheDocument();
    await press("Fix that row");
    await heading("Job title is empty in 1 row");
    /* Only the one that did not go in. */
    const last = validate.mock.calls.at(-1)?.[1] as { rows: ImportRow[] };
    expect(last.rows.map(nameOf)).toEqual(["Bola Test"]);
  });

  it("goes back a step at a time, and puts focus somewhere", async () => {
    choose(`${HEADINGS}\nAda,Test,Clerk,2026-01-05\nBola,Test,,2026-01-05\n`);
    const first = await heading("Job title is empty in 1 row");
    await waitFor(() => {
      expect(first).toHaveFocus();
    });
    await press("Leave 1 row out");
    await heading("Ready to import");
    await press("Back");
    await heading("Job title is empty in 1 row");
    await press("Back");
    await heading("All 4 columns matched");
    await press("Choose a different file");
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Choose a file" }),
      ).toHaveFocus();
    });
  });
});

describe("a correction typed again after the check", () => {
  it("has to be checked again, though there are no more of them than before", async () => {
    const { result } = renderHook(() => useEmployeeImport());
    await act(async () => {
      await result.current.chooseFile(
        new File([`${HEADINGS}\nAda,Test,,2026-01-05\n`], "staff.csv", {
          type: "text/csv",
        }),
      );
    });
    act(() => {
      result.current.fixCell(1, "Job title", "Clerk");
    });
    await act(async () => {
      await result.current.runCheck();
    });
    expect(result.current.unchecked).toBe(false);
    act(() => {
      result.current.fixCell(1, "Job title", "Driver");
    });
    /* The check saw "Clerk". Importing now would write that and show "Driver". */
    expect(result.current.unchecked).toBe(true);
  });

  it("brings back every column of an earlier import, empty in its first row or not", async () => {
    rows.mockResolvedValue({
      filename: "staff.csv",
      rows: [
        { "First name": "Ada", "Last name": "Test" },
        { "First name": "Bola", "Last name": "Test", "Job title": "Clerk" },
      ],
    });
    const { result } = renderHook(() => useEmployeeImport());
    await act(async () => {
      await result.current.resumeFrom("batch-1");
    });
    expect(result.current.file?.csv.headers).toEqual([
      "First name",
      "Last name",
      "Job title",
    ]);
  });
});
