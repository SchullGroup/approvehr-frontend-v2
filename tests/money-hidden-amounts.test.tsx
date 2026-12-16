import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import {
  formatMoney,
  formatMoneyRaw,
  MONEY_MASK,
  moneyHiddenNow,
} from "@/components/ui/money-format";
import { formatKobo } from "@/lib/api/payroll";
import { useMoneyPrivacy } from "@/lib/store/money-privacy";

const KEY = "approvehr.money.privacy";

/**
 * jsdom's `localStorage` in this environment has no working methods, so each
 * test gets a real one. The preference store hydrates once per module and keeps
 * its cache, which is the other reason to start every case from a fresh backing
 * object.
 */
beforeEach(() => {
  let held: Record<string, string> = {};
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => held[k] ?? null,
      setItem: (k: string, v: string) => {
        held[k] = v;
      },
      removeItem: (k: string) => {
        delete held[k];
      },
      clear: () => {
        held = {};
      },
    },
  });
});

describe("hide amounts", () => {
  it("shows every figure until somebody hides them", () => {
    expect(moneyHiddenNow()).toBe(false);
    expect(formatMoney(1_450_000)).toBe("₦1,450,000");
    expect(formatKobo(145_000_000)).toBe("₦1,450,000.00");
  });

  it("is switched by the Settings option, and the formatter reads what it wrote", () => {
    const { result } = renderHook(() => useMoneyPrivacy());

    act(() => result.current.setHidden(true));

    expect(moneyHiddenNow()).toBe(true);
    expect(formatMoney(1_450_000)).toBe(MONEY_MASK);
    expect(formatKobo(145_000_000)).toBe(MONEY_MASK);

    act(() => result.current.setHidden(false));

    expect(moneyHiddenNow()).toBe(false);
    expect(formatMoney(1_450_000)).toBe("₦1,450,000");
  });

  it("masks a small and a large amount identically, so the mask leaks no size", () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ v: 1, data: { hidden: true } }),
    );
    expect(formatMoney(18_000)).toBe(formatMoney(1_450_000_000));
    expect(formatMoney(-80_000, "NGN", { decimals: true })).toBe(MONEY_MASK);
  });

  it("lets a caller that decides for itself still format the figure", () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ v: 1, data: { hidden: true } }),
    );
    expect(formatMoneyRaw(18_000)).toBe("₦18,000");
  });

  it("treats an unreadable or foreign preference as not hidden", () => {
    window.localStorage.setItem(KEY, "{not json");
    expect(moneyHiddenNow()).toBe(false);
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ v: 99, data: { hidden: true } }),
    );
    expect(moneyHiddenNow()).toBe(false);
  });
});
