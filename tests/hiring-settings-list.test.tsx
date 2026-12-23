import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoHired } from "@/lib/hiring/hired/demo-store";
import { demoPipeline } from "@/lib/hiring/pipeline/demo-store";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * Hiring settings in one list: each row opens its own page and says what it is set to.
 */

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    user: null,
    organization: undefined,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
const permission = vi.hoisted(() => ({ manage: true }));
vi.mock("@/lib/permissions", () => ({
  useCan: () => permission.manage,
  usePermissions: () => ({ can: () => permission.manage, loading: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/hiring/settings",
  useSearchParams: () => new URLSearchParams(),
}));

const { SettingsScreen } =
  await import("@/app/(app)/hiring/settings/settings-screen");

const row = (name: RegExp) => screen.getByRole("link", { name });

beforeEach(() => {
  permission.manage = true;
  window.localStorage?.clear?.();
  demoPipeline.reset();
  demoHired.reset();
});

describe("the list of hiring settings", () => {
  it("opens every setting at its own address", async () => {
    renderInToasts(<SettingsScreen />);
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    const all: [RegExp, string][] = [
      [/^Careers page/, "/hiring/postings/settings"],
      [/^Hiring stages/, "/hiring/settings/pipelines"],
      [/^Rejection reasons/, "/hiring/settings/rejection-reasons"],
      [/^Tags/, "/hiring/settings/tags"],
      [/^When an offer is accepted/, "/hiring/settings/accepted-offers"],
      [/^Emails to candidates/, "/hiring/settings/emails"],
      [/^Interview reminders/, "/hiring/settings/interviews"],
      [/^How long candidates are kept/, "/hiring/settings/retention"],
    ];
    for (const [name, href] of all)
      expect(row(name)).toHaveAttribute("href", href);
  });

  it("says what each is set to now", async () => {
    const book = demoPipeline.current();
    demoPipeline.commit({
      ...book,
      reasons: book.reasons.map((r, i) => ({ ...r, active: i < 2 })),
      retention: { months: 6, setAt: "2026-08-19T09:00:00.000Z" },
      mail: { ...book.mail, enabled: false },
    });
    renderInToasts(<SettingsScreen />);
    /* Only the ones on offer are counted. */
    expect(row(/^Rejection reasons/)).toHaveTextContent("2 reasons");
    expect(row(/^Hiring stages/)).toHaveTextContent(
      /Standard hiring, \d stages/,
    );
    await waitFor(() =>
      expect(row(/^How long candidates are kept/)).toHaveTextContent(
        "Rejected candidates are deleted after 6 months",
      ),
    );
    await waitFor(() =>
      expect(row(/^Emails to candidates/)).toHaveTextContent("Off"),
    );
    await waitFor(() =>
      expect(row(/^Interview reminders/)).toHaveTextContent(
        "24 hours and 1 hour before",
      ),
    );
  });

  it("is kept to whoever manages hiring", async () => {
    permission.manage = false;
    renderInToasts(<SettingsScreen />);
    expect(
      await screen.findByText("You cannot change these"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Tags/ })).toBeNull();
  });
});
