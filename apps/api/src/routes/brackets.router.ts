import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
} from "../middleware/auth.js";

const ELO_K = 24;

interface BracketThemeDef {
  key: "alltime" | "scifi" | "modern2020s" | "thrillers" | "animation" | "drama" | "my_library";
  name: string;
  tagline: string;
  badge: string;
  accent: string;
  requiresAuth?: boolean;
}

const BRACKET_THEMES: BracketThemeDef[] = [
  {
    key: "alltime",
    name: "All-Time Cinema Showdown",
    tagline: "16 iconic films go head-to-head until only one masterpiece remains.",
    badge: "Classic Arena",
    accent: "from-amber-400 to-orange-500",
  },
  {
    key: "scifi",
    name: "Best Sci-Fi of All Time",
    tagline: "Space epics, dystopias, and mind-bending futures collide.",
    badge: "Sci-Fi",
    accent: "from-sky-400 to-indigo-500",
  },
  {
    key: "modern2020s",
    name: "Modern 2020s Classics",
    tagline: "Which film defined cinema since 2020?",
    badge: "2020s",
    accent: "from-fuchsia-400 to-rose-500",
  },
  {
    key: "thrillers",
    name: "Greatest Thrillers & Crime",
    tagline: "Plot twists, neo-noir tension, and edge-of-your-seat masterpieces.",
    badge: "Thriller",
    accent: "from-rose-500 to-red-700",
  },
  {
    key: "animation",
    name: "Best Animation & Fantasy",
    tagline: "Hand-crafted worlds, mythic adventures, and visual magic.",
    badge: "Animation",
    accent: "from-emerald-400 to-teal-500",
  },
  {
    key: "drama",
    name: "Prestige Drama Tournament",
    tagline: "Unforgettable performances, auteurs, and festival triumphs.",
    badge: "Prestige",
    accent: "from-violet-400 to-purple-600",
  },
  {
    key: "my_library",
    name: "My Library Showdown",
    tagline: "Pit your own highest-rated & watched films against each other!",
    badge: "Personal",
    accent: "from-amber-300 via-rose-400 to-violet-500",
    requiresAuth: true,
  },
];

function generateBracketCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(6);
  let out = "CB-";
  for (let i = 0; i < 6; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

async function hydrateBracketTitles(prisma: PrismaClient, ids: string[]) {
  if (ids.length === 0) return [];
  const [titles, elos] = await Promise.all([
    prisma.title.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        canonicalTitle: true,
        releaseYear: true,
        runtimeMinutes: true,
        popularityScore: true,
        genres: { include: { genre: { select: { name: true } } } },
        mediaAssets: {
          where: { kind: "POSTER" },
          select: { sourceUrl: true },
          take: 1,
        },
        credits: {
          where: {
            OR: [
              { department: { equals: "Directing", mode: "insensitive" } },
              { roleName: { equals: "Director", mode: "insensitive" } },
            ],
          },
          select: { person: { select: { canonicalName: true } } },
          take: 2,
        },
      },
    }),
    prisma.titleEloRating.findMany({
      where: { titleId: { in: ids } },
    }),
  ]);

  const titleById = new Map(titles.map((t) => [t.id, t]));
  const eloById = new Map(elos.map((e) => [e.titleId, e]));

  return ids
    .map((id) => {
      const t = titleById.get(id);
      if (!t) return null;
      const e = eloById.get(id);
      return {
        id: t.id,
        canonicalTitle: t.canonicalTitle,
        releaseYear: t.releaseYear,
        runtimeMinutes: t.runtimeMinutes,
        posterUrl: t.mediaAssets[0]?.sourceUrl ?? null,
        genres: t.genres.map((g) => g.genre.name).slice(0, 3),
        director: t.credits[0]?.person.canonicalName ?? null,
        elo: Math.round(e?.elo ?? 1500),
        wins: e?.wins ?? 0,
        losses: e?.losses ?? 0,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
}

const StartBracketSchema = z.object({
  themeKey: z
    .enum(["alltime", "scifi", "modern2020s", "thrillers", "animation", "drama", "my_library"])
    .default("alltime"),
  size: z.union([z.literal(8), z.literal(16)]).default(16),
  challengeCode: z.string().trim().min(3).max(20).optional(),
});

const VoteBracketSchema = z.object({
  winnerId: z.string().uuid(),
  loserId: z.string().uuid(),
});

const CompleteBracketSchema = z.object({
  themeKey: z.string().trim().min(1).max(48),
  name: z.string().trim().min(2).max(140),
  seedTitleIds: z.array(z.string().uuid()).min(4).max(32),
  championTitleId: z.string().uuid(),
  runnerUpTitleId: z.string().uuid().optional(),
  rounds: z.array(z.unknown()).max(10).default([]),
  challengeCode: z.string().trim().max(20).optional(),
});

const EloRankingsQuerySchema = z.object({
  limit: z.coerce.number().int().min(5).max(50).default(25),
});

export interface BracketsRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  prisma?: PrismaClient;
}

export function createBracketsRouter(deps: BracketsRouterDeps): Router {
  const router = Router();

  router.get("/v1/brackets/themes", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BRACKETS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const userId = req.principal?.userId ?? null;
      const [recentTournaments, viewerCount] = await Promise.all([
        deps.prisma.bracketTournament.findMany({
          where: { championTitleId: { not: null } },
          orderBy: { createdAt: "desc" },
          take: 8,
        }),
        userId
          ? deps.prisma.bracketTournament.count({ where: { creatorUserId: userId } })
          : Promise.resolve(0),
      ]);

      const championIds = Array.from(
        new Set(
          recentTournaments
            .map((t) => t.championTitleId)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      const hydratedChampions = await hydrateBracketTitles(deps.prisma, championIds);
      const champById = new Map(hydratedChampions.map((c) => [c.id, c]));

      res.status(200).json({
        themes: BRACKET_THEMES,
        viewerCompletedCount: viewerCount,
        passportBadgeUnlocked: viewerCount >= 1,
        recentChampions: recentTournaments.map((t) => ({
          code: t.code,
          name: t.name,
          themeKey: t.themeKey,
          creatorName: t.creatorName,
          playsCount: t.playsCount,
          seedCount: t.seedTitleIds.length,
          createdAt: t.createdAt.toISOString(),
          champion: t.championTitleId ? (champById.get(t.championTitleId) ?? null) : null,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/brackets/start", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BRACKETS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const body = StartBracketSchema.parse(req.body);
      const userId = req.principal?.userId ?? null;

      // Challenge mode: replay an exact existing bracket and compare Champions!
      if (body.challengeCode) {
        const existing = await deps.prisma.bracketTournament.findUnique({
          where: { code: body.challengeCode.toUpperCase() },
        });
        if (!existing || existing.seedTitleIds.length < 4) {
          res.status(404).json({
            code: "BRACKET_NOT_FOUND",
            message: "Challenge bracket code not found.",
          });
          return;
        }
        const seeds = await hydrateBracketTitles(deps.prisma, existing.seedTitleIds);
        const origChampion = existing.championTitleId
          ? (seeds.find((s) => s.id === existing.championTitleId) ?? null)
          : null;

        res.status(200).json({
          themeKey: existing.themeKey,
          name: existing.name,
          size: seeds.length,
          challengeCode: existing.code,
          challengerOrigin: {
            creatorName: existing.creatorName,
            champion: origChampion,
          },
          seeds,
        });
        return;
      }

      const theme = BRACKET_THEMES.find((t) => t.key === body.themeKey) ?? BRACKET_THEMES[0]!;
      const targetSize = body.size;
      let pickedIds: string[] = [];

      if (body.themeKey === "my_library" && userId) {
        const [ratings, watches] = await Promise.all([
          deps.prisma.rating.findMany({
            where: {
              userId,
              title: { type: "MOVIE", isTombstoned: false, mediaAssets: { some: { kind: "POSTER" } } },
            },
            orderBy: [{ score: "desc" }, { updatedAt: "desc" }],
            select: { titleId: true },
            take: 32,
          }),
          deps.prisma.watchEntry.findMany({
            where: {
              userId,
              title: { type: "MOVIE", isTombstoned: false, mediaAssets: { some: { kind: "POSTER" } } },
            },
            orderBy: [{ isFavorite: "desc" }, { updatedAt: "desc" }],
            select: { titleId: true },
            take: 32,
          }),
        ]);
        const unique = Array.from(
          new Set([...ratings.map((r) => r.titleId), ...watches.map((w) => w.titleId)]),
        );
        pickedIds = shuffleArray(unique).slice(0, targetSize);
      } else {
        let genreFilter: string[] | null = null;
        let minYear: number | null = null;

        if (body.themeKey === "scifi") genreFilter = ["Science Fiction", "Sci-Fi"];
        else if (body.themeKey === "thrillers") genreFilter = ["Thriller", "Crime", "Mystery"];
        else if (body.themeKey === "animation") genreFilter = ["Animation", "Fantasy"];
        else if (body.themeKey === "drama") genreFilter = ["Drama"];
        else if (body.themeKey === "modern2020s") minYear = 2020;

        const candidates = await deps.prisma.title.findMany({
          where: {
            type: "MOVIE",
            isTombstoned: false,
            mediaAssets: { some: { kind: "POSTER" } },
            ...(minYear ? { releaseYear: { gte: minYear } } : {}),
            ...(genreFilter
              ? {
                  genres: {
                    some: {
                      genre: {
                        name: { in: genreFilter, mode: "insensitive" },
                      },
                    },
                  },
                }
              : {}),
          },
          select: { id: true },
          orderBy: { popularityScore: "desc" },
          take: 64,
        });
        pickedIds = shuffleArray(candidates.map((c) => c.id)).slice(0, targetSize);
      }

      // Top up with popular catalog movies if needed to guarantee a clean power-of-2 bracket
      if (pickedIds.length < targetSize) {
        const extra = await deps.prisma.title.findMany({
          where: {
            type: "MOVIE",
            isTombstoned: false,
            id: { notIn: pickedIds },
            mediaAssets: { some: { kind: "POSTER" } },
          },
          select: { id: true },
          orderBy: { popularityScore: "desc" },
          take: 48,
        });
        const needed = targetSize - pickedIds.length;
        pickedIds = [...pickedIds, ...shuffleArray(extra.map((e) => e.id)).slice(0, needed)];
      }

      const seeds = await hydrateBracketTitles(deps.prisma, pickedIds);

      res.status(200).json({
        themeKey: theme.key,
        name: theme.name,
        size: seeds.length,
        challengeCode: null,
        challengerOrigin: null,
        seeds,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/brackets/vote", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BRACKETS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const { winnerId, loserId } = VoteBracketSchema.parse(req.body);
      if (winnerId === loserId) {
        res.status(400).json({ code: "SAME_TITLE", message: "Winner and loser must differ." });
        return;
      }

      const [existingWinner, existingLoser] = await Promise.all([
        deps.prisma.titleEloRating.findUnique({ where: { titleId: winnerId } }),
        deps.prisma.titleEloRating.findUnique({ where: { titleId: loserId } }),
      ]);

      const rW = existingWinner?.elo ?? 1500;
      const rL = existingLoser?.elo ?? 1500;
      const expectedW = 1 / (1 + Math.pow(10, (rL - rW) / 400));
      const delta = Math.max(4, Math.round(ELO_K * (1 - expectedW)));
      const nextWinnerElo = rW + delta;
      const nextLoserElo = Math.max(800, rL - delta);

      const [titleAId, titleBId] = winnerId < loserId ? [winnerId, loserId] : [loserId, winnerId];
      const winnerIsA = winnerId === titleAId;

      const [, , matchup] = await Promise.all([
        deps.prisma.titleEloRating.upsert({
          where: { titleId: winnerId },
          update: {
            elo: nextWinnerElo,
            wins: { increment: 1 },
            matches: { increment: 1 },
          },
          create: {
            titleId: winnerId,
            elo: nextWinnerElo,
            wins: 1,
            losses: 0,
            matches: 1,
          },
        }),
        deps.prisma.titleEloRating.upsert({
          where: { titleId: loserId },
          update: {
            elo: nextLoserElo,
            losses: { increment: 1 },
            matches: { increment: 1 },
          },
          create: {
            titleId: loserId,
            elo: nextLoserElo,
            wins: 0,
            losses: 1,
            matches: 1,
          },
        }),
        deps.prisma.titleMatchupStat.upsert({
          where: { titleAId_titleBId: { titleAId, titleBId } },
          update: winnerIsA ? { winsA: { increment: 1 } } : { winsB: { increment: 1 } },
          create: {
            titleAId,
            titleBId,
            winsA: winnerIsA ? 1 : 0,
            winsB: winnerIsA ? 0 : 1,
          },
        }),
      ]);

      const winnerWins = winnerIsA ? matchup.winsA : matchup.winsB;
      const loserWins = winnerIsA ? matchup.winsB : matchup.winsA;
      const totalVotes = Math.max(1, winnerWins + loserWins);
      const winnerPercent = Math.round((winnerWins / totalVotes) * 100);

      res.status(200).json({
        winnerId,
        loserId,
        winnerElo: Math.round(nextWinnerElo),
        loserElo: Math.round(nextLoserElo),
        winnerDelta: delta,
        loserDelta: -delta,
        winnerPercent,
        loserPercent: 100 - winnerPercent,
        totalVotes,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/brackets/complete", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BRACKETS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const body = CompleteBracketSchema.parse(req.body);
      const userId = req.principal?.userId ?? null;

      let creatorName = "Cinephile";
      if (userId) {
        const prof = await deps.prisma.profile.findUnique({
          where: { userId },
          select: { displayName: true, username: true },
        });
        if (prof) creatorName = prof.displayName || `@${prof.username}`;
      }

      const code = generateBracketCode();
      const created = await deps.prisma.bracketTournament.create({
        data: {
          code,
          themeKey: body.themeKey,
          name: body.name,
          creatorUserId: userId,
          creatorName,
          seedTitleIds: body.seedTitleIds,
          championTitleId: body.championTitleId,
          runnerUpTitleId: body.runnerUpTitleId ?? null,
          rounds: body.rounds as unknown as object,
        },
      });

      if (body.challengeCode) {
        await deps.prisma.bracketTournament
          .update({
            where: { code: body.challengeCode.toUpperCase() },
            data: { playsCount: { increment: 1 } },
          })
          .catch(() => undefined);
      }

      res.status(200).json({
        id: created.id,
        code: created.code,
        sharePath: `/brackets?challenge=${created.code}`,
        championTitleId: created.championTitleId,
        passportBadgeUnlocked: Boolean(userId),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/brackets/elo-rankings", async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BRACKETS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const { limit } = EloRankingsQuerySchema.parse(req.query);
      const rankedRows = await deps.prisma.titleEloRating.findMany({
        where: { matches: { gte: 1 } },
        orderBy: [{ elo: "desc" }, { wins: "desc" }],
        take: limit,
      });

      const rankedIds = rankedRows.map((r) => r.titleId);
      let hydrated = await hydrateBracketTitles(deps.prisma, rankedIds);

      // If fewer than 12 films have votes yet, supplement cleanly with popular catalog contenders at 1500 Elo
      if (hydrated.length < 12) {
        const fallback = await deps.prisma.title.findMany({
          where: {
            type: "MOVIE",
            isTombstoned: false,
            id: { notIn: rankedIds },
            mediaAssets: { some: { kind: "POSTER" } },
          },
          select: { id: true },
          orderBy: { popularityScore: "desc" },
          take: Math.max(0, 16 - hydrated.length),
        });
        const extra = await hydrateBracketTitles(
          deps.prisma,
          fallback.map((f) => f.id),
        );
        hydrated = [...hydrated, ...extra];
      }

      res.status(200).json({
        totalRatedTitles: rankedRows.length,
        entries: hydrated.slice(0, limit).map((item, idx) => {
          const total = item.wins + item.losses;
          return {
            rank: idx + 1,
            ...item,
            matches: total,
            winRate: total > 0 ? Math.round((item.wins / total) * 100) : null,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/brackets/personal-duel", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "BRACKETS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const userId = req.principal!.userId;
      const [ratings, watches] = await Promise.all([
        deps.prisma.rating.findMany({
          where: {
            userId,
            title: { isTombstoned: false, mediaAssets: { some: { kind: "POSTER" } } },
          },
          orderBy: [{ score: "desc" }, { updatedAt: "desc" }],
          select: { titleId: true, score: true },
          take: 24,
        }),
        deps.prisma.watchEntry.findMany({
          where: {
            userId,
            status: { in: ["WATCHED", "REWATCH"] },
            title: { isTombstoned: false, mediaAssets: { some: { kind: "POSTER" } } },
          },
          orderBy: [{ isFavorite: "desc" }, { updatedAt: "desc" }],
          select: { titleId: true },
          take: 24,
        }),
      ]);

      const ratingMap = new Map(ratings.map((r) => [r.titleId, r.score]));
      const ids = Array.from(
        new Set([...ratings.map((r) => r.titleId), ...watches.map((w) => w.titleId)]),
      ).slice(0, 20);

      const items = await hydrateBracketTitles(deps.prisma, ids);

      res.status(200).json({
        items: items.map((item) => ({
          ...item,
          userRating: ratingMap.get(item.id) ?? null,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
