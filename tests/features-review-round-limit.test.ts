import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiFeatures } from "@/lib/api/setup";

/**
 * How many times HR may send one manager's appraisal to the person it is about, as the web reads and
 * writes it.
 *
 * It is `null` (not two) wherever the server has not said: while the store loads, from an API one
 * deploy behind that has no such setting, and offline. Every company that has chosen nothing has two,
 * but that is the server's fact about a server that has the setting, and a control is offered only for
 * a setting the server actually has. Reading the unknown as two would put a box over something that
 * does not exist there, and tell a company on such a server that HR may send an appraisal twice.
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

describe("reviewRoundLimit", () => {
  it("is null while the store loads, and then the number the server holds", async () => {
    api.features.mockResolvedValue(features({ reviewRoundLimit: 3 }));
    const { result } = await read();
    expect(result.current.loading).toBe(true);
    expect(result.current.reviewRoundLimit).toBeNull();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.reviewRoundLimit).toBe(3);
  });

  it("reads the company's default of two as two, because the server said it", async () => {
    api.features.mockResolvedValue(features({ reviewRoundLimit: 2 }));
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.reviewRoundLimit).toBe(2);
  });

  it("is null, not two, from an API one deploy behind that does not send it", async () => {
    api.features.mockResolvedValue(features({ useSubsections: true }));
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.reviewRoundLimit).toBeNull();
    /* And what that server does send is untouched by it. */
    expect(result.current.useSubsections).toBe(true);
  });

  it("is saved as one write that says only that, and the store holds the server's answer", async () => {
    api.features.mockResolvedValue(features({ reviewRoundLimit: 2 }));
    api.updateFeatures.mockResolvedValue(features({ reviewRoundLimit: 4 }));
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.setReviewRoundLimit(4);
    });
    expect(api.updateFeatures).toHaveBeenCalledTimes(1);
    expect(api.updateFeatures).toHaveBeenCalledWith({ reviewRoundLimit: 4 });
    await waitFor(() => expect(result.current.reviewRoundLimit).toBe(4));
  });

  it("is not one of the module flags that decide which screens exist", async () => {
    api.features.mockResolvedValue(features({ reviewRoundLimit: 2 }));
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect("reviewRoundLimit" in result.current.flags).toBe(false);
  });

  it("passes the server's refusal through and keeps the number where it was", async () => {
    api.features.mockResolvedValue(features({ reviewRoundLimit: 2 }));
    api.updateFeatures.mockRejectedValue(new Error("Not allowed."));
    const { result } = await read();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await expect(result.current.setReviewRoundLimit(5)).rejects.toThrow(
      "Not allowed.",
    );
    expect(result.current.reviewRoundLimit).toBe(2);
    expect(result.current.saving).toBeNull();
  });
});
