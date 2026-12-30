import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";

/**
 * Where a company says how many days' notice it asks of somebody resigning.
 *
 * One field on the exit checklist screen, with a Save that appears once there is
 * something to save. For people who can change settings; nobody else is shown it.
 * Runs on the demo's own store, so it is also the proof the demo behaves like the
 * real thing.
 */

let held: ReadonlySet<string>;

vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => held.has(permission),
  Can: ({
    permission,
    children,
  }: {
    permission: string;
    children: React.ReactNode;
  }) => (held.has(permission) ? children : null),
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    employeeId: null,
    actingId: "p-01",
  }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => (
    <header>
      <h1>{title}</h1>
    </header>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

const { ChecklistSettingsScreen } =
  await import("@/app/(app)/people/offboarding/checklist/checklist-settings");
const { resetOffboardingDemo, useExitPolicy } =
  await import("@/lib/store/offboarding");
const { renderHook } = await import("@testing-library/react");

const TITLE = "Notice for a resignation";

const mount = () =>
  render(
    <ToastProvider>
      <ChecklistSettingsScreen />
    </ToastProvider>,
  );

/** The one field in the notice section, which is named by its heading. */
const field = () =>
  within(
    screen
      .getByRole("heading", { name: TITLE })
      .closest("section") as HTMLElement,
  ).getByLabelText("Days");
const save = () => screen.queryByRole("button", { name: "Save" });

beforeEach(() => {
  resetOffboardingDemo();
  held = new Set(["MANAGE_SETTINGS"]);
});

describe("the notice for a resignation, for somebody who can change settings", () => {
  it("is one field, empty for no rule, with nothing to save yet", () => {
    mount();
    expect(field()).toHaveValue("");
    expect(field()).toHaveAttribute("placeholder", "None");
    expect(save()).toBeNull();
  });

  it("saves the number of days, and reads it back", async () => {
    const user = userEvent.setup();
    const reader = renderHook(() => useExitPolicy());
    mount();

    await user.type(field(), "30");
    await user.click(save()!);

    await waitFor(() =>
      expect(reader.result.current.policy.resignationNoticeDays).toBe(30),
    );
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(field()).toHaveValue("30");
    /* Saved, so nothing is left to save. */
    expect(save()).toBeNull();
  });

  it("saves zero for an emptied field: no rule", async () => {
    const user = userEvent.setup();
    const reader = renderHook(() => useExitPolicy());
    mount();

    await user.type(field(), "45");
    await user.click(save()!);
    await waitFor(() =>
      expect(reader.result.current.policy.resignationNoticeDays).toBe(45),
    );

    await user.clear(field());
    await user.click(save()!);
    await waitFor(() =>
      expect(reader.result.current.policy.resignationNoticeDays).toBe(0),
    );
    expect(reader.result.current.policy.earliestLastDay).toBeNull();
  });

  it("says what is wrong as it is typed, and offers no Save for it", async () => {
    const user = userEvent.setup();
    mount();

    await user.type(field(), "1.5");
    expect(screen.getByText("Use a whole number of days.")).toBeInTheDocument();
    expect(field()).toHaveAttribute("aria-invalid", "true");
    expect(save()).toBeNull();

    await user.clear(field());
    await user.type(field(), "181");
    expect(screen.getByText("Pick 180 days or fewer.")).toBeInTheDocument();
    expect(save()).toBeNull();

    await user.clear(field());
    await user.type(field(), "180");
    expect(screen.queryByText(/Pick 180/)).not.toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it("has no paragraph of explanation under it", () => {
    mount();
    expect(field().closest("section")?.querySelectorAll("p")).toHaveLength(0);
  });
});

describe("the notice for a resignation, for everybody else", () => {
  it("is not on the page", () => {
    held = new Set();
    mount();
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(screen.queryByLabelText("Days")).toBeNull();
    expect(save()).toBeNull();
  });
});
