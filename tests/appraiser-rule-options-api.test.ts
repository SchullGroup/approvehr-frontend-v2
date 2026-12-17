import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  request,
}));

import {
  PRECEDENCES,
  appraiserRuleOptionsApi,
  toRuleOptions,
} from "@/lib/api/appraiser-rule-options";

/**
 * The two company settings for the appraiser rules, over the wire.
 *
 * What is asserted is what the reader claims and what it refuses to: an answer whose two settings it
 * cannot read is **no answer**, never a company on its defaults; a sentence is kept as it came and an
 * absent one draws none; a count that is absent is `null` and never a nought; and a change sends only the
 * setting that changed.
 */

const wire = (over: Record<string, unknown> = {}) => ({
  departmentRulesReachSubDepartments: false,
  appraiserRulePrecedence: "CONFLICT",
  reach: {
    sentence: "Turned on, 3 people would be appraised by it.",
    people: 3,
  },
  precedence: { sentence: "Neither is used.", people: 1 },
  when: "A period reads this when it starts.",
  ...over,
});

beforeEach(() => vi.resetAllMocks());

describe("reading the answer", () => {
  it("keeps both settings, both sentences, both counts and the line about when", () => {
    expect(toRuleOptions(wire())).toEqual({
      departmentRulesReachSubDepartments: false,
      appraiserRulePrecedence: "CONFLICT",
      reach: {
        sentence: "Turned on, 3 people would be appraised by it.",
        people: 3,
      },
      precedence: { sentence: "Neither is used.", people: 1 },
      when: "A period reads this when it starts.",
    });
  });

  it("reads each way a rule can win", () => {
    for (const value of PRECEDENCES) {
      expect(
        toRuleOptions(wire({ appraiserRulePrecedence: value }))
          ?.appraiserRulePrecedence,
      ).toBe(value);
    }
  });

  it("is no answer where the reach setting is not a boolean: a switch over a guess would look saved", () => {
    expect(
      toRuleOptions(wire({ departmentRulesReachSubDepartments: "no" })),
    ).toBeNull();
    expect(
      toRuleOptions(wire({ departmentRulesReachSubDepartments: undefined })),
    ).toBeNull();
  });

  it("is no answer where the precedence is not one it knows", () => {
    expect(toRuleOptions(wire({ appraiserRulePrecedence: "BOTH" }))).toBeNull();
    expect(
      toRuleOptions(wire({ appraiserRulePrecedence: undefined })),
    ).toBeNull();
  });

  it("is no answer for something that is not an object", () => {
    expect(toRuleOptions(null)).toBeNull();
    expect(toRuleOptions("yes")).toBeNull();
  });

  it("draws no sentence where the server sent none, and never one of its own", () => {
    const view = toRuleOptions(
      wire({
        reach: { people: 2 },
        precedence: { sentence: "   ", people: 2 },
        when: undefined,
      }),
    );
    expect(view?.reach.sentence).toBeNull();
    expect(view?.precedence.sentence).toBeNull();
    expect(view?.when).toBeNull();
  });

  it("keeps a count that is a nought and never makes one up for an absent or unreadable count", () => {
    expect(
      toRuleOptions(wire({ reach: { sentence: "x", people: 0 } }))?.reach
        .people,
    ).toBe(0);
    for (const people of [undefined, -1, 1.5, "3", null]) {
      expect(
        toRuleOptions(wire({ reach: { sentence: "x", people } }))?.reach.people,
      ).toBeNull();
    }
    expect(toRuleOptions(wire({ reach: undefined }))?.reach).toEqual({
      sentence: null,
      people: null,
    });
  });
});

describe("the calls", () => {
  it("reads from the one route, with the signal it was given", async () => {
    request.mockResolvedValue(wire());
    const signal = new AbortController().signal;
    const view = await appraiserRuleOptionsApi.read(signal);
    expect(request).toHaveBeenCalledWith(
      "/performance/appraiser-rule-options",
      { signal },
    );
    expect(view?.appraiserRulePrecedence).toBe("CONFLICT");
  });

  it("resolves null for an answer it cannot read", async () => {
    request.mockResolvedValue({ unexpected: true });
    expect(await appraiserRuleOptionsApi.read()).toBeNull();
  });

  it("changes the reach setting with a PUT that carries that setting and nothing else", async () => {
    request.mockResolvedValue(
      wire({ departmentRulesReachSubDepartments: true }),
    );
    const view = await appraiserRuleOptionsApi.save({
      departmentRulesReachSubDepartments: true,
    });
    expect(request).toHaveBeenCalledWith(
      "/performance/appraiser-rule-options",
      { method: "PUT", body: { departmentRulesReachSubDepartments: true } },
    );
    expect(view?.departmentRulesReachSubDepartments).toBe(true);
  });

  it("changes which rule wins with a PUT that carries that setting and nothing else", async () => {
    request.mockResolvedValue(wire({ appraiserRulePrecedence: "TEAM" }));
    await appraiserRuleOptionsApi.save({ appraiserRulePrecedence: "TEAM" });
    expect(request).toHaveBeenCalledWith(
      "/performance/appraiser-rule-options",
      { method: "PUT", body: { appraiserRulePrecedence: "TEAM" } },
    );
  });

  it("resolves null for a save whose answer it cannot read, and lets a refusal through", async () => {
    request.mockResolvedValueOnce({});
    expect(
      await appraiserRuleOptionsApi.save({
        departmentRulesReachSubDepartments: false,
      }),
    ).toBeNull();
    request.mockRejectedValueOnce(new Error("refused"));
    await expect(
      appraiserRuleOptionsApi.save({ appraiserRulePrecedence: "JOB_ROLE" }),
    ).rejects.toThrow("refused");
  });
});
