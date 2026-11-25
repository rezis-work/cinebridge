import { describe, expect, it } from "vitest";
import {
  assertNotBlocked,
  computePlatformAggregateRating,
  ForbiddenError,
} from "./index.js";

describe("Social & moderation domain policies", () => {
  it("hides platform average rating until minimum rating threshold is met", () => {
    const below = computePlatformAggregateRating("t1", [5, 4.5, 4, 4.5]);
    expect(below.meetsMinimumThreshold).toBe(false);
    expect(below.averageScore).toBeNull();
    expect(below.ratingCount).toBe(4);
    expect(below.sourceLabel).toBe("CineBridge Community Rating");

    const above = computePlatformAggregateRating("t1", [5, 4.5, 4, 4.5, 4.5]);
    expect(above.meetsMinimumThreshold).toBe(true);
    expect(above.averageScore).toBe(4.5);
    expect(above.ratingCount).toBe(5);
  });

  it("blocks interactions when a block relationship exists", () => {
    expect(() => assertNotBlocked(false)).not.toThrow();
    expect(() => assertNotBlocked(true)).toThrow(ForbiddenError);
  });
});
