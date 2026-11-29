import { inject, injectable, optional } from "inversify";
import {
  assertAdminMfaPolicy,
  assertHasRole,
  assertNotBlocked,
  computePlatformAggregateRating,
  ConflictError,
  cosineSimilarity,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type AuthenticatedPrincipal,
  type Comment,
  type ModerationAction,
  type ModerationActionKind,
  type Notification,
  type PlatformAggregateRating,
  type Post,
  type PostKind,
  type ProfileCollectionShowcase,
  type ProfileFavoriteTitle,
  type ProfileFollowUser,
  type ProfilePassportShowcase,
  type ProfileRecentWatch,
  type ProfileSharedClub,
  type ProfileTasteFingerprint,
  type ProfileTasteMatch,
  type PublicProfileShowcase,
  type PublicProfileSummary,
  type ReactionKind,
  type ReactionTargetType,
  type Report,
  type ReportReason,
  type ReportTargetType,
  type Review,
  type TitleSummary,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type { VectorStoreProvider } from "../ports/ai.js";
import type { CatalogRepository } from "../ports/catalog.js";
import type { CommunityRepository } from "../ports/community.js";
import type { DiaryRepository } from "../ports/diary.js";
import type { CollectionRepository, PersonalLibraryRepository } from "../ports/library.js";
import type { AuditEventRepository, UserRepository } from "../ports/repositories.js";
import type { AuthConfig, Clock } from "../ports/services.js";
import type { SocialRepository } from "../ports/social.js";

function meanUnitVector(vectors: number[][]): number[] | null {
  const first = vectors[0];
  if (!first || first.length === 0) return null;
  const dim = first.length;
  const sum = new Array<number>(dim).fill(0);
  for (const v of vectors) {
    if (v.length !== dim) continue;
    for (let i = 0; i < dim; i++) sum[i] = (sum[i] ?? 0) + (v[i] ?? 0);
  }
  let normSq = 0;
  for (let i = 0; i < dim; i++) normSq += (sum[i] ?? 0) ** 2;
  const norm = Math.sqrt(normSq);
  if (norm <= 1e-8) return null;
  return sum.map((x) => x / norm);
}

function buildCinephileArchetype(params: {
  topGenres: Array<{ name: string; count: number }>;
  averageRating: number | null;
  favoriteDecade: string | null;
  watchedCount: number;
  totalCinemaVisits: number;
}): { archetype: string; subline: string } {
  const g1 = params.topGenres[0]?.name ?? "";
  const g2 = params.topGenres[1]?.name ?? "";
  const g1Lower = g1.toLowerCase();

  let archetype = "Eclectic Cinema Explorer";
  if (g1Lower.includes("science fiction") || g1Lower.includes("sci-fi")) {
    archetype = g2.toLowerCase().includes("thriller")
      ? "Cerebral Sci-Fi Thriller Seeker"
      : "Midnight Sci-Fi Architect";
  } else if (g1Lower.includes("thriller") || g1Lower.includes("crime") || g1Lower.includes("mystery")) {
    archetype = "Neo-Noir & Tension Devotee";
  } else if (g1Lower.includes("horror")) {
    archetype = "After-Hours Horror Connoisseur";
  } else if (g1Lower.includes("drama")) {
    archetype = g2.toLowerCase().includes("romance")
      ? "Heartfelt Character-Drama Romantic"
      : "Prestige Drama Auteur Fan";
  } else if (g1Lower.includes("comedy")) {
    archetype = "Sharp-Witted Comedy Curator";
  } else if (g1Lower.includes("animation") || g1Lower.includes("anime")) {
    archetype = "Visual Storytelling Visionary";
  } else if (g1Lower.includes("action") || g1Lower.includes("adventure")) {
    archetype = "Big-Screen Spectacle Chaser";
  } else if (g1Lower.includes("documentary")) {
    archetype = "Real-World Story Archivist";
  } else if (g1) {
    archetype = `${g1} Specialist`;
  }

  const parts: string[] = [];
  if (params.averageRating !== null) {
    if (params.averageRating >= 4.2) parts.push(`Generous ${params.averageRating.toFixed(1)}★ Enthusiast`);
    else if (params.averageRating <= 3.1) parts.push(`Discerning ${params.averageRating.toFixed(1)}★ Critic`);
    else parts.push(`Balanced ${params.averageRating.toFixed(1)}★ Reviewer`);
  }
  if (params.favoriteDecade) parts.push(`${params.favoriteDecade} Era`);
  if (params.totalCinemaVisits >= 5) parts.push("Theatrical Regular");
  else if (params.watchedCount >= 25) parts.push(`${params.watchedCount}+ Titles Logged`);

  return {
    archetype,
    subline: parts.length > 0 ? parts.join(" · ") : "Building their personal cinema canon",
  };
}

function genreCosine(
  a: ReadonlyMap<string, number>,
  b: ReadonlyMap<string, number>,
): number {
  if (a.size === 0 || b.size === 0) return 0.5;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, va] of a.entries()) {
    normA += va * va;
    const vb = b.get(k);
    if (vb) dot += va * vb;
  }
  for (const vb of b.values()) normB += vb * vb;
  if (normA === 0 || normB === 0) return 0.5;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

@injectable()
export class SocialUseCase {
  constructor(
    @inject(TYPES.SocialRepository) private readonly socialRepo: SocialRepository,
    @inject(TYPES.UserRepository) private readonly userRepo: UserRepository,
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.CollectionRepository) private readonly collectionRepo: CollectionRepository,
    @inject(TYPES.DiaryRepository) private readonly diaryRepo: DiaryRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
    @optional()
    @inject(TYPES.PersonalLibraryRepository)
    private readonly libraryRepo?: PersonalLibraryRepository,
    @optional()
    @inject(TYPES.CommunityRepository)
    private readonly communityRepo?: CommunityRepository,
    @optional()
    @inject(TYPES.VectorStoreProvider)
    private readonly vectorStore?: VectorStoreProvider,
  ) {}

  async getPublicProfile(
    username: string,
    viewer: AuthenticatedPrincipal | null,
  ): Promise<PublicProfileSummary> {
    const profile = await this.socialRepo.getPublicProfile(
      username.trim().toLowerCase(),
      viewer?.userId ?? null,
    );
    if (!profile) {
      throw new NotFoundError("Profile", username);
    }
    if (viewer && viewer.userId !== profile.userId) {
      const blocked = await this.socialRepo.isBlockedEitherWay(viewer.userId, profile.userId);
      if (blocked) {
        throw new NotFoundError("Profile", username);
      }
    }
    return profile;
  }

  async listProfileFollowers(
    username: string,
    viewer: AuthenticatedPrincipal | null,
    limit = 50,
  ): Promise<ProfileFollowUser[]> {
    const profile = await this.getPublicProfile(username, viewer);
    const canView =
      !profile.isPrivate || viewer?.userId === profile.userId || profile.viewerFollows;
    if (!canView || !this.socialRepo.listFollowers) return [];
    return this.socialRepo.listFollowers(profile.userId, viewer?.userId ?? null, limit);
  }

  async listProfileFollowing(
    username: string,
    viewer: AuthenticatedPrincipal | null,
    limit = 50,
  ): Promise<ProfileFollowUser[]> {
    const profile = await this.getPublicProfile(username, viewer);
    const canView =
      !profile.isPrivate || viewer?.userId === profile.userId || profile.viewerFollows;
    if (!canView || !this.socialRepo.listFollowing) return [];
    return this.socialRepo.listFollowing(profile.userId, viewer?.userId ?? null, limit);
  }

  async getPublicProfileShowcase(
    username: string,
    viewer: AuthenticatedPrincipal | null,
  ): Promise<PublicProfileShowcase> {
    const profile = await this.getPublicProfile(username, viewer);
    const isOwn = viewer?.userId === profile.userId;
    const canViewFullProfile = !profile.isPrivate || isOwn || profile.viewerFollows;

    // Mutual followers & shared clubs (safe to show even on private profiles to establish social context)
    const [mutualResult, sharedClubs] = await Promise.all([
      viewer && !isOwn && this.socialRepo.listMutualFollowers
        ? this.socialRepo.listMutualFollowers(viewer.userId, profile.userId, 5)
        : Promise.resolve({ items: [] as ProfileFollowUser[], totalCount: 0 }),
      viewer && !isOwn && this.communityRepo
        ? this.findSharedClubs(viewer.userId, profile.userId)
        : Promise.resolve([] as ProfileSharedClub[]),
    ]);

    if (!canViewFullProfile) {
      return {
        profile,
        canViewFullProfile: false,
        heroBackdropUrl: null,
        allTimeFour: [],
        tasteFingerprint: null,
        tasteMatch: null,
        passport: null,
        mutualFollowers: mutualResult.items,
        totalMutualCount: mutualResult.totalCount,
        sharedClubs,
        recentWatches: [],
        reviews: [],
        publicCollections: [],
        recentActivity: [],
      };
    }

    const [
      targetWatchEntries,
      targetRatingsMap,
      reviews,
      userCollections,
      activityPage,
      diaryVisitsPage,
      diaryStats,
    ] = await Promise.all([
      this.libraryRepo
        ? this.libraryRepo.listAllWatchEntriesForUser(profile.userId)
        : Promise.resolve([] as Array<{
            titleId: string;
            status: string;
            isFavorite: boolean;
            rewatchCount: number;
            watchedAt: Date | null;
            updatedAt: Date;
          }>),
      this.libraryRepo
        ? this.libraryRepo.getRatingsMapForUser(profile.userId)
        : Promise.resolve(new Map<string, number>()),
      this.socialRepo.listUserReviews
        ? this.socialRepo.listUserReviews(profile.userId, 12)
        : Promise.resolve([]),
      this.collectionRepo.listForUser({
        userId: profile.userId,
        includeArchived: false,
        limit: 20,
      }),
      this.socialRepo.listFeedPosts({
        viewerUserId: viewer?.userId ?? null,
        authorIds: [profile.userId],
        excludedAuthorIds: [],
        limit: 12,
      }),
      profile.showPassportPublicly !== false
        ? this.diaryRepo.listVisitsForUser({ userId: profile.userId, limit: 40 })
        : Promise.resolve({
            items: [] as Awaited<ReturnType<DiaryRepository["listVisitsForUser"]>>["items"],
            nextCursor: null,
          }),
      profile.showPassportPublicly !== false
        ? this.diaryRepo.getDiaryStats(profile.userId)
        : Promise.resolve(null),
    ]);

    // Fetch TitleDetails for pinned favorites + top watched/rated entries (capped for 256MB DB efficiency)
    const pinnedIds = (profile.pinnedFavoriteTitleIds ?? []).slice(0, 4);
    const watchedEntries = targetWatchEntries.filter(
      (e) => e.status === "WATCHED" || e.status === "REWATCH",
    );
    const rankedCandidateIds = [...watchedEntries]
      .sort((a, b) => {
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        const ra = targetRatingsMap.get(a.titleId) ?? 0;
        const rb = targetRatingsMap.get(b.titleId) ?? 0;
        if (rb !== ra) return rb - ra;
        return b.updatedAt.getTime() - a.updatedAt.getTime();
      })
      .slice(0, 40)
      .map((e) => e.titleId);

    const recentWatchedIds = [...watchedEntries]
      .sort((a, b) => {
        const ta = (a.watchedAt ?? a.updatedAt).getTime();
        const tb = (b.watchedAt ?? b.updatedAt).getTime();
        return tb - ta;
      })
      .slice(0, 12)
      .map((e) => e.titleId);

    const uniqueTitleIds = [...new Set([...pinnedIds, ...rankedCandidateIds, ...recentWatchedIds])].slice(0, 48);
    const titleMap = await this.batchLoadTitleSummaries(uniqueTitleIds);

    // 1. All-Time 4 Pinned Poster Wall (auto-fills from favorites/5★ if < 4 pinned)
    const allTimeFour: ProfileFavoriteTitle[] = [];
    const seenFavs = new Set<string>();
    for (const id of pinnedIds) {
      const t = titleMap.get(id);
      if (!t || seenFavs.has(id)) continue;
      seenFavs.add(id);
      allTimeFour.push({
        titleId: t.id,
        canonicalTitle: t.canonicalTitle,
        releaseYear: t.releaseYear,
        type: t.type,
        posterUrl: t.posterUrl,
        backdropUrl: t.backdropUrl,
        rating: targetRatingsMap.get(t.id) ?? null,
        isPinned: true,
      });
    }
    for (const id of rankedCandidateIds) {
      if (allTimeFour.length >= 4) break;
      if (seenFavs.has(id)) continue;
      const t = titleMap.get(id);
      if (!t) continue;
      seenFavs.add(id);
      allTimeFour.push({
        titleId: t.id,
        canonicalTitle: t.canonicalTitle,
        releaseYear: t.releaseYear,
        type: t.type,
        posterUrl: t.posterUrl,
        backdropUrl: t.backdropUrl,
        rating: targetRatingsMap.get(t.id) ?? null,
        isPinned: false,
      });
    }

    // 2. Hero Backdrop resolution
    let heroBackdropUrl: string | null = null;
    if (profile.bannerAssetKey && /^https?:\/\//i.test(profile.bannerAssetKey)) {
      heroBackdropUrl = profile.bannerAssetKey;
    } else if (!profile.bannerAssetKey || profile.bannerAssetKey === "auto") {
      heroBackdropUrl =
        allTimeFour.find((f) => f.backdropUrl)?.backdropUrl ??
        allTimeFour.find((f) => f.posterUrl)?.posterUrl ??
        null;
    }

    // 3. Taste Fingerprint & Cinephile Persona
    const genreCounts = new Map<string, { slug: string; name: string; count: number }>();
    const decadeCounts = new Map<string, number>();
    let rewatchCount = 0;
    let favoritesCount = 0;

    for (const entry of watchedEntries) {
      if (entry.isFavorite) favoritesCount += 1;
      rewatchCount += entry.rewatchCount;
      const t = titleMap.get(entry.titleId);
      if (!t) continue;
      for (const g of t.genres) {
        const cur = genreCounts.get(g.slug) ?? { slug: g.slug, name: g.name, count: 0 };
        cur.count += 1;
        genreCounts.set(g.slug, cur);
      }
      if (t.releaseYear && t.releaseYear >= 1920) {
        const decade = `${Math.floor(t.releaseYear / 10) * 10}s`;
        decadeCounts.set(decade, (decadeCounts.get(decade) ?? 0) + 1);
      }
    }

    const totalGenreHits = [...genreCounts.values()].reduce((acc, g) => acc + g.count, 0) || 1;
    const topGenres = [...genreCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((g) => ({
        ...g,
        pct: Math.round((g.count / totalGenreHits) * 100),
      }));

    const bucketCounts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingSum = 0;
    let ratingTotal = 0;
    for (const score of targetRatingsMap.values()) {
      ratingSum += score;
      ratingTotal += 1;
      const b = Math.max(1, Math.min(5, Math.round(score))) as 1 | 2 | 3 | 4 | 5;
      bucketCounts[b] += 1;
    }
    const averageRating =
      ratingTotal > 0 ? Math.round((ratingSum / ratingTotal) * 100) / 100 : null;
    const ratingDistribution: ProfileTasteFingerprint["ratingDistribution"] = ([1, 2, 3, 4, 5] as const).map(
      (bucket) => ({
        bucket,
        count: bucketCounts[bucket],
        pct: ratingTotal > 0 ? Math.round((bucketCounts[bucket] / ratingTotal) * 100) : 0,
      }),
    );

    const favoriteDecade =
      [...decadeCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    const publicVisits = diaryVisitsPage.items.filter((v) => v.visibility === "PUBLIC");
    const persona = buildCinephileArchetype({
      topGenres,
      averageRating,
      favoriteDecade,
      watchedCount: watchedEntries.length,
      totalCinemaVisits: diaryStats?.totalVisits ?? publicVisits.length,
    });

    const tasteFingerprint: ProfileTasteFingerprint = {
      archetype: persona.archetype,
      archetypeSubline: persona.subline,
      topGenres,
      ratingDistribution,
      favoriteDecade,
      averageRating,
      watchedCount: watchedEntries.length,
      favoritesCount,
      rewatchCount,
    };

    // 4. Live Taste Match % (using Upstash Taste Vectors + shared ratings + genre overlap)
    let tasteMatch: ProfileTasteMatch | null = null;
    if (viewer && !isOwn && this.libraryRepo) {
      tasteMatch = await this.computeTasteMatch({
        viewerUserId: viewer.userId,
        targetWatchEntries: watchedEntries,
        targetRatingsMap,
        targetGenreCounts: new Map(topGenres.map((g) => [g.slug, g.count])),
        targetTitleMap: titleMap,
      });
    }

    // 5. Public Cinema Passport & Trophy Shelf (strictly privacy-safe!)
    let passport: ProfilePassportShowcase | null = null;
    if (profile.showPassportPublicly !== false) {
      const publicVenueCounts = new Map<string, { name: string; city: string | null; visits: number }>();
      const distinctCinemaSet = new Set<string>();
      const monthKeys = new Set<string>();
      let imaxOrDolbyCount = 0;

      for (const v of publicVisits) {
        monthKeys.add(v.visitedAt.toISOString().slice(0, 7));
        if (v.format === "IMAX" || v.format === "DOLBY") imaxOrDolbyCount += 1;
        if (v.shareLocation) {
          const name = v.cinema?.name ?? v.manualCinemaName ?? null;
          const city = v.cinema?.city ?? v.city ?? null;
          if (name) {
            distinctCinemaSet.add(name.toLowerCase());
            const cur = publicVenueCounts.get(name.toLowerCase()) ?? { name, city, visits: 0 };
            cur.visits += 1;
            publicVenueCounts.set(name.toLowerCase(), cur);
          }
        }
      }

      const topVenue =
        [...publicVenueCounts.values()].sort((a, b) => b.visits - a.visits)[0] ?? null;

      // Compute monthly streak from public visits
      const sortedMonths = [...monthKeys].sort().reverse();
      let monthlyStreak = 0;
      if (sortedMonths.length > 0) {
        monthlyStreak = 1;
        for (let i = 1; i < sortedMonths.length; i++) {
          const [y1, m1] = sortedMonths[i - 1]!.split("-").map(Number);
          const [y2, m2] = sortedMonths[i]!.split("-").map(Number);
          const diff = (y1! - y2!) * 12 + (m1! - m2!);
          if (diff === 1) monthlyStreak += 1;
          else break;
        }
      }

      const earnedBadges: ProfilePassportShowcase["earnedBadges"] = [];

      // Check Director Completionist achievement (100% of any director's catalog filmography with 2+ films)
      if (
        watchedEntries.length >= 2 &&
        this.catalogRepo.findCompletedDirectorsByWatchedTitles
      ) {
        try {
          const completedDirectors =
            await this.catalogRepo.findCompletedDirectorsByWatchedTitles(
              watchedEntries.map((e) => e.titleId),
            );
          if (completedDirectors.length > 0) {
            const names = completedDirectors.slice(0, 2).map((d) => d.canonicalName);
            const suffix =
              completedDirectors.length > 2 ? ` +${completedDirectors.length - 2} more` : "";
            earnedBadges.push({
              code: "DIRECTOR_COMPLETIONIST",
              titleEn: "Director Completionist",
              descriptionEn: `Watched 100% of ${names.join(" & ")}${suffix}`,
            });
          }
        } catch {
          // Non-blocking badge enrichment
        }
      }

      if (watchedEntries.length >= 1) {
        earnedBadges.push({
          code: "FIRST_FRAME",
          titleEn: "First Frame",
          descriptionEn: "Logged first film on CineBridge",
        });
      }
      if (watchedEntries.length >= 25) {
        earnedBadges.push({
          code: "SILVER_SCREEN",
          titleEn: "Silver Screen Devotee",
          descriptionEn: "Watched 25+ titles",
        });
      }
      if (publicVisits.length >= 3 || (diaryStats?.totalVisits ?? 0) >= 3) {
        earnedBadges.push({
          code: "CINEMA_REGULAR",
          titleEn: "Cinema Regular",
          descriptionEn: "Frequent theatrical moviegoer",
        });
      }
      if (imaxOrDolbyCount >= 1) {
        earnedBadges.push({
          code: "PREMIUM_FORMAT",
          titleEn: "IMAX & Dolby Purist",
          descriptionEn: "Experienced cinema in IMAX or Dolby",
        });
      }
      if (reviews.length >= 3) {
        earnedBadges.push({
          code: "CRITIC_VOICE",
          titleEn: "Cinephile Critic",
          descriptionEn: "Published 3+ community reviews",
        });
      }
      if (profile.publicCollectionsCount >= 2) {
        earnedBadges.push({
          code: "CURATOR",
          titleEn: "Master Curator",
          descriptionEn: "Curated public film shelves",
        });
      }
      if (rewatchCount >= 3) {
        earnedBadges.push({
          code: "REWATCH_LOYALIST",
          titleEn: "Rewatch Loyalist",
          descriptionEn: "Revisited beloved classics",
        });
      }

      const recentPublicStubs: ProfilePassportShowcase["recentPublicStubs"] = publicVisits
        .slice(0, 6)
        .map((v) => ({
          id: v.id,
          titleId: v.titleId,
          canonicalTitle: v.title?.canonicalTitle ?? "Cinema Screening",
          releaseYear: v.title?.releaseYear ?? null,
          posterUrl: v.title?.posterUrl ?? null,
          cinemaName: v.shareLocation ? (v.cinema?.name ?? v.manualCinemaName ?? null) : null,
          city: v.shareLocation ? (v.cinema?.city ?? v.city ?? null) : null,
          format: v.format,
          seat: null, // Strictly never leaked on public passport (Spec Page 05 privacy invariant)
          visitedAt: v.visitedAt.toISOString(),
        }));

      passport = {
        totalPublicVisits: publicVisits.length,
        distinctCinemas: distinctCinemaSet.size,
        monthlyStreak,
        topVenue,
        earnedBadges: earnedBadges.slice(0, 6),
        recentPublicStubs,
      };
    }

    // 6. Recent Watches
    const recentWatches: ProfileRecentWatch[] = [...watchedEntries]
      .sort((a, b) => (b.watchedAt ?? b.updatedAt).getTime() - (a.watchedAt ?? a.updatedAt).getTime())
      .slice(0, 12)
      .map((entry) => {
        const t = titleMap.get(entry.titleId);
        return {
          titleId: entry.titleId,
          canonicalTitle: t?.canonicalTitle ?? "Unknown Title",
          releaseYear: t?.releaseYear ?? null,
          type: t?.type ?? "MOVIE",
          posterUrl: t?.posterUrl ?? null,
          rating: targetRatingsMap.get(entry.titleId) ?? null,
          isFavorite: entry.isFavorite,
          watchedAt: (entry.watchedAt ?? entry.updatedAt).toISOString(),
        };
      });

    // 7. Public Collections with 4-poster mosaics
    const publicCollections: ProfileCollectionShowcase[] = userCollections
      .filter((c) => c.visibility === "PUBLIC" && !c.isArchived)
      .slice(0, 12)
      .map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        itemCount: c.itemCount,
        previewPosters: (c.previewPosters ?? []).slice(0, 4),
        updatedAt: c.updatedAt.toISOString(),
      }));

    return {
      profile,
      canViewFullProfile: true,
      heroBackdropUrl,
      allTimeFour,
      tasteFingerprint,
      tasteMatch,
      passport,
      mutualFollowers: mutualResult.items,
      totalMutualCount: mutualResult.totalCount,
      sharedClubs,
      recentWatches,
      reviews,
      publicCollections,
      recentActivity: activityPage.items,
    };
  }

  private async batchLoadTitleSummaries(ids: string[]): Promise<Map<string, TitleSummary>> {
    const unique = [...new Set(ids)].filter(Boolean);
    const map = new Map<string, TitleSummary>();
    if (unique.length === 0) return map;
    if (this.catalogRepo.getTitleSummariesByIds) {
      const summaries = await this.catalogRepo.getTitleSummariesByIds(unique);
      for (const s of summaries) map.set(s.id, s);
      return map;
    }
    const entries = await Promise.all(
      unique.map(async (id) => [id, await this.catalogRepo.getTitleDetailById(id)] as const),
    );
    for (const [id, detail] of entries) {
      if (detail) map.set(id, detail);
    }
    return map;
  }

  private async findSharedClubs(viewerUserId: string, targetUserId: string): Promise<ProfileSharedClub[]> {
    if (!this.communityRepo) return [];
    const clubs = await this.communityRepo.listVisibleClubs(viewerUserId, 40);
    const shared: ProfileSharedClub[] = [];
    for (const club of clubs) {
      if (!club.viewerRole) continue;
      const targetMember = await this.communityRepo.getClubMember(club.id, targetUserId);
      if (targetMember) {
        shared.push({
          id: club.id,
          name: club.name,
          focusGenres: club.focusGenres,
          memberCount: club.memberCount ?? 1,
        });
      }
      if (shared.length >= 6) break;
    }
    return shared;
  }

  private async computeTasteMatch(params: {
    viewerUserId: string;
    targetWatchEntries: Array<{ titleId: string; isFavorite: boolean }>;
    targetRatingsMap: Map<string, number>;
    targetGenreCounts: Map<string, number>;
    targetTitleMap: Map<string, TitleSummary>;
  }): Promise<ProfileTasteMatch | null> {
    if (!this.libraryRepo) return null;
    const [viewerWatchEntries, viewerRatingsMap] = await Promise.all([
      this.libraryRepo.listAllWatchEntriesForUser(params.viewerUserId),
      this.libraryRepo.getRatingsMapForUser(params.viewerUserId),
    ]);

    const viewerWatched = viewerWatchEntries.filter(
      (e) => e.status === "WATCHED" || e.status === "REWATCH",
    );
    if (viewerWatched.length === 0 && viewerRatingsMap.size === 0) return null;
    if (params.targetWatchEntries.length === 0 && params.targetRatingsMap.size === 0) return null;

    const viewerFavIds = new Set(viewerWatched.filter((e) => e.isFavorite).map((e) => e.titleId));
    const targetFavIds = new Set(
      params.targetWatchEntries.filter((e) => e.isFavorite).map((e) => e.titleId),
    );

    // Find shared favorites & spicy disagreements
    const sharedTitleIds = new Set<string>();
    for (const id of viewerRatingsMap.keys()) {
      if (params.targetRatingsMap.has(id)) sharedTitleIds.add(id);
    }
    for (const id of viewerFavIds) {
      if (targetFavIds.has(id)) sharedTitleIds.add(id);
    }

    const sharedFavCandidates: Array<{
      titleId: string;
      viewerRating: number | null;
      profileRating: number | null;
      combined: number;
    }> = [];
    let bestDisagreement: {
      titleId: string;
      viewerRating: number;
      profileRating: number;
      gap: number;
    } | null = null;

    let ratingAgreementSum = 0;
    let ratingOverlapCount = 0;

    for (const titleId of sharedTitleIds) {
      const vr = viewerRatingsMap.get(titleId) ?? null;
      const pr = params.targetRatingsMap.get(titleId) ?? null;
      if (vr !== null && pr !== null) {
        const gap = Math.abs(vr - pr);
        ratingAgreementSum += Math.max(0, 1 - gap / 4);
        ratingOverlapCount += 1;
        if (gap >= 1.5 && (!bestDisagreement || gap > bestDisagreement.gap)) {
          bestDisagreement = { titleId, viewerRating: vr, profileRating: pr, gap };
        }
      }
      const bothLove =
        (vr !== null && pr !== null && vr >= 4 && pr >= 4) ||
        (viewerFavIds.has(titleId) && targetFavIds.has(titleId));
      if (bothLove) {
        sharedFavCandidates.push({
          titleId,
          viewerRating: vr,
          profileRating: pr,
          combined: (vr ?? 4.5) + (pr ?? 4.5),
        });
      }
    }

    sharedFavCandidates.sort((a, b) => b.combined - a.combined);
    const topSharedIds = sharedFavCandidates.slice(0, 3);

    // Resolve details for shared titles + viewer top genres
    const viewerGenreSampleIds = viewerWatched.slice(0, 25).map((e) => e.titleId);
    const needDetails = [
      ...new Set([
        ...topSharedIds.map((s) => s.titleId),
        ...(bestDisagreement ? [bestDisagreement.titleId] : []),
        ...viewerGenreSampleIds,
      ]),
    ].filter((id) => !params.targetTitleMap.has(id));

    const extraMap = await this.batchLoadTitleSummaries(needDetails.slice(0, 25));
    const allTitleMap = new Map<string, TitleSummary>(params.targetTitleMap);
    for (const [id, detail] of extraMap.entries()) {
      allTitleMap.set(id, detail);
    }

    const viewerGenreCounts = new Map<string, number>();
    for (const id of viewerGenreSampleIds) {
      const t = allTitleMap.get(id);
      if (!t) continue;
      for (const g of t.genres) {
        viewerGenreCounts.set(g.slug, (viewerGenreCounts.get(g.slug) ?? 0) + 1);
      }
    }

    const genreSim = genreCosine(viewerGenreCounts, params.targetGenreCounts);
    const ratingSim = ratingOverlapCount > 0 ? ratingAgreementSum / ratingOverlapCount : null;

    // Try real Upstash Taste Vector cosine similarity!
    let vectorSim: number | null = null;
    if (this.vectorStore?.fetchVectors) {
      const viewerTopIds = [...viewerRatingsMap.entries()]
        .filter(([, s]) => s >= 4)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([id]) => id);
      const targetTopIds = [...params.targetRatingsMap.entries()]
        .filter(([, s]) => s >= 4)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([id]) => id);
      const vIds = viewerTopIds.length > 0 ? viewerTopIds : viewerWatched.slice(0, 6).map((e) => e.titleId);
      const tIds =
        targetTopIds.length > 0 ? targetTopIds : params.targetWatchEntries.slice(0, 6).map((e) => e.titleId);
      const fetchIds = [...new Set([...vIds, ...tIds])];
      if (fetchIds.length > 0) {
        try {
          const vecMap = await this.vectorStore.fetchVectors(fetchIds);
          const vVec = meanUnitVector(
            vIds.map((id) => vecMap.get(id)).filter((v): v is number[] => Array.isArray(v)),
          );
          const tVec = meanUnitVector(
            tIds.map((id) => vecMap.get(id)).filter((v): v is number[] => Array.isArray(v)),
          );
          if (vVec && tVec) {
            // Map cosine [-1..1] cleanly to [0..1]
            vectorSim = Math.max(0, Math.min(1, (cosineSimilarity(vVec, tVec) + 1) / 2));
          }
        } catch {
          vectorSim = null;
        }
      }
    }

    // Weighted blend of vector similarity, genre similarity, and rating agreement
    let rawBlend = genreSim;
    if (vectorSim !== null && ratingSim !== null) {
      rawBlend = vectorSim * 0.45 + genreSim * 0.3 + ratingSim * 0.25;
    } else if (vectorSim !== null) {
      rawBlend = vectorSim * 0.55 + genreSim * 0.45;
    } else if (ratingSim !== null) {
      rawBlend = genreSim * 0.55 + ratingSim * 0.45;
    }

    const compatibilityPct = Math.max(38, Math.min(99, Math.round(rawBlend * 100)));
    const verdict =
      compatibilityPct >= 88
        ? "Cinema Soulmates"
        : compatibilityPct >= 76
          ? "Kindred Cinephiles"
          : compatibilityPct >= 62
            ? "Great Double-Feature Match"
            : compatibilityPct >= 48
              ? "Complementary Tastes"
              : "Wildcard Pairing";

    const sharedFavorites = topSharedIds.map((s) => {
      const t = allTitleMap.get(s.titleId);
      return {
        titleId: s.titleId,
        canonicalTitle: t?.canonicalTitle ?? "Shared Favorite",
        releaseYear: t?.releaseYear ?? null,
        posterUrl: t?.posterUrl ?? null,
        viewerRating: s.viewerRating,
        profileRating: s.profileRating,
      };
    });

    const spicyDisagreement = bestDisagreement
      ? {
          titleId: bestDisagreement.titleId,
          canonicalTitle: allTitleMap.get(bestDisagreement.titleId)?.canonicalTitle ?? "Divisive Pick",
          releaseYear: allTitleMap.get(bestDisagreement.titleId)?.releaseYear ?? null,
          posterUrl: allTitleMap.get(bestDisagreement.titleId)?.posterUrl ?? null,
          viewerRating: bestDisagreement.viewerRating,
          profileRating: bestDisagreement.profileRating,
        }
      : null;

    return {
      compatibilityPct,
      verdict,
      usedVectorSimilarity: vectorSim !== null,
      sharedFavorites,
      spicyDisagreement,
    };
  }

  async followUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    if (principal.userId === targetUserId) {
      throw new ConflictError("You cannot follow yourself");
    }
    const target = await this.userRepo.findAccountById(targetUserId);
    if (!target || target.user.deletedAt) {
      throw new NotFoundError("User", targetUserId);
    }

    const blocked = await this.socialRepo.isBlockedEitherWay(principal.userId, targetUserId);
    assertNotBlocked(blocked);

    const now = this.clock.now();
    await this.socialRepo.follow(principal.userId, targetUserId, now);

    const actor = await this.userRepo.findAccountById(principal.userId);
    await this.socialRepo.createNotification(
      {
        recipientUserId: targetUserId,
        actorUserId: principal.userId,
        kind: "NEW_FOLLOWER",
        targetType: "USER",
        targetId: principal.userId,
        message: `@${actor?.profile.username ?? "someone"} started following you`,
      },
      now,
    );
  }

  async unfollowUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    await this.socialRepo.unfollow(principal.userId, targetUserId);
  }

  async muteUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    if (principal.userId === targetUserId) {
      throw new ConflictError("You cannot mute yourself");
    }
    await this.socialRepo.mute(principal.userId, targetUserId, this.clock.now());
  }

  async unmuteUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    await this.socialRepo.unmute(principal.userId, targetUserId);
  }

  async blockUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    if (principal.userId === targetUserId) {
      throw new ConflictError("You cannot block yourself");
    }
    const now = this.clock.now();
    await this.socialRepo.block(principal.userId, targetUserId, now);
    // Automatically sever mutual follows
    await Promise.all([
      this.socialRepo.unfollow(principal.userId, targetUserId),
      this.socialRepo.unfollow(targetUserId, principal.userId),
    ]);
  }

  async unblockUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    await this.socialRepo.unblock(principal.userId, targetUserId);
  }

  // ========================================================
  // Reviews & Platform Aggregate Ratings
  // ========================================================

  async upsertReview(
    principal: AuthenticatedPrincipal,
    titleId: string,
    input: {
      body: string;
      containsSpoilers: boolean;
      screeningContext?: string | null;
      visitId?: string | null;
    },
  ): Promise<Review> {
    const title = await this.catalogRepo.getTitleDetailById(titleId);
    if (!title || title.isTombstoned) {
      throw new NotFoundError("Title", titleId);
    }

    if (input.visitId) {
      const visit = await this.diaryRepo.getVisitDetail(input.visitId);
      if (!visit || visit.userId !== principal.userId) {
        throw new ForbiddenError("You can only link your own cinema visit to a review");
      }
    }

    return this.socialRepo.upsertReview(
      {
        userId: principal.userId,
        titleId,
        visitId: input.visitId ?? null,
        body: input.body.trim(),
        containsSpoilers: input.containsSpoilers,
        screeningContext: input.screeningContext ?? null,
      },
      this.clock.now(),
    );
  }

  async deleteReview(principal: AuthenticatedPrincipal, titleId: string): Promise<void> {
    const deleted = await this.socialRepo.deleteReview(principal.userId, titleId);
    if (!deleted) throw new NotFoundError("Review", titleId);
  }

  async listTitleReviews(
    titleId: string,
    params: { sort: "newest" | "helpful"; cursor?: string; limit: number },
    viewer: AuthenticatedPrincipal | null,
  ): Promise<{
    items: Review[];
    nextCursor: string | null;
    platformAggregate: PlatformAggregateRating;
  }> {
    const excludedUserIds = viewer
      ? [
          ...(await this.socialRepo.listBlockedUserIdsEitherWay(viewer.userId)),
          ...(await this.socialRepo.listMutedIds(viewer.userId)),
        ]
      : [];

    const [page, scores] = await Promise.all([
      this.socialRepo.listTitleReviews({
        titleId,
        sort: params.sort,
        excludedUserIds: [...new Set(excludedUserIds)],
        cursor: params.cursor,
        limit: params.limit,
      }),
      this.socialRepo.listRatingScoresForTitle(titleId),
    ]);

    return {
      items: page.items,
      nextCursor: page.nextCursor,
      platformAggregate: computePlatformAggregateRating(titleId, scores),
    };
  }

  // ========================================================
  // Feed, Posts, Comments & Reactions
  // ========================================================

  async createPost(
    principal: AuthenticatedPrincipal,
    input: {
      kind: PostKind;
      titleId?: string | null;
      collectionId?: string | null;
      visitId?: string | null;
      reviewId?: string | null;
      body: string;
      containsSpoilers: boolean;
      pollOptions?: string[] | null;
    },
  ): Promise<Post> {
    if (input.kind === "VISIT_CARD") {
      if (!input.visitId) {
        throw new ValidationError("visitId is required for VISIT_CARD posts");
      }
      const visit = await this.diaryRepo.getVisitDetail(input.visitId);
      if (!visit || visit.userId !== principal.userId) {
        throw new ForbiddenError("You can only share your own cinema visit");
      }
      if (visit.visibility === "PRIVATE") {
        throw new ForbiddenError(
          "Change visit visibility from PRIVATE before posting a visit card to the feed",
          "PRIVATE_VISIT_POST_BLOCKED",
        );
      }
    }

    if (input.kind === "COLLECTION") {
      if (!input.collectionId) {
        throw new ValidationError("collectionId is required for COLLECTION posts");
      }
      const col = await this.collectionRepo.findById(input.collectionId);
      if (!col || col.visibility !== "PUBLIC") {
        throw new ForbiddenError(
          "Only PUBLIC collections can be posted to the community feed",
          "PRIVATE_COLLECTION_POST_BLOCKED",
        );
      }
    }

    if (input.kind === "POLL" && (!input.pollOptions || input.pollOptions.length < 2)) {
      throw new ValidationError("POLL posts require at least 2 pollOptions");
    }

    return this.socialRepo.createPost(
      {
        authorId: principal.userId,
        kind: input.kind,
        titleId: input.titleId ?? null,
        collectionId: input.collectionId ?? null,
        visitId: input.visitId ?? null,
        reviewId: input.reviewId ?? null,
        body: input.body.trim(),
        containsSpoilers: input.containsSpoilers,
        pollOptions: input.pollOptions ?? null,
      },
      this.clock.now(),
    );
  }

  async deletePost(principal: AuthenticatedPrincipal, postId: string): Promise<void> {
    const ok = await this.socialRepo.deletePost(postId, principal.userId);
    if (!ok) throw new NotFoundError("Post", postId);
  }

  async getFeed(
    viewer: AuthenticatedPrincipal | null,
    params: { scope: "following" | "discovery"; titleId?: string; cursor?: string; limit: number },
  ): Promise<{ items: Post[]; nextCursor: string | null }> {
    let excludedAuthorIds: string[] = [];
    let authorIds: string[] | undefined;

    if (viewer) {
      const [blocked, muted] = await Promise.all([
        this.socialRepo.listBlockedUserIdsEitherWay(viewer.userId),
        this.socialRepo.listMutedIds(viewer.userId),
      ]);
      excludedAuthorIds = [...new Set([...blocked, ...muted])];

      if (params.scope === "following") {
        const following = await this.socialRepo.listFollowingIds(viewer.userId);
        authorIds = [...new Set([...following, viewer.userId])];
      }
    } else if (params.scope === "following") {
      return { items: [], nextCursor: null };
    }

    return this.socialRepo.listFeedPosts({
      viewerUserId: viewer?.userId ?? null,
      authorIds,
      titleId: params.titleId,
      excludedAuthorIds,
      cursor: params.cursor,
      limit: params.limit,
    });
  }

  async addComment(
    principal: AuthenticatedPrincipal,
    postId: string,
    input: { body: string; parentCommentId?: string | null; containsSpoilers: boolean },
  ): Promise<Comment> {
    const post = await this.socialRepo.findPostById(postId);
    if (!post || post.isRemoved) throw new NotFoundError("Post", postId);

    const blocked = await this.socialRepo.isBlockedEitherWay(principal.userId, post.authorId);
    assertNotBlocked(blocked);

    const now = this.clock.now();
    const comment = await this.socialRepo.createComment(
      {
        postId,
        authorId: principal.userId,
        parentCommentId: input.parentCommentId ?? null,
        body: input.body.trim(),
        containsSpoilers: input.containsSpoilers,
      },
      now,
    );

    if (post.authorId !== principal.userId) {
      const actor = await this.userRepo.findAccountById(principal.userId);
      await this.socialRepo.createNotification(
        {
          recipientUserId: post.authorId,
          actorUserId: principal.userId,
          kind: "POST_COMMENT",
          targetType: "POST",
          targetId: postId,
          message: `@${actor?.profile.username ?? "someone"} commented on your post`,
        },
        now,
      );
    }

    return comment;
  }

  async listPostComments(
    postId: string,
    viewer: AuthenticatedPrincipal | null,
    limit = 50,
  ): Promise<Comment[]> {
    const post = await this.socialRepo.findPostById(postId);
    if (!post || post.isRemoved) throw new NotFoundError("Post", postId);

    const excludedAuthorIds = viewer
      ? await this.socialRepo.listBlockedUserIdsEitherWay(viewer.userId)
      : [];

    return this.socialRepo.listPostComments({ postId, excludedAuthorIds, limit });
  }

  async addReaction(
    principal: AuthenticatedPrincipal,
    input: { targetType: ReactionTargetType; targetId: string; kind: ReactionKind },
  ) {
    if (input.targetType === "POST") {
      const post = await this.socialRepo.findPostById(input.targetId);
      if (!post || post.isRemoved) throw new NotFoundError("Post", input.targetId);
      const blocked = await this.socialRepo.isBlockedEitherWay(principal.userId, post.authorId);
      assertNotBlocked(blocked);
    } else if (input.targetType === "REVIEW") {
      const review = await this.socialRepo.findReviewById(input.targetId);
      if (!review || review.isRemoved) throw new NotFoundError("Review", input.targetId);
      const blocked = await this.socialRepo.isBlockedEitherWay(principal.userId, review.userId);
      assertNotBlocked(blocked);
    }

    return this.socialRepo.upsertReaction(
      {
        userId: principal.userId,
        targetType: input.targetType,
        targetId: input.targetId,
        kind: input.kind,
      },
      this.clock.now(),
    );
  }

  async removeReaction(
    principal: AuthenticatedPrincipal,
    input: { targetType: ReactionTargetType; targetId: string; kind: ReactionKind },
  ): Promise<void> {
    await this.socialRepo.deleteReaction({
      userId: principal.userId,
      targetType: input.targetType,
      targetId: input.targetId,
      kind: input.kind,
    });
  }

  // ========================================================
  // Notifications
  // ========================================================

  async listNotifications(principal: AuthenticatedPrincipal, limit = 30): Promise<Notification[]> {
    return this.socialRepo.listNotifications(principal.userId, limit);
  }

  async markNotificationRead(
    principal: AuthenticatedPrincipal,
    notificationId: string,
  ): Promise<void> {
    const ok = await this.socialRepo.markNotificationRead(
      principal.userId,
      notificationId,
      this.clock.now(),
    );
    if (!ok) throw new NotFoundError("Notification", notificationId);
  }
}

@injectable()
export class ModerationUseCase {
  constructor(
    @inject(TYPES.SocialRepository) private readonly socialRepo: SocialRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.AuthConfig) private readonly authConfig: AuthConfig,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async fileReport(
    principal: AuthenticatedPrincipal,
    input: {
      targetType: ReportTargetType;
      targetId: string;
      reason: ReportReason;
      details?: string | null;
    },
    requestId: string | null,
  ): Promise<Report> {
    const report = await this.socialRepo.createReport(
      {
        reporterUserId: principal.userId,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: input.details ?? null,
      },
      this.clock.now(),
    );

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "moderation.report_filed",
      targetType: input.targetType,
      targetId: input.targetId,
      requestId,
      metadata: { reportId: report.id, reason: input.reason },
    });
    return report;
  }

  async appealReport(
    principal: AuthenticatedPrincipal,
    reportId: string,
    appealNote: string,
    requestId: string | null,
  ): Promise<Report> {
    const existing = await this.socialRepo.findReportById(reportId);
    if (!existing) throw new NotFoundError("Report", reportId);
    if (existing.status !== "RESOLVED_REMOVED") {
      throw new ValidationError("Only reports resulting in content removal can be appealed");
    }

    const updated = await this.socialRepo.updateReportStatus(reportId, "APPEALED", appealNote);
    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "moderation.report_appealed",
      targetType: "Report",
      targetId: reportId,
      requestId,
    });
    return updated;
  }

  async listQueue(principal: AuthenticatedPrincipal, limit = 50): Promise<Report[]> {
    assertHasRole(principal, ["MODERATOR", "ADMIN"]);
    assertAdminMfaPolicy(principal, this.authConfig.requireAdminMfa);
    return this.socialRepo.listModerationReports(["OPEN", "UNDER_REVIEW", "APPEALED"], limit);
  }

  async resolveReport(
    principal: AuthenticatedPrincipal,
    reportId: string,
    input: { action: ModerationActionKind; reason: string },
    requestId: string | null,
  ): Promise<{ report: Report; moderationAction: ModerationAction }> {
    assertHasRole(principal, ["MODERATOR", "ADMIN"]);
    assertAdminMfaPolicy(principal, this.authConfig.requireAdminMfa);

    const existing = await this.socialRepo.findReportById(reportId);
    if (!existing) throw new NotFoundError("Report", reportId);

    const now = this.clock.now();
    let contentOwnerUserId: string | null = null;
    let nextStatus: Report["status"] = "RESOLVED_DISMISSED";

    if (input.action === "REMOVE_CONTENT") {
      nextStatus = "RESOLVED_REMOVED";
      const applied = await this.socialRepo.applyContentModeration({
        targetType: existing.targetType,
        targetId: existing.targetId,
        removed: true,
        reason: input.reason,
      });
      contentOwnerUserId = applied.contentOwnerUserId;
    } else if (input.action === "RESTORE_CONTENT") {
      nextStatus = "RESOLVED_DISMISSED";
      const applied = await this.socialRepo.applyContentModeration({
        targetType: existing.targetType,
        targetId: existing.targetId,
        removed: false,
        reason: input.reason,
      });
      contentOwnerUserId = applied.contentOwnerUserId;
    }

    const [report, moderationAction] = await Promise.all([
      this.socialRepo.updateReportStatus(reportId, nextStatus),
      this.socialRepo.recordModerationAction(
        {
          reportId,
          moderatorUserId: principal.userId,
          targetType: existing.targetType,
          targetId: existing.targetId,
          action: input.action,
          reason: input.reason,
        },
        now,
      ),
    ]);

    if (contentOwnerUserId) {
      await this.socialRepo.createNotification(
        {
          recipientUserId: contentOwnerUserId,
          actorUserId: null,
          kind: "MODERATION_UPDATE",
          targetType: existing.targetType,
          targetId: existing.targetId,
          message:
            input.action === "REMOVE_CONTENT"
              ? `Your ${existing.targetType.toLowerCase()} was removed by moderation: ${input.reason}`
              : `Moderation decision updated for your ${existing.targetType.toLowerCase()}`,
        },
        now,
      );
    }

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "moderation.report_resolved",
      targetType: "Report",
      targetId: reportId,
      requestId,
      metadata: {
        moderationAction: input.action,
        targetType: existing.targetType,
        targetId: existing.targetId,
      },
    });

    return { report, moderationAction };
  }
}
