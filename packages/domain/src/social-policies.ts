import { ForbiddenError } from "./errors.js";
import type { PlatformAggregateRating } from "./social.js";

export const PLATFORM_RATING_MIN_THRESHOLD = 5;

/**
 * Computes first-party CineBridge aggregate rating (Spec Page 06):
 * - Enforces minimum count threshold before surfacing a numeric average
 * - Clearly labels score as "CineBridge Community Rating" to distinguish from external scores
 */
export function computePlatformAggregateRating(
  titleId: string,
  scores: readonly number[],
  minimumCountThreshold = PLATFORM_RATING_MIN_THRESHOLD,
): PlatformAggregateRating {
  const ratingCount = scores.length;
  const meetsMinimumThreshold = ratingCount >= minimumCountThreshold;
  const averageScore = meetsMinimumThreshold
    ? Math.round((scores.reduce((sum, s) => sum + s, 0) / ratingCount) * 100) / 100
    : null;

  return {
    titleId,
    sourceLabel: "CineBridge Community Rating",
    ratingCount,
    minimumCountThreshold,
    meetsMinimumThreshold,
    averageScore,
  };
}

export function assertNotBlocked(isBlockedEitherWay: boolean): void {
  if (isBlockedEitherWay) {
    throw new ForbiddenError("Interaction is not permitted due to user block settings", "USER_BLOCKED");
  }
}
