import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  BlockerRows,
  IssueList,
} from "@/app/(app)/payroll/runs/new/run-issues";
import type { RunException } from "@/lib/api/payroll";

/**
 * Owner direction, 24 Nov 2026: no warning walls. People who cannot be paid are
 * one line per kind with ONE button. Names are inside the dialog, never on the
 * page.
 */

const NAMES: Record<string, string> = {
  e1: "Ada Eze",
  e2: "Bola Obi",
  e3: "Chidi Nwosu",
};

const rows = Object.keys(NAMES).map((employeeId): RunException => ({
  id: employeeId,
  employeeId,
  severity: "BLOCKER",
  code: "missing_bank_account",
  message: `${NAMES[employeeId]!} has no account number on file.`,
}));

function Blockers() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <IssueList>
      <BlockerRows
        exceptions={rows}
        nameOf={(id) => NAMES[id] ?? ""}
        actionFor={() => <button type="button">Leave off</button>}
        replaceFixFor={new Set(["missing_bank_account"])}
        openCode={open}
        onOpen={setOpen}
      />
    </IssueList>
  );
}

describe("payroll blockers", () => {
  it("are one line with a count and one button, and no names", () => {
    render(<Blockers />);
    expect(
      screen.getByText("3 people have no usable bank account"),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText("Ada Eze")).toBeNull();
  });

  it("open the people, each with the way to fix them", async () => {
    render(<Blockers />);
    await userEvent.click(screen.getByRole("button", { name: "Fix" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Ada Eze")).toBeInTheDocument();
    expect(within(dialog).getByText("Chidi Nwosu")).toBeInTheDocument();
    expect(
      within(dialog).getAllByRole("button", { name: "Leave off" }),
    ).toHaveLength(3);
  });
});
