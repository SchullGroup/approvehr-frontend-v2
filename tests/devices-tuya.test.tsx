import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiAttendanceDevice } from "@/lib/api/attendance";
import { deviceUserLabel } from "@/lib/api/attendance";
import { DevicesScreen } from "@/app/(app)/settings/devices/devices-screen";
import { seenWords } from "@/app/(app)/settings/devices/device-status";
import { EnrolmentsDrawer } from "@/app/(app)/settings/devices/enrolments-drawer";

/**
 * A Smart Life door is a device with no secret and no agent: the screen says
 * what it is, lets HR make it entry-only, warns when its sync has gone quiet,
 * and names the fingerprint numbers in words.
 */

const device = (
  over: Partial<ApiAttendanceDevice> = {},
): ApiAttendanceDevice => ({
  id: "d1",
  serialNumber: "tuya-abc",
  label: "Front door",
  workLocationId: null,
  workLocationName: null,
  active: true,
  lastSeenAt: null,
  secret: null,
  enrolments: 0,
  unmappedPunches: 0,
  archivedAt: null,
  createdAt: "2026-10-01T00:00:00.000Z",
  provider: "TUYA",
  entryOnly: true,
  syncStale: false,
  ...over,
});

let devices: ApiAttendanceDevice[] = [];
const update = vi.fn(async () => device());
const reload = vi.fn();
const rotateSecret = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  usePathname: () => "/settings/devices",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  usePermissions: () => ({ can: () => true, loading: false }),
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({ isConnected: true, isLoading: false }),
}));
vi.mock("@/lib/store/work-locations", () => ({
  useWorkLocationList: () => ({ locations: [], loading: false }),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({
    employees: [
      {
        id: "e1",
        firstName: "Ada",
        lastName: "Obi",
        jobTitle: "Clerk",
        employeeNo: "E1",
      },
    ],
    loading: false,
  }),
}));
vi.mock("@/lib/store/attendance-devices", () => ({
  useAttendanceDevices: () => ({
    devices,
    loading: false,
    error: null,
    source: "api",
    reload,
  }),
  useDeviceMutations: () => ({
    update,
    register: vi.fn(),
    archive: vi.fn(),
    restore: vi.fn(),
    rotateSecret,
    map: vi.fn(),
    unmap: vi.fn(),
  }),
  useDeviceEnrolments: () => ({
    enrolments: [],
    unmapped: [
      { deviceUserId: "fp:3", deviceUserName: "Ada Obi", punches: 4 },
      { deviceUserId: "card:12", deviceUserName: null, punches: 1 },
      { deviceUserId: "face:7", deviceUserName: "Tunde", punches: 2 },
      { deviceUserId: "0047", deviceUserName: null, punches: 1 },
    ],
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

beforeEach(() => {
  devices = [];
  update.mockClear();
});

describe("deviceUserLabel", () => {
  it("spells out fingerprints, cards and faces, and leaves anything else alone", () => {
    expect(deviceUserLabel("fp:3")).toBe("Fingerprint 3");
    expect(deviceUserLabel("card:12")).toBe("Card 12");
    expect(deviceUserLabel("face:7")).toBe("Face 7");
    expect(deviceUserLabel("0047")).toBe("0047");
  });
});

describe("the devices screen", () => {
  it("says a Smart Life device has gone quiet, and keeps its secret out of reach", async () => {
    devices = [device({ syncStale: true })];
    render(<DevicesScreen />);

    const row = screen.getByRole("row", { name: /Front door/ });
    expect(row.textContent).toContain("Smart Life, door entry only");
    expect(
      within(row).getAllByText("Not synced for 5 days").length,
    ).toBeGreaterThan(0);

    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "More actions for Front door" }),
    );
    expect(screen.queryByRole("menuitem", { name: "New secret" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Switch off" })).toBeTruthy();
  });

  it("opens the device from its row, and changes entry-only where it is said", async () => {
    devices = [device({ syncStale: true })];
    render(<DevicesScreen />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Front door" }));

    const drawer = screen.getByRole("dialog");
    expect(
      within(drawer).getByText(
        "Not synced for 5 days. Scans older than 7 days are lost.",
      ),
    ).toBeTruthy();
    await user.click(
      within(drawer).getByRole("switch", { name: "Door entry only" }),
    );
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith("d1", { entryOnly: false }),
    );
  });

  it("offers an agent device a new secret, and asks before issuing one", async () => {
    devices = [
      device({ provider: "AGENT", entryOnly: false, secret: "whsec_…abcd" }),
    ];
    render(<DevicesScreen />);
    expect(screen.queryByText(/Smart Life/)).toBeNull();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "More actions for Front door" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "New secret" }));
    expect(
      within(screen.getByRole("dialog")).getByText(
        /The current secret stops working at once/,
      ),
    ).toBeTruthy();
    expect(rotateSecret).not.toHaveBeenCalled();
  });

  it("says when a device was last heard from, and never dates one that never was", () => {
    const now = new Date("2026-12-23T12:00:00.000Z");
    expect(seenWords("2026-12-23T11:59:40.000Z", now, "Africa/Lagos")).toBe(
      "Seen just now",
    );
    expect(seenWords("2026-12-23T09:30:00.000Z", now, "Africa/Lagos")).toBe(
      "Seen 2 hours ago",
    );
    expect(seenWords("2026-12-22T11:00:00.000Z", now, "Africa/Lagos")).toBe(
      "Seen 1 day ago",
    );
    expect(
      seenWords("2026-11-02T11:00:00.000Z", now, "Africa/Lagos"),
    ).toContain("2 Nov");
    devices = [device()];
    render(<DevicesScreen />);
    expect(screen.getAllByText("Nothing yet").length).toBeGreaterThan(0);
  });
});

describe("the enrolments drawer", () => {
  it("shows fingerprint numbers as words beside the Smart Life name", () => {
    render(
      <EnrolmentsDrawer
        device={device()}
        canManage
        open
        onClose={() => {}}
        onChanged={() => {}}
      />,
    );
    const fp = screen.getByText("Fingerprint 3").closest("li")!;
    expect(within(fp).getByText(/Ada Obi/)).toBeTruthy();
    expect(screen.getByText("Card 12")).toBeTruthy();
    expect(screen.getByText("Face 7")).toBeTruthy();
    expect(screen.getByText("0047")).toBeTruthy();
  });
});
