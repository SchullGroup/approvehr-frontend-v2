import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoHired } from "@/lib/hiring/hired/demo-store";
import { demoPipeline } from "@/lib/hiring/pipeline/demo-store";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * Hiring settings: a tab each, at its own address, and the one gate in front of them.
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
const redirect = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/hiring/settings/tags",
  redirect,
  useSearchParams: () => new URLSearchParams(),
}));

const { TagsScreen } =
  await import("@/app/(app)/hiring/settings/tags/tags-screen");
const { default: SettingsPage } =
  await import("@/app/(app)/hiring/settings/page");

beforeEach(() => {
  permission.manage = true;
  window.localStorage?.clear?.();
  demoPipeline.reset();
  demoHired.reset();
});

describe("hiring settings", () => {
  it("has a tab for every setting, and marks the open one", async () => {
    renderInToasts(<TagsScreen />);
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    const all: [string, string][] = [
      ["Careers page", "/hiring/postings/settings"],
      ["Hiring stages", "/hiring/settings/pipelines"],
      ["Rejection reasons", "/hiring/settings/rejection-reasons"],
      ["Tags", "/hiring/settings/tags"],
      ["Accepted offers", "/hiring/settings/accepted-offers"],
      ["Emails", "/hiring/settings/emails"],
      ["Interview reminders", "/hiring/settings/interviews"],
      ["Data retention", "/hiring/settings/retention"],
    ];
    for (const [name, href] of all)
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent(
      "Tags",
    );
  });

  it("opens on the first of them", () => {
    SettingsPage();
    expect(redirect).toHaveBeenCalledWith("/hiring/postings/settings");
  });

  it("is kept to whoever manages hiring", async () => {
    permission.manage = false;
    renderInToasts(<TagsScreen />);
    expect(
      await screen.findByText("You cannot change these"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Data retention" })).toBeNull();
  });
});
