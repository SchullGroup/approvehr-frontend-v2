import { describe, expect, it } from "vitest";
import { summaryParts } from "@/app/(app)/approvals/words";

const read = (summary: string) => summaryParts({ summary });

describe("a corrected day", () => {
  it("is a row for each side that changed, and the reason", () => {
    expect(
      read(
        "2026-12-23 · in 08:05 → 08:05, out nothing → 17:10 · I forgot, sorry",
      ),
    ).toEqual({
      lines: ["23 Dec 2026", "I forgot, sorry"],
      changes: [{ label: "Clock out", from: null, to: "17:10" }],
    });
  });

  it("keeps both sides when both changed", () => {
    expect(
      read("2026-12-23 · in 09:40 → 08:05, out 16:00 → 17:10").changes,
    ).toEqual([
      { label: "Clock in", from: "09:40", to: "08:05" },
      { label: "Clock out", from: "16:00", to: "17:10" },
    ]);
  });
});

it("still takes a bank change apart", () => {
  expect(
    read("Bank: nothing → GTBank · Account number: nothing → ••••6789").changes,
  ).toEqual([
    { label: "Bank", from: null, to: "GTBank" },
    { label: "Account number", from: null, to: "••••6789" },
  ]);
});
