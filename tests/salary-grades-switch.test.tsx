/**
 * Salary grades off in Settings means off everywhere (Kene, 23 Dec 2026): a
 * company like Crafwell that does not use them never sees the word.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, renderHook, screen } from "@testing-library/react";

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => true,
}));
vi.mock("@/app/(app)/payroll/pay-setup/components-panel", () => ({
  ComponentsPanel: () => <p>components</p>,
  keepUnit: (text: string) => text,
}));
vi.mock("@/app/(app)/payroll/pay-setup/grades-panel", () => ({
  GradesPanel: () => <p>the ladder</p>,
}));

const flags = vi.hoisted(() => ({ grades: false }));
vi.mock("@/lib/store/features", async (original) => {
  const actual = await original<typeof import("@/lib/store/features")>();
  return {
    ...actual,
    useFeatures: () => ({ ...actual.useFeatures(), grades: flags.grades }),
  };
});

vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  LedgerPage: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { PaySetupScreen } from "@/app/(app)/payroll/pay-setup/pay-setup-screen";
import { summarise } from "@/app/(app)/people/changes/changes-screen";
import { useGrades } from "@/lib/store/grades";
import { useOfferBands } from "@/lib/store/hiring";
import { ToastProvider } from "@/components/ui";

const paySetup = (view: "home" | "grades") =>
  render(
    <ToastProvider>
      <PaySetupScreen view={view} />
    </ToastProvider>,
  );

describe("salary grades switched off", () => {
  beforeEach(() => {
    flags.grades = false;
  });

  it("is not on Pay setup", () => {
    paySetup("home");
    expect(screen.queryByText("Salary grades")).toBeNull();
  });

  it("does not open from a link to it", () => {
    paySetup("grades");
    expect(screen.queryByText("the ladder")).toBeNull();
    expect(screen.getByRole("heading", { name: "Pay setup" })).toBeVisible();
  });

  it("gives every other screen an empty ladder, and hiring no note about one", () => {
    const { result } = renderHook(() => useGrades());
    expect(result.current).toMatchObject({ on: false, rows: [] });
    const { result: bands } = renderHook(() => useOfferBands());
    expect(bands.current).toMatchObject({ on: false, note: null });
    expect(bands.current.bandFor(500_000)).toBeNull();
  });
});

describe("a change somebody is asked to approve", () => {
  const change = (toValue: object) => ({ toValue }) as never;
  it("leaves the grade out of a promotion", () => {
    const row = change({ jobTitle: "Lead", salaryGradeId: "g1" });
    expect(summarise(row, null)).toBe("to Lead");
    expect(summarise(row, new Map([["g1", "Band 4"]]))).toBe(
      "to Lead · to Band 4",
    );
  });
  it("still says so when the grade is all that changes", () => {
    expect(summarise(change({ salaryGradeId: "g1" }), null)).toBe("new grade");
  });
});

describe("salary grades switched on", () => {
  it("is on Pay setup, and opens", () => {
    flags.grades = true;
    const view = paySetup("home");
    expect(screen.getByRole("link", { name: "Salary grades" })).toHaveAttribute(
      "href",
      "/payroll/pay-setup?tab=grades",
    );
    view.unmount();
    paySetup("grades");
    expect(screen.getByText("the ladder")).toBeInTheDocument();
  });
});
