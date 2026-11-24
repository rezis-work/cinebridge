import { describe, expect, it } from "vitest";
import {
  assertValidRatingScore,
  computeChallengeProgress,
  evaluateCollectionAccess,
  ValidationError,
  type CollectionItem,
} from "./index.js";

describe("Personal library & collection access policies", () => {
  it("validates half-star rating increments from 0.5 to 5.0", () => {
    expect(() => assertValidRatingScore(4.5)).not.toThrow();
    expect(() => assertValidRatingScore(0.5)).not.toThrow();
    expect(() => assertValidRatingScore(5.0)).not.toThrow();
    expect(() => assertValidRatingScore(0)).toThrow(ValidationError);
    expect(() => assertValidRatingScore(5.5)).toThrow(ValidationError);
    expect(() => assertValidRatingScore(3.3)).toThrow(ValidationError);
  });

  it("revokes all non-owner access immediately when collection visibility becomes PRIVATE", () => {
    const privateCol = {
      ownerId: "owner-1",
      visibility: "PRIVATE" as const,
      shareTokenHash: "stale-hash",
    };

    // Owner still retains full access
    expect(
      evaluateCollectionAccess({
        collection: privateCol,
        viewerUserId: "owner-1",
        membership: null,
      }),
    ).toEqual({ canView: true, canEditItems: true, canManage: true });

    // Accepted viewer is DENIED when PRIVATE
    expect(
      evaluateCollectionAccess({
        collection: privateCol,
        viewerUserId: "friend-1",
        membership: { role: "VIEWER", status: "ACCEPTED" },
      }),
    ).toEqual({ canView: false, canEditItems: false, canManage: false });

    // Even accepted editor & share token holder are DENIED when PRIVATE
    expect(
      evaluateCollectionAccess({
        collection: privateCol,
        viewerUserId: "friend-2",
        membership: { role: "EDITOR", status: "ACCEPTED" },
        shareTokenHashMatch: true,
      }),
    ).toEqual({ canView: false, canEditItems: false, canManage: false });
  });

  it("grants read/edit accurately for UNLISTED and PUBLIC collections", () => {
    const unlisted = {
      ownerId: "owner-1",
      visibility: "UNLISTED" as const,
      shareTokenHash: "valid-hash",
    };

    // Anonymous with matching share token -> view only
    expect(
      evaluateCollectionAccess({
        collection: unlisted,
        viewerUserId: null,
        membership: null,
        shareTokenHashMatch: true,
      }),
    ).toEqual({ canView: true, canEditItems: false, canManage: false });

    // Random user without token -> denied
    expect(
      evaluateCollectionAccess({
        collection: unlisted,
        viewerUserId: "stranger",
        membership: null,
        shareTokenHashMatch: false,
      }),
    ).toEqual({ canView: false, canEditItems: false, canManage: false });

    // Accepted EDITOR on PUBLIC -> can view and edit items, cannot manage
    expect(
      evaluateCollectionAccess({
        collection: { ownerId: "owner-1", visibility: "PUBLIC", shareTokenHash: null },
        viewerUserId: "editor-1",
        membership: { role: "EDITOR", status: "ACCEPTED" },
      }),
    ).toEqual({ canView: true, canEditItems: true, canManage: false });
  });

  it("computes challenge progress for DISTINCT_COUNTRIES", () => {
    const now = new Date();
    const makeItem = (id: string, countries: string[]): CollectionItem => ({
      id,
      collectionId: "col-1",
      targetType: "TITLE",
      titleId: id,
      cinemaVisitId: null,
      position: 0,
      note: null,
      addedByUserId: "owner-1",
      addedAt: now,
      isTombstoned: false,
      title: {
        id,
        type: "MOVIE",
        canonicalTitle: id,
        originalTitle: null,
        slug: id,
        overview: null,
        releaseYear: 2024,
        releaseDate: null,
        runtimeMinutes: 120,
        status: null,
        originalLanguage: "en",
        originCountries: countries,
        aliases: [],
        popularityScore: 1,
        seriesStatus: null,
        networkName: null,
        isTombstoned: false,
        tombstonedAt: null,
        tombstoneReason: null,
        mergedIntoTitleId: null,
        createdAt: now,
        updatedAt: now,
        genres: [],
        posterUrl: null,
        backdropUrl: null,
        attributions: [],
      },
    });

    const progress = computeChallengeProgress(
      { targetCount: 4, metric: "DISTINCT_COUNTRIES", label: "4 countries" },
      [makeItem("t1", ["US", "GB"]), makeItem("t2", ["GE", "US"])],
    );

    expect(progress.currentCount).toBe(3);
    expect(progress.matchedValues).toEqual(["GB", "GE", "US"]);
    expect(progress.percentComplete).toBe(75);
    expect(progress.completed).toBe(false);
  });
});
