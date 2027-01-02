import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";

/**
 * A module the company has switched off, opened by address. An ordinary employee
 * was offered "Ask for a loan" and a "Switch it on" link to a page they may not
 * open. They are told it is not on offer; whoever can switch it on keeps the way.
 */

const state = vi.hoisted(() => ({
  flags: {} as Record<string, boolean>,
  loading: false,
  source: "api",
  holds: [] as string[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/payroll/loans",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatures: () => ({
    ...state.flags,
    loading: state.loading,
    source: state.source,
  }),
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (key: string) => state.holds.includes(key),
  usePermissions: () => ({
    can: (key: string) => state.holds.includes(key),
    loading: false,
  }),
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ employeeId: "me", isConnected: true }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/loans", async (original) => ({
  ...(await original<typeof import("@/lib/store/loans")>()),
  useLoanActions: () => ({ approve: vi.fn(), decline: vi.fn() }),
  useLoanStartMonth: () => "2026-11-01",
  useLoanToday: () => "2026-11-18",
  useLoans: () => ({
    loans: [],
    total: 0,
    page: 1,
    pageSize: 50,
    totalPages: 1,
    loading: false,
    error: null,
    live: true,
    reload: vi.fn(),
  }),
}));

const { LoansScreen } = await import("@/app/(app)/payroll/loans/loans-screen");
const { FeatureOffLine } = await import("@/components/portal/feature-off-line");

const show = () =>
  render(
    <ToastProvider>
      <LoansScreen />
    </ToastProvider>,
  );
const ask = () => screen.queryByRole("button", { name: "Ask for a loan" });
const switchOn = () => screen.queryByRole("link", { name: "Switch it on" });

beforeEach(() => {
  state.flags = { loans: false };
  state.loading = false;
  state.source = "api";
  state.holds = [];
});

describe("Staff loans, switched off", () => {
  it("tells an employee they are not offered, with nothing to ask and nothing to switch", () => {
    show();
    expect(
      screen.getByText("Your company does not offer staff loans."),
    ).toBeInTheDocument();
    expect(ask()).toBeNull();
    expect(switchOn()).toBeNull();
  });

  it("keeps the link and the button for whoever can switch it on", () => {
    state.holds = ["MANAGE_SETTINGS"];
    show();
    expect(switchOn()).toHaveAttribute("href", "/settings/features");
    expect(ask()).not.toBeNull();
  });

  it("lets HR go on recording loans, with no link they cannot use", () => {
    state.holds = ["VIEW_SALARIES", "EDIT_RECORDS"];
    show();
    expect(
      screen.getByRole("button", { name: "Add a loan" }),
    ).toBeInTheDocument();
    expect(switchOn()).toBeNull();
  });

  it("offers the request as before while loans are on", () => {
    state.flags = { loans: true };
    show();
    expect(ask()).not.toBeNull();
    expect(screen.queryByText(/does not offer/)).toBeNull();
  });
});

describe("the line itself, for every module that uses it", () => {
  it("says a module with no words of its own is switched off, and stops there", () => {
    state.flags = { departments: false };
    render(<FeatureOffLine feature="departments" />);
    expect(
      screen.getByText(
        "Departments and teams is switched off for your company.",
      ),
    ).toBeInTheDocument();
    expect(switchOn()).toBeNull();
  });

  it("says nothing until the switches have been read", () => {
    state.loading = true;
    const { container } = render(<FeatureOffLine feature="loans" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("does not take a failed read for a company that offers nothing", () => {
    /* Never read: the defaults are still there, and they say off. */
    state.source = "loading";
    show();
    expect(screen.queryByText(/does not offer/)).toBeNull();
    expect(ask()).not.toBeNull();
  });
});
