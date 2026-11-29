import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
} from "../middleware/auth.js";

const MAX_DOUBLE_BOOSTS = 2;

interface MarketOptionItem {
  label: string;
  sublabel?: string;
}

const DEFAULT_2026_MARKETS: Array<{
  slug: string;
  category: "AWARDS" | "BOX_OFFICE" | "RATINGS";
  season: string;
  title: string;
  subtitle: string;
  pointsBase: number;
  closesAt: string;
  options: MarketOptionItem[];
}> = [
  {
    slug: "oscars-2027-best-picture",
    category: "AWARDS",
    season: "2026-27",
    title: "Academy Awards — Best Picture Frontrunner",
    subtitle: "Which prestige contender takes home cinema's biggest prize?",
    pointsBase: 250,
    closesAt: "2027-03-01T23:59:00.000Z",
    options: [
      { label: "The Odyssey (Christopher Nolan)", sublabel: "Universal · IMAX 70mm Epic" },
      { label: "Dune: Messiah (Denis Villeneuve)", sublabel: "Warner Bros. · Sci-Fi Finale" },
      { label: "Disclosure Day (Steven Spielberg)", sublabel: "Universal · Original Sci-Fi" },
      { label: "A Surprise Cannes Palme d'Or Winner", sublabel: "Festival Breakout" },
    ],
  },
  {
    slug: "oscars-2027-best-director",
    category: "AWARDS",
    season: "2026-27",
    title: "Academy Awards — Best Director",
    subtitle: "Lock in the filmmaker poised to sweep critics & guild awards.",
    pointsBase: 200,
    closesAt: "2027-03-01T23:59:00.000Z",
    options: [
      { label: "Denis Villeneuve", sublabel: "Dune: Messiah" },
      { label: "Christopher Nolan", sublabel: "The Odyssey" },
      { label: "Steven Spielberg", sublabel: "Disclosure Day" },
      { label: "Greta Gerwig / International Auteur", sublabel: "Wildcard Pick" },
    ],
  },
  {
    slug: "golden-globes-2027-drama-series",
    category: "AWARDS",
    season: "2026-27",
    title: "Golden Globes — Best Television Series (Drama)",
    subtitle: "Which prestige series dominates watercooler conversation this season?",
    pointsBase: 175,
    closesAt: "2027-01-10T23:59:00.000Z",
    options: [
      { label: "Severance", sublabel: "Apple TV+" },
      { label: "The Last of Us", sublabel: "HBO / Max" },
      { label: "Andor / Star Wars Drama", sublabel: "Disney+" },
      { label: "New Prestige HBO Original", sublabel: "Dark Horse" },
    ],
  },
  {
    slug: "box-office-summer-crown-2026",
    category: "BOX_OFFICE",
    season: "2026-27",
    title: "Highest Worldwide Grossing Blockbuster",
    subtitle: "Which theatrical tentpole finishes #1 at the global box office?",
    pointsBase: 225,
    closesAt: "2026-12-31T23:59:00.000Z",
    options: [
      { label: "Avengers: Doomsday", sublabel: "Projected $1.5B+ Event" },
      { label: "The Odyssey", sublabel: "IMAX 70mm Global Surge" },
      { label: "Toy Story 5", sublabel: "Family Four-Quadrant Hit" },
      { label: "Dune: Messiah", sublabel: "Global Sci-Fi Event" },
    ],
  },
  {
    slug: "box-office-opening-weekend-doomsday",
    category: "BOX_OFFICE",
    season: "2026-27",
    title: "Avengers: Doomsday — Domestic Opening Weekend",
    subtitle: "Predict the 3-day US/Canada theatrical debut bracket.",
    pointsBase: 150,
    closesAt: "2026-12-17T23:59:00.000Z",
    options: [
      { label: "Under $165M", sublabel: "Measured Franchise Reset" },
      { label: "$165M – $215M", sublabel: "Strong Event Debut" },
      { label: "$215M – $260M", sublabel: "Mega Blockbuster Tier" },
      { label: "$260M+ Record Breaker", sublabel: "All-Time Top 5 Opening" },
    ],
  },
  {
    slug: "box-office-dune-messiah-opening",
    category: "BOX_OFFICE",
    season: "2026-27",
    title: "Dune: Messiah — Opening Weekend Box Office",
    subtitle: "Can the trilogy finale top Dune: Part Two's $82.5M domestic start?",
    pointsBase: 150,
    closesAt: "2026-12-17T23:59:00.000Z",
    options: [
      { label: "Under $85M", sublabel: "Holiday Slow-Burn Legs" },
      { label: "$85M – $115M", sublabel: "Clean Franchise Upgrade" },
      { label: "$115M – $145M", sublabel: "Breakout IMAX Phenomenon" },
      { label: "$145M+", sublabel: "Historic December Debut" },
    ],
  },
  {
    slug: "ratings-cinebridge-highest-rated-2026",
    category: "RATINGS",
    season: "2026-27",
    title: "Highest CineBridge Community Rating (Min. 1K Logs)",
    subtitle: "Which film wins the cinephile crowd with the highest average star score?",
    pointsBase: 175,
    closesAt: "2027-02-01T23:59:00.000Z",
    options: [
      { label: "Dune: Messiah", sublabel: "4.4★+ Contender" },
      { label: "The Odyssey", sublabel: "Nolan Craft & Scale" },
      { label: "Project Hail Mary", sublabel: "Beloved Sci-Fi Adaptation" },
      { label: "Indie A24 / Neon Breakout", sublabel: "Cinephile Cult Favorite" },
    ],
  },
  {
    slug: "ratings-project-hail-mary-score",
    category: "RATINGS",
    season: "2026-27",
    title: "Project Hail Mary — CineBridge Opening Month Rating",
    subtitle: "Where will Ryan Gosling's sci-fi adaptation land on our 5-star scale?",
    pointsBase: 125,
    closesAt: "2026-12-31T23:59:00.000Z",
    options: [
      { label: "Under 3.7★", sublabel: "Mixed Reception" },
      { label: "3.7★ – 4.0★", sublabel: "Solid Crowd-Pleaser" },
      { label: "4.1★ – 4.3★", sublabel: "Instant Sci-Fi Favorite" },
      { label: "4.4★+ Masterpiece", sublabel: "All-Time Modern Classic" },
    ],
  },
];

let marketsSeeded = false;

async function ensureDefaultMarkets(prisma: PrismaClient): Promise<void> {
  if (marketsSeeded) return;
  const count = await prisma.predictionMarket.count();
  if (count === 0) {
    // Try to grab a couple of nice poster URLs from local catalog for visual richness
    const posterTitles = await prisma.title.findMany({
      where: { isTombstoned: false },
      include: {
        mediaAssets: {
          where: { kind: "POSTER" },
          take: 1,
        },
      },
      orderBy: { popularityScore: "desc" },
      take: 12,
    });
    const posters = posterTitles
      .map((t) => t.mediaAssets[0]?.sourceUrl ?? null)
      .filter((u): u is string => Boolean(u));

    for (let i = 0; i < DEFAULT_2026_MARKETS.length; i++) {
      const m = DEFAULT_2026_MARKETS[i]!;
      await prisma.predictionMarket.upsert({
        where: { slug: m.slug },
        update: {},
        create: {
          slug: m.slug,
          category: m.category,
          season: m.season,
          title: m.title,
          subtitle: m.subtitle,
          posterUrl: posters[i % Math.max(1, posters.length)] ?? null,
          options: m.options as unknown as object,
          pointsBase: m.pointsBase,
          closesAt: new Date(m.closesAt),
        },
      });
    }
  }
  marketsSeeded = true;
}

function getTierBadge(points: number, picksCount: number): { label: string; color: string } {
  if (points >= 250 || picksCount >= 7) {
    return { label: "Grand Oracle", color: "amber" };
  }
  if (points >= 150 || picksCount >= 5) {
    return { label: "Awards Insider", color: "violet" };
  }
  if (picksCount >= 3) {
    return { label: "Box Office Pro", color: "emerald" };
  }
  return { label: "Contender", color: "sky" };
}

const MarketsQuerySchema = z.object({
  category: z.enum(["ALL", "AWARDS", "BOX_OFFICE", "RATINGS"]).default("ALL"),
});

const UpsertPickSchema = z.object({
  marketId: z.string().uuid(),
  optionIndex: z.number().int().min(0).max(10),
  confidence: z.union([z.literal(1), z.literal(2)]).default(1),
});

const LeaderboardQuerySchema = z.object({
  scope: z.enum(["global", "friends"]).default("global"),
  limit: z.coerce.number().int().min(5).max(50).default(20),
});

export interface PredictionsRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  prisma?: PrismaClient;
}

export function createPredictionsRouter(deps: PredictionsRouterDeps): Router {
  const router = Router();

  router.get("/v1/predictions/markets", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "PREDICTIONS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      await ensureDefaultMarkets(deps.prisma);
      const query = MarketsQuerySchema.parse(req.query);
      const viewerId = req.principal?.userId ?? null;

      const markets = await deps.prisma.predictionMarket.findMany({
        where: query.category === "ALL" ? undefined : { category: query.category },
        include: {
          picks: {
            select: {
              userId: true,
              optionIndex: true,
              confidence: true,
              pointsAwarded: true,
            },
          },
        },
        orderBy: [{ status: "asc" }, { pointsBase: "desc" }, { createdAt: "asc" }],
      });

      const viewerAllPicks = viewerId
        ? await deps.prisma.predictionPick.findMany({
            where: { userId: viewerId },
            select: { marketId: true, confidence: true },
          })
        : [];

      const activeBoostsUsed = viewerAllPicks.filter((p) => p.confidence === 2).length;
      const totalViewerPicks = viewerAllPicks.length;

      res.status(200).json({
        season: "2026-27",
        maxBoosts: MAX_DOUBLE_BOOSTS,
        activeBoostsUsed,
        totalViewerPicks,
        passportBadgeUnlocked: totalViewerPicks >= 3,
        markets: markets.map((m) => {
          const rawOptions = Array.isArray(m.options)
            ? (m.options as unknown as MarketOptionItem[])
            : [];
          const totalPicks = m.picks.length;
          const counts = rawOptions.map(() => 0);
          for (const p of m.picks) {
            if (p.optionIndex >= 0 && p.optionIndex < counts.length) {
              counts[p.optionIndex] = (counts[p.optionIndex] ?? 0) + 1;
            }
          }
          const viewerPick = viewerId
            ? m.picks.find((p) => p.userId === viewerId) ?? null
            : null;

          return {
            id: m.id,
            slug: m.slug,
            category: m.category,
            season: m.season,
            title: m.title,
            subtitle: m.subtitle,
            posterUrl: m.posterUrl,
            status: m.status,
            correctOptionIndex: m.correctOptionIndex,
            pointsBase: m.pointsBase,
            closesAt: m.closesAt.toISOString(),
            totalPicks,
            options: rawOptions.map((opt, idx) => ({
              index: idx,
              label: opt.label,
              sublabel: opt.sublabel ?? null,
              picksCount: counts[idx] ?? 0,
              percent: totalPicks > 0 ? Math.round(((counts[idx] ?? 0) / totalPicks) * 100) : 0,
            })),
            viewerPick: viewerPick
              ? {
                  optionIndex: viewerPick.optionIndex,
                  confidence: viewerPick.confidence,
                  pointsAwarded: viewerPick.pointsAwarded,
                }
              : null,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/predictions/picks", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "PREDICTIONS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const body = UpsertPickSchema.parse(req.body);
      const userId = req.principal!.userId;

      const market = await deps.prisma.predictionMarket.findUnique({
        where: { id: body.marketId },
      });
      if (!market) {
        res.status(404).json({ code: "MARKET_NOT_FOUND", message: "Prediction market not found" });
        return;
      }
      if (market.status !== "OPEN") {
        res.status(409).json({
          code: "MARKET_CLOSED",
          message: "This prediction market is locked or already resolved.",
        });
        return;
      }

      const rawOptions = Array.isArray(market.options)
        ? (market.options as unknown as MarketOptionItem[])
        : [];
      if (body.optionIndex >= rawOptions.length) {
        res.status(400).json({ code: "INVALID_OPTION", message: "Option index out of range" });
        return;
      }

      if (body.confidence === 2) {
        const otherBoosts = await deps.prisma.predictionPick.count({
          where: {
            userId,
            confidence: 2,
            marketId: { not: body.marketId },
          },
        });
        if (otherBoosts >= MAX_DOUBLE_BOOSTS) {
          res.status(409).json({
            code: "BOOST_LIMIT_REACHED",
            message: `You can hold at most ${MAX_DOUBLE_BOOSTS} active 2× Confidence Locks at once. Toggle off an existing lock first.`,
          });
          return;
        }
      }

      const pick = await deps.prisma.predictionPick.upsert({
        where: {
          marketId_userId: {
            marketId: body.marketId,
            userId,
          },
        },
        update: {
          optionIndex: body.optionIndex,
          confidence: body.confidence,
        },
        create: {
          marketId: body.marketId,
          userId,
          optionIndex: body.optionIndex,
          confidence: body.confidence,
        },
      });

      const [allMarketPicks, totalViewerPicks, activeBoostsUsed] = await Promise.all([
        deps.prisma.predictionPick.findMany({
          where: { marketId: body.marketId },
          select: { optionIndex: true },
        }),
        deps.prisma.predictionPick.count({ where: { userId } }),
        deps.prisma.predictionPick.count({ where: { userId, confidence: 2 } }),
      ]);

      const counts = rawOptions.map(() => 0);
      for (const p of allMarketPicks) {
        if (p.optionIndex >= 0 && p.optionIndex < counts.length) {
          counts[p.optionIndex] = (counts[p.optionIndex] ?? 0) + 1;
        }
      }

      res.status(200).json({
        pick: {
          marketId: pick.marketId,
          optionIndex: pick.optionIndex,
          confidence: pick.confidence,
        },
        totalPicks: allMarketPicks.length,
        options: rawOptions.map((opt, idx) => ({
          index: idx,
          label: opt.label,
          sublabel: opt.sublabel ?? null,
          picksCount: counts[idx] ?? 0,
          percent:
            allMarketPicks.length > 0
              ? Math.round(((counts[idx] ?? 0) / allMarketPicks.length) * 100)
              : 0,
        })),
        activeBoostsUsed,
        totalViewerPicks,
        passportBadgeUnlocked: totalViewerPicks >= 3,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/predictions/leaderboard", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "PREDICTIONS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      await ensureDefaultMarkets(deps.prisma);
      const query = LeaderboardQuerySchema.parse(req.query);
      const viewerId = req.principal?.userId ?? null;

      let allowedUserIds: string[] | null = null;
      if (query.scope === "friends") {
        if (!viewerId) {
          res.status(200).json({
            scope: "friends",
            season: "2026-27",
            entries: [],
            viewerRank: null,
          });
          return;
        }
        const follows = await deps.prisma.follow.findMany({
          where: { followerId: viewerId },
          select: { followingId: true },
        });
        allowedUserIds = [viewerId, ...follows.map((f) => f.followingId)];
      }

      const picks = await deps.prisma.predictionPick.findMany({
        where: allowedUserIds ? { userId: { in: allowedUserIds } } : undefined,
        select: {
          userId: true,
          confidence: true,
          pointsAwarded: true,
          updatedAt: true,
          market: {
            select: { pointsBase: true, status: true },
          },
        },
      });

      const agg = new Map<
        string,
        {
          userId: string;
          picksCount: number;
          doubleLocks: number;
          resolvedPoints: number;
          potentialPoints: number;
          score: number;
          lastUpdated: number;
        }
      >();

      for (const p of picks) {
        const cur = agg.get(p.userId) ?? {
          userId: p.userId,
          picksCount: 0,
          doubleLocks: 0,
          resolvedPoints: 0,
          potentialPoints: 0,
          score: 0,
          lastUpdated: 0,
        };
        cur.picksCount += 1;
        if (p.confidence === 2) cur.doubleLocks += 1;
        cur.resolvedPoints += p.pointsAwarded ?? 0;
        cur.potentialPoints += p.market.pointsBase * p.confidence;
        // Live league score = resolved points + lock-in momentum so seasonal table updates immediately
        cur.score = cur.resolvedPoints + cur.picksCount * 25 + cur.doubleLocks * 15;
        cur.lastUpdated = Math.max(cur.lastUpdated, p.updatedAt.getTime());
        agg.set(p.userId, cur);
      }

      const ranked = Array.from(agg.values()).sort(
        (a, b) => b.score - a.score || b.picksCount - a.picksCount || a.lastUpdated - b.lastUpdated,
      );

      const userIds = ranked.slice(0, query.limit).map((r) => r.userId);
      const profiles =
        userIds.length > 0
          ? await deps.prisma.profile.findMany({
              where: { userId: { in: userIds } },
              select: {
                userId: true,
                username: true,
                displayName: true,
                avatarAssetKey: true,
                accentTheme: true,
              },
            })
          : [];
      const profileById = new Map(profiles.map((p) => [p.userId, p]));

      const entries = ranked.slice(0, query.limit).map((row, idx) => {
        const prof = profileById.get(row.userId);
        const tier = getTierBadge(row.score, row.picksCount);
        return {
          rank: idx + 1,
          userId: row.userId,
          username: prof?.username ?? "member",
          displayName: prof?.displayName ?? "CineBridge Member",
          avatarAssetKey: prof?.avatarAssetKey ?? null,
          accentTheme: prof?.accentTheme ?? "amber",
          picksCount: row.picksCount,
          doubleLocks: row.doubleLocks,
          points: row.score,
          potentialPoints: row.potentialPoints,
          tierLabel: tier.label,
          tierColor: tier.color,
          isViewer: viewerId === row.userId,
        };
      });

      const viewerIdx = viewerId ? ranked.findIndex((r) => r.userId === viewerId) : -1;

      res.status(200).json({
        scope: query.scope,
        season: "2026-27",
        entries,
        viewerRank: viewerIdx >= 0 ? viewerIdx + 1 : null,
        totalPredictors: ranked.length,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
