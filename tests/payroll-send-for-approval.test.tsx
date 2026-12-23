import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  NextAction,
  sendLabel,
  sentForApprovalDetail,
} from "@/app/(app)/payroll/runs/new/next-action";
import type { RunApproval } from "@/lib/api/payroll";

/**
 * The one button on an open payroll.
 *
 * Whoever prepared a payroll cannot approve it while somebody else can. The
 * page used to offer them Approve and let the API refuse it at the end; it now
 * offers to send it to the person who can, by name.
 */

const wizard = readFileSync(
  "src/app/(app)/payroll/runs/new/wizard.tsx",
  "utf8",
);

const tunde: RunApproval = {
  approvers: [{ id: "e-tunde", name: "Tunde Bakare" }],
  sentAt: null,
  sentByName: null,
};

function draw(over: Partial<Parameters<typeof NextAction>[0]> = {}) {
  const acts = { onFix: vi.fn(), onSend: vi.fn(), onApprove: vi.fn() };
  render(
    <NextAction
      stage="send"
      approval={tunde}
      netKobo={1_500_000_00}
      blockers={0}
      canPrepare
      canSend
      busy={null}
      {...acts}
      {...over}
    />,
  );
  return acts;
}

describe("the one button on an open payroll", () => {
  it("sends it to the approver by name", async () => {
    const { onSend } = draw();
    await userEvent.click(
      screen.getByRole("button", { name: "Send to Tunde Bakare" }),
    );
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("names nobody when several people could approve", () => {
    expect(
      sendLabel({
        ...tunde,
        approvers: [...tunde.approvers, { id: "e-ada", name: "Ada Obi" }],
      }),
    ).toBe("Send for approval");
    expect(sendLabel(undefined)).toBe("Send for approval");
  });

  it("is Approve, with the amount, for somebody who can", async () => {
    const { onApprove } = draw({ stage: "approve", canPrepare: false });
    await userEvent.click(
      screen.getByRole("button", { name: "Approve ₦1,500,000.00" }),
    );
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Send/ })).toBeNull();
  });

  it("is a reminder once it has been sent", () => {
    draw({ stage: "waiting" });
    expect(screen.getByRole("button", { name: "Remind Tunde" })).toBeEnabled();
  });

  it("takes the preparer to what stops it, and nobody else", () => {
    draw({ stage: "fix", blockers: 2 });
    expect(screen.getByRole("button", { name: "Fix 2 things" })).toBeEnabled();
  });

  it("points at roles when nobody can approve payroll", () => {
    draw({ approval: { approvers: [], sentAt: null, sentByName: null } });
    expect(
      screen.getByRole("link", { name: "Choose who approves payroll" }),
    ).toHaveAttribute("href", "/settings/roles");
  });

  it("says how many approvers the server told", () => {
    expect(sentForApprovalDetail(2)).toBe("2 approvers were told.");
    expect(sentForApprovalDetail(1)).toBe("1 approver was told.");
    expect(sentForApprovalDetail(0)).toMatch(/told already/);
  });

  it("is never sent by opening the page", () => {
    for (const body of wizard.split("useEffect(").slice(1)) {
      expect(body.slice(0, 600)).not.toContain("submitForApproval");
    }
    expect(wizard).toContain("payrollApi.submitForApproval");
    expect(wizard).toContain("<NextAction");
  });
});
