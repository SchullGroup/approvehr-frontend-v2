import { describe, expect, it } from "vitest";
import {
  START,
  drawn,
  settle,
  sourceSquare,
  zoomTo,
  MAX_ZOOM,
} from "@/lib/photo-crop";

const wide = { width: 4000, height: 3000 };
const FRAME = 256;

describe("placing a photo in the square", () => {
  it("starts with the short side filling it and the middle in the middle", () => {
    expect(drawn(wide, FRAME, 1).height).toBe(FRAME);
    expect(sourceSquare(wide, FRAME, START)).toEqual({
      left: 500,
      top: 0,
      side: 3000,
    });
  });

  it("never leaves an empty edge, however far it is dragged", () => {
    const far = settle(wide, FRAME, { zoom: 1, x: 9999, y: 9999 });
    expect(far.y).toBe(0);
    expect(sourceSquare(wide, FRAME, far)).toEqual({
      left: 0,
      top: 0,
      side: 3000,
    });
    const other = sourceSquare(wide, FRAME, { zoom: 2, x: -9999, y: -9999 });
    expect(other.left + other.side).toBeCloseTo(4000);
    expect(other.top + other.side).toBeCloseTo(3000);
  });

  it("keeps what is in the middle there while zooming, and stops at the ends", () => {
    const placed = settle(wide, FRAME, { zoom: 2, x: 60, y: -30 });
    const middle = (crop: typeof placed) => {
      const { left, top, side } = sourceSquare(wide, FRAME, crop);
      return [left + side / 2, top + side / 2];
    };
    const closer = zoomTo(wide, FRAME, placed, 3);
    expect(middle(closer)[0]).toBeCloseTo(middle(placed)[0]!);
    expect(middle(closer)[1]).toBeCloseTo(middle(placed)[1]!);
    expect(zoomTo(wide, FRAME, placed, 99).zoom).toBe(MAX_ZOOM);
    expect(zoomTo(wide, FRAME, placed, 0).zoom).toBe(1);
  });
});
