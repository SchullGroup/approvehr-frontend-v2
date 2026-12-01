import { describe, expect, it } from "vitest";
import { scoreShareWords } from "@/lib/performance/section-share";

/** What a section's share of the score reads as. Nothing here works a score out. */

describe("scoreShareWords", () => {
  it("says a share of the whole score, with the percent as the rest of the product writes it", () => {
    expect(scoreShareWords(3000)).toBe("30% of the score");
    expect(scoreShareWords(2083)).toBe("20.83% of the score");
  });

  it("says not in the score for an absent or empty weight, never 0%", () => {
    expect(scoreShareWords(null)).toBe("Not in the score");
    expect(scoreShareWords(undefined)).toBe("Not in the score");
    expect(scoreShareWords(0)).toBe("Not in the score");
  });
});
