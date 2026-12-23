import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NextAction } from "@/app/(app)/payroll/runs/new/next-action";

/** A button that could only fail is absent, not greyed (owner rule, 24 Nov 2026). */
describe("payroll buttons that could only fail are not drawn", () => {
  it("shows nothing to press to somebody who can neither run nor approve it", () => {
    for (const stage of ["fix", "waiting", "send"] as const) {
      const { unmount } = render(
        <NextAction
          stage={stage}
          netKobo={100}
          blockers={1}
          canPrepare={false}
          canSend
          busy={null}
          onFix={vi.fn()}
          onSend={vi.fn()}
          onApprove={vi.fn()}
        />,
      );
      expect(screen.queryAllByRole("button")).toHaveLength(0);
      unmount();
    }
  });

  it("changing a payroll needs the right to run it and an unapproved run", () => {
    const wizard = readFileSync(
      "src/app/(app)/payroll/runs/new/wizard.tsx",
      "utf8",
    );
    expect(wizard).toContain(
      "const editable = canPrepare && !existingApproved;",
    );
    expect(wizard).toMatch(/editable && \(shown\.sequence \?\? 1\) === 1/);
    expect(wizard).toMatch(/open && canPrepare\s*\?/);
  });

  it("Release is drawn only for somebody who can approve, with a bank connected", () => {
    const panel = readFileSync(
      "src/app/(app)/payroll/payments/[id]/release-panel.tsx",
      "utf8",
    );
    expect(panel).toMatch(/\{providerConnected && canApprove && \(\s*<Button/);
    expect(panel).not.toContain("disabled={!providerConnected || !canApprove");
  });
});
