import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type {
  ApiDepartmentBody,
  ApiDepartmentWeights,
} from "@/lib/api/department-weights";
import { DEPT_IDS, follows, owns, viewOf } from "./department-weights-fixtures";

/**
 * The hook behind the Departments tab.
 *
 * What is asserted is what a screen can rely on: not connected is no request and no list; a server that
 * predates it is not a failure and not an empty company; an answer that cannot be read is a failure and
 * never "no departments"; and **a write never blanks the screen**. The server's reply to a save or a
 * reset is published into the view at once, the whole view is read again, and the older answer never
 * covers a newer one.
 */

const api = vi.hoisted(() => ({
  read: vi.fn(),
  check: vi.fn(),
  save: vi.fn(),
  reset: vi.fn(),
}));
const session = vi.hoisted(() => ({ isConnected: true }));

vi.mock("@/lib/api/department-weights", async (original) => ({
  ...(await original<typeof import("@/lib/api/department-weights")>()),
  departmentWeightsApi: api,
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => session,
}));

import { useDepartmentWeights } from "@/lib/store/department-weights";

const body = {
  appraisals: {
    RESULTS: { weightBp: 4000, objectivesBp: 7000, tasksBp: 3000 },
    MANAGER: { weightBp: 4000 },
    SELF: { weightBp: 2000 },
  },
  sections: [],
} satisfies ApiDepartmentBody;

const first = () =>
  viewOf([
    follows(DEPT_IDS.ops, "Operations"),
    follows(DEPT_IDS.sales, "Sales"),
  ]);

beforeEach(() => {
  vi.resetAllMocks();
  session.isConnected = true;
  api.read.mockResolvedValue(first());
});

describe("reading", () => {
  it("is loading and then the list the server sent", async () => {
    const { result } = renderHook(() => useDepartmentWeights());
    expect(result.current.loading).toBe(true);
    expect(result.current.view).toBeNull();
    await waitFor(() => expect(result.current.view).not.toBeNull());
    expect(result.current.loading).toBe(false);
    expect(result.current.view?.departments.map((one) => one.name)).toEqual([
      "Operations",
      "Sales",
    ]);
  });

  it("asks for nothing and shows nothing with no server", () => {
    session.isConnected = false;
    const { result } = renderHook(() => useDepartmentWeights());
    expect(api.read).not.toHaveBeenCalled();
    expect(result.current.view).toBeNull();
    expect(result.current.connected).toBe(false);
    expect(result.current.loading).toBe(false);
  });

  it("calls a server that predates it exactly that, and not a failure or an empty company", async () => {
    api.read.mockRejectedValue(new ApiError(404, "not_found", "Not found"));
    const { result } = renderHook(() => useDepartmentWeights());
    await waitFor(() => expect(result.current.predates).toBe(true));
    expect(result.current.error).toBeNull();
    expect(result.current.view).toBeNull();
  });

  it("calls any other failure a failure", async () => {
    api.read.mockRejectedValue(new ApiError(500, "server", "Boom"));
    const { result } = renderHook(() => useDepartmentWeights());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.predates).toBe(false);
    expect(result.current.view).toBeNull();
  });

  it("calls an answer it cannot read a failure, and never a company with no departments", async () => {
    api.read.mockResolvedValue(null);
    const { result } = renderHook(() => useDepartmentWeights());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.view).toBeNull();
  });
});

describe("writing", () => {
  it("publishes the server's reply for the department at once, then reads the whole view again", async () => {
    const saved = owns(DEPT_IDS.ops, "Operations");
    api.save.mockResolvedValue(saved);
    /* The second read is slow, so what the screen shows meanwhile is the published reply. */
    let release: (value: ApiDepartmentWeights) => void = () => undefined;
    const { result } = renderHook(() => useDepartmentWeights());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    api.read.mockReturnValue(
      new Promise<ApiDepartmentWeights>((resolve) => {
        release = resolve;
      }),
    );
    await act(async () => {
      await result.current.save(DEPT_IDS.ops, body);
    });
    expect(api.save).toHaveBeenCalledWith(DEPT_IDS.ops, body);
    const ops = result.current.view?.departments.find(
      (one) => one.departmentId === DEPT_IDS.ops,
    );
    expect(ops?.state).toBe("OWN");
    /* Never blank while it reads again, and the others are left as they were. */
    expect(result.current.view).not.toBeNull();
    expect(
      result.current.view?.departments.find(
        (one) => one.departmentId === DEPT_IDS.sales,
      )?.state,
    ).toBe("COMPANY");
    await act(async () => {
      release(
        viewOf([saved, follows(DEPT_IDS.sales, "Sales")], {
          comparability: {
            differing: [{ departmentId: DEPT_IDS.ops, name: "Operations" }],
            sentence: "Scores will be less comparable across departments.",
          },
        }),
      );
    });
    await waitFor(() =>
      expect(result.current.view?.comparability?.sentence).toBe(
        "Scores will be less comparable across departments.",
      ),
    );
  });

  it("publishes a reset the same way", async () => {
    api.read.mockResolvedValue(viewOf([owns(DEPT_IDS.ops, "Operations")]));
    api.reset.mockResolvedValue(follows(DEPT_IDS.ops, "Operations"));
    const { result } = renderHook(() => useDepartmentWeights());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    /* What the server says when it is asked again, which is what a reset did. */
    api.read.mockResolvedValue(viewOf([follows(DEPT_IDS.ops, "Operations")]));
    await act(async () => {
      await result.current.reset(DEPT_IDS.ops);
    });
    expect(api.reset).toHaveBeenCalledWith(DEPT_IDS.ops);
    expect(result.current.view?.departments[0]?.state).toBe("COMPANY");
  });

  it("reads again even where the reply cannot be read, rather than claiming nothing happened", async () => {
    api.save.mockResolvedValue(null);
    const { result } = renderHook(() => useDepartmentWeights());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    const before = api.read.mock.calls.length;
    await act(async () => {
      await result.current.save(DEPT_IDS.ops, body);
    });
    await waitFor(() =>
      expect(api.read.mock.calls.length).toBeGreaterThan(before),
    );
  });

  it("throws the server's refusal and leaves the view as it was", async () => {
    api.save.mockRejectedValue(
      new ApiError(422, "unprocessable", "Quota is only asked of Sales."),
    );
    const { result } = renderHook(() => useDepartmentWeights());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    const reads = api.read.mock.calls.length;
    await expect(result.current.save(DEPT_IDS.ops, body)).rejects.toThrow(
      "Quota is only asked of Sales.",
    );
    expect(result.current.view?.departments[0]?.state).toBe("COMPANY");
    expect(api.read.mock.calls.length).toBe(reads);
  });

  it("passes a check through with the department, the set and the signal", async () => {
    api.check.mockResolvedValue({ ok: true, problems: [] });
    const { result } = renderHook(() => useDepartmentWeights());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    const signal = new AbortController().signal;
    await result.current.check(DEPT_IDS.sales, body, signal);
    expect(api.check).toHaveBeenCalledWith(DEPT_IDS.sales, body, signal);
  });

  it("gives the same functions render after render, so an editor's check does not run again for nothing", async () => {
    const { result, rerender } = renderHook(() => useDepartmentWeights());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    const check = result.current.check;
    rerender();
    expect(result.current.check).toBe(check);
  });
});
