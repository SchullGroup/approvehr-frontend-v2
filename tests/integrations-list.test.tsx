import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api/client";

/**
 * What can be connected, and whether it is.
 *
 * The screen must never offer a Connect that leads nowhere, never say
 * "Connected" about something that is not, and never leave for a tool's sign-in
 * without saying first what will happen there.
 */
const world = vi.hoisted(() => ({
  can: true,
  providers: [] as unknown[],
  setIntegration: vi.fn(),
  connect: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => world.can, loading: false }),
  useCan: () => world.can,
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title, tabs }: { title: string; tabs?: React.ReactNode }) => (
    <>
      <h1>{title}</h1>
      {tabs}
    </>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/portal/require-permission", () => ({
  NoAccess: ({ title }: { title: string }) => <p>{title}</p>,
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/company", () => ({
  useCompanySettings: () => ({
    settings: { integrations: [] },
    setIntegrationStatus: vi.fn(),
  }),
}));
vi.mock("@/lib/store/work-trackers", () => ({
  useWorkTrackerProviders: () => ({
    providers: world.providers,
    loading: false,
    error: null,
    reload: vi.fn(),
    connected: true,
  }),
}));
vi.mock("@/lib/api/endpoints", () => ({
  company: {
    integrations: () =>
      Promise.resolve([
        {
          provider: "sage",
          name: "Sage",
          category: "Accounting",
          detail: "Post the payroll journal after a run is released.",
          status: "unavailable",
        },
      ]),
    setIntegration: world.setIntegration,
  },
}));
vi.mock("@/lib/api/work-trackers", async (original) => {
  const actual = await original<typeof import("@/lib/api/work-trackers")>();
  return {
    ...actual,
    workTrackersApi: { ...actual.workTrackersApi, connect: world.connect },
  };
});

import { IntegrationsList } from "@/app/(app)/settings/integrations/list";

const nothing = { status: null, reason: null, connectionId: null } as const;
const provider = (over: object) => ({
  slug: "jira",
  provider: "JIRA",
  name: "Jira",
  available: true,
  configured: true,
  connections: [],
  ...over,
});

beforeEach(() => {
  world.can = true;
  world.providers = [];
  world.setIntegration.mockReset().mockResolvedValue({});
  world.connect.mockReset();
});

describe("the integrations list", () => {
  it("is refused to somebody who cannot manage settings", () => {
    world.can = false;
    render(<IntegrationsList workTrackerReturn={nothing} />);
    expect(screen.getByText("You cannot manage integrations")).toBeVisible();
    expect(screen.queryByText("Work trackers")).not.toBeInTheDocument();
  });

  it("lists only the tools that can be connected", async () => {
    world.providers = [
      provider({}),
      provider({ slug: "trello", name: "Trello", configured: false }),
      provider({ slug: "other", name: "Another tool", available: false }),
    ];
    render(<IntegrationsList workTrackerReturn={nothing} />);
    expect(screen.getByRole("button", { name: "Connect Jira" })).toBeEnabled();
    expect(screen.getAllByRole("button", { name: /^Connect/ })).toHaveLength(1);
    expect(screen.queryByText("Trello")).not.toBeInTheDocument();
    expect(screen.queryByText("Another tool")).not.toBeInTheDocument();
    expect(screen.queryByText("Sage")).not.toBeInTheDocument();
  });

  it("says so when none can be, with nothing to press that would refuse", () => {
    world.providers = [provider({ configured: false })];
    render(<IntegrationsList workTrackerReturn={nothing} />);
    expect(
      screen.getByText("No work tracker can be connected yet"),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Connect/ })).toBeNull();
  });

  it("keeps the ones that are not built on their own tab", async () => {
    render(<IntegrationsList workTrackerReturn={nothing} />);
    await userEvent.click(screen.getByRole("tab", { name: "Not ready yet" }));
    expect(await screen.findByText("Sage")).toBeVisible();
    expect(screen.queryByText(/No work tracker/)).toBeNull();
  });

  it("says what will happen first, and keeps a refusal beside the button", async () => {
    world.providers = [provider({})];
    world.connect.mockRejectedValue(
      new ApiError(503, "unavailable", "Jira did not answer."),
    );
    const user = userEvent.setup();
    render(<IntegrationsList workTrackerReturn={nothing} />);
    await user.click(screen.getByRole("button", { name: "Connect Jira" }));
    const dialog = screen.getByRole("dialog");
    expect(world.connect).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent("We can only read");
    await user.click(
      within(dialog).getByRole("button", { name: "Continue to Jira" }),
    );
    expect(world.connect).toHaveBeenCalledWith("jira");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Jira did not answer.",
    );
  });

  it("puts a request back when the server refuses it", async () => {
    world.setIntegration.mockRejectedValue(
      new ApiError(500, "internal", "That could not be saved."),
    );
    const user = userEvent.setup();
    render(
      <IntegrationsList workTrackerReturn={nothing} initialTab="upcoming" />,
    );
    await user.click(await screen.findByRole("button", { name: /for Sage/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That could not be saved.",
    );
    expect(world.setIntegration).toHaveBeenCalledWith("sage", true);
    expect(screen.queryByText("Asked for")).not.toBeInTheDocument();
  });

  it("says why, when the tool sent somebody back without connecting", () => {
    render(
      <IntegrationsList
        workTrackerReturn={{
          status: "error",
          reason: "whatever",
          connectionId: null,
        }}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/^Not connected\./);
  });
});
