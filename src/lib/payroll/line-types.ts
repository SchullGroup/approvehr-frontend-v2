import type { PayrollSettingsRow } from "@/lib/api/payroll";

/**
 * The company's own bonuses and one-off deductions: "Production", "Staff
 * purchase". Set up once in Pay setup, picked from a list on the payroll.
 *
 * A type may have a usual amount. Most have none, because a production bonus is
 * different for every person and is only known when the month is worked out.
 */
export type LineKind = "bonus" | "deduction";

export type LineType = { name: string; amountKobo: number | null };

export type LineTypes = Record<LineKind, LineType[]>;

export function lineTypesFrom(row: PayrollSettingsRow | null): LineTypes {
  const list = (kind: LineKind, names: readonly string[] | undefined) =>
    (names ?? []).map((name) => ({
      name,
      amountKobo: row?.usualAmounts?.[kind]?.[name] ?? null,
    }));
  return {
    bonus: list("bonus", row?.bonusReasons),
    deduction: list("deduction", row?.deductionReasons),
  };
}

/** Both lists' amounts, which the API replaces whole. */
export function usualAmountsOf(types: LineTypes) {
  const amounts = (list: readonly LineType[]) =>
    Object.fromEntries(
      list.flatMap((type) =>
        type.amountKobo === null ? [] : [[type.name, type.amountKobo]],
      ),
    );
  return { bonus: amounts(types.bonus), deduction: amounts(types.deduction) };
}

/** "production" is "Production" typed again. */
export function sameType(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Two lists as one, the first winning, without a name twice. */
export function mergeTypes(
  first: readonly LineType[],
  second: readonly LineType[],
): LineType[] {
  return [
    ...first,
    ...second.filter(
      (type) => !first.some((had) => sameType(had.name, type.name)),
    ),
  ];
}

/**
 * Naira as typed, to whole kobo. Null when it is not an amount above zero.
 *
 * Rounded, never cut: `12.34 * 100` is 1233.9999999999998, and cutting that pays
 * somebody a kobo less than was typed.
 */
export function koboFrom(text: string): number | null {
  const plain = text.trim().replace(/,/g, "").replace(/^₦/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return null;
  const kobo = Math.round(Number(plain) * 100);
  return kobo > 0 ? kobo : null;
}

/** Only what can be part of an amount, so a letter never becomes an error. */
export function amountText(text: string): string {
  return text.replace(/[^\d.,]/g, "");
}

/** Kobo as it goes back into a box: "20,000", "12.50". */
export function amountFrom(kobo: number): string {
  return (kobo / 100).toLocaleString("en-NG", {
    minimumFractionDigits: kobo % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}
