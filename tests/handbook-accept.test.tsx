import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiPolicy } from "@/lib/api/conduct";

/**
 * Accepting a handbook section.
 *
 * Publishing tells everybody to accept it, and that notice and the "Review" button
 * on Today both open the handbook. There was no way to accept anything there, so
 * the count of who had accepted could only ever be nought. What is held here is
 * that the page people are sent to is where they can do it, under the words
 * themselves, and that running the handbook is still only for whoever may.
 */
const store = vi.hoisted(() => ({
  manage: false,
  rows: [] as unknown[],
  outstanding: [] as unknown[],
  accept: vi.fn(),
  publish: vi.fn(),
  update: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/settings/policies",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => store.manage }));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({
    title,
    action,
  }: {
    title: string;
    action?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {action}
    </header>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/lib/store/conduct", () => ({
  acceptanceLabel: () => "2 of 5 accepted",
  dayLabel: (day: string) => day,
  usePolicies: () => ({
    policies: store.rows,
    total: store.rows.length,
    loading: false,
    error: null,
    editable: true,
    reload: vi.fn(),
    create: vi.fn(),
    update: store.update,
    publish: store.publish,
  }),
  useMyPolicies: () => ({
    outstanding: store.outstanding,
    accepted: [],
    reference: [],
    loading: false,
    error: null,
    accept: store.accept,
    reload: vi.fn(),
  }),
  usePolicyText: (id: string | null) => ({
    policy: id ? { body: "Work starts at eight." } : null,
    loading: false,
    error: null,
  }),
  useAcknowledgements: () => ({ rows: [], total: 0, available: true }),
}));

const { PoliciesScreen } =
  await import("@/app/(app)/settings/policies/policies-screen");

const policy = (over: Partial<ApiPolicy> = {}): ApiPolicy => ({
  id: "p1",
  title: "Working hours",
  category: "Company",
  version: 2,
  published: true,
  publishedAt: "2026-12-01T09:00:00.000Z",
  requiresAcknowledgement: true,
  archived: false,
  acceptedCount: 2,
  outstandingCount: 3,
  fullyAccepted: false,
  createdAt: "2026-11-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  store.manage = false;
  store.rows = [policy()];
  store.outstanding = [
    {
      id: "p1",
      title: "Working hours",
      category: "Company",
      version: 2,
      publishedAt: "2026-12-01T09:00:00.000Z",
      previouslyAcceptedVersion: 1,
    },
  ];
  store.accept.mockResolvedValue(undefined);
  store.publish.mockResolvedValue({});
  store.update.mockResolvedValue({});
});

describe("somebody asked to accept a section", () => {
  it("finds it first, reads it, and accepts it under the words", async () => {
    const user = userEvent.setup();
    render(<PoliciesScreen />);
    expect(screen.getByText(/You accepted version 1/)).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Read and accept Working hours" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Work starts at eight.")).toBeVisible();
    expect(store.accept).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(store.accept).toHaveBeenCalledWith("p1"));
  });

  it("is told why when it did not save, and keeps the section open", async () => {
    const user = userEvent.setup();
    store.accept.mockRejectedValue(new Error("That section was withdrawn."));
    render(<PoliciesScreen />);
    await user.click(screen.getByRole("button", { name: /Read and accept/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Accept" }));
    expect(
      await within(dialog).findByText("That section was withdrawn."),
    ).toBeVisible();
  });

  it("is not offered it again, nor anything that runs the handbook", async () => {
    const user = userEvent.setup();
    store.outstanding = [];
    render(<PoliciesScreen />);
    expect(
      screen.queryByRole("button", { name: /Write a section/ }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /More actions/ })).toBeNull();
    /* How many colleagues have accepted is not theirs to see here. */
    expect(screen.queryByText("2 of 5 accepted")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Working hours/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: "Accept" })).toBeNull();
  });
});

describe("whoever runs the handbook", () => {
  beforeEach(() => {
    store.manage = true;
    store.outstanding = [];
  });

  it("is told who is asked before a draft is published", async () => {
    const user = userEvent.setup();
    store.rows = [policy({ published: false, publishedAt: null, version: 1 })];
    render(<PoliciesScreen />);
    await user.click(screen.getByRole("button", { name: "Publish" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Everybody will be asked to accept it."),
    ).toBeVisible();
    expect(store.publish).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(store.publish).toHaveBeenCalledWith("p1", {}));
  });

  it("cannot change published words on the edit form, only by publishing again", async () => {
    const user = userEvent.setup();
    render(<PoliciesScreen />);
    await user.click(screen.getByRole("button", { name: /More actions/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const edit = await screen.findByRole("dialog", {
      name: "Edit Working hours",
    });
    expect(within(edit).queryByRole("textbox", { name: /Wording/ })).toBeNull();
    await user.click(
      within(edit).getByRole("button", { name: "Change the wording" }),
    );
    const reword = await screen.findByRole("dialog", {
      name: "New wording for Working hours",
    });
    expect(
      within(reword).getByText(
        "The 2 people who accepted version 2 will be asked again.",
      ),
    ).toBeVisible();
    await user.click(
      within(reword).getByRole("button", { name: "Publish version 3" }),
    );
    await waitFor(() => expect(store.publish).toHaveBeenCalledWith("p1", {}));
  });
});
