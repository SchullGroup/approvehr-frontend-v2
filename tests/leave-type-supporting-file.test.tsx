import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { ToastProvider } from "@/components/ui";
import type { LeaveTypeRow } from "@/lib/api/leave";
import type { LeaveFileLimits } from "@/lib/api/leave-files";

/**
 * The leave type's two settings on the Leave policies screen: whether a
 * supporting file is required, and whether a reason is.
 *
 * A row opens its editor and one Save sends what changed, so what is checked is
 * what is *sent*: the policy alone when it changes (and `OPTIONAL`, never `NONE`,
 * when it is switched off), the number alone when it changes, `null` for "any
 * length", and the reason switch alone. The API refuses a number under any policy but
 * Required and clears one itself when the policy moves off it, so sending both
 * would turn a harmless edit into a 422. The old informational evidence flag is
 * not shown beside it, because two switches for one question is how a screen
 * contradicts itself. And a setting the server did not send gets **no switch**:
 * a switch over nothing would write into nothing.
 */

const mocks = vi.hoisted(() => ({
  types: vi.fn(),
  updateType: vi.fn(),
  limits: null as unknown,
  connected: true,
}));

vi.mock("@/lib/api/leave", async (original) => ({
  ...(await original<typeof import("@/lib/api/leave")>()),
  leaveApi: {
    /* This screen also lists switched-off types (U46); none here. */
    archivedTypes: async () => [],
    types: (...args: unknown[]) => mocks.types(...args),
    updateType: (...args: unknown[]) => mocks.updateType(...args),
  },
}));

vi.mock("@/lib/store/leave-files", () => ({
  useLeaveFileLimits: () => ({
    limits: mocks.limits,
    storage: null,
  }),
}));

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({
    can: () => true,
    loading: false,
    permissions: [],
  }),
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    isConnected: mocks.connected,
    user: null,
    employeeId: null,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/settings/leave",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({
    action,
    tabs,
  }: {
    action?: React.ReactNode;
    tabs?: React.ReactNode;
  }) => (
    <div>
      {action}
      {tabs}
    </div>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

vi.mock("@/app/(app)/settings/leave/holidays-panel", () => ({
  HolidaysPanel: () => null,
}));

const { LeavePolicyForm } = await import("@/app/(app)/settings/leave/form");

const limits = (over: Partial<LeaveFileLimits> = {}): LeaveFileLimits => ({
  maxFiles: 5,
  maxBytes: 5 * 1024 * 1024,
  storage: true,
  types: [
    { contentType: "application/pdf", label: "PDF", extensions: [".pdf"] },
    { contentType: "image/png", label: "PNG", extensions: [".png"] },
    { contentType: "image/jpeg", label: "JPEG", extensions: [".jpg", ".jpeg"] },
  ],
  ...over,
});

const type = (over: Partial<LeaveTypeRow> = {}): LeaveTypeRow => ({
  id: "t-sick",
  name: "Sick",
  entitledDays: 10,
  accrual: "ANNUAL_UPFRONT",
  carryOverMax: 0,
  carryOverExpiresMonths: 0,
  requiresEvidence: true,
  minNoticeDays: 0,
  isPaid: true,
  eligibleGender: null,
  attachmentPolicy: "NONE",
  attachmentRequiredOverDays: null,
  reasonRequired: true,
  ...over,
});

const FILE_SWITCH = "Ask for a supporting file";
const REASON_SWITCH = "Ask for a reason";
const AFTER_DAYS = /Only when longer than/;

/** The list, with a type's editor open and its "More" unfolded. */
async function open(rows: LeaveTypeRow[], name = rows[0]?.name ?? "") {
  mocks.types.mockResolvedValue(rows);
  render(
    <ToastProvider>
      <LeavePolicyForm />
    </ToastProvider>,
  );
  await edit(name);
}

async function edit(name: string) {
  fireEvent.click(await screen.findByRole("button", { name }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "More" }));
}

const control = (label: string | RegExp) =>
  screen.getByLabelText(label) as HTMLInputElement;

const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

beforeEach(() => {
  mocks.types.mockReset();
  mocks.updateType.mockReset().mockResolvedValue({});
  mocks.limits = limits();
  mocks.connected = true;
});

afterEach(() => vi.unstubAllEnvs());

const sentOnce = async (body: unknown) => {
  await waitFor(() => expect(mocks.updateType).toHaveBeenCalledTimes(1));
  expect(mocks.updateType).toHaveBeenCalledWith("t-sick", body);
};

describe("the supporting-file switch", () => {
  it("is on for a type that requires one", async () => {
    await open([type({ attachmentPolicy: "REQUIRED" })]);
    expect(control(FILE_SWITCH).checked).toBe(true);
  });

  it.each(["OPTIONAL", "NONE"] as const)(
    "reads %s as off: the product never told them apart",
    async (attachmentPolicy) => {
      await open([type({ attachmentPolicy })]);
      expect(control(FILE_SWITCH).checked).toBe(false);
    },
  );

  it("does not show the old evidence flag beside it", async () => {
    await open([type()]);
    expect(screen.queryByText("Evidence")).toBeNull();
    expect(screen.queryByText("Not required")).toBeNull();
  });

  it("sends REQUIRED alone when it is switched on", async () => {
    await open([type()]);
    fireEvent.click(control(FILE_SWITCH));
    save();
    await sentOnce({ attachmentPolicy: "REQUIRED" });
  });

  it("sends OPTIONAL, never NONE, when it is switched off", async () => {
    await open([
      type({ attachmentPolicy: "REQUIRED", attachmentRequiredOverDays: 2 }),
    ]);
    fireEvent.click(control(FILE_SWITCH));
    save();
    /* A number under Optional is a 422, and the API clears it itself. */
    await sentOnce({ attachmentPolicy: "OPTIONAL" });
  });

  it("asks 'longer than how many days' only while on, and sends the pair together", async () => {
    await open([type({ attachmentPolicy: "OPTIONAL" })]);
    expect(screen.queryByLabelText(AFTER_DAYS)).toBeNull();

    fireEvent.click(control(FILE_SWITCH));
    fireEvent.change(control(AFTER_DAYS), { target: { value: "2" } });
    save();
    await sentOnce({
      attachmentPolicy: "REQUIRED",
      attachmentRequiredOverDays: 2,
    });
  });

  it("sends the number alone when only the number changes", async () => {
    await open([type({ attachmentPolicy: "REQUIRED" })]);
    fireEvent.change(control(AFTER_DAYS), { target: { value: "2" } });
    save();
    await sentOnce({ attachmentRequiredOverDays: 2 });
  });

  it("sends null for a request of any length, which is the only way to say so", async () => {
    await open([
      type({ attachmentPolicy: "REQUIRED", attachmentRequiredOverDays: 2 }),
    ]);
    expect(control(AFTER_DAYS).value).toBe("2");
    fireEvent.change(control(AFTER_DAYS), { target: { value: "" } });
    save();
    await sentOnce({ attachmentRequiredOverDays: null });
  });

  it("does not send a number of days that is not one", async () => {
    await open([type({ attachmentPolicy: "REQUIRED" })]);
    fireEvent.change(control(AFTER_DAYS), { target: { value: "two" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("drops the number when it is switched off", async () => {
    await open([
      type({ attachmentPolicy: "REQUIRED", attachmentRequiredOverDays: 2 }),
    ]);
    fireEvent.click(control(FILE_SWITCH));
    expect(screen.queryByLabelText(AFTER_DAYS)).toBeNull();
  });

  it("says the API's sentence beside Save and keeps the answers when it is refused", async () => {
    mocks.updateType.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "A supporting file cannot be required on a server with no file storage.",
      ),
    );
    await open([type()]);
    fireEvent.click(control(FILE_SWITCH));
    save();

    const dialog = screen.getByRole("dialog");
    expect(
      await within(dialog).findByText(/a server with no file storage/),
    ).toBeInTheDocument();
    expect(control(FILE_SWITCH).checked).toBe(true);
  });
});

describe("where a file cannot be attached at all", () => {
  it("is not offered at all (UAT 23 Nov, U5)", async () => {
    mocks.limits = limits({ storage: false });
    await open([type()]);
    expect(screen.queryByRole("switch", { name: FILE_SWITCH })).toBeNull();
  });

  it("keeps showing a type that is already required as on, and lets it be switched off", async () => {
    mocks.limits = limits({ storage: false });
    await open([
      type({ attachmentPolicy: "REQUIRED", attachmentRequiredOverDays: 2 }),
    ]);
    expect(control(FILE_SWITCH).checked).toBe(true);
    expect(control(FILE_SWITCH).disabled).toBe(false);
  });

  it("is offered while it is not known whether files can be kept", async () => {
    mocks.limits = null;
    await open([type()]);
    expect(control(FILE_SWITCH).disabled).toBe(false);
  });

  it("allows it where the server takes links and this build is set up to send them", async () => {
    vi.stubEnv(
      "NEXT_PUBLIC_LINKED_UPLOAD_URL",
      "https://uploader.example.test/prod",
    );
    mocks.limits = limits({ storage: false, links: true });
    await open([type()]);
    expect(control(FILE_SWITCH).disabled).toBe(false);
  });

  it("is not offered where the server takes links and this build has nowhere to send them", async () => {
    vi.stubEnv("NEXT_PUBLIC_LINKED_UPLOAD_URL", "");
    mocks.limits = limits({ storage: false, links: true });
    await open([type()]);
    expect(screen.queryByRole("switch", { name: FILE_SWITCH })).toBeNull();
  });
});

describe("the reason switch", () => {
  it("shows what the server says for the type that was opened", async () => {
    const rows = [
      type({ reasonRequired: true }),
      type({ id: "t-annual", name: "Annual", reasonRequired: false }),
    ];
    await open(rows, "Sick");
    expect(control(REASON_SWITCH).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    /* The second one opens on its own answers, not the first one's. */
    await edit("Annual");
    expect(control(REASON_SWITCH).checked).toBe(false);
  });

  it.each([
    [true, false],
    [false, true],
  ])("sends the reason alone: %s becomes %s", async (was, next) => {
    await open([type({ reasonRequired: was })]);
    fireEvent.click(control(REASON_SWITCH));
    save();
    await sentOnce({ reasonRequired: next });
  });

  it("says the API's sentence when it is refused", async () => {
    mocks.updateType.mockRejectedValue(
      new ApiError(403, "forbidden", "You cannot change leave settings."),
    );
    await open([type({ reasonRequired: true })]);
    fireEvent.click(control(REASON_SWITCH));
    save();
    expect(
      await screen.findByText("You cannot change leave settings."),
    ).toBeInTheDocument();
  });

  it("has no switch where the server did not send the setting, rather than one showing a default nobody chose", async () => {
    await open([type({ reasonRequired: null })]);
    expect(screen.queryByLabelText(REASON_SWITCH)).toBeNull();
    /* The file switch beside it is untouched. */
    expect(control(FILE_SWITCH)).toBeInTheDocument();
  });
});

describe("the days", () => {
  it("sends only what changed", async () => {
    await open([type({ entitledDays: 10 })]);
    fireEvent.change(control("Days a year"), { target: { value: "12" } });
    /* Everybody's balance moves with it, so it says so before it is saved. */
    expect(
      screen.getByText(/balance changes as soon as you save/),
    ).toBeTruthy();
    save();
    await sentOnce({ entitledDays: 12 });
  });

  it("will not carry over more than the days a year", async () => {
    await open([type({ entitledDays: 10 })]);
    fireEvent.change(control(/Carried over/), { target: { value: "11" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

describe("in the demo", () => {
  it("draws neither setting: there is no API to keep them, and a switch over nothing would write into nothing", async () => {
    mocks.connected = false;
    render(
      <ToastProvider>
        <LeavePolicyForm />
      </ToastProvider>,
    );
    await edit("Annual");
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
