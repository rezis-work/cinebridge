import { Router } from "express";
import { z } from "zod";
import type { GetTrendingTitlesUseCase, SearchCatalogUseCase } from "@cinebridge/application";
import type { PrismaClient } from "@cinebridge/db";
import type { createOptionalAuthMiddleware } from "../middleware/auth.js";

export interface SearchRouterDeps {
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  searchCatalogUseCase: SearchCatalogUseCase;
  getTrendingTitlesUseCase: GetTrendingTitlesUseCase;
  prisma?: PrismaClient;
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
  tasteMatchPct: number | null;
  sharedTitlesCount: number;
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

function computeFastTasteMatch(params: {
  viewerTitleIds: ReadonlySet<string>;
  viewerRatings: ReadonlyMap<string, number>;
  viewerGenres: ReadonlyMap<string, number>;
  targetTitleIds: ReadonlySet<string>;
  targetRatings: ReadonlyMap<string, number>;
  targetGenres: ReadonlyMap<string, number>;
}): { scorePct: number | null; sharedCount: number } {
  if (params.viewerTitleIds.size === 0 || params.targetTitleIds.size === 0) {
    return { scorePct: null, sharedCount: 0 };
  }

  let sharedCount = 0;
  let ratingSimSum = 0;
  let ratedOverlap = 0;

  for (const titleId of params.targetTitleIds) {
    if (!params.viewerTitleIds.has(titleId)) continue;
    sharedCount += 1;
    const vr = params.viewerRatings.get(titleId);
    const tr = params.targetRatings.get(titleId);
    if (vr !== undefined && tr !== undefined) {
      ratedOverlap += 1;
      ratingSimSum += Math.max(0, 1 - Math.abs(vr - tr) / 4);
    }
  }

  const gSim = genreCosine(params.viewerGenres, params.targetGenres);
  const overlapRatio =
    sharedCount / Math.max(1, Math.min(params.viewerTitleIds.size, params.targetTitleIds.size));
  const ratingSim = ratedOverlap > 0 ? ratingSimSum / ratedOverlap : gSim;

  const blended =
    ratedOverlap > 0
      ? 0.48 * gSim + 0.34 * ratingSim + 0.18 * Math.min(1, overlapRatio * 2.2)
      : 0.72 * gSim + 0.28 * Math.min(1, overlapRatio * 2.5);

  const scorePct = Math.max(18, Math.min(99, Math.round(blended * 100)));
  return { scorePct, sharedCount };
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
  sort: z.enum(["match", "popular", "active", "newest"]).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(24),
});

const UniversalQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
  limit: z.coerce.number().int().min(1).max(8).default(5),
});

async function searchMembersBatched(params: {
  prisma: PrismaClient;
  viewerUserId: string | null;
  rawQuery?: string;
  archetype?: ArchetypeCategorySlug;
  sort?: "match" | "popular" | "active" | "newest";
  page: number;
  limit: number;
}): Promise<{
  items: MemberSearchResultItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableArchetypes: typeof ARCHETYPE_OPTIONS;
}> {
  const { prisma, viewerUserId, archetype, page, limit } = params;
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
  // If user searches an archetype word like "sci-fi" or "noir", don't filter them out before computing archetypes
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
    };
  }

  const candidateIds = candidates.map((c) => c.userId);
  const publicCandidateIds = candidates
    .filter((c) => !c.isPrivate || c.userId === viewerUserId)
    .map((c) => c.userId);

  const watchUserIds = viewerUserId
    ? [...new Set([...publicCandidateIds, viewerUserId])]
    : publicCandidateIds;

  // 3. Single parallel batch for counts, follows, watches, ratings (zero N+1)
  const [followerGroups, reviewGroups, viewerFollows, watchRows, ratingRows] = await Promise.all([
    prisma.follow.groupBy({
      by: ["followingId"],
      where: { followingId: { in: candidateIds } },
      _count: { _all: true },
    }),
    prisma.review.groupBy({
      by: ["userId"],
      where: { userId: { in: publicCandidateIds }, isRemoved: false },
      _count: { _all: true },
    }),
    viewerUserId
      ? prisma.follow.findMany({
          where: { followerId: viewerUserId, followingId: { in: candidateIds } },
          select: { followingId: true },
        })
      : Promise.resolve([]),
    watchUserIds.length > 0
      ? prisma.watchEntry.findMany({
          where: { userId: { in: watchUserIds }, status: "WATCHED" },
          select: { userId: true, titleId: true },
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
  ]);

  const followersMap = new Map<string, number>();
  for (const g of followerGroups) followersMap.set(g.followingId, g._count._all);

  const reviewsMap = new Map<string, number>();
  for (const g of reviewGroups) reviewsMap.set(g.userId, g._count._all);

  const followingSet = new Set(viewerFollows.map((f) => f.followingId));

  const userWatchedTitles = new Map<string, Set<string>>();
  const allTitleIdsSet = new Set<string>();
  for (const w of watchRows) {
    let set = userWatchedTitles.get(w.userId);
    if (!set) {
      set = new Set();
      userWatchedTitles.set(w.userId, set);
    }
    set.add(w.titleId);
    allTitleIdsSet.add(w.titleId);
  }

  const userRatingsMap = new Map<string, Map<string, number>>();
  for (const r of ratingRows) {
    let map = userRatingsMap.get(r.userId);
    if (!map) {
      map = new Map();
      userRatingsMap.set(r.userId, map);
    }
    map.set(r.titleId, r.score);
  }

  // Batch-load title genres + pinned favorite posters in 1 parallel roundtrip
  const pinnedTitleIdsSet = new Set<string>();
  for (const c of candidates) {
    if (!c.isPrivate || c.userId === viewerUserId) {
      for (const tid of c.pinnedFavoriteTitleIds.slice(0, 3)) {
        pinnedTitleIdsSet.add(tid);
      }
    }
  }

  const [titleGenreRows, pinnedPosterRows] = await Promise.all([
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

  // Build viewer genre map once
  const viewerTitleIds = viewerUserId
    ? (userWatchedTitles.get(viewerUserId) ?? new Set<string>())
    : new Set<string>();
  const viewerRatings = viewerUserId
    ? (userRatingsMap.get(viewerUserId) ?? new Map<string, number>())
    : new Map<string, number>();
  const viewerGenres = new Map<string, number>();
  for (const tid of viewerTitleIds) {
    for (const g of genresByTitle.get(tid) ?? []) {
      viewerGenres.set(g.slug, (viewerGenres.get(g.slug) ?? 0) + 1);
    }
  }

  // 4. Assemble rich member cards + filter + rank
  const enriched: Array<{ item: MemberSearchResultItem; relevance: number }> = [];

  for (const c of candidates) {
    const isSelf = viewerUserId === c.userId;
    const hideDetails = c.isPrivate && !isSelf;

    const watchedSet = hideDetails
      ? new Set<string>()
      : (userWatchedTitles.get(c.userId) ?? new Set<string>());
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

    const match =
      viewerUserId && !isSelf && !hideDetails
        ? computeFastTasteMatch({
            viewerTitleIds,
            viewerRatings,
            viewerGenres,
            targetTitleIds: watchedSet,
            targetRatings: ratings,
            targetGenres: genreSlugCounts,
          })
        : { scorePct: null, sharedCount: 0 };

    // Filter by archetype pill if provided
    if (archetype && persona.category !== archetype) {
      continue;
    }

    // Score text relevance (also matches archetype / topGenres!)
    let relevance = 0;
    if (qLower) {
      const uLower = c.username.toLowerCase();
      const dLower = c.displayName.toLowerCase();
      const bLower = (c.bio ?? "").toLowerCase();
      const aLower = persona.archetype.toLowerCase();
      const gJoined = sortedGenres
        .slice(0, 4)
        .map((g) => g.name.toLowerCase())
        .join(" ");

      if (uLower === qLower) relevance = 100;
      else if (uLower.startsWith(qLower)) relevance = 85;
      else if (dLower.startsWith(qLower)) relevance = 75;
      else if (uLower.includes(qLower)) relevance = 65;
      else if (dLower.includes(qLower)) relevance = 55;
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
        reviewsCount: hideDetails ? 0 : (reviewsMap.get(c.userId) ?? 0),
        tasteMatchPct: match.scorePct,
        sharedTitlesCount: match.sharedCount,
        viewerIsFollowing: followingSet.has(c.userId),
        isSelf,
        pinnedPosters,
        createdAt: c.createdAt.toISOString(),
      },
    });
  }

  const effectiveSort = params.sort ?? (viewerUserId ? "match" : "popular");

  enriched.sort((a, b) => {
    // Text match relevance always wins when actively searching
    if (qLower && b.relevance !== a.relevance) {
      return b.relevance - a.relevance;
    }
    if (effectiveSort === "match") {
      // Keep non-self taste matches ahead of null matches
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
      if (b.item.watchedCount !== a.item.watchedCount) {
        return b.item.watchedCount - a.item.watchedCount;
      }
      return b.item.reviewsCount - a.item.reviewsCount;
    }
    // newest
    return b.item.createdAt.localeCompare(a.item.createdAt);
  });

  const totalCount = enriched.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / limit));
  const start = (page - 1) * limit;
  const items = enriched.slice(start, start + limit).map((e) => e.item);

  return {
    items,
    totalCount,
    page,
    pageSize: limit,
    totalPages,
    availableArchetypes: ARCHETYPE_OPTIONS,
  };
}

export function createSearchRouter(deps: SearchRouterDeps): Router {
  const router = Router();

  // ========================================================
  // Dedicated CineBridge Members Directory & Search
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
        });
        return;
      }

      const result = await searchMembersBatched({
        prisma: deps.prisma,
        viewerUserId: req.principal?.userId ?? null,
        rawQuery: query.q,
        archetype: query.archetype,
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
                  viewerUserId,
                  sort: viewerUserId ? "match" : "popular",
                  page: 1,
                  limit: Math.min(limit, 5),
                })
                  .then((r) => r.items.filter((m) => !m.isSelf))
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
