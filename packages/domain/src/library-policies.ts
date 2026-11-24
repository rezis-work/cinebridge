import { ForbiddenError, ValidationError } from "./errors.js";
import type {
  ChallengeConfig,
  ChallengeProgress,
  Collection,
  CollectionItem,
  CollectionMember,
} from "./library.js";

export interface CollectionAccessDecision {
  canView: boolean;
  canEditItems: boolean;
  canManage: boolean;
}

export function assertValidRatingScore(score: number): void {
  const doubled = score * 2;
  if (!Number.isFinite(score) || score < 0.5 || score > 5.0 || Math.abs(doubled - Math.round(doubled)) > 1e-9) {
    throw new ValidationError("Rating score must be between 0.5 and 5.0 in 0.5 increments", {
      field: "score",
    });
  }
}

/**
 * Centralized object-level authorization policy for Collections (Anti-IDOR + Privacy).
 *
 * Security invariant (Spec Page 04 Acceptance Example):
 * When visibility is PRIVATE, ONLY the owner can view or mutate the collection.
 * Previously invited viewers/editors and old share links immediately lose access.
 */
export function evaluateCollectionAccess(params: {
  collection: Pick<Collection, "ownerId" | "visibility" | "shareTokenHash">;
  viewerUserId: string | null;
  membership: Pick<CollectionMember, "role" | "status"> | null;
  shareTokenHashMatch?: boolean;
}): CollectionAccessDecision {
  const { collection, viewerUserId, membership, shareTokenHashMatch = false } = params;

  const isOwner = viewerUserId !== null && viewerUserId === collection.ownerId;
  if (isOwner) {
    return { canView: true, canEditItems: true, canManage: true };
  }

  // Strict privacy invariant: PRIVATE collections are inaccessible to all non-owners
  if (collection.visibility === "PRIVATE") {
    return { canView: false, canEditItems: false, canManage: false };
  }

  const isAcceptedMember = membership !== null && membership.status === "ACCEPTED";
  const isAcceptedEditor = isAcceptedMember && membership.role === "EDITOR";

  if (collection.visibility === "PUBLIC") {
    return {
      canView: true,
      canEditItems: isAcceptedEditor,
      canManage: false,
    };
  }

  if (collection.visibility === "UNLISTED") {
    const validShare = Boolean(collection.shareTokenHash) && shareTokenHashMatch;
    if (isAcceptedMember || validShare) {
      return {
        canView: true,
        canEditItems: isAcceptedEditor,
        canManage: false,
      };
    }
    return { canView: false, canEditItems: false, canManage: false };
  }

  // FRIENDS visibility: accepted members have access (friend graph expanded in Phase 6)
  if (collection.visibility === "FRIENDS") {
    if (isAcceptedMember) {
      return {
        canView: true,
        canEditItems: isAcceptedEditor,
        canManage: false,
      };
    }
    return { canView: false, canEditItems: false, canManage: false };
  }

  return { canView: false, canEditItems: false, canManage: false };
}

export function assertCanManageCollection(decision: CollectionAccessDecision): void {
  if (!decision.canManage) {
    throw new ForbiddenError("Only the collection owner can perform this action");
  }
}

export function assertCanEditCollectionItems(decision: CollectionAccessDecision): void {
  if (!decision.canEditItems) {
    throw new ForbiddenError("You do not have permission to edit items in this collection");
  }
}

export function computeChallengeProgress(
  config: ChallengeConfig,
  items: readonly CollectionItem[],
): ChallengeProgress {
  const activeItems = items.filter((i) => !i.isTombstoned);
  let matchedValues: string[] = [];

  if (config.metric === "TOTAL_TITLES") {
    matchedValues = [
      ...new Set(
        activeItems
          .map((i) => i.titleId ?? i.cinemaVisitId ?? i.id)
          .filter((v): v is string => Boolean(v)),
      ),
    ];
  } else if (config.metric === "DISTINCT_COUNTRIES") {
    const countries = new Set<string>();
    for (const item of activeItems) {
      for (const cc of item.title?.originCountries ?? []) {
        countries.add(cc.toUpperCase());
      }
    }
    matchedValues = [...countries].sort();
  } else if (config.metric === "DISTINCT_GENRES") {
    const genres = new Set<string>();
    for (const item of activeItems) {
      for (const g of item.title?.genres ?? []) {
        genres.add(g.slug);
      }
    }
    matchedValues = [...genres].sort();
  }

  const currentCount = matchedValues.length;
  const targetCount = Math.max(1, config.targetCount);
  const percentComplete = Math.min(100, Math.round((currentCount / targetCount) * 100));

  return {
    targetCount,
    currentCount,
    percentComplete,
    completed: currentCount >= targetCount,
    metric: config.metric,
    matchedValues,
  };
}
