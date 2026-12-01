import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  request,
}));

import {
  departmentWeightsApi,
  sentenceOf,
  toDepartmentState,
  toDepartmentWeights,
  type ApiDepartmentBody,
} from "@/lib/api/department-weights";
import {
  companyOf,
  DEPT_IDS,
  follows,
  owns,
  viewOf,
} from "./department-weights-fixtures";

/**
 * Weights per department, over the wire.
 *
 * What is asserted is what the reader claims and what it refuses to: every sentence is the server's and
 * is kept as it came, and an absent field is "the server did not say", never "follows the company". The
 * calls are asserted for their verb, path and body, because the body is the whole set.
 */

const wireState = (over: Record<string, unknown> = {}) => ({
  departmentId: DEPT_IDS.ops,
  name: "Operations",
  parentId: null,
  archived: false,
  people: 12,
  state: "COMPANY",
  sameAsCompany: null,
  differs: false,
  sentence: "Operations follows the company's weights.",
  weights: null,
  unavailable: [],
  problems: [],
  updatedAt: null,
  ...over,
});

const wireView = (over: Record<string, unknown> = {}) => ({
  editable: true,
  company: companyOf(),
  departments: [wireState()],
  mover: { keepStartingDepartment: true, sentence: "The mover sentence." },
  inheritance: { followParent: false, sentence: "The inheritance sentence." },
  ...over,
});

beforeEach(() => vi.resetAllMocks());

describe("a sub-department that follows the department above it", () => {
  const parent = { departmentId: DEPT_IDS.sales, name: "Sales" };

  it("is read as following that department, by its id and name", () => {
    const state = toDepartmentState(
      wireState({
        state: "PARENT",
        follows: parent,
        parentId: DEPT_IDS.sales,
        differs: true,
        weights: {
          appraisals: companyOf().appraisals,
          appraisalsTotalBp: 10000,
        },
      }),
    );
    expect(state?.state).toBe("PARENT");
    expect(state?.follows).toEqual(parent);
    /* What it is scored on is what it follows, so the weights are read like any other set. */
    expect(state?.appraisals).toHaveLength(3);
    expect(state?.differs).toBe(true);
  });

  it("is not a department this side can draw when the server did not say who it follows", () => {
    expect(toDepartmentState(wireState({ state: "PARENT" }))).toBeNull();
    expect(
      toDepartmentState(
        wireState({ state: "PARENT", follows: { name: "Sales" } }),
      ),
    ).toBeNull();
    expect(
      toDepartmentState(
        wireState({
          state: "PARENT",
          follows: { departmentId: DEPT_IDS.sales },
        }),
      ),
    ).toBeNull();
  });

  it("reads `follows` for no other state, whatever else the server sends", () => {
    expect(toDepartmentState(wireState())?.follows).toBeNull();
    expect(
      toDepartmentState(wireState({ state: "OWN", follows: parent }))?.follows,
    ).toBeNull();
  });
});

describe("the sub-department rule", () => {
  it("is read with the server's sentence exactly as it came", () => {
    expect(toDepartmentWeights(wireView())?.inheritance).toEqual({
      followParent: false,
      sentence: "The inheritance sentence.",
    });
    expect(
      toDepartmentWeights(
        wireView({ inheritance: { followParent: true, sentence: "  On.  " } }),
      )?.inheritance?.followParent,
    ).toBe(true);
  });

  it("is null, never off, where the server sent none: an API one deploy behind has no such setting", () => {
    expect(
      toDepartmentWeights(wireView({ inheritance: undefined }))?.inheritance,
    ).toBeNull();
    expect(
      toDepartmentWeights(wireView({ inheritance: { sentence: "No flag." } }))
        ?.inheritance,
    ).toBeNull();
  });

  it("claims no sentence of its own where the server sent a blank one", () => {
    expect(
      toDepartmentWeights(
        wireView({ inheritance: { followParent: true, sentence: "   " } }),
      )?.inheritance,
    ).toEqual({ followParent: true, sentence: null });
  });
});

describe("a department", () => {
  it("keeps the server's sentence exactly as it came", () => {
    const sentence =
      "Operations has weights of its own, which differ from the company's. They apply to Operations only. Its sub-departments (A and B) do not inherit them: each follows the company unless it has weights of its own.";
    const state = toDepartmentState(wireState({ state: "OWN", sentence }));
    expect(state?.sentence).toBe(sentence);
  });

  it("claims no sentence when the server sent none or a blank one", () => {
    expect(
      toDepartmentState(wireState({ sentence: undefined }))?.sentence,
    ).toBeNull();
    expect(
      toDepartmentState(wireState({ sentence: "   " }))?.sentence,
    ).toBeNull();
  });

  it("is not a department this side can draw unless it says which state it is in", () => {
    expect(toDepartmentState(wireState({ state: undefined }))).toBeNull();
    expect(toDepartmentState(wireState({ state: "SOMETHING" }))).toBeNull();
    expect(toDepartmentState(wireState({ name: "" }))).toBeNull();
    expect(
      toDepartmentState(wireState({ departmentId: undefined })),
    ).toBeNull();
  });

  it("reads what it is scored on from `weights`, and null while it follows the company", () => {
    const own = owns(DEPT_IDS.ops, "Operations");
    const state = toDepartmentState(
      wireState({
        state: "OWN",
        weights: {
          appraisals: own.appraisals,
          appraisalsTotalBp: 10000,
        },
      }),
    );
    expect(state?.appraisals).toHaveLength(3);
    expect(state?.appraisalsTotalBp).toBe(10000);
    expect(toDepartmentState(wireState())?.appraisals).toBeNull();
  });

  it("does not read `differs` or `sameAsCompany` into a claim the server did not make", () => {
    const state = toDepartmentState(
      wireState({ differs: undefined, sameAsCompany: undefined }),
    );
    expect(state?.differs).toBe(false);
    expect(state?.sameAsCompany).toBeNull();
  });

  it("keeps what the server says a department is never asked, with its sentence, and drops what is not both", () => {
    const state = toDepartmentState(
      wireState({
        unavailable: [
          {
            sectionId: "s1",
            competencyId: null,
            name: "Quota",
            sentence: "Quota is only asked of Sales.",
          },
          { sectionId: "s2", competencyId: "c2", name: "Pipeline" },
          { sectionId: null, competencyId: null, name: "x", sentence: "y" },
        ],
      }),
    );
    expect(state?.unavailable).toEqual([
      {
        sectionId: "s1",
        competencyId: null,
        name: "Quota",
        sentence: "Quota is only asked of Sales.",
      },
    ]);
  });

  it("keeps a problem's words and which row it names, and drops one with no words or no severity", () => {
    const state = toDepartmentState(
      wireState({
        problems: [
          {
            code: "SECTION_TOTAL",
            severity: "BLOCKER",
            message: "The sections under Manager appraisal add up to 80%.",
            appraisal: "MANAGER",
          },
          { code: "X", severity: "LOUD", message: "no" },
          { code: "Y", severity: "WARNING" },
        ],
      }),
    );
    expect(state?.problems).toEqual([
      {
        code: "SECTION_TOTAL",
        severity: "BLOCKER",
        message: "The sections under Manager appraisal add up to 80%.",
        appraisal: "MANAGER",
      },
    ]);
  });

  it("does not make up people", () => {
    expect(toDepartmentState(wireState({ people: undefined }))?.people).toBe(0);
  });
});

describe("the read", () => {
  it("reads the company, the departments, the rule and the sentence about comparability as they came", () => {
    const view = toDepartmentWeights(
      wireView({
        comparability: {
          differing: [{ departmentId: DEPT_IDS.ops, name: "Operations" }],
          sentence: "Scores will be less comparable across departments.",
        },
      }),
    );
    expect(view?.editable).toBe(true);
    expect(view?.company.appraisals).toHaveLength(3);
    expect(view?.departments.map((one) => one.name)).toEqual(["Operations"]);
    expect(view?.mover).toEqual({
      keepStartingDepartment: true,
      sentence: "The mover sentence.",
    });
    expect(view?.comparability?.sentence).toBe(
      "Scores will be less comparable across departments.",
    );
    expect(view?.comparability?.differing).toEqual([
      { departmentId: DEPT_IDS.ops, name: "Operations" },
    ]);
  });

  it("claims no comparison and no rule where the server sent none", () => {
    const view = toDepartmentWeights(
      wireView({ mover: undefined, comparability: undefined }),
    );
    expect(view?.comparability).toBeNull();
    expect(view?.mover).toBeNull();
  });

  it("is not readable without the company's weights or a list of departments", () => {
    expect(toDepartmentWeights(wireView({ company: undefined }))).toBeNull();
    expect(
      toDepartmentWeights(wireView({ departments: undefined })),
    ).toBeNull();
    expect(toDepartmentWeights(null)).toBeNull();
    expect(toDepartmentWeights("nope")).toBeNull();
  });

  it("is read only unless the server says the reader may change it", () => {
    expect(
      toDepartmentWeights(wireView({ editable: undefined }))?.editable,
    ).toBe(false);
  });

  it("leaves a department it cannot read out, and keeps the rest", () => {
    const view = toDepartmentWeights(
      wireView({ departments: [wireState(), { name: "no id" }] }),
    );
    expect(view?.departments).toHaveLength(1);
  });

  it("does not turn a view it was given back into a different one", () => {
    const given = viewOf([follows(DEPT_IDS.ops, "Operations")]);
    expect(
      toDepartmentWeights(JSON.parse(JSON.stringify(given))),
    ).not.toBeNull();
  });
});

describe("sentenceOf", () => {
  it("returns a sentence as it is and nothing for a blank or a non-string", () => {
    expect(sentenceOf("Scores are less comparable.")).toBe(
      "Scores are less comparable.",
    );
    expect(sentenceOf("")).toBeNull();
    expect(sentenceOf("  ")).toBeNull();
    expect(sentenceOf(undefined)).toBeNull();
    expect(sentenceOf(4)).toBeNull();
  });
});

describe("the calls", () => {
  const body: ApiDepartmentBody = {
    appraisals: {
      RESULTS: { weightBp: 5000, objectivesBp: 7000, tasksBp: 3000 },
      MANAGER: { weightBp: 3000 },
      SELF: { weightBp: 2000 },
    },
    sections: [],
  };

  it("reads from the department-weights route and resolves null for an answer it cannot read", async () => {
    request.mockResolvedValueOnce(wireView());
    expect(await departmentWeightsApi.read()).not.toBeNull();
    expect(request).toHaveBeenCalledWith("/performance/department-weights", {});
    request.mockResolvedValueOnce({ nonsense: true });
    expect(await departmentWeightsApi.read()).toBeNull();
  });

  it("checks with a POST of the whole set to that department's check", async () => {
    request.mockResolvedValueOnce({ ok: true, problems: [] });
    const signal = new AbortController().signal;
    await departmentWeightsApi.check(DEPT_IDS.ops, body, signal);
    expect(request).toHaveBeenCalledWith(
      `/performance/department-weights/${DEPT_IDS.ops}/check`,
      { method: "POST", body, signal },
    );
  });

  it("saves with a PUT of the whole set and resolves the department's new state", async () => {
    request.mockResolvedValueOnce(wireState({ state: "OWN" }));
    const state = await departmentWeightsApi.save(DEPT_IDS.ops, body);
    expect(request).toHaveBeenCalledWith(
      `/performance/department-weights/${DEPT_IDS.ops}`,
      { method: "PUT", body },
    );
    expect(state?.state).toBe("OWN");
  });

  it("resets with a DELETE and resolves the department's new state", async () => {
    request.mockResolvedValueOnce(wireState());
    const state = await departmentWeightsApi.reset(DEPT_IDS.ops);
    expect(request).toHaveBeenCalledWith(
      `/performance/department-weights/${DEPT_IDS.ops}`,
      { method: "DELETE" },
    );
    expect(state?.state).toBe("COMPANY");
  });

  it("lets a refusal through to the screen that asked", async () => {
    request.mockRejectedValueOnce(new Error("refused"));
    await expect(departmentWeightsApi.save(DEPT_IDS.ops, body)).rejects.toThrow(
      "refused",
    );
  });
});
