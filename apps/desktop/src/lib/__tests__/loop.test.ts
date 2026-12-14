import { describe, expect, it } from "vitest";
import { addPoint, bounds, MAX_POINTS, pathLength, svgPath, toFractions } from "../loop";
import type { Point } from "../protocol";

const square: Point[] = [[100, 100], [300, 100], [300, 300], [100, 300], [100, 110]];

describe("loop", () => {
  it("measures the drag", () => {
    expect(pathLength([[0, 0], [3, 4]])).toBe(5);
  });

  it("drops points that barely moved", () => {
    expect(addPoint([[10, 10]], [11, 11])).toHaveLength(1);
    expect(addPoint([[10, 10]], [20, 10])).toHaveLength(2);
  });

  it("turns pixels into fractions of the screen", () => {
    const loop = toFractions(square, 1000, 500)!;
    expect(loop[0]).toEqual([0.1, 0.2]);
    expect(loop[2]).toEqual([0.3, 0.6]);
  });

  it("treats a click or tiny wiggle as no circle", () => {
    expect(toFractions([[5, 5]], 1000, 500)).toBeNull();
    expect(toFractions([[5, 5], [8, 5], [10, 6]], 1000, 500)).toBeNull();
  });

  it("clamps points dragged off screen and thins long loops", () => {
    const long: Point[] = Array.from({ length: 1000 }, (_, i) => [i * 2 - 50, 10]);
    const loop = toFractions(long, 1000, 500)!;
    expect(loop.length).toBeLessThanOrEqual(MAX_POINTS);
    expect(loop[0][0]).toBe(0);
    expect(loop[loop.length - 1][0]).toBe(1);
  });

  it("draws an SVG path", () => {
    expect(svgPath([[1, 2], [3, 4]])).toBe("M1.0,2.0 L3.0,4.0");
    expect(svgPath([])).toBe("");
  });
});

describe("loop bounds", () => {
  it("returns the box around the loop", () => {
    expect(bounds([[0.2, 0.3], [0.5, 0.1], [0.4, 0.6]])).toEqual([0.2, 0.1, 0.5, 0.6]);
  });
});
