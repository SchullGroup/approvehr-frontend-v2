import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiStandingRow } from "@/lib/api/performance";
import {
  defaultWords,
  draftDefaultOf,
  standingRowsFromApi,
  viaLabel,
} from "@/lib/performance/appraiser-default";

/**
 * The wire for who appraises whom with no period, and the rules behind it, and how the screen reads it.
 *
 * Nothing about a path, a verb or a body is visible to `tsc`, and the server refuses a wrong one in a way
 * that looks like a bug in the screen. The reading matters for a different reason: a rule that is drawn as
 * "the reporting line" tells somebody their appraiser is one thing when the period will use another, and
 * a server that has no such read must be told apart from one with nothing to say.
 */

let request: Mock<(...args: unknown[]) => Promise<unknown>>;
let connected = true;

vi.mock("@/lib/api/client", async (original) => {
  const real = await original<typeof import("@/lib/api/client")>();
  return {
    ...real,
    request: (...args: unknown[]) => request(...args),
    requestPaged: vi.fn(),
  };
});
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: connected }),
}));

const { performanceApi } = await import("@/lib/api/performance");
const {
  useStandingAppraiserMutations,
  useStandingAppraiserMap,
  useAppraiserRules,
} = await import("@/lib/store/performance");

beforeEach(() => {
  request = vi.fn().mockResolvedValue({});
  connected = true;
});

const entry = {
  appraiserId: "a-1",
  role: "LINE_MANAGER" as const,
  weightBp: 10_000,
};

describe("the calls", () => {
  it("reads the standing map from the appraiser map route, narrowed only when asked", async () => {
    await performanceApi.standingAppraiserMap({});
    expect(request).toHaveBeenCalledWith("/performance/appraiser-map", {
      query: { departmentId: undefined, exceptionsOnly: undefined },
    });
  });

  it("sets one person's own setting with a PUT of the whole set", async () => {
    await performanceApi.setStandingAppraisers("emp-9", [entry]);
    expect(request).toHaveBeenCalledWith("/performance/appraiser-map/emp-9", {
      method: "PUT",
      body: { appraisers: [entry] },
    });
  });

  it("reads the rules", async () => {
    await performanceApi.appraiserRules();
    expect(request).toHaveBeenCalledWith("/performance/appraiser-rules", {});
  });

  it.each([
    ["TEAM", "team"],
    ["JOB_ROLE", "job-role"],
    ["DEPARTMENT", "department"],
  ] as const)(
    "sets a %s rule at the %s path, with the whole set",
    async (kind, path) => {
      await performanceApi.setAppraiserRule(kind, "g-1", [entry]);
      expect(request).toHaveBeenCalledWith(
        `/performance/appraiser-rules/${path}/g-1`,
        { method: "PUT", body: { appraisers: [entry] } },
      );
    },
  );

  it("removes a rule by sending an empty set, never a DELETE", async () => {
    await performanceApi.setAppraiserRule("TEAM", "g-1", []);
    expect(request).toHaveBeenCalledWith(
      "/performance/appraiser-rules/team/g-1",
      {
        method: "PUT",
        body: { appraisers: [] },
      },
    );
  });
});

describe("the writes offline", () => {
  it("refuse, in the sentence every appraiser write uses, and ask nothing", async () => {
    connected = false;
    const { result } = renderHook(() => useStandingAppraiserMutations());
    expect(result.current.editable).toBe(false);
    await expect(result.current.setStanding("emp-9", [entry])).rejects.toThrow(
      /needs the API/i,
    );
    await expect(
      result.current.setRule("TEAM", "g-1", [entry]),
    ).rejects.toThrow(/needs the API/i);
    expect(request).not.toHaveBeenCalled();
  });
});

describe("a server with no such read", () => {
  it("is told apart from an empty answer: the standing map reports it as not available", async () => {
    request.mockRejectedValue(new ApiError(404, "not_found", "Not found"));
    const { result } = renderHook(() => useStandingAppraiserMap());
    await vi.waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.available).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.map).toBeNull();
  });

  it("is told apart from an empty answer: the rules report it as not available", async () => {
    request.mockRejectedValue(new ApiError(404, "not_found", "Not found"));
    const { result } = renderHook(() => useAppraiserRules());
    await vi.waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.available).toBe(false);
    expect(result.current.rules).toBeNull();
  });

  it("keeps any other failure a failure", async () => {
    request.mockRejectedValue(new ApiError(500, "internal", "Broken"));
    const { result } = renderHook(() => useAppraiserRules());
    await vi.waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.available).toBe(true);
    expect(result.current.error?.status).toBe(500);
  });

  it("an empty list of rules is a list, not an absence", async () => {
    request.mockResolvedValue({ rules: [] });
    const { result } = renderHook(() => useAppraiserRules());
    await vi.waitFor(() => expect(result.current.rules).toEqual([]));
    expect(result.current.available).toBe(true);
  });
});

const standing = (over: Partial<ApiStandingRow> = {}): ApiStandingRow => ({
  employeeId: "e-1",
  employeeName: "Ada Test",
  jobTitle: "Analyst",
  departmentId: null,
  departmentName: "Platform",
  lineManagerId: "boss",
  lineManagerName: "Boss Test",
  source: "REPORTING_LINE",
  via: null,
  appraisers: [
    {
      appraiserId: "boss",
      appraiserName: "Boss Test",
      jobTitle: "Head",
      role: "LINE_MANAGER",
      roleLabel: "Line manager",
      weightBp: 10_000,
      note: null,
      source: "REPORTING_LINE",
      via: null,
      unavailable: false,
    },
  ],
  standing: [],
  exceptions: [],
  ...over,
});

describe("reading the standing map", () => {
  it("says a rule is a rule, with the group's name, and not the reporting line", () => {
    const via = { kind: "TEAM" as const, id: "t-1", name: "Platform" };
    const [row] = standingRowsFromApi([
      standing({
        source: "SET",
        via,
        appraisers: [
          {
            ...standing().appraisers[0]!,
            appraiserId: "ngozi",
            appraiserName: "Ngozi Test",
            source: "SET",
            via,
          },
        ],
      }),
    ]);
    expect(row?.appraiser).toEqual({
      source: "rule",
      id: "ngozi",
      name: "Ngozi Test",
      via: "the Platform team",
    });
    expect(defaultWords(row!.appraiser)).toBe(
      "Ngozi Test, from the rule for the Platform team",
    );
    expect(row?.own).toBe(false);
  });

  it("says a person's own setting is theirs, and lets it be taken off", () => {
    const [row] = standingRowsFromApi([
      standing({
        source: "SET",
        standing: standing().appraisers,
        appraisers: [{ ...standing().appraisers[0]!, source: "SET" }],
      }),
    ]);
    expect(row?.appraiser.source).toBe("set");
    expect(row?.own).toBe(true);
    expect(defaultWords(row!.appraiser)).toBe("Boss Test, set for them");
  });

  it("counts the others when several share the mark, and shows what is wrong in the server's words", () => {
    const first = standing().appraisers[0]!;
    const [row] = standingRowsFromApi([
      standing({
        appraisers: [
          first,
          { ...first, appraiserId: "b", appraiserName: "B", weightBp: 5000 },
        ],
        exceptions: [
          {
            severity: "WARNING",
            code: "CONFLICTING_RULES",
            message: "Two rules disagree.",
          },
          { severity: "WARNING", code: "NO_APPRAISER", message: "Nobody." },
        ],
      }),
    ]);
    expect(row?.more).toBe(1);
    /* "Nobody would appraise them" is the page's own to-do line, not a mark on a row that has an appraiser. */
    expect(row?.warnings?.map((one) => one.message)).toEqual([
      "Two rules disagree.",
    ]);
  });

  it("reads nobody as HR, as the older reading did, and never as a named person", () => {
    const [row] = standingRowsFromApi([
      standing({ source: null, appraisers: [] }),
    ]);
    expect(row?.appraiser).toEqual({ source: "hr", id: null, name: null });
  });

  it("names the three kinds of group", () => {
    expect(viaLabel({ kind: "TEAM", id: "x", name: "Platform" })).toBe(
      "the Platform team",
    );
    expect(viaLabel({ kind: "JOB_ROLE", id: "x", name: "Engineer" })).toBe(
      "the Engineer job role",
    );
    expect(viaLabel({ kind: "DEPARTMENT", id: "x", name: "Sales" })).toBe(
      "the Sales department",
    );
  });
});

describe("what a draft period says its start will use", () => {
  const row = {
    appraisers: [],
    lineManagerId: "boss",
    lineManagerName: "Boss Test",
    departmentId: null,
    employeeId: "e-1",
  };

  it("prefers the server's answer, which knows about rules and a person's own setting", () => {
    const told = draftDefaultOf(
      {
        ...row,
        defaultAppraisers: [
          {
            ...standing().appraisers[0]!,
            appraiserId: "ngozi",
            appraiserName: "Ngozi Test",
            source: "SET",
            via: { kind: "TEAM", id: "t-1", name: "Platform" },
          },
        ],
      },
      "DRAFT",
      new Map(),
    );
    expect(told).toMatchObject({
      source: "rule",
      name: "Ngozi Test",
      via: "the Platform team",
    });
  });

  it("reads a server that does not say the way it always did: the recorded manager", () => {
    const told = draftDefaultOf({ ...row }, "DRAFT", new Map());
    expect(told).toMatchObject({ source: "manager", id: "boss" });
  });

  it("says nothing once the period has started", () => {
    expect(draftDefaultOf({ ...row }, "SELF", new Map())).toBeNull();
  });
});
