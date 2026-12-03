import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiTierMap } from "@/lib/api/appraiser-tiers";
import {
  IDS,
  adaRow,
  boRow,
  mapView,
  splitsView,
} from "./appraiser-tiers-fixtures";

/**
 * The hooks behind the tiers.
 *
 * What is asserted is what a screen can rely on: not connected is no request and nothing drawn; a server that
 * predates tiers is not a failure and not "no tiers"; an answer that cannot be read is a failure; the company's
 * splits are one request however many sections ask; and **a write never blanks the screen**: the server's reply
 * for the person is published into the map at once, the whole map is read again, and an older answer never
 * covers a newer one.
 */

const api = vi.hoisted(() => ({
  splits: vi.fn(),
  setSplit: vi.fn(),
  map: vi.fn(),
  setTiers: vi.fn(),
  setQuestionSplit: vi.fn(),
}));
const session = vi.hoisted(() => ({ isConnected: true }));

vi.mock("@/lib/api/appraiser-tiers", async (original) => ({
  ...(await original<typeof import("@/lib/api/appraiser-tiers")>()),
  appraiserTiersApi: api,
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => session,
}));

import {
  tierSplitsResource,
  useAppraiserTiers,
  useTierSplits,
} from "@/lib/store/appraiser-tiers";

beforeEach(() => {
  vi.resetAllMocks();
  tierSplitsResource.clear();
  session.isConnected = true;
  api.splits.mockResolvedValue(splitsView());
  api.map.mockResolvedValue(mapView());
});

describe("the company's splits", () => {
  it("is loading and then the sections the server sent, with whether any is split", async () => {
    const { result } = renderHook(() => useTierSplits());
    expect(result.current.loading).toBe(true);
    expect(result.current.view).toBeNull();
    expect(result.current.anySplit).toBeNull();
    await waitFor(() => expect(result.current.view).not.toBeNull());
    expect(result.current.loading).toBe(false);
    expect(result.current.anySplit).toBe(true);
    expect(result.current.sectionOf(IDS.behaviour)?.name).toBe(
      "Behavioural competency",
    );
    expect(result.current.sectionOf("nope")).toBeNull();
  });

  it("says no section is split when none is, which is a fact and not an absence", async () => {
    api.splits.mockResolvedValue(
      splitsView({
        sections: splitsView().sections.map((one) => ({ ...one, split: null })),
      }),
    );
    const { result } = renderHook(() => useTierSplits());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    expect(result.current.anySplit).toBe(false);
  });

  it("asks once however many sections ask", async () => {
    const a = renderHook(() => useTierSplits());
    const b = renderHook(() => useTierSplits());
    const c = renderHook(() => useTierSplits());
    await waitFor(() => expect(a.result.current.view).not.toBeNull());
    await waitFor(() => expect(c.result.current.view).not.toBeNull());
    expect(b.result.current.view).not.toBeNull();
    expect(api.splits).toHaveBeenCalledTimes(1);
  });

  it("asks for nothing and shows nothing with no server", () => {
    session.isConnected = false;
    const { result } = renderHook(() => useTierSplits());
    expect(api.splits).not.toHaveBeenCalled();
    expect(result.current.view).toBeNull();
    expect(result.current.connected).toBe(false);
    expect(result.current.loading).toBe(false);
  });

  it("calls a server that predates tiers exactly that, and not a failure", async () => {
    api.splits.mockRejectedValue(new ApiError(404, "not_found", "Not found"));
    const { result } = renderHook(() => useTierSplits());
    await waitFor(() => expect(result.current.predates).toBe(true));
    expect(result.current.error).toBeNull();
    expect(result.current.view).toBeNull();
    expect(result.current.anySplit).toBeNull();
  });

  it("calls any other failure a failure, and an answer it cannot read a failure too", async () => {
    api.splits.mockRejectedValue(new ApiError(500, "server", "Boom"));
    const first = renderHook(() => useTierSplits());
    await waitFor(() => expect(first.result.current.error).not.toBeNull());
    expect(first.result.current.predates).toBe(false);
    tierSplitsResource.clear();
    api.splits.mockResolvedValue(null);
    const second = renderHook(() => useTierSplits());
    await waitFor(() => expect(second.result.current.error).not.toBeNull());
    expect(second.result.current.view).toBeNull();
  });

  it("publishes the server's reply for the section into every card at once", async () => {
    const a = renderHook(() => useTierSplits());
    const b = renderHook(() => useTierSplits());
    await waitFor(() => expect(a.result.current.view).not.toBeNull());
    api.setSplit.mockResolvedValue({
      sectionId: IDS.core,
      name: "Core competency",
      order: 0,
      askedOfManager: true,
      split: { MANAGER: 10_000 },
    });
    await act(async () => {
      await a.result.current.save(IDS.core, { MANAGER: 10_000 });
    });
    expect(api.setSplit).toHaveBeenCalledWith(IDS.core, { MANAGER: 10_000 });
    expect(b.result.current.sectionOf(IDS.core)?.split).toEqual({
      MANAGER: 10_000,
    });
    /* Nobody was blanked, and the others are as they were. */
    expect(b.result.current.sectionOf(IDS.behaviour)?.split).not.toBeNull();
    expect(api.splits).toHaveBeenCalledTimes(1);
  });

  it("throws a refusal for the screen that asked to say in the server's words, and changes nothing", async () => {
    const { result } = renderHook(() => useTierSplits());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    api.setSplit.mockRejectedValue(
      new ApiError(422, "unprocessable", "The tiers add up to 90%."),
    );
    await expect(
      result.current.save(IDS.core, { MANAGER: 9000 }),
    ).rejects.toThrow("The tiers add up to 90%.");
    expect(result.current.sectionOf(IDS.core)?.split).toBeNull();
  });
});

describe("a period's tiers", () => {
  it("is loading and then the map", async () => {
    const { result } = renderHook(() => useAppraiserTiers(IDS.cycle));
    expect(result.current.loading).toBe(true);
    expect(result.current.map).toBeNull();
    await waitFor(() => expect(result.current.map).not.toBeNull());
    expect(result.current.map?.rows).toHaveLength(2);
    expect(api.map).toHaveBeenCalledWith(IDS.cycle, {}, expect.anything());
  });

  it("asks for nothing for no period, and for nothing with no server", () => {
    renderHook(() => useAppraiserTiers(null));
    expect(api.map).not.toHaveBeenCalled();
    session.isConnected = false;
    const { result } = renderHook(() => useAppraiserTiers(IDS.cycle));
    expect(api.map).not.toHaveBeenCalled();
    expect(result.current.map).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("calls a server that predates tiers exactly that, and a failure a failure", async () => {
    api.map.mockRejectedValue(new ApiError(404, "not_found", "Not found"));
    const old = renderHook(() => useAppraiserTiers(IDS.cycle));
    await waitFor(() => expect(old.result.current.predates).toBe(true));
    expect(old.result.current.error).toBeNull();
    api.map.mockRejectedValue(new ApiError(500, "server", "Boom"));
    const broken = renderHook(() => useAppraiserTiers(IDS.cycle));
    await waitFor(() => expect(broken.result.current.error).not.toBeNull());
    expect(broken.result.current.predates).toBe(false);
  });

  it("publishes the server's reply for the person at once, then reads the whole map again", async () => {
    const { result } = renderHook(() => useAppraiserTiers(IDS.cycle));
    await waitFor(() => expect(result.current.map).not.toBeNull());
    const changed = {
      ...boRow(),
      warnings: [],
      tiers: boRow().tiers.map((one) => ({ ...one, empty: false })),
    };
    api.setTiers.mockResolvedValue({
      subjectId: IDS.bo,
      row: changed,
      formsCreated: 1,
      removed: 0,
    });
    let release: (value: ApiTierMap) => void = () => undefined;
    api.map.mockReturnValue(
      new Promise<ApiTierMap>((resolve) => {
        release = resolve;
      }),
    );
    await act(async () => {
      await result.current.setTiers(IDS.bo, { TEAM_LEAD: [IDS.gus] });
    });
    expect(api.setTiers).toHaveBeenCalledWith(IDS.cycle, IDS.bo, {
      TEAM_LEAD: [IDS.gus],
    });
    expect(
      result.current.map?.rows.find((one) => one.employeeId === IDS.bo)
        ?.warnings,
    ).toEqual([]);
    expect(
      result.current.map?.rows.find((one) => one.employeeId === IDS.ada),
    ).toEqual(adaRow());
    await act(async () => {
      release(mapView({ rows: [adaRow(), changed] }));
    });
    await waitFor(() =>
      expect(
        result.current.map?.rows.find((one) => one.employeeId === IDS.bo)
          ?.warnings,
      ).toEqual([]),
    );
  });

  it("throws a refusal for the screen to say in the server's words", async () => {
    const { result } = renderHook(() => useAppraiserTiers(IDS.cycle));
    await waitFor(() => expect(result.current.map).not.toBeNull());
    api.setTiers.mockRejectedValue(
      new ApiError(
        409,
        "conflict",
        "Lead Test already sent their review of Ada Test.",
      ),
    );
    await expect(
      result.current.setTiers(IDS.ada, { TEAM_LEAD: [IDS.gus] }),
    ).rejects.toThrow("Lead Test already sent their review of Ada Test.");
  });
});
