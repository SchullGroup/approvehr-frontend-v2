"use client";

import { useCallback, useMemo } from "react";
import { useCan } from "@/lib/permissions";
import { usePayComponents } from "@/lib/store/pay-components";
import {
  mergeTypes,
  sameType,
  type LineKind,
  type LineType,
} from "./line-types";
import { usePayrollSettings } from "./use-settings";

/**
 * What a bonus or a deduction can be on a payroll.
 *
 * Deductions also offer the ones set up on Pay setup's Deductions tab, so
 * "Cooperative" does not have to be added twice. Left out: anything taken before
 * tax, which a line typed on a payroll cannot be, and anything everybody already
 * pays.
 */
export function useLineTypes(kind: LineKind): {
  types: LineType[];
  /** Puts new names on the company's list. Never fails out loud: the line on the
   *  payroll is what was asked for, and it is saved either way. */
  remember: (names: readonly string[]) => Promise<void>;
} {
  const { lineTypes, saveLineTypes } = usePayrollSettings();
  const mayKeep = useCan("MANAGE_PAY_STRUCTURE");
  const components = usePayComponents({
    kind: "DEDUCTION",
    active: true,
    pageSize: 100,
  });

  const types = useMemo(() => {
    if (kind === "bonus") return lineTypes.bonus;
    return mergeTypes(
      lineTypes.deduction,
      components.rows
        .filter(
          (row) =>
            !row.archived && !row.preTax && row.applyMode !== "PERMANENT",
        )
        .map((row) => ({ name: row.name, amountKobo: row.defaultAmountKobo })),
    );
  }, [kind, lineTypes, components.rows]);

  const remember = useCallback(
    async (names: readonly string[]) => {
      const fresh = names.filter(
        (name, i) =>
          !types.some((type) => sameType(type.name, name)) &&
          names.findIndex((other) => sameType(other, name)) === i,
      );
      if (fresh.length === 0 || !mayKeep) return;
      try {
        await saveLineTypes(kind, [
          ...lineTypes[kind],
          ...fresh.map((name) => ({ name, amountKobo: null })),
        ]);
      } catch {
        /* It is on the line. It can be added in Pay setup. */
      }
    },
    [kind, lineTypes, mayKeep, saveLineTypes, types],
  );

  return { types, remember };
}
