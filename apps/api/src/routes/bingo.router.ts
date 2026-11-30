import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
} from "../middleware/auth.js";

const ASIAN_CODES = new Set([
  "JP",
  "KR",
  "CN",
  "HK",
  "TW",
  "IN",
  "TH",
  "IR",
  "ID",
  "VN",
  "PH",
  "SG",
  "MY",
]);
const ASIAN_LANGS = new Set(["ja", "ko", "zh", "cn", "hi", "ta", "te", "th", "fa", "id", "vi"]);

const EUROPEAN_CODES = new Set([
  "FR",
  "IT",
  "DE",
  "ES",
  "GB",
  "SE",
  "PL",
  "GE",
  "DK",
  "NO",
  "IE",
  "NL",
  "BE",
  "AT",
  "CH",
  "CZ",
  "HU",
  "RO",
  "PT",
  "GR",
  "FI",
  "IS",
  "UA",
  "RS",
  "HR",
]);
const EUROPEAN_LANGS = new Set([
  "fr",
  "it",
  "de",
  "es",
  "sv",
  "pl",
  "ka",
  "da",
  "no",
  "nl",
  "cs",
  "hu",
  "ro",
  "pt",
  "el",
  "fi",
  "is",
  "uk",
]);

interface WatchedCandidate {
  titleId: string;
  canonicalTitle: string;
  type: "MOVIE" | "SERIES";
  releaseYear: number | null;
  runtimeMinutes: number | null;
  originalLanguage: string | null;
  originCountries: string[];
  popularityScore: number;
  genres: string[];
  posterUrl: string | null;
  rating: number | null;
  isFavorite: boolean;
  rewatchCount: number;
  status: string;
  watchedAt: Date | null;
  hasVisit: boolean;
  hasImaxDolbyVisit: boolean;
}

interface BingoSquareDef {
  index: number;
  key: string;
  title: string;
  hint: string;
  emoji: string;
  specificity: number; // higher = matched earlier so rarer criteria get first dibs on unique movies
  isFreeSpace?: boolean;
  matches: (c: WatchedCandidate) => boolean;
}

function hasAnyGenre(genres: string[], targets: string[]): boolean {
  const lower = genres.map((g) => g.toLowerCase());
  return targets.some((t) => lower.some((g) => g.includes(t)));
}

const BINGO_SQUARES: BingoSquareDef[] = [
  // Row 1
  {
    index: 0,
    key: "pre_1980",
    title: "Pre-1980 Classic",
    hint: "Watch any film released before 1980",
    emoji: "🎞️",
    specificity: 95,
    matches: (c) => c.releaseYear !== null && c.releaseYear <= 1979,
  },
  {
    index: 1,
    key: "under_95m",
    title: "Under 95 Minutes",
    hint: "Watch a tight feature 95 min or shorter",
    emoji: "⏱️",
    specificity: 88,
    matches: (c) =>
      c.type === "MOVIE" && c.runtimeMinutes !== null && c.runtimeMinutes > 40 && c.runtimeMinutes <= 95,
  },
  {
    index: 2,
    key: "non_english",
    title: "Non-English Film",
    hint: "Watch a film originally in a language other than English",
    emoji: "🌍",
    specificity: 82,
    matches: (c) =>
      Boolean(c.originalLanguage && c.originalLanguage.toLowerCase().slice(0, 2) !== "en"),
  },
  {
    index: 3,
    key: "five_star",
    title: "5★ Masterpiece",
    hint: "Rate any watched title 4.5★ or 5★",
    emoji: "⭐",
    specificity: 60,
    matches: (c) => (c.rating !== null && c.rating >= 4.5) || c.isFavorite,
  },
  {
    index: 4,
    key: "scifi_pick",
    title: "Sci-Fi Odyssey",
    hint: "Watch a Science Fiction film or series",
    emoji: "🚀",
    specificity: 58,
    matches: (c) => hasAnyGenre(c.genres, ["sci-fi", "science fiction"]),
  },
  // Row 2
  {
    index: 5,
    key: "decade_80s",
    title: "1980s Throwback",
    hint: "Watch a film released between 1980 and 1989",
    emoji: "📼",
    specificity: 92,
    matches: (c) => c.releaseYear !== null && c.releaseYear >= 1980 && c.releaseYear <= 1989,
  },
  {
    index: 6,
    key: "imax_dolby",
    title: "IMAX / Dolby Visit",
    hint: "Log an IMAX or Dolby screening in Cinema Diary",
    emoji: "🏟️",
    specificity: 100,
    matches: (c) => c.hasImaxDolbyVisit,
  },
  {
    index: 7,
    key: "thriller_night",
    title: "Thriller / Mystery",
    hint: "Watch a Thriller, Crime, or Mystery title",
    emoji: "🕵️",
    specificity: 54,
    matches: (c) => hasAnyGenre(c.genres, ["thriller", "mystery", "crime"]),
  },
  {
    index: 8,
    key: "epic_runtime",
    title: "Epic 2h 30m+",
    hint: "Conquer a movie running 150 minutes or longer",
    emoji: "🏛️",
    specificity: 84,
    matches: (c) => c.type === "MOVIE" && c.runtimeMinutes !== null && c.runtimeMinutes >= 150,
  },
  {
    index: 9,
    key: "asian_cinema",
    title: "Asian Cinema Gem",
    hint: "Watch a film from Japan, Korea, India, Iran, Hong Kong, etc.",
    emoji: "🏮",
    specificity: 90,
    matches: (c) =>
      c.originCountries.some((co) => ASIAN_CODES.has(co.toUpperCase())) ||
      Boolean(c.originalLanguage && ASIAN_LANGS.has(c.originalLanguage.toLowerCase().slice(0, 2))),
  },
  // Row 3
  {
    index: 10,
    key: "european_cinema",
    title: "European Cinema",
    hint: "Watch a film from France, Italy, Georgia, UK, Germany, etc.",
    emoji: "🎭",
    specificity: 72,
    matches: (c) =>
      c.originCountries.some((co) => EUROPEAN_CODES.has(co.toUpperCase())) ||
      Boolean(
        c.originalLanguage && EUROPEAN_LANGS.has(c.originalLanguage.toLowerCase().slice(0, 2)),
      ),
  },
  {
    index: 11,
    key: "rewatch_fav",
    title: "Rewatch a Classic",
    hint: "Log a rewatch of a film you love",
    emoji: "🔁",
    specificity: 94,
    matches: (c) => c.rewatchCount >= 1 || c.status === "REWATCH",
  },
  {
    index: 12,
    key: "free_crown",
    title: "FREE ★ Cinema Crown",
    hint: "Your #1 favorite or highest-rated film (Free Space!)",
    emoji: "👑",
    specificity: 10,
    isFreeSpace: true,
    matches: () => true,
  },
  {
    index: 13,
    key: "animation_magic",
    title: "Animated Feature",
    hint: "Watch an Animation film or series",
    emoji: "🎨",
    specificity: 78,
    matches: (c) => hasAnyGenre(c.genres, ["animation"]),
  },
  {
    index: 14,
    key: "decade_90s",
    title: "1990s Iconic Film",
    hint: "Watch a film released between 1990 and 1999",
    emoji: "💿",
    specificity: 86,
    matches: (c) => c.releaseYear !== null && c.releaseYear >= 1990 && c.releaseYear <= 1999,
  },
  // Row 4
  {
    index: 15,
    key: "drama_prestige",
    title: "Prestige Drama",
    hint: "Watch a Drama film or series",
    emoji: "🏆",
    specificity: 30,
    matches: (c) => hasAnyGenre(c.genres, ["drama"]),
  },
  {
    index: 16,
    key: "comedy_romance",
    title: "Comedy or Romance",
    hint: "Watch a Comedy or Romance title",
    emoji: "🍿",
    specificity: 56,
    matches: (c) => hasAnyGenre(c.genres, ["comedy", "romance"]),
  },
  {
    index: 17,
    key: "horror_midnight",
    title: "Midnight Horror",
    hint: "Watch a Horror film or series",
    emoji: "👻",
    specificity: 80,
    matches: (c) => hasAnyGenre(c.genres, ["horror"]),
  },
  {
    index: 18,
    key: "theater_visit",
    title: "Cinema Ticket Stub",
    hint: "Log any theatrical screening in Cinema Diary",
    emoji: "🎟️",
    specificity: 96,
    matches: (c) => c.hasVisit,
  },
  {
    index: 19,
    key: "series_binge",
    title: "TV Series Logged",
    hint: "Watch or track any TV Series",
    emoji: "📺",
    specificity: 89,
    matches: (c) => c.type === "SERIES",
  },
  // Row 5
  {
    index: 20,
    key: "decade_2000s",
    title: "2000s Classic",
    hint: "Watch a film released between 2000 and 2009",
    emoji: "🎬",
    specificity: 70,
    matches: (c) => c.releaseYear !== null && c.releaseYear >= 2000 && c.releaseYear <= 2009,
  },
  {
    index: 21,
    key: "decade_2010s",
    title: "2010s Modern Hit",
    hint: "Watch a film released between 2010 and 2019",
    emoji: "✨",
    specificity: 50,
    matches: (c) => c.releaseYear !== null && c.releaseYear >= 2010 && c.releaseYear <= 2019,
  },
  {
    index: 22,
    key: "fresh_release",
    title: "2024–2026 Release",
    hint: "Watch a brand-new 2024, 2025, or 2026 release",
    emoji: "🔥",
    specificity: 65,
    matches: (c) => c.releaseYear !== null && c.releaseYear >= 2024,
  },
  {
    index: 23,
    key: "action_adventure",
    title: "Action / Adventure",
    hint: "Watch an Action or Adventure film",
    emoji: "⚡",
    specificity: 45,
    matches: (c) => hasAnyGenre(c.genres, ["action", "adventure"]),
  },
  {
    index: 24,
    key: "hidden_gem",
    title: "Hidden Gem",
    hint: "Watch an under-the-radar title (popularity < 50)",
    emoji: "💎",
    specificity: 62,
    matches: (c) => c.popularityScore < 50,
  },
];

const WINNING_LINES: Array<{ id: string; label: string; indices: number[] }> = [
  { id: "row-1", label: "Row 1", indices: [0, 1, 2, 3, 4] },
  { id: "row-2", label: "Row 2", indices: [5, 6, 7, 8, 9] },
  { id: "row-3", label: "Row 3", indices: [10, 11, 12, 13, 14] },
  { id: "row-4", label: "Row 4", indices: [15, 16, 17, 18, 19] },
  { id: "row-5", label: "Row 5", indices: [20, 21, 22, 23, 24] },
  { id: "col-1", label: "Column 1", indices: [0, 5, 10, 15, 20] },
  { id: "col-2", label: "Column 2", indices: [1, 6, 11, 16, 21] },
  { id: "col-3", label: "Column 3", indices: [2, 7, 12, 17, 22] },
  { id: "col-4", label: "Column 4", indices: [3, 8, 13, 18, 23] },
  { id: "col-5", label: "Column 5", indices: [4, 9, 14, 19, 24] },
  { id: "diag-1", label: "Diagonal ↘", indices: [0, 6, 12, 18, 24] },
  { id: "diag-2", label: "Diagonal ↙", indices: [4, 8, 12, 16, 20] },
];

function parseManualStamps(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)) {
      out[k] = v;
    }
  }
  return out;
}

async function computeBoardForUser(
  prisma: PrismaClient,
  opts: {
    targetUserId: string | null;
    scope: "2026" | "all";
    persistStats: boolean;
  },
) {
  const yearNum = opts.scope === "2026" ? 2026 : 0;
  const themeKey = opts.scope === "2026" ? "cinephile_2026" : "cinephile_all";

  let manualStamps: Record<string, string> = {};
  let candidates: WatchedCandidate[] = [];

  if (opts.targetUserId) {
    const [cardRow, watches, ratings, visits] = await Promise.all([
      prisma.cinemaBingoCard.findUnique({
        where: {
          userId_year_themeKey: {
            userId: opts.targetUserId,
            year: yearNum,
            themeKey,
          },
        },
      }),
      prisma.watchEntry.findMany({
        where: {
          userId: opts.targetUserId,
          status: { in: ["WATCHED", "REWATCH", "WATCHING"] },
        },
        include: {
          title: {
            include: {
              genres: { include: { genre: { select: { name: true } } } },
              mediaAssets: {
                where: { kind: "POSTER" },
                select: { sourceUrl: true },
                take: 1,
              },
            },
          },
        },
        orderBy: [{ isFavorite: "desc" }, { updatedAt: "desc" }],
      }),
      prisma.rating.findMany({
        where: { userId: opts.targetUserId },
        select: { titleId: true, score: true },
      }),
      prisma.cinemaVisit.findMany({
        where: { userId: opts.targetUserId },
        select: { titleId: true, format: true, visitedAt: true },
      }),
    ]);

    manualStamps = parseManualStamps(cardRow?.manualStamps);
    const ratingMap = new Map(ratings.map((r) => [r.titleId, r.score]));
    const visitTitleSet = new Set<string>();
    const imaxTitleSet = new Set<string>();

    for (const v of visits) {
      if (opts.scope === "2026" && v.visitedAt.getUTCFullYear() !== 2026) continue;
      visitTitleSet.add(v.titleId);
      if (v.format === "IMAX" || v.format === "DOLBY") {
        imaxTitleSet.add(v.titleId);
      }
    }

    const filteredWatches =
      opts.scope === "2026"
        ? watches.filter((w) => {
            const dt = w.watchedAt ?? w.updatedAt;
            return dt.getUTCFullYear() === 2026;
          })
        : watches;

    candidates = filteredWatches
      .map((w) => ({
        titleId: w.titleId,
        canonicalTitle: w.title.canonicalTitle,
        type: w.title.type,
        releaseYear: w.title.releaseYear,
        runtimeMinutes: w.title.runtimeMinutes,
        originalLanguage: w.title.originalLanguage,
        originCountries: w.title.originCountries,
        popularityScore: w.title.popularityScore,
        genres: w.title.genres.map((g) => g.genre.name),
        posterUrl: w.title.mediaAssets[0]?.sourceUrl ?? null,
        rating: ratingMap.get(w.titleId) ?? null,
        isFavorite: w.isFavorite,
        rewatchCount: w.rewatchCount,
        status: w.status,
        watchedAt: w.watchedAt,
        hasVisit: visitTitleSet.has(w.titleId),
        hasImaxDolbyVisit: imaxTitleSet.has(w.titleId),
      }))
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.isFavorite ? 1 : 0) - (a.isFavorite ? 1 : 0));
  }

  // Hydrate any manually stamped title IDs that aren't already in candidates
  const manualIds = Array.from(new Set(Object.values(manualStamps)));
  const candidateById = new Map(candidates.map((c) => [c.titleId, c]));
  const missingManualIds = manualIds.filter((id) => !candidateById.has(id));
  const manualExtraMap = new Map<
    string,
    { id: string; canonicalTitle: string; releaseYear: number | null; posterUrl: string | null }
  >();

  if (missingManualIds.length > 0) {
    const extras = await prisma.title.findMany({
      where: { id: { in: missingManualIds } },
      select: {
        id: true,
        canonicalTitle: true,
        releaseYear: true,
        mediaAssets: {
          where: { kind: "POSTER" },
          select: { sourceUrl: true },
          take: 1,
        },
      },
    });
    for (const e of extras) {
      manualExtraMap.set(e.id, {
        id: e.id,
        canonicalTitle: e.canonicalTitle,
        releaseYear: e.releaseYear,
        posterUrl: e.mediaAssets[0]?.sourceUrl ?? null,
      });
    }
  }

  // Assign squares: manual stamps first, then auto-match most specific -> broadest preferring unique titles
  const assigned = new Map<
    string,
    {
      titleId: string;
      canonicalTitle: string;
      releaseYear: number | null;
      posterUrl: string | null;
      rating: number | null;
      source: "MANUAL" | "AUTO";
    }
  >();
  const usedTitleIds = new Set<string>();

  for (const [sqKey, tid] of Object.entries(manualStamps)) {
    const cand = candidateById.get(tid);
    const extra = manualExtraMap.get(tid);
    if (cand) {
      assigned.set(sqKey, {
        titleId: cand.titleId,
        canonicalTitle: cand.canonicalTitle,
        releaseYear: cand.releaseYear,
        posterUrl: cand.posterUrl,
        rating: cand.rating,
        source: "MANUAL",
      });
      usedTitleIds.add(tid);
    } else if (extra) {
      assigned.set(sqKey, {
        titleId: extra.id,
        canonicalTitle: extra.canonicalTitle,
        releaseYear: extra.releaseYear,
        posterUrl: extra.posterUrl,
        rating: null,
        source: "MANUAL",
      });
      usedTitleIds.add(tid);
    }
  }

  const orderedDefs = [...BINGO_SQUARES].sort((a, b) => b.specificity - a.specificity);
  for (const def of orderedDefs) {
    if (assigned.has(def.key)) continue;
    const eligible = candidates.filter((c) => def.matches(c));
    if (eligible.length === 0) continue;
    const uniquePick = eligible.find((c) => !usedTitleIds.has(c.titleId)) ?? eligible[0]!;
    assigned.set(def.key, {
      titleId: uniquePick.titleId,
      canonicalTitle: uniquePick.canonicalTitle,
      releaseYear: uniquePick.releaseYear,
      posterUrl: uniquePick.posterUrl,
      rating: uniquePick.rating,
      source: "AUTO",
    });
    usedTitleIds.add(uniquePick.titleId);
  }

  const squares = BINGO_SQUARES.map((def) => {
    const stamp = assigned.get(def.key) ?? null;
    const completed = Boolean(stamp) || Boolean(def.isFreeSpace && opts.targetUserId);
    return {
      index: def.index,
      key: def.key,
      title: def.title,
      hint: def.hint,
      emoji: def.emoji,
      isFreeSpace: Boolean(def.isFreeSpace),
      completed,
      stamp,
    };
  });

  const winningLines = WINNING_LINES.filter((line) =>
    line.indices.every((idx) => squares[idx]?.completed),
  );
  const completedCount = squares.filter((s) => s.completed).length;
  const bingoLines = winningLines.length;
  const isBlackout = completedCount === 25;

  // Persist stats to CinemaBingoCard so Leaderboard & Passport badge stay fresh!
  if (opts.targetUserId && opts.persistStats) {
    await prisma.cinemaBingoCard.upsert({
      where: {
        userId_year_themeKey: {
          userId: opts.targetUserId,
          year: yearNum,
          themeKey,
        },
      },
      update: {
        completedCount,
        bingoLines,
        isBlackout,
      },
      create: {
        userId: opts.targetUserId,
        year: yearNum,
        themeKey,
        manualStamps: manualStamps as unknown as object,
        completedCount,
        bingoLines,
        isBlackout,
      },
    });
  }

  return {
    scope: opts.scope,
    year: yearNum,
    squares,
    completedCount,
    totalSquares: 25,
    bingoLines,
    winningLines,
    isBlackout,
    passportBadgeUnlocked: bingoLines >= 1,
  };
}

const BoardQuerySchema = z.object({
  scope: z.enum(["2026", "all"]).default("all"),
  username: z.string().trim().min(1).max(40).optional(),
});

const StampBodySchema = z.object({
  squareKey: z.string().trim().min(2).max(48),
  titleId: z.string().uuid().nullable(),
  scope: z.enum(["2026", "all"]).default("all"),
  markWatched: z.boolean().optional(),
});

const LeaderboardQuerySchema = z.object({
  scope: z.enum(["global", "friends"]).default("global"),
  limit: z.coerce.number().int().min(5).max(40).default(15),
});

export interface BingoRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  prisma?: PrismaClient;
}

export function createBingoRouter(deps: BingoRouterDeps): Router {
  const router = Router();

  router.get("/v1/bingo/board", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BINGO_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const query = BoardQuerySchema.parse(req.query);
      let targetUserId: string | null = req.principal?.userId ?? null;
      let subject: { username: string; displayName: string } | null = null;
      let isOwner = Boolean(targetUserId);

      if (query.username) {
        const prof = await deps.prisma.profile.findUnique({
          where: { username: query.username.toLowerCase() },
          select: { userId: true, username: true, displayName: true, isPrivate: true },
        });
        if (!prof || (prof.isPrivate && prof.userId !== targetUserId)) {
          res.status(404).json({ code: "PROFILE_NOT_FOUND", message: "Public Bingo board not found." });
          return;
        }
        isOwner = req.principal?.userId === prof.userId;
        targetUserId = prof.userId;
        subject = { username: prof.username, displayName: prof.displayName };
      } else if (targetUserId) {
        const prof = await deps.prisma.profile.findUnique({
          where: { userId: targetUserId },
          select: { username: true, displayName: true },
        });
        if (prof) subject = prof;
      }

      const board = await computeBoardForUser(deps.prisma, {
        targetUserId,
        scope: query.scope,
        persistStats: isOwner,
      });

      res.status(200).json({
        isOwner,
        subject,
        ...board,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/bingo/squares/:key/suggestions", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BINGO_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const def = BINGO_SQUARES.find((s) => s.key === req.params.key);
      if (!def) {
        res.status(404).json({ code: "SQUARE_NOT_FOUND", message: "Bingo square not found." });
        return;
      }

      const userId = req.principal?.userId ?? null;
      const catalogTitles = await deps.prisma.title.findMany({
        where: {
          isTombstoned: false,
          mediaAssets: { some: { kind: "POSTER" } },
        },
        include: {
          genres: { include: { genre: { select: { name: true } } } },
          mediaAssets: {
            where: { kind: "POSTER" },
            select: { sourceUrl: true },
            take: 1,
          },
        },
        orderBy: { popularityScore: "desc" },
        take: 280,
      });

      const userEntries = userId
        ? await deps.prisma.watchEntry.findMany({
            where: { userId },
            select: { titleId: true, status: true },
          })
        : [];
      const statusMap = new Map(userEntries.map((e) => [e.titleId, e.status]));

      const matched = catalogTitles
        .filter((t) => {
          const fakeCand: WatchedCandidate = {
            titleId: t.id,
            canonicalTitle: t.canonicalTitle,
            type: t.type,
            releaseYear: t.releaseYear,
            runtimeMinutes: t.runtimeMinutes,
            originalLanguage: t.originalLanguage,
            originCountries: t.originCountries,
            popularityScore: t.popularityScore,
            genres: t.genres.map((g) => g.genre.name),
            posterUrl: t.mediaAssets[0]?.sourceUrl ?? null,
            rating: 5,
            isFavorite: true,
            rewatchCount: 1,
            status: "WATCHED",
            watchedAt: new Date(),
            hasVisit: true,
            hasImaxDolbyVisit: true,
          };
          return def.matches(fakeCand);
        })
        .slice(0, 12)
        .map((t) => ({
          id: t.id,
          canonicalTitle: t.canonicalTitle,
          type: t.type,
          releaseYear: t.releaseYear,
          runtimeMinutes: t.runtimeMinutes,
          posterUrl: t.mediaAssets[0]?.sourceUrl ?? null,
          genres: t.genres.map((g) => g.genre.name).slice(0, 2),
          viewerStatus: statusMap.get(t.id) ?? null,
        }));

      res.status(200).json({
        square: { key: def.key, title: def.title, hint: def.hint, emoji: def.emoji },
        suggestions: matched,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/bingo/stamp", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BINGO_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const body = StampBodySchema.parse(req.body);
      const userId = req.principal!.userId;

      if (!BINGO_SQUARES.some((s) => s.key === body.squareKey)) {
        res.status(400).json({ code: "INVALID_SQUARE", message: "Unknown bingo square." });
        return;
      }

      const yearNum = body.scope === "2026" ? 2026 : 0;
      const themeKey = body.scope === "2026" ? "cinephile_2026" : "cinephile_all";

      if (body.titleId && body.markWatched) {
        await deps.prisma.watchEntry.upsert({
          where: { userId_titleId: { userId, titleId: body.titleId } },
          update: { status: "WATCHED", watchedAt: new Date() },
          create: { userId, titleId: body.titleId, status: "WATCHED", watchedAt: new Date() },
        });
      }

      const existing = await deps.prisma.cinemaBingoCard.findUnique({
        where: { userId_year_themeKey: { userId, year: yearNum, themeKey } },
      });
      const nextStamps = parseManualStamps(existing?.manualStamps);

      if (body.titleId) {
        nextStamps[body.squareKey] = body.titleId;
      } else {
        delete nextStamps[body.squareKey];
      }

      await deps.prisma.cinemaBingoCard.upsert({
        where: { userId_year_themeKey: { userId, year: yearNum, themeKey } },
        update: { manualStamps: nextStamps as unknown as object },
        create: {
          userId,
          year: yearNum,
          themeKey,
          manualStamps: nextStamps as unknown as object,
        },
      });

      const board = await computeBoardForUser(deps.prisma, {
        targetUserId: userId,
        scope: body.scope,
        persistStats: true,
      });

      res.status(200).json({ isOwner: true, ...board });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/bingo/leaderboard", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BINGO_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const query = LeaderboardQuerySchema.parse(req.query);
      const viewerId = req.principal?.userId ?? null;

      let allowedUserIds: string[] | null = null;
      if (query.scope === "friends") {
        if (!viewerId) {
          res.status(200).json({ scope: "friends", entries: [] });
          return;
        }
        const follows = await deps.prisma.follow.findMany({
          where: { followerId: viewerId },
          select: { followingId: true },
        });
        allowedUserIds = [viewerId, ...follows.map((f) => f.followingId)];
      }

      const cards = await deps.prisma.cinemaBingoCard.findMany({
        where: {
          completedCount: { gt: 0 },
          ...(allowedUserIds ? { userId: { in: allowedUserIds } } : {}),
        },
        orderBy: [{ bingoLines: "desc" }, { completedCount: "desc" }, { updatedAt: "asc" }],
        take: 60,
      });

      // Keep best board per user
      const bestByUser = new Map<string, (typeof cards)[number]>();
      for (const c of cards) {
        if (!bestByUser.has(c.userId)) {
          bestByUser.set(c.userId, c);
        }
      }
      const topCards = Array.from(bestByUser.values()).slice(0, query.limit);

      const profiles =
        topCards.length > 0
          ? await deps.prisma.profile.findMany({
              where: { userId: { in: topCards.map((c) => c.userId) } },
              select: { userId: true, username: true, displayName: true, isPrivate: true },
            })
          : [];
      const profById = new Map(profiles.map((p) => [p.userId, p]));

      const entries = topCards
        .filter((c) => {
          const p = profById.get(c.userId);
          return p && (!p.isPrivate || c.userId === viewerId);
        })
        .map((c, idx) => {
          const p = profById.get(c.userId)!;
          return {
            rank: idx + 1,
            userId: c.userId,
            username: p.username,
            displayName: p.displayName,
            completedCount: c.completedCount,
            bingoLines: c.bingoLines,
            isBlackout: c.isBlackout,
            isViewer: viewerId === c.userId,
          };
        });

      res.status(200).json({ scope: query.scope, entries });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
