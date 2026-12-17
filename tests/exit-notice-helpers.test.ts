import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_NOTICE_DAYS,
  NO_NOTICE_RULE,
  isShorterThanAsked,
  readNoticeDays,
  shortNoticeLine,
} from "@/lib/api/offboarding";

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    employeeId: null,
    actingId: "p-01",
  }),
}));

/**
 * The small pure rules behind the notice lines: which of two days is earlier,
 * the sentence for a short one, and what a typed number of days means.
 */

const RULE = { resignationNoticeDays: 30, earliestLastDay: "2027-01-15" };

describe("isShorterThanAsked", () => {
  it("is true only for a day before the earliest the rule allows", () => {
    expect(isShorterThanAsked("2027-01-14", RULE)).toBe(true);
    expect(isShorterThanAsked("2026-12-31", RULE)).toBe(true);
    expect(isShorterThanAsked("2027-01-15", RULE)).toBe(false);
    expect(isShorterThanAsked("2027-02-01", RULE)).toBe(false);
  });

  it("is false before a day has been picked", () => {
    expect(isShorterThanAsked("", RULE)).toBe(false);
  });

  it("is false with no rule, however early the day", () => {
    expect(isShorterThanAsked("2000-01-01", NO_NOTICE_RULE)).toBe(false);
    expect(
      isShorterThanAsked("2000-01-01", {
        resignationNoticeDays: 0,
        earliestLastDay: "2027-01-15",
      }),
    ).toBe(false);
    expect(
      isShorterThanAsked("2000-01-01", {
        resignationNoticeDays: 30,
        earliestLastDay: null,
      }),
    ).toBe(false);
  });
});

describe("shortNoticeLine", () => {
  it("names the days given against the days asked for", () => {
    expect(
      shortNoticeLine({
        shortNotice: true,
        requiredNoticeDays: 30,
        noticeDays: 12,
      }),
    ).toBe("Short notice: 12 of 30 days");
  });

  it("never shows a negative number of days given", () => {
    expect(
      shortNoticeLine({
        shortNotice: true,
        requiredNoticeDays: 30,
        noticeDays: -4,
      }),
    ).toBe("Short notice: 0 of 30 days");
  });

  it("is null unless the server flagged it", () => {
    expect(
      shortNoticeLine({
        shortNotice: false,
        requiredNoticeDays: 30,
        noticeDays: 12,
      }),
    ).toBeNull();
    expect(shortNoticeLine({ noticeDays: 12 })).toBeNull();
    expect(
      shortNoticeLine({
        shortNotice: true,
        requiredNoticeDays: null,
        noticeDays: 12,
      }),
    ).toBeNull();
  });
});

describe("readNoticeDays", () => {
  it("takes empty as none, and a whole number as itself", () => {
    expect(readNoticeDays("")).toEqual({ days: 0, problem: null });
    expect(readNoticeDays("  ")).toEqual({ days: 0, problem: null });
    expect(readNoticeDays("0")).toEqual({ days: 0, problem: null });
    expect(readNoticeDays("30")).toEqual({ days: 30, problem: null });
    expect(readNoticeDays(` ${MAX_NOTICE_DAYS} `)).toEqual({
      days: MAX_NOTICE_DAYS,
      problem: null,
    });
  });

  it("refuses what is not a whole number of days", () => {
    for (const typed of ["1.5", "-3", "abc", "3 0", "1e2", "+5"]) {
      const read = readNoticeDays(typed);
      expect(read.days, typed).toBeNull();
      expect(read.problem, typed).toBe("Use a whole number of days.");
    }
  });

  it("refuses more than the ceiling", () => {
    expect(readNoticeDays("181")).toEqual({
      days: null,
      problem: "Pick 180 days or fewer.",
    });
  });
});

/* The demo is the same product: a rule set in this browser reaches an exit
   recorded in it, and a short one is flagged the way the API flags it. */
describe("the demo, with no server", () => {
  beforeEach(async () => {
    const { resetOffboardingDemo } = await import("@/lib/store/offboarding");
    resetOffboardingDemo();
  });

  const resign = async (lastWorkingDay: string, employeeId = "p-02") => {
    const { renderHook } = await import("@testing-library/react");
    const { useStartExit } = await import("@/lib/store/offboarding");
    const { result } = renderHook(() => useStartExit());
    return result.current.start({
      employeeId,
      kind: "RESIGNATION",
      reason: "New role",
      lastWorkingDay,
    });
  };

  const setRule = async (days: number) => {
    const { renderHook, act } = await import("@testing-library/react");
    const { useSaveExitPolicy } = await import("@/lib/store/offboarding");
    const { result } = renderHook(() => useSaveExitPolicy());
    await act(async () => {
      await result.current.save(days);
    });
  };

  it("starts with no rule, and exits carry none", async () => {
    const { renderHook } = await import("@testing-library/react");
    const { useExitPolicy } = await import("@/lib/store/offboarding");
    const { result } = renderHook(() => useExitPolicy());
    expect(result.current.policy).toEqual(NO_NOTICE_RULE);

    const made = await resign("2026-08-20");
    expect(made.requiredNoticeDays).toBeNull();
    expect(made.shortNotice).toBe(false);
  });

  it("reads a saved rule back with the earliest last day", async () => {
    const { renderHook, act } = await import("@testing-library/react");
    const { useExitPolicy, useSaveExitPolicy } =
      await import("@/lib/store/offboarding");
    const policy = renderHook(() => useExitPolicy());
    const save = renderHook(() => useSaveExitPolicy());

    await act(async () => {
      await save.result.current.save(30);
    });

    expect(policy.result.current.policy).toEqual({
      resignationNoticeDays: 30,
      earliestLastDay: "2026-09-18",
    });

    await act(async () => {
      await save.result.current.save(0);
    });
    expect(policy.result.current.policy).toEqual(NO_NOTICE_RULE);
  });

  it("flags a resignation that gave fewer days, and records it all the same", async () => {
    await setRule(30);
    const made = await resign("2026-08-31");
    expect(made.id).toBeTruthy();
    expect(made.noticeDays).toBe(12);
    expect(made.requiredNoticeDays).toBe(30);
    expect(made.shortNotice).toBe(true);
  });

  it("does not flag one that gave enough", async () => {
    await setRule(30);
    const made = await resign("2026-09-18");
    expect(made.noticeDays).toBe(30);
    expect(made.requiredNoticeDays).toBe(30);
    expect(made.shortNotice).toBe(false);
  });

  it("holds an exit to the rule it started under, not to a later one", async () => {
    await setRule(30);
    const made = await resign("2026-09-18");
    await setRule(90);
    const { renderHook } = await import("@testing-library/react");
    const { useExit } = await import("@/lib/store/offboarding");
    const { result } = renderHook(() => useExit(made.id));
    expect(result.current.exit?.requiredNoticeDays).toBe(30);
    expect(result.current.exit?.shortNotice).toBe(false);
  });

  it("holds only a resignation to the rule", async () => {
    await setRule(30);
    const { renderHook } = await import("@testing-library/react");
    const { useStartExit } = await import("@/lib/store/offboarding");
    const { result } = renderHook(() => useStartExit());
    const made = await result.current.start({
      employeeId: "p-03",
      kind: "TERMINATION",
      reason: "Role removed",
      lastWorkingDay: "2026-08-20",
    });
    expect(made.requiredNoticeDays).toBeNull();
    expect(made.shortNotice).toBe(false);
  });
});
