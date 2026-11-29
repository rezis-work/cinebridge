import { Router } from "express";
import { z } from "zod";
import type {
  GetTrendingTitlesUseCase,
  SearchCatalogUseCase,
  VectorStoreProvider,
} from "@cinebridge/application";
import type { PrismaClient } from "@cinebridge/db";
import { cosineSimilarity } from "@cinebridge/domain";
import type { createOptionalAuthMiddleware } from "../middleware/auth.js";

export interface SearchRouterDeps {
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  searchCatalogUseCase: SearchCatalogUseCase;
  getTrendingTitlesUseCase: GetTrendingTitlesUseCase;
  prisma?: PrismaClient;
  vectorStore?: VectorStoreProvider;
}

export type ArchetypeCategorySlug =
  | "sci-fi"
  | "thriller"
  | "drama"
  | "horror"
  | "comedy"
  | "animation"
  | "action"
  | "documentary"
  | "eclectic";

export type DiscoveryLens = "all" | "twins" | "reviewers" | "diary" | "local";

export interface SharedFavoriteTitleDto {
  titleId: string;
  canonicalTitle: string;
  posterUrl: string | null;
}

export interface MemberSearchResultItem {
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarAssetKey: string | null;
  accentTheme: string;
  isPrivate: boolean;
  archetype: string;
  archetypeSubline: string;
  archetypeCategory: ArchetypeCategorySlug;
  topGenres: string[];
  followersCount: number;
  watchedCount: number;
  reviewsCount: number;
  reviewHelpfulVotes: number;
  publicDiaryVisitsCount: number;
  countryCode: string | null;
  publicCity: string | null;
  isSameCountry: boolean;
  isSameCity: boolean;
  tasteMatchPct: number | null;
  matchVerdict: string | null;
  matchVectorPowered: boolean;
  sharedTitlesCount: number;
  sharedFavorites: SharedFavoriteTitleDto[];
  viewerIsFollowing: boolean;
  isSelf: boolean;
  pinnedPosters: string[];
  createdAt: string;
}

const ARCHETYPE_OPTIONS: Array<{ slug: ArchetypeCategorySlug; label: string }> = [
  { slug: "sci-fi", label: "Sci-Fi Architects" },
  { slug: "thriller", label: "Neo-Noir & Thriller" },
  { slug: "drama", label: "Prestige Drama" },
  { slug: "horror", label: "After-Hours Horror" },
  { slug: "comedy", label: "Comedy Curators" },
  { slug: "animation", label: "Animation & Visuals" },
  { slug: "action", label: "Big-Screen Spectacle" },
  { slug: "documentary", label: "Documentary Archivists" },
  { slug: "eclectic", label: "Eclectic Explorers" },
];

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

function classifyArchetype(params: {
  topGenres: Array<{ name: string; count: number }>;
  averageRating: number | null;
  watchedCount: number;
  isPrivate: boolean;
  isSelf: boolean;
}): { archetype: string; subline: string; category: ArchetypeCategorySlug } {
  if (params.isPrivate && !params.isSelf) {
    return {
      archetype: "Private Cinephile",
      subline: "Follow to explore their film taste",
      category: "eclectic",
    };
  }

  const g1 = params.topGenres[0]?.name ?? "";
  const g2 = params.topGenres[1]?.name ?? "";
  const g1Lower = g1.toLowerCase();

  let archetype = "Eclectic Cinema Explorer";
  let category: ArchetypeCategorySlug = "eclectic";

  if (g1Lower.includes("science fiction") || g1Lower.includes("sci-fi")) {
    archetype = g2.toLowerCase().includes("thriller")
      ? "Cerebral Sci-Fi Thriller Seeker"
      : "Midnight Sci-Fi Architect";
    category = "sci-fi";
  } else if (
    g1Lower.includes("thriller") ||
    g1Lower.includes("crime") ||
    g1Lower.includes("mystery")
  ) {
    archetype = "Neo-Noir & Tension Devotee";
    category = "thriller";
  } else if (g1Lower.includes("horror")) {
    archetype = "After-Hours Horror Connoisseur";
    category = "horror";
  } else if (g1Lower.includes("drama")) {
    archetype = g2.toLowerCase().includes("romance")
      ? "Heartfelt Character-Drama Romantic"
      : "Prestige Drama Auteur Fan";
    category = "drama";
  } else if (g1Lower.includes("comedy")) {
    archetype = "Sharp-Witted Comedy Curator";
    category = "comedy";
  } else if (g1Lower.includes("animation") || g1Lower.includes("anime")) {
    archetype = "Visual Storytelling Visionary";
    category = "animation";
  } else if (g1Lower.includes("action") || g1Lower.includes("adventure")) {
    archetype = "Big-Screen Spectacle Chaser";
    category = "action";
  } else if (g1Lower.includes("documentary")) {
    archetype = "Real-World Story Archivist";
    category = "documentary";
  } else if (g1) {
    archetype = `${g1} Specialist`;
    category = "eclectic";
  }

  const parts: string[] = [];
  if (params.averageRating !== null) {
    if (params.averageRating >= 4.2) {
      parts.push(`Generous ${params.averageRating.toFixed(1)}★ Enthusiast`);
    } else if (params.averageRating <= 3.1) {
      parts.push(`Discerning ${params.averageRating.toFixed(1)}★ Critic`);
    } else {
      parts.push(`Balanced ${params.averageRating.toFixed(1)}★ Reviewer`);
    }
  }
  if (params.watchedCount >= 25) {
    parts.push(`${params.watchedCount}+ Titles Logged`);
  } else if (params.watchedCount > 0) {
    parts.push(`${params.watchedCount} Logged`);
  }

  return {
    archetype,
    subline: parts.length > 0 ? parts.join(" · ") : "Building their personal cinema canon",
    category,
  };
}

function genreCosine(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): number {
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

function getTasteVerdict(pct: number): string {
  if (pct >= 88) return "Cinema Soulmates";
  if (pct >= 76) return "Kindred Cinephiles";
  if (pct >= 62) return "Great Double-Feature Match";
  if (pct >= 48) return "Complementary Tastes";
  return "Wildcard Pairing";
}

function computeTasteTwinMatch(params: {
  viewerTitleIds: ReadonlySet<string>;
  viewerFavIds: ReadonlySet<string>;
  viewerRatings: ReadonlyMap<string, number>;
  viewerGenres: ReadonlyMap<string, number>;
  viewerVector: number[] | null;
  targetTitleIds: ReadonlySet<string>;
  targetFavIds: ReadonlySet<string>;
  targetRatings: ReadonlyMap<string, number>;
  targetGenres: ReadonlyMap<string, number>;
  targetVector: number[] | null;
}): {
  scorePct: number | null;
  verdict: string | null;
  vectorPowered: boolean;
  sharedCount: number;
  sharedLovedTitleIds: string[];
} {
  if (
    (params.viewerTitleIds.size === 0 && params.viewerRatings.size === 0) ||
    (params.targetTitleIds.size === 0 && params.targetRatings.size === 0)
  ) {
    return {
      scorePct: null,
      verdict: null,
      vectorPowered: false,
      sharedCount: 0,
      sharedLovedTitleIds: [],
    };
  }

  let sharedCount = 0;
  let ratingSimSum = 0;
  let ratedOverlap = 0;

  const sharedCandidates: Array<{ titleId: string; priority: number; combined: number }> = [];

  const allTargetIds = new Set<string>([
    ...params.targetTitleIds,
    ...params.targetRatings.keys(),
  ]);

  for (const titleId of allTargetIds) {
    const viewerHas = params.viewerTitleIds.has(titleId) || params.viewerRatings.has(titleId);
    if (!viewerHas) continue;
    sharedCount += 1;

    const vr = params.viewerRatings.get(titleId);
    const tr = params.targetRatings.get(titleId);
    if (vr !== undefined && tr !== undefined) {
      ratedOverlap += 1;
      ratingSimSum += Math.max(0, 1 - Math.abs(vr - tr) / 4);
    }

    const bothLoved =
      (vr !== undefined && tr !== undefined && vr >= 4 && tr >= 4) ||
      (params.viewerFavIds.has(titleId) && params.targetFavIds.has(titleId));

    const oneLovedAndOtherWatched =
      (vr !== undefined && vr >= 4) ||
      (tr !== undefined && tr >= 4) ||
      params.viewerFavIds.has(titleId) ||
      params.targetFavIds.has(titleId);

    sharedCandidates.push({
      titleId,
      priority: bothLoved ? 3 : oneLovedAndOtherWatched ? 2 : 1,
      combined: (vr ?? 3.5) + (tr ?? 3.5),
    });
  }

  sharedCandidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.combined - a.combined;
  });

  const genreSim = genreCosine(params.viewerGenres, params.targetGenres);
  const ratingSim = ratedOverlap > 0 ? ratingSimSum / ratedOverlap : null;

  let vectorSim: number | null = null;
  if (params.viewerVector && params.targetVector) {
    vectorSim = Math.max(
      0,
      Math.min(1, (cosineSimilarity(params.viewerVector, params.targetVector) + 1) / 2),
    );
  }

  // Exact same blend formula as /u/[username] showcase so match % is 100% consistent across CineBridge!
  let rawBlend = genreSim;
  if (vectorSim !== null && ratingSim !== null) {
    rawBlend = vectorSim * 0.45 + genreSim * 0.3 + ratingSim * 0.25;
  } else if (vectorSim !== null) {
    rawBlend = vectorSim * 0.55 + genreSim * 0.45;
  } else if (ratingSim !== null) {
    rawBlend = genreSim * 0.55 + ratingSim * 0.45;
  }

  const scorePct = Math.max(38, Math.min(99, Math.round(rawBlend * 100)));
  return {
    scorePct,
    verdict: getTasteVerdict(scorePct),
    vectorPowered: vectorSim !== null,
    sharedCount,
    sharedLovedTitleIds: sharedCandidates.slice(0, 3).map((s) => s.titleId),
  };
}

function pickTopVectorIdsForUser(
  watched: ReadonlySet<string>,
  favs: ReadonlySet<string>,
  ratings: ReadonlyMap<string, number>,
): string[] {
  const highRated = [...ratings.entries()]
    .filter(([, score]) => score >= 4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => id);
  if (highRated.length > 0) return highRated;
  if (favs.size > 0) return [...favs].slice(0, 8);
  return [...watched].slice(0, 6);
}

const MembersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  archetype: z
    .enum([
      "sci-fi",
      "thriller",
      "drama",
      "horror",
      "comedy",
      "animation",
      "action",
      "documentary",
      "eclectic",
    ])
    .optional(),
  lens: z.enum(["all", "twins", "reviewers", "diary", "local"]).default("all"),
  country: z.string().trim().length(2).optional(),
  city: z.string().trim().max(80).optional(),
  sort: z.enum(["match", "popular", "active", "newest"]).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(24),
});

const TasteTwinsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(12).default(6),
  country: z.string().trim().length(2).optional(),
});

const UniversalQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
  limit: z.coerce.number().int().min(1).max(8).default(5),
});

interface SearchMembersContext {
  viewerWatchedCount: number;
  viewerRatedCount: number;
  viewerCountryCode: string | null;
  viewerPublicCity: string | null;
  vectorPowered: boolean;
}

async function searchMembersBatched(params: {
  prisma: PrismaClient;
  vectorStore?: VectorStoreProvider;
  viewerUserId: string | null;
  rawQuery?: string;
  archetype?: ArchetypeCategorySlug;
  lens?: DiscoveryLens;
  countryFilter?: string;
  cityFilter?: string;
  sort?: "match" | "popular" | "active" | "newest";
  page: number;
  limit: number;
  excludeSelf?: boolean;
}): Promise<{
  items: MemberSearchResultItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableArchetypes: typeof ARCHETYPE_OPTIONS;
  viewerContext: SearchMembersContext;
}> {
  const {
    prisma,
    vectorStore,
    viewerUserId,
    archetype,
    lens = "all",
    countryFilter,
    cityFilter,
    page,
    limit,
    excludeSelf = false,
  } = params;
  const cleanQ = (params.rawQuery ?? "").replace(/^@+/, "").trim();
  const qLower = cleanQ.toLowerCase();

  // 1. Excluded user IDs (mutual blocks)
  const blockedIds = new Set<string>();
  if (viewerUserId) {
    const blocks = await prisma.userBlock.findMany({
      where: {
        OR: [{ blockerId: viewerUserId }, { blockedId: viewerUserId }],
      },
      select: { blockerId: true, blockedId: true },
    });
    for (const b of blocks) {
      if (b.blockerId !== viewerUserId) blockedIds.add(b.blockerId);
      if (b.blockedId !== viewerUserId) blockedIds.add(b.blockedId);
    }
  }

  // 2. Fetch candidate profiles (bounded at 120 to stay light on 512MB Postgres)
  const archetypeKeywords = [
    "sci-fi",
    "scifi",
    "thriller",
    "noir",
    "horror",
    "drama",
    "comedy",
    "animation",
    "anime",
    "action",
    "spectacle",
    "documentary",
    "eclectic",
    "critic",
    "architect",
    "auteur",
    "visionary",
    "curator",
    "explorer",
  ];
  const looksLikeArchetypeSearch =
    qLower.length >= 3 && archetypeKeywords.some((kw) => kw.includes(qLower) || qLower.includes(kw));

  const profileWhere = {
    user: { deletedAt: null },
    ...(blockedIds.size > 0 ? { userId: { notIn: [...blockedIds] } } : {}),
    ...(cleanQ && !looksLikeArchetypeSearch
      ? {
          OR: [
            { username: { contains: cleanQ, mode: "insensitive" as const } },
            { displayName: { contains: cleanQ, mode: "insensitive" as const } },
            { bio: { contains: cleanQ, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const candidates = await prisma.profile.findMany({
    where: profileWhere,
    select: {
      userId: true,
      username: true,
      displayName: true,
      bio: true,
      avatarAssetKey: true,
      accentTheme: true,
      isPrivate: true,
      showPassportPublicly: true,
      pinnedFavoriteTitleIds: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 120,
  });

  if (candidates.length === 0) {
    return {
      items: [],
      totalCount: 0,
      page,
      pageSize: limit,
      totalPages: 1,
      availableArchetypes: ARCHETYPE_OPTIONS,
      viewerContext: {
        viewerWatchedCount: 0,
        viewerRatedCount: 0,
        viewerCountryCode: countryFilter?.toUpperCase() ?? null,
        viewerPublicCity: null,
        vectorPowered: false,
      },
    };
  }

  const candidateIds = candidates.map((c) => c.userId);
  const publicCandidateIds = candidates
    .filter((c) => !c.isPrivate || c.userId === viewerUserId)
    .map((c) => c.userId);
  const publicPassportIds = candidates
    .filter((c) => (!c.isPrivate && c.showPassportPublicly !== false) || c.userId === viewerUserId)
    .map((c) => c.userId);

  const watchUserIds = viewerUserId
    ? [...new Set([...publicCandidateIds, viewerUserId])]
    : publicCandidateIds;
  const diaryUserIds = viewerUserId
    ? [...new Set([...publicPassportIds, viewerUserId])]
    : publicPassportIds;

  // 3. Single parallel batch for counts, follows, watches, ratings, public diary visits, and preferences (zero N+1)
  const [
    followerGroups,
    reviewGroups,
    viewerFollows,
    watchRows,
    ratingRows,
    diaryVisitRows,
    preferenceRows,
  ] = await Promise.all([
    prisma.follow.groupBy({
      by: ["followingId"],
      where: { followingId: { in: candidateIds } },
      _count: { _all: true },
    }),
    publicCandidateIds.length > 0
      ? prisma.review.groupBy({
          by: ["userId"],
          where: { userId: { in: publicCandidateIds }, isRemoved: false },
          _count: { _all: true },
          _sum: { helpfulCount: true },
        })
      : Promise.resolve([]),
    viewerUserId
      ? prisma.follow.findMany({
          where: { followerId: viewerUserId, followingId: { in: candidateIds } },
          select: { followingId: true },
        })
      : Promise.resolve([]),
    watchUserIds.length > 0
      ? prisma.watchEntry.findMany({
          where: { userId: { in: watchUserIds }, status: { in: ["WATCHED", "REWATCH"] } },
          select: { userId: true, titleId: true, isFavorite: true },
          take: 4000,
        })
      : Promise.resolve([]),
    watchUserIds.length > 0
      ? prisma.rating.findMany({
          where: { userId: { in: watchUserIds } },
          select: { userId: true, titleId: true, score: true },
          take: 4000,
        })
      : Promise.resolve([]),
    diaryUserIds.length > 0
      ? prisma.cinemaVisit.findMany({
          where: { userId: { in: diaryUserIds }, visibility: "PUBLIC" },
          select: { userId: true, shareLocation: true, city: true, countryCode: true },
          take: 3000,
        })
      : Promise.resolve([]),
    watchUserIds.length > 0
      ? prisma.preference.findMany({
          where: { userId: { in: watchUserIds } },
          select: { userId: true, countryCode: true },
        })
      : Promise.resolve([]),
  ]);

  const followersMap = new Map<string, number>();
  for (const g of followerGroups) followersMap.set(g.followingId, g._count._all);

  const reviewsMap = new Map<string, { count: number; helpful: number }>();
  for (const g of reviewGroups) {
    reviewsMap.set(g.userId, {
      count: g._count._all,
      helpful: g._sum.helpfulCount ?? 0,
    });
  }

  const followingSet = new Set(viewerFollows.map((f) => f.followingId));

  const userWatchedTitles = new Map<string, Set<string>>();
  const userFavTitles = new Map<string, Set<string>>();
  const allTitleIdsSet = new Set<string>();
  for (const w of watchRows) {
    let set = userWatchedTitles.get(w.userId);
    if (!set) {
      set = new Set();
      userWatchedTitles.set(w.userId, set);
    }
    set.add(w.titleId);
    allTitleIdsSet.add(w.titleId);

    if (w.isFavorite) {
      let favSet = userFavTitles.get(w.userId);
      if (!favSet) {
        favSet = new Set();
        userFavTitles.set(w.userId, favSet);
      }
      favSet.add(w.titleId);
    }
  }

  const userRatingsMap = new Map<string, Map<string, number>>();
  for (const r of ratingRows) {
    let map = userRatingsMap.get(r.userId);
    if (!map) {
      map = new Map();
      userRatingsMap.set(r.userId, map);
    }
    map.set(r.titleId, r.score);
    allTitleIdsSet.add(r.titleId);
  }

  // Aggregate public diary visit counts + privacy-safe public cities
  const publicDiaryCountMap = new Map<string, number>();
  const userCityCounts = new Map<string, Map<string, { display: string; count: number }>>();
  const userVisitCountryMap = new Map<string, string>();
  for (const v of diaryVisitRows) {
    publicDiaryCountMap.set(v.userId, (publicDiaryCountMap.get(v.userId) ?? 0) + 1);
    if (v.shareLocation) {
      const trimmedCity = v.city?.trim();
      if (trimmedCity) {
        const key = trimmedCity.toLowerCase();
        let cmap = userCityCounts.get(v.userId);
        if (!cmap) {
          cmap = new Map();
          userCityCounts.set(v.userId, cmap);
        }
        const prev = cmap.get(key) ?? { display: trimmedCity, count: 0 };
        prev.count += 1;
        cmap.set(key, prev);
      }
      if (v.countryCode && !userVisitCountryMap.has(v.userId)) {
        userVisitCountryMap.set(v.userId, v.countryCode.toUpperCase());
      }
    }
  }

  const userTopPublicCity = new Map<string, string>();
  for (const [uid, cmap] of userCityCounts.entries()) {
    const top = [...cmap.values()].sort((a, b) => b.count - a.count)[0];
    if (top) userTopPublicCity.set(uid, top.display);
  }

  const userCountryMap = new Map<string, string>();
  for (const pref of preferenceRows) {
    if (pref.countryCode) userCountryMap.set(pref.userId, pref.countryCode.toUpperCase());
  }
  for (const [uid, cc] of userVisitCountryMap.entries()) {
    if (!userCountryMap.has(uid)) userCountryMap.set(uid, cc);
  }

  // Batch-load title genres + pinned favorite posters + Upstash Taste Vectors in ONE parallel roundtrip!
  const pinnedTitleIdsSet = new Set<string>();
  for (const c of candidates) {
    if (!c.isPrivate || c.userId === viewerUserId) {
      for (const tid of c.pinnedFavoriteTitleIds.slice(0, 3)) {
        pinnedTitleIdsSet.add(tid);
      }
    }
  }

  const viewerTitleIds = viewerUserId
    ? (userWatchedTitles.get(viewerUserId) ?? new Set<string>())
    : new Set<string>();
  const viewerFavIds = viewerUserId
    ? (userFavTitles.get(viewerUserId) ?? new Set<string>())
    : new Set<string>();
  const viewerRatings = viewerUserId
    ? (userRatingsMap.get(viewerUserId) ?? new Map<string, number>())
    : new Map<string, number>();

  // Prepare batched Upstash vector IDs only when signed in with watch/rating history
  const topVectorIdsByUser = new Map<string, string[]>();
  const vectorIdsToFetch = new Set<string>();
  const canUseVectors =
    Boolean(vectorStore?.fetchVectors) &&
    Boolean(viewerUserId) &&
    (viewerTitleIds.size > 0 || viewerRatings.size > 0);

  if (canUseVectors && viewerUserId) {
    const vTop = pickTopVectorIdsForUser(viewerTitleIds, viewerFavIds, viewerRatings);
    topVectorIdsByUser.set(viewerUserId, vTop);
    for (const id of vTop) vectorIdsToFetch.add(id);

    for (const c of candidates) {
      if (c.userId === viewerUserId || c.isPrivate) continue;
      const wSet = userWatchedTitles.get(c.userId) ?? new Set<string>();
      const fSet = userFavTitles.get(c.userId) ?? new Set<string>();
      const rMap = userRatingsMap.get(c.userId) ?? new Map<string, number>();
      if (wSet.size === 0 && rMap.size === 0) continue;
      const cTop = pickTopVectorIdsForUser(wSet, fSet, rMap);
      topVectorIdsByUser.set(c.userId, cTop);
      for (const id of cTop) {
        if (vectorIdsToFetch.size < 140) vectorIdsToFetch.add(id);
      }
    }
  }

  const [titleGenreRows, pinnedPosterRows, vectorMap] = await Promise.all([
    allTitleIdsSet.size > 0
      ? prisma.titleGenre.findMany({
          where: { titleId: { in: [...allTitleIdsSet] } },
          select: { titleId: true, genre: { select: { slug: true, name: true } } },
        })
      : Promise.resolve([]),
    pinnedTitleIdsSet.size > 0
      ? prisma.mediaAsset.findMany({
          where: { titleId: { in: [...pinnedTitleIdsSet] }, kind: "POSTER" },
          select: { titleId: true, sourceUrl: true },
        })
      : Promise.resolve([]),
    canUseVectors && vectorStore?.fetchVectors && vectorIdsToFetch.size > 0
      ? vectorStore
          .fetchVectors([...vectorIdsToFetch])
          .catch(() => new Map<string, number[]>())
      : Promise.resolve(new Map<string, number[]>()),
  ]);

  const genresByTitle = new Map<string, Array<{ slug: string; name: string }>>();
  for (const row of titleGenreRows) {
    let list = genresByTitle.get(row.titleId);
    if (!list) {
      list = [];
      genresByTitle.set(row.titleId, list);
    }
    list.push(row.genre);
  }

  const posterByTitle = new Map<string, string>();
  for (const row of pinnedPosterRows) {
    if (row.titleId && !posterByTitle.has(row.titleId)) {
      posterByTitle.set(row.titleId, row.sourceUrl);
    }
  }

  // Build viewer genre map & mean unit Taste Vector once
  const viewerGenres = new Map<string, number>();
  for (const tid of viewerTitleIds) {
    for (const g of genresByTitle.get(tid) ?? []) {
      viewerGenres.set(g.slug, (viewerGenres.get(g.slug) ?? 0) + 1);
    }
  }

  const viewerVector =
    viewerUserId && vectorMap.size > 0
      ? meanUnitVector(
          (topVectorIdsByUser.get(viewerUserId) ?? [])
            .map((id) => vectorMap.get(id))
            .filter((v): v is number[] => Array.isArray(v)),
        )
      : null;

  const viewerCountryCode =
    countryFilter?.toUpperCase() ?? (viewerUserId ? (userCountryMap.get(viewerUserId) ?? null) : null);
  const viewerPublicCity =
    cityFilter?.trim() || (viewerUserId ? (userTopPublicCity.get(viewerUserId) ?? null) : null);
  const viewerCityLower = viewerPublicCity?.toLowerCase() ?? null;

  // 4. Assemble rich member records + apply filters + rank
  const enriched: Array<{
    item: MemberSearchResultItem;
    sharedLovedTitleIds: string[];
    relevance: number;
  }> = [];

  for (const c of candidates) {
    const isSelf = viewerUserId === c.userId;
    if ((excludeSelf || lens === "twins") && isSelf) continue;

    const hideDetails = c.isPrivate && !isSelf;
    if (lens === "twins" && hideDetails) continue;

    const watchedSet = hideDetails
      ? new Set<string>()
      : (userWatchedTitles.get(c.userId) ?? new Set<string>());
    const favSet = hideDetails
      ? new Set<string>()
      : (userFavTitles.get(c.userId) ?? new Set<string>());
    const ratings = hideDetails
      ? new Map<string, number>()
      : (userRatingsMap.get(c.userId) ?? new Map<string, number>());

    const genreCountMap = new Map<string, { slug: string; name: string; count: number }>();
    const genreSlugCounts = new Map<string, number>();
    for (const tid of watchedSet) {
      for (const g of genresByTitle.get(tid) ?? []) {
        const cur = genreCountMap.get(g.slug) ?? { slug: g.slug, name: g.name, count: 0 };
        cur.count += 1;
        genreCountMap.set(g.slug, cur);
        genreSlugCounts.set(g.slug, cur.count);
      }
    }

    const sortedGenres = [...genreCountMap.values()].sort((a, b) => b.count - a.count);
    let ratingSum = 0;
    for (const score of ratings.values()) ratingSum += score;
    const avgRating = ratings.size > 0 ? ratingSum / ratings.size : null;

    const persona = classifyArchetype({
      topGenres: sortedGenres,
      averageRating: avgRating,
      watchedCount: watchedSet.size,
      isPrivate: c.isPrivate,
      isSelf,
    });

    const targetVector =
      !hideDetails && !isSelf && vectorMap.size > 0
        ? meanUnitVector(
            (topVectorIdsByUser.get(c.userId) ?? [])
              .map((id) => vectorMap.get(id))
              .filter((v): v is number[] => Array.isArray(v)),
          )
        : null;

    const match =
      viewerUserId && !isSelf && !hideDetails
        ? computeTasteTwinMatch({
            viewerTitleIds,
            viewerFavIds,
            viewerRatings,
            viewerGenres,
            viewerVector,
            targetTitleIds: watchedSet,
            targetFavIds: favSet,
            targetRatings: ratings,
            targetGenres: genreSlugCounts,
            targetVector,
          })
        : {
            scorePct: null,
            verdict: null,
            vectorPowered: false,
            sharedCount: 0,
            sharedLovedTitleIds: [],
          };

    // Privacy-safe city & country signals
    const memberCountry = hideDetails ? null : (userCountryMap.get(c.userId) ?? null);
    const memberPublicCity =
      hideDetails || c.showPassportPublicly === false
        ? null
        : (userTopPublicCity.get(c.userId) ?? null);
    const isSameCountry = Boolean(
      viewerCountryCode && memberCountry && memberCountry === viewerCountryCode,
    );
    const isSameCity = Boolean(
      viewerCityLower && memberPublicCity && memberPublicCity.toLowerCase() === viewerCityLower,
    );

    const reviewStats = hideDetails ? { count: 0, helpful: 0 } : (reviewsMap.get(c.userId) ?? { count: 0, helpful: 0 });
    const publicDiaryVisitsCount =
      hideDetails || c.showPassportPublicly === false ? 0 : (publicDiaryCountMap.get(c.userId) ?? 0);

    // Filter by lens
    if (lens === "local") {
      if (viewerCityLower && cityFilter) {
        if (!isSameCity) continue;
      } else if (viewerCountryCode) {
        if (!isSameCity && !isSameCountry) continue;
      }
    }

    // Filter by archetype pill if provided
    if (archetype && persona.category !== archetype) {
      continue;
    }

    // Score text relevance (also matches archetype, topGenres, or publicCity!)
    let relevance = 0;
    if (qLower) {
      const uLower = c.username.toLowerCase();
      const dLower = c.displayName.toLowerCase();
      const bLower = (c.bio ?? "").toLowerCase();
      const aLower = persona.archetype.toLowerCase();
      const cityLower = (memberPublicCity ?? "").toLowerCase();
      const gJoined = sortedGenres
        .slice(0, 4)
        .map((g) => g.name.toLowerCase())
        .join(" ");

      if (uLower === qLower) relevance = 100;
      else if (uLower.startsWith(qLower)) relevance = 85;
      else if (dLower.startsWith(qLower)) relevance = 75;
      else if (uLower.includes(qLower)) relevance = 65;
      else if (dLower.includes(qLower)) relevance = 55;
      else if (cityLower && cityLower.includes(qLower)) relevance = 50;
      else if (aLower.includes(qLower) || persona.category.includes(qLower)) relevance = 45;
      else if (gJoined.includes(qLower)) relevance = 40;
      else if (bLower.includes(qLower)) relevance = 35;
      else continue;
    }

    const pinnedPosters = hideDetails
      ? []
      : c.pinnedFavoriteTitleIds
          .slice(0, 3)
          .map((id) => posterByTitle.get(id))
          .filter((url): url is string => Boolean(url));

    enriched.push({
      relevance,
      sharedLovedTitleIds: match.sharedLovedTitleIds,
      item: {
        userId: c.userId,
        username: c.username,
        displayName: c.displayName,
        bio: c.bio,
        avatarAssetKey: c.avatarAssetKey,
        accentTheme: c.accentTheme,
        isPrivate: c.isPrivate,
        archetype: persona.archetype,
        archetypeSubline: persona.subline,
        archetypeCategory: persona.category,
        topGenres: sortedGenres.slice(0, 3).map((g) => g.name),
        followersCount: followersMap.get(c.userId) ?? 0,
        watchedCount: watchedSet.size,
        reviewsCount: reviewStats.count,
        reviewHelpfulVotes: reviewStats.helpful,
        publicDiaryVisitsCount,
        countryCode: memberCountry,
        publicCity: memberPublicCity,
        isSameCountry,
        isSameCity,
        tasteMatchPct: match.scorePct,
        matchVerdict: match.verdict,
        matchVectorPowered: match.vectorPowered,
        sharedTitlesCount: match.sharedCount,
        sharedFavorites: [], // Hydrated in 1 batched query for returned page only!
        viewerIsFollowing: followingSet.has(c.userId),
        isSelf,
        pinnedPosters,
        createdAt: c.createdAt.toISOString(),
      },
    });
  }

  const effectiveSort = params.sort ?? (viewerUserId ? "match" : "popular");

  enriched.sort((a, b) => {
    if (qLower && b.relevance !== a.relevance) {
      return b.relevance - a.relevance;
    }

    // Lens-specific ranking priorities
    if (lens === "twins") {
      const aMatch = a.item.tasteMatchPct ?? -1;
      const bMatch = b.item.tasteMatchPct ?? -1;
      if (bMatch !== aMatch) return bMatch - aMatch;
      if (b.item.sharedTitlesCount !== a.item.sharedTitlesCount) {
        return b.item.sharedTitlesCount - a.item.sharedTitlesCount;
      }
      return b.item.watchedCount - a.item.watchedCount;
    }

    if (lens === "reviewers") {
      if (b.item.reviewsCount !== a.item.reviewsCount) {
        return b.item.reviewsCount - a.item.reviewsCount;
      }
      if (b.item.reviewHelpfulVotes !== a.item.reviewHelpfulVotes) {
        return b.item.reviewHelpfulVotes - a.item.reviewHelpfulVotes;
      }
      return b.item.followersCount - a.item.followersCount;
    }

    if (lens === "diary") {
      if (b.item.publicDiaryVisitsCount !== a.item.publicDiaryVisitsCount) {
        return b.item.publicDiaryVisitsCount - a.item.publicDiaryVisitsCount;
      }
      return b.item.watchedCount - a.item.watchedCount;
    }

    if (lens === "local") {
      if (a.item.isSameCity !== b.item.isSameCity) return a.item.isSameCity ? -1 : 1;
      if (a.item.isSameCountry !== b.item.isSameCountry) return a.item.isSameCountry ? -1 : 1;
      const aMatch = a.item.tasteMatchPct ?? 0;
      const bMatch = b.item.tasteMatchPct ?? 0;
      if (bMatch !== aMatch) return bMatch - aMatch;
      return b.item.followersCount - a.item.followersCount;
    }

    if (effectiveSort === "match") {
      const aMatch = a.item.tasteMatchPct ?? (a.item.isSelf ? -1 : 0);
      const bMatch = b.item.tasteMatchPct ?? (b.item.isSelf ? -1 : 0);
      if (bMatch !== aMatch) return bMatch - aMatch;
      if (b.item.followersCount !== a.item.followersCount) {
        return b.item.followersCount - a.item.followersCount;
      }
      return b.item.watchedCount - a.item.watchedCount;
    }
    if (effectiveSort === "popular") {
      if (b.item.followersCount !== a.item.followersCount) {
        return b.item.followersCount - a.item.followersCount;
      }
      return b.item.watchedCount - a.item.watchedCount;
    }
    if (effectiveSort === "active") {
      const aActivity = a.item.watchedCount + a.item.publicDiaryVisitsCount * 3 + a.item.reviewsCount * 4;
      const bActivity = b.item.watchedCount + b.item.publicDiaryVisitsCount * 3 + b.item.reviewsCount * 4;
      if (bActivity !== aActivity) return bActivity - aActivity;
      return b.item.reviewsCount - a.item.reviewsCount;
    }
    return b.item.createdAt.localeCompare(a.item.createdAt);
  });

  const totalCount = enriched.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / limit));
  const start = (page - 1) * limit;
  const pageSlice = enriched.slice(start, start + limit);

  // 5. Hydrate shared favorite titles ("You both love Interstellar, Dune & Loki") in 1 batched query for returned page only!
  const sharedTitleIdsNeeded = new Set<string>();
  for (const entry of pageSlice) {
    for (const tid of entry.sharedLovedTitleIds) sharedTitleIdsNeeded.add(tid);
  }

  if (sharedTitleIdsNeeded.size > 0) {
    const ids = [...sharedTitleIdsNeeded];
    const [titleRows, sharedPosterRows] = await Promise.all([
      prisma.title.findMany({
        where: { id: { in: ids } },
        select: { id: true, canonicalTitle: true },
      }),
      prisma.mediaAsset.findMany({
        where: { titleId: { in: ids }, kind: "POSTER" },
        select: { titleId: true, sourceUrl: true },
      }),
    ]);

    const titleNameMap = new Map(titleRows.map((t) => [t.id, t.canonicalTitle]));
    const sharedPosterMap = new Map<string, string>();
    for (const p of sharedPosterRows) {
      if (p.titleId && !sharedPosterMap.has(p.titleId)) {
        sharedPosterMap.set(p.titleId, p.sourceUrl);
      }
    }

    for (const entry of pageSlice) {
      entry.item.sharedFavorites = entry.sharedLovedTitleIds
        .map((tid) => {
          const canonicalTitle = titleNameMap.get(tid);
          if (!canonicalTitle) return null;
          return {
            titleId: tid,
            canonicalTitle,
            posterUrl: sharedPosterMap.get(tid) ?? posterByTitle.get(tid) ?? null,
          };
        })
        .filter((x): x is SharedFavoriteTitleDto => Boolean(x));
    }
  }

  return {
    items: pageSlice.map((e) => e.item),
    totalCount,
    page,
    pageSize: limit,
    totalPages,
    availableArchetypes: ARCHETYPE_OPTIONS,
    viewerContext: {
      viewerWatchedCount: viewerTitleIds.size,
      viewerRatedCount: viewerRatings.size,
      viewerCountryCode,
      viewerPublicCity,
      vectorPowered: Boolean(viewerVector),
    },
  };
}

export function createSearchRouter(deps: SearchRouterDeps): Router {
  const router = Router();

  // ========================================================
  // Dedicated "Your Taste Twins" Discovery Endpoint (Upstash Taste Vectors + Shared Favorites)
  // ========================================================
  router.get("/v1/search/taste-twins", deps.optionalAuth, async (req, res, next) => {
    try {
      const { limit, country } = TasteTwinsQuerySchema.parse(req.query);
      if (!deps.prisma) {
        res.status(200).json({
          twins: [],
          viewerContext: {
            isSignedIn: Boolean(req.principal),
            watchedCount: 0,
            ratedCount: 0,
            countryCode: country?.toUpperCase() ?? null,
            publicCity: null,
            vectorPowered: false,
          },
        });
        return;
      }

      const result = await searchMembersBatched({
        prisma: deps.prisma,
        vectorStore: deps.vectorStore,
        viewerUserId: req.principal?.userId ?? null,
        lens: req.principal ? "twins" : "all",
        countryFilter: country,
        sort: req.principal ? "match" : "popular",
        page: 1,
        limit,
        excludeSelf: true,
      });

      res.status(200).json({
        twins: result.items,
        viewerContext: {
          isSignedIn: Boolean(req.principal),
          watchedCount: result.viewerContext.viewerWatchedCount,
          ratedCount: result.viewerContext.viewerRatedCount,
          countryCode: result.viewerContext.viewerCountryCode,
          publicCity: result.viewerContext.viewerPublicCity,
          vectorPowered: result.viewerContext.vectorPowered,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Dedicated CineBridge Members Directory & Find Cinephiles Search
  // ========================================================
  router.get("/v1/search/members", deps.optionalAuth, async (req, res, next) => {
    try {
      const query = MembersQuerySchema.parse(req.query);
      if (!deps.prisma) {
        res.status(200).json({
          items: [],
          totalCount: 0,
          page: query.page,
          pageSize: query.limit,
          totalPages: 1,
          availableArchetypes: ARCHETYPE_OPTIONS,
          viewerContext: {
            viewerWatchedCount: 0,
            viewerRatedCount: 0,
            viewerCountryCode: query.country?.toUpperCase() ?? null,
            viewerPublicCity: null,
            vectorPowered: false,
          },
        });
        return;
      }

      const result = await searchMembersBatched({
        prisma: deps.prisma,
        vectorStore: deps.vectorStore,
        viewerUserId: req.principal?.userId ?? null,
        rawQuery: query.q,
        archetype: query.archetype,
        lens: query.lens,
        countryFilter: query.country,
        cityFilter: query.city,
        sort: query.sort,
        page: query.page,
        limit: query.limit,
      });

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Universal Command Search (⌘K): Movies, Members, Actors, Clubs & Lists
  // ========================================================
  router.get("/v1/search/universal", deps.optionalAuth, async (req, res, next) => {
    try {
      const { q, limit } = UniversalQuerySchema.parse(req.query);
      const memberFocused = q.startsWith("@");
      const cleanQ = q.replace(/^@+/, "").trim();
      const viewerUserId = req.principal?.userId ?? null;

      // Empty query -> instant discovery suggestions (Taste Twins, Trending Titles, Popular Actors, Active Clubs)
      if (!cleanQ) {
        const [trendingTitles, membersRes, popularPeople, featuredClubs, featuredCollections] =
          await Promise.all([
            deps.getTrendingTitlesUseCase
              .execute({ limit })
              .then((res) =>
                res.items.slice(0, limit).map((t) => ({
                  id: t.id,
                  type: t.type,
                  canonicalTitle: t.canonicalTitle,
                  releaseYear: t.releaseYear,
                  posterUrl: t.posterUrl,
                  genres: t.genres.slice(0, 2).map((g) => g.name),
                })),
              )
              .catch(() => []),
            deps.prisma
              ? searchMembersBatched({
                  prisma: deps.prisma,
                  vectorStore: deps.vectorStore,
                  viewerUserId,
                  lens: viewerUserId ? "twins" : "all",
                  sort: viewerUserId ? "match" : "popular",
                  page: 1,
                  limit: Math.min(limit, 5),
                  excludeSelf: true,
                })
                  .then((r) => r.items)
                  .catch(() => [])
              : Promise.resolve([]),
            deps.prisma
              ? deps.prisma.person
                  .findMany({
                    select: {
                      id: true,
                      canonicalName: true,
                      knownForDepartment: true,
                      profileImageUrl: true,
                      _count: { select: { credits: true } },
                    },
                    orderBy: { credits: { _count: "desc" } },
                    take: Math.min(limit, 4),
                  })
                  .then((rows) =>
                    rows.map((p) => ({
                      id: p.id,
                      canonicalName: p.canonicalName,
                      knownForDepartment: p.knownForDepartment,
                      profileImageUrl: p.profileImageUrl,
                      creditsCount: p._count.credits,
                    })),
                  )
                  .catch(() => [])
              : Promise.resolve([]),
            deps.prisma
              ? deps.prisma.club
                  .findMany({
                    where: { visibility: "PUBLIC", isArchived: false },
                    select: {
                      id: true,
                      name: true,
                      description: true,
                      focusGenres: true,
                      _count: { select: { members: true } },
                    },
                    orderBy: { members: { _count: "desc" } },
                    take: Math.min(limit, 3),
                  })
                  .then((rows) =>
                    rows.map((c) => ({
                      id: c.id,
                      name: c.name,
                      description: c.description,
                      focusGenres: c.focusGenres.slice(0, 3),
                      memberCount: c._count.members,
                    })),
                  )
                  .catch(() => [])
              : Promise.resolve([]),
            deps.prisma
              ? deps.prisma.collection
                  .findMany({
                    where: { visibility: "PUBLIC", isArchived: false },
                    select: {
                      id: true,
                      name: true,
                      description: true,
                      owner: { select: { profile: { select: { username: true } } } },
                      _count: { select: { items: true } },
                    },
                    orderBy: { updatedAt: "desc" },
                    take: Math.min(limit, 3),
                  })
                  .then((rows) =>
                    rows.map((col) => ({
                      id: col.id,
                      name: col.name,
                      description: col.description,
                      ownerUsername: col.owner.profile?.username ?? null,
                      itemCount: col._count.items,
                    })),
                  )
                  .catch(() => [])
              : Promise.resolve([]),
          ]);

        res.status(200).json({
          query: q,
          memberFocused,
          isDefaultSuggestions: true,
          titles: trendingTitles,
          members: membersRes,
          people: popularPeople,
          clubs: featuredClubs,
          collections: featuredCollections,
        });
        return;
      }

      // Parallel multi-entity live search
      const [titlesRes, membersRes, peopleRes, clubsRes, collectionsRes] = await Promise.all([
        memberFocused
          ? Promise.resolve([])
          : deps.searchCatalogUseCase
              .execute({
                q: cleanQ,
                limit,
                page: 1,
                sort: "popularity",
                includeExternal: false,
              })
              .then((res) =>
                res.items.slice(0, limit).map((t) => ({
                  id: t.id,
                  type: t.type,
                  canonicalTitle: t.canonicalTitle,
                  releaseYear: t.releaseYear,
                  posterUrl: t.posterUrl,
                  genres: t.genres.slice(0, 2).map((g) => g.name),
                })),
              )
              .catch(() => []),
        deps.prisma
          ? searchMembersBatched({
              prisma: deps.prisma,
              vectorStore: deps.vectorStore,
              viewerUserId,
              rawQuery: cleanQ,
              page: 1,
              limit: memberFocused ? Math.min(limit + 3, 8) : limit,
            })
              .then((r) => r.items)
              .catch(() => [])
          : Promise.resolve([]),
        memberFocused || !deps.prisma
          ? Promise.resolve([])
          : deps.prisma.person
              .findMany({
                where: {
                  canonicalName: { contains: cleanQ, mode: "insensitive" },
                },
                select: {
                  id: true,
                  canonicalName: true,
                  knownForDepartment: true,
                  profileImageUrl: true,
                  _count: { select: { credits: true } },
                },
                orderBy: { credits: { _count: "desc" } },
                take: limit,
              })
              .then((rows) =>
                rows.map((p) => ({
                  id: p.id,
                  canonicalName: p.canonicalName,
                  knownForDepartment: p.knownForDepartment,
                  profileImageUrl: p.profileImageUrl,
                  creditsCount: p._count.credits,
                })),
              )
              .catch(() => []),
        memberFocused || !deps.prisma
          ? Promise.resolve([])
          : deps.prisma.club
              .findMany({
                where: {
                  visibility: "PUBLIC",
                  isArchived: false,
                  OR: [
                    { name: { contains: cleanQ, mode: "insensitive" } },
                    { description: { contains: cleanQ, mode: "insensitive" } },
                  ],
                },
                select: {
                  id: true,
                  name: true,
                  description: true,
                  focusGenres: true,
                  _count: { select: { members: true } },
                },
                orderBy: { members: { _count: "desc" } },
                take: limit,
              })
              .then((rows) =>
                rows.map((c) => ({
                  id: c.id,
                  name: c.name,
                  description: c.description,
                  focusGenres: c.focusGenres.slice(0, 3),
                  memberCount: c._count.members,
                })),
              )
              .catch(() => []),
        memberFocused || !deps.prisma
          ? Promise.resolve([])
          : deps.prisma.collection
              .findMany({
                where: {
                  visibility: "PUBLIC",
                  isArchived: false,
                  OR: [
                    { name: { contains: cleanQ, mode: "insensitive" } },
                    { description: { contains: cleanQ, mode: "insensitive" } },
                  ],
                },
                select: {
                  id: true,
                  name: true,
                  description: true,
                  owner: { select: { profile: { select: { username: true } } } },
                  _count: { select: { items: true } },
                },
                orderBy: { updatedAt: "desc" },
                take: limit,
              })
              .then((rows) =>
                rows.map((col) => ({
                  id: col.id,
                  name: col.name,
                  description: col.description,
                  ownerUsername: col.owner.profile?.username ?? null,
                  itemCount: col._count.items,
                })),
              )
              .catch(() => []),
      ]);

      res.status(200).json({
        query: q,
        memberFocused,
        isDefaultSuggestions: false,
        titles: titlesRes,
        members: membersRes,
        people: peopleRes,
        clubs: clubsRes,
        collections: collectionsRes,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
