import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiBilling } from "@/lib/api/endpoints";

/**
 * `BillingRow`: billing's line in the Pay group of the Settings page.
 *
 * Mock shape copied from `tests/billing-gate.test.tsx`: `useSession` and
 * `useOrgTimezone` from the session store, `usePermissions` separately.
 */

let billing: ApiBilling | null | undefined;
let can: (permission: string) => boolean;

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ user: { billing } }),
  useOrgTimezone: () => "Africa/Lagos",
}));

vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can }),
}));

const { BillingRow } = await import("@/app/(app)/settings/billing-card");

const base: ApiBilling = {
  status: "ACTIVE",
  entitled: true,
  enforced: true,
  reason: null,
  plan: { name: "Growth", priceKobo: 5_000_000 },
  modules: ["CORE_HR", "PAYROLL"],
  trialEndsAt: null,
  currentPeriodEnd: "2026-11-01T00:00:00.000Z",
  graceEndsAt: null,
  lockedSince: null,
  cancelledAt: null,
  order: null,
  unappliedKobo: 0,
};

beforeEach(() => {
  billing = undefined;
  can = () => true;
});

describe("when it should render nothing", () => {
  it("renders nothing without MANAGE_SETTINGS", () => {
    can = () => false;
    billing = base;
    const { container } = render(<BillingRow />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing with billing undefined", () => {
    billing = undefined;
    const { container } = render(<BillingRow />);
    expect(container).toBeEmptyDOMElement();
  });
});

const line = () => screen.getByRole("link", { name: /^Billing/ });

describe("TRIALING and ACTIVE", () => {
  it("says when the trial ends, and leads to paying", () => {
    billing = {
      ...base,
      status: "TRIALING",
      trialEndsAt: "2026-10-15T00:00:00.000Z",
      currentPeriodEnd: null,
    };
    render(<BillingRow />);
    expect(line()).toHaveTextContent("Free trial ends 15 October 2026");
    expect(line()).toHaveAttribute("href", "/billing/pay");
  });

  it("names the plan and what it is paid until", () => {
    billing = base;
    render(<BillingRow />);
    expect(line()).toHaveTextContent("Growth, paid until 1 November 2026");
    expect(line()).toHaveAttribute("href", "/billing/pay");
  });
});

describe("GRACE, LOCKED and CANCELLED", () => {
  it.each([
    ["GRACE", "Grace period"],
    ["LOCKED", "Locked"],
    ["CANCELLED", "Cancelled"],
  ] as const)("says where a %s subscription stands", (status, words) => {
    billing = { ...base, status, entitled: status === "GRACE" };
    render(<BillingRow />);
    expect(line()).toHaveTextContent(words);
    expect(line()).toHaveAttribute("href", "/billing/pay");
  });
});

describe("before billing is switched on", () => {
  it("does not call a company locked when nothing is", () => {
    billing = { ...base, status: "LOCKED", entitled: false, enforced: false };
    render(<BillingRow />);
    expect(line()).toHaveTextContent("Not switched on yet");
    expect(line()).not.toHaveTextContent("Locked");
  });
});
