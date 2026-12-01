import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiFeatures } from "@/lib/api/setup";

/**
 * The company's "sub-departments follow the weights of the department above them" setting, as the web
 * reads and writes it.
 *
 * It is `null` (not off) wherever the server has not said: while the store loads, from an API one deploy
 * behind that has no such setting, and offline. A switch is offered only for a setting the server
 * actually has, so reading the unknown as off would put a switch over something that does not exist
 * there. A change is one write that says only that, and what the server answers is what the store holds.
 *
 * The features store is a module-level singleton, so each case gets a fresh one.
 */

const api = vi.hoisted(() => ({ features: vi.fn(), updateFeatures: vi.fn() }));

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: true,
    isLoading: false,
    user: { organizationId: "org-1" },
    can: () => true,
  }),
}));
vi.mock("@/lib/api/setup", async (original) => ({
  ...(await original<typeof import("@/lib/api/setup")>()),
  setup: { features: api.features, updateFeatures: api.updateFeatures },
}));

const features = (over: Partial<ApiFeatures> = {}): ApiFeatures => ({
  headcountBand: "UNDER_10",
  shifts: false,
  loans: false,
  expenses: false,
  appraisals: true,
  departments: false,
  hiring: true,
  grades: false,
  attendance: true,
  surveys: false,
  taxSetup: true,
  pensionSetup: true,
  bankDetails: true,
  multiAppraiser: false,
  leaveTwoStepApproval: false,
  probationTracking: false,
  probationMonths: 6,
  twoFactor: false,
  stepUpActions: [],
  setupStep: 5,
  totalSteps: 5,
  setupCompletedAt: "2026-01-01T00:00:00.000Z",
  setupRequired: false,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
});

async function read() {
  const { useFeatureSettings } = await import("@/lib/store/features");
  return renderHook(() => useFeatureSettings());
}

describe("subDepartmentsFollowParent", () => {
  /* The mover switch is a different setting with the same shape: neither reads the other. */
  it("is not the mover switch, and neither reads the other", async () => {
    api.features.mockResolvedValue(
      features({
        keepStartingDepartmentWeights: true,
        subDepartmentsFollowParent: false,
      }),
    );
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.keepStartingDepartmentWeights).toBe(true);
    expect(result.current.subDepartmentsFollowParent).toBe(false);
  });

  it("is null while the store loads, and then what the server says", async () => {
    api.features.mockResolvedValue(
      features({ subDepartmentsFollowParent: true }),
    );
    const { result } = await read();
    expect(result.current.loading).toBe(true);
    expect(result.current.subDepartmentsFollowParent).toBeNull();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.subDepartmentsFollowParent).toBe(true);
  });

  it("reads off as off, which is a company's answer and not a server that did not say", async () => {
    api.features.mockResolvedValue(
      features({ subDepartmentsFollowParent: false }),
    );
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.subDepartmentsFollowParent).toBe(false);
  });

  it("is null, not off and not on, from an API one deploy behind that does not send it", async () => {
    api.features.mockResolvedValue(features({ useSubsections: true }));
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.subDepartmentsFollowParent).toBeNull();
    /* And what that server does send is untouched by it. */
    expect(result.current.useSubsections).toBe(true);
  });

  it("is saved as one write that says only that, and the store holds the server's answer", async () => {
    api.features.mockResolvedValue(
      features({ subDepartmentsFollowParent: true }),
    );
    api.updateFeatures.mockResolvedValue(
      features({ subDepartmentsFollowParent: false }),
    );
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.setSubDepartmentsFollowParent(false);
    });
    expect(api.updateFeatures).toHaveBeenCalledTimes(1);
    expect(api.updateFeatures).toHaveBeenCalledWith({
      subDepartmentsFollowParent: false,
    });
    await waitFor(() =>
      expect(result.current.subDepartmentsFollowParent).toBe(false),
    );
  });

  it("is not one of the module flags that decide which screens exist", async () => {
    api.features.mockResolvedValue(
      features({ subDepartmentsFollowParent: false }),
    );
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect("subDepartmentsFollowParent" in result.current.flags).toBe(false);
  });

  it("passes the server's refusal through and keeps the setting where it was", async () => {
    api.features.mockResolvedValue(
      features({ subDepartmentsFollowParent: true }),
    );
    api.updateFeatures.mockRejectedValue(new Error("Not allowed."));
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await expect(
      result.current.setSubDepartmentsFollowParent(false),
    ).rejects.toThrow("Not allowed.");
    expect(result.current.subDepartmentsFollowParent).toBe(true);
    expect(result.current.saving).toBeNull();
  });
});
