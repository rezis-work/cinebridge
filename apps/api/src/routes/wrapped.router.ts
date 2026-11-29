import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type { createRequireAuthMiddleware } from "../middleware/auth.js";

const WrappedQuerySchema = z.object({
  period: z.enum(["year", "month", "all"]).default("year"),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
});

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const FORMAT_LABELS: Record<string, string> = {
  IMAX: "IMAX",
  DOLBY: "Dolby Cinema",
  THREE_D: "3D",
  FOUR_DX: "4DX",
  TWO_D: "Standard 2D",
  OTHER: "35mm / Repertory",
};

function computeMoodAndPersona(
  topGenre: string | null,
  avgRating: number | null,
  totalWatched: number,
  imaxOrDolbyCount: number,
) {
  const g = (topGenre ?? "").toLowerCase();

  let moodTitle = "Eclectic Cinema Explorer";
  let moodDescription =
    "You move effortlessly between moods, directors, and eras without locking into one lane.";
  let moodPalette: [string, string] = ["#f59e0b", "#ea580c"];

  if (g.includes("sci-fi") || g.includes("science fiction")) {
    moodTitle = "Cosmic Mind-Bender";
    moodDescription =
      "High-concept worlds, speculative futures, and big-screen sonic immersion defined your watch sessions.";
    moodPalette = ["#38bdf8", "#6366f1"];
  } else if (g.includes("thriller") || g.includes("mystery") || g.includes("crime")) {
    moodTitle = "Midnight Tension Seeker";
    moodDescription =
      "Twists, neo-noir shadows, and edge-of-your-seat pacing kept your lights dimmed late into the night.";
    moodPalette = ["#f43f5e", "#7c3aed"];
  } else if (g.includes("drama")) {
    moodTitle = "Auteur & Character Devotee";
    moodDescription =
      "You gravitated toward human stakes, razor-sharp screenplays, and unforgettable performances.";
    moodPalette = ["#f59e0b", "#d97706"];
  } else if (g.includes("horror")) {
    moodTitle = "After-Hours Thrill Chaser";
    moodDescription =
      "Atmospheric dread, bold genre craft, and late-night chills dominated your cinema calendar.";
    moodPalette = ["#ef4444", "#991b1b"];
  } else if (g.includes("comedy") || g.includes("romance")) {
    moodTitle = "Warmth & Wit Curator";
    moodDescription =
      "Sharp dialogue, charm, and crowd-pleasing comfort cinema made your watchlist shine.";
    moodPalette = ["#ec4899", "#f59e0b"];
  } else if (g.includes("animation") || g.includes("fantasy")) {
    moodTitle = "Visual Worldbuilder";
    moodDescription =
      "Hand-crafted frames, mythic imagination, and boundless visual storytelling led your year.";
    moodPalette = ["#10b981", "#06b6d4"];
  } else if (g.includes("action") || g.includes("adventure")) {
    moodTitle = "Adrenaline & Spectacle Fan";
    moodDescription =
      "Set-pieces, kinetic camera work, and widescreen momentum fueled your favorite movie nights.";
    moodPalette = ["#f97316", "#ef4444"];
  }

  let archetype = "Midnight Cinephile";
  let archetypeTagline = "Always chasing the next unforgettable frame.";
  if (imaxOrDolbyCount >= 2) {
    archetype = "Large-Format Purist";
    archetypeTagline = "If it's not shaking the seats in IMAX or Dolby, is it even cinema?";
  } else if (totalWatched >= 25 && (avgRating ?? 4) >= 4.2) {
    archetype = "Festival Jury Legend";
    archetypeTagline = "Prolific taste with an unerring instinct for modern classics.";
  } else if (avgRating !== null && avgRating <= 3.3 && totalWatched >= 5) {
    archetype = "Tough-Love Film Critic";
    archetypeTagline = "Five stars are earned, never handed out freely.";
  } else if (g.includes("sci-fi") || g.includes("science fiction")) {
    archetype = "Quantum Frame Voyager";
    archetypeTagline = "Drawn to visionary sci-fi, towering scores, and mind-bending endings.";
  } else if (g.includes("drama")) {
    archetype = "Prestige Cinema Connoisseur";
    archetypeTagline = "Drawn to nuanced performances, auteurs, and lingering final shots.";
  } else if (g.includes("thriller") || g.includes("crime")) {
    archetype = "Neo-Noir Detective";
    archetypeTagline = "Hooked on slow-burn suspense and razor-sharp twists.";
  }

  return { moodTitle, moodDescription, moodPalette, archetype, archetypeTagline };
}

export interface WrappedRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  prisma?: PrismaClient;
}

export function createWrappedRouter(deps: WrappedRouterDeps): Router {
  const router = Router();

  router.get("/v1/me/wrapped", deps.requireAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({
          code: "WRAPPED_UNAVAILABLE",
          message: "Database not available",
        });
        return;
      }

      const query = WrappedQuerySchema.parse(req.query);
      const userId = req.principal!.userId;
      const now = new Date();
      const targetYear = query.year ?? now.getUTCFullYear();
      const targetMonth = query.month ?? now.getUTCMonth() + 1;

      const [profile, allWatches, allRatings, allVisits] = await Promise.all([
        deps.prisma.profile.findUnique({
          where: { userId },
          select: {
            username: true,
            displayName: true,
            accentTheme: true,
            avatarAssetKey: true,
          },
        }),
        deps.prisma.watchEntry.findMany({
          where: {
            userId,
            status: { in: ["WATCHED", "REWATCH", "WATCHING"] },
          },
          include: {
            title: {
              include: {
                genres: { include: { genre: true } },
                mediaAssets: {
                  where: { kind: "POSTER" },
                  take: 1,
                },
                credits: {
                  include: { person: true },
                  orderBy: { billingOrder: "asc" },
                  take: 12,
                },
              },
            },
          },
          orderBy: { updatedAt: "desc" },
        }),
        deps.prisma.rating.findMany({
          where: { userId },
          select: { titleId: true, score: true, updatedAt: true },
        }),
        deps.prisma.cinemaVisit.findMany({
          where: { userId },
          include: {
            cinema: { select: { name: true, city: true } },
            title: { select: { id: true, canonicalTitle: true, releaseYear: true } },
          },
          orderBy: { visitedAt: "desc" },
        }),
      ]);

      const ratingByTitleId = new Map(allRatings.map((r) => [r.titleId, r.score]));

      const filterDateMatch = (d: Date | null | undefined, period: "year" | "month" | "all") => {
        if (period === "all") return true;
        if (!d) return false;
        const y = d.getUTCFullYear();
        const m = d.getUTCMonth() + 1;
        if (period === "year") return y === targetYear;
        return y === targetYear && m === targetMonth;
      };

      let effectivePeriod: "year" | "month" | "all" = query.period;
      let watches = allWatches.filter((w) =>
        filterDateMatch(w.watchedAt ?? w.updatedAt, effectivePeriod),
      );
      let visits = allVisits.filter((v) => filterDateMatch(v.visitedAt, effectivePeriod));

      let fallbackNotice: string | null = null;
      if (watches.length === 0 && visits.length === 0 && allWatches.length > 0 && effectivePeriod !== "all") {
        if (effectivePeriod === "month") {
          const yearWatches = allWatches.filter((w) =>
            filterDateMatch(w.watchedAt ?? w.updatedAt, "year"),
          );
          if (yearWatches.length > 0) {
            watches = yearWatches;
            visits = allVisits.filter((v) => filterDateMatch(v.visitedAt, "year"));
            effectivePeriod = "year";
            fallbackNotice = `No watches logged in ${MONTH_NAMES[targetMonth - 1]} ${targetYear} yet — showing your ${targetYear} Wrapped instead.`;
          } else {
            watches = allWatches;
            visits = allVisits;
            effectivePeriod = "all";
            fallbackNotice = `No watches logged in ${MONTH_NAMES[targetMonth - 1]} ${targetYear} yet — showing your All-Time Cinema Wrapped.`;
          }
        } else {
          watches = allWatches;
          visits = allVisits;
          effectivePeriod = "all";
          fallbackNotice = `No watches logged in ${targetYear} yet — showing your All-Time Cinema Wrapped.`;
        }
      }

      const periodLabel =
        effectivePeriod === "month"
          ? `${MONTH_NAMES[targetMonth - 1]} ${targetYear}`
          : effectivePeriod === "year"
            ? `${targetYear} Wrapped`
            : "All-Time Wrapped";

      // Slide 1: Volume & Hours
      let moviesCount = 0;
      let seriesCount = 0;
      let totalMinutes = 0;
      const ratedScores: number[] = [];
      let fiveStarCount = 0;

      for (const w of watches) {
        const multiplier = Math.max(1, 1 + (w.rewatchCount ?? 0));
        if (w.title.type === "SERIES") {
          seriesCount += 1;
          totalMinutes += (w.title.runtimeMinutes ?? 45) * 6 * multiplier;
        } else {
          moviesCount += 1;
          totalMinutes += (w.title.runtimeMinutes ?? 112) * multiplier;
        }
        const score = ratingByTitleId.get(w.titleId);
        if (typeof score === "number") {
          ratedScores.push(score);
          if (score >= 4.75) fiveStarCount += 1;
        }
      }

      const totalHours = Math.round((totalMinutes / 60) * 10) / 10;
      const daysEquivalent = Math.round((totalHours / 24) * 10) / 10;
      const averageRating =
        ratedScores.length > 0
          ? Math.round((ratedScores.reduce((a, b) => a + b, 0) / ratedScores.length) * 100) / 100
          : null;

      // Slide 2: Top Genres & Mood
      const genreCounts = new Map<string, number>();
      for (const w of watches) {
        for (const tg of w.title.genres) {
          genreCounts.set(tg.genre.name, (genreCounts.get(tg.genre.name) ?? 0) + 1);
        }
      }
      const totalGenreHits = Array.from(genreCounts.values()).reduce((a, b) => a + b, 0) || 1;
      const topGenres = Array.from(genreCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, count]) => ({
          name,
          count,
          sharePercent: Math.round((count / totalGenreHits) * 100),
        }));

      // Slide 3: Most-Watched Director & Actor
      interface PersonTally {
        personId: string;
        canonicalName: string;
        profileImageUrl: string | null;
        titles: Set<string>;
      }
      const directorTallies = new Map<string, PersonTally>();
      const actorTallies = new Map<string, PersonTally>();

      for (const w of watches) {
        for (const credit of w.title.credits) {
          const isDirector =
            credit.department.toLowerCase() === "directing" ||
            credit.roleName.toLowerCase() === "director";
          const isActor = credit.department.toLowerCase() === "acting";
          const map = isDirector ? directorTallies : isActor ? actorTallies : null;
          if (!map) continue;
          const existing = map.get(credit.personId);
          if (existing) {
            existing.titles.add(w.title.canonicalTitle);
          } else {
            map.set(credit.personId, {
              personId: credit.personId,
              canonicalName: credit.person.canonicalName,
              profileImageUrl: credit.person.profileImageUrl,
              titles: new Set([w.title.canonicalTitle]),
            });
          }
        }
      }

      const pickTopPerson = (map: Map<string, PersonTally>) => {
        const sorted = Array.from(map.values()).sort((a, b) => b.titles.size - a.titles.size);
        const top = sorted[0];
        if (!top) return null;
        return {
          personId: top.personId,
          canonicalName: top.canonicalName,
          profileImageUrl: top.profileImageUrl,
          count: top.titles.size,
          sampleTitles: Array.from(top.titles).slice(0, 3),
        };
      };

      const topDirector = pickTopPerson(directorTallies);
      const topActor = pickTopPerson(actorTallies);

      // Slide 4: Favorite Theater Format & Venue
      const formatCounts = new Map<string, number>();
      const venueCounts = new Map<string, number>();
      let imaxOrDolbyCount = 0;
      for (const v of visits) {
        formatCounts.set(v.format, (formatCounts.get(v.format) ?? 0) + 1);
        if (v.format === "IMAX" || v.format === "DOLBY") {
          imaxOrDolbyCount += 1;
        }
        const venueName = v.cinema?.name ?? v.manualCinemaName;
        if (venueName) {
          venueCounts.set(venueName, (venueCounts.get(venueName) ?? 0) + 1);
        }
      }
      const formatBreakdown = Array.from(formatCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([format, count]) => ({
          format,
          label: FORMAT_LABELS[format] ?? format,
          count,
          sharePercent: visits.length > 0 ? Math.round((count / visits.length) * 100) : 0,
        }));
      const topVenueEntry = Array.from(venueCounts.entries()).sort((a, b) => b[1] - a[1])[0];
      const favoriteFormat =
        formatBreakdown[0]?.label ?? (watches.length > 0 ? "Home Screening Room" : "IMAX");

      // Slide 5: Biggest Hidden Gem (high user rating + low popularityScore)
      const hiddenGemCandidates = watches
        .map((w) => {
          const userScore = ratingByTitleId.get(w.titleId) ?? (w.isFavorite ? 4.8 : 4.0);
          const pop = w.title.popularityScore ?? 50;
          // Higher rating + lower popularity = stronger hidden gem score
          const gemScore = userScore * 25 - Math.min(pop, 200) * 0.45;
          return {
            watch: w,
            userRating: ratingByTitleId.get(w.titleId) ?? null,
            gemScore,
          };
        })
        .sort((a, b) => b.gemScore - a.gemScore);

      const bestGem = hiddenGemCandidates[0];
      const hiddenGem = bestGem
        ? {
            id: bestGem.watch.title.id,
            canonicalTitle: bestGem.watch.title.canonicalTitle,
            releaseYear: bestGem.watch.title.releaseYear,
            posterUrl: bestGem.watch.title.mediaAssets[0]?.sourceUrl ?? null,
            userRating: bestGem.userRating,
            popularityScore: Math.round(bestGem.watch.title.popularityScore ?? 0),
            genres: bestGem.watch.title.genres.map((g) => g.genre.name).slice(0, 2),
          }
        : null;

      // Slide 6: Persona Card & Top Posters
      const { moodTitle, moodDescription, moodPalette, archetype, archetypeTagline } =
        computeMoodAndPersona(
          topGenres[0]?.name ?? null,
          averageRating,
          watches.length,
          imaxOrDolbyCount,
        );

      const topPosters = [...watches]
        .sort((a, b) => {
          const ra = ratingByTitleId.get(a.titleId) ?? (a.isFavorite ? 5 : 0);
          const rb = ratingByTitleId.get(b.titleId) ?? (b.isFavorite ? 5 : 0);
          return rb - ra;
        })
        .map((w) => ({
          id: w.title.id,
          canonicalTitle: w.title.canonicalTitle,
          posterUrl: w.title.mediaAssets[0]?.sourceUrl ?? null,
          rating: ratingByTitleId.get(w.titleId) ?? null,
        }))
        .filter((p) => p.posterUrl)
        .slice(0, 4);

      const signatureStat =
        totalHours >= 1
          ? `${totalHours}h across ${watches.length} ${watches.length === 1 ? "title" : "titles"}`
          : "Ready to log your first movie night";

      res.status(200).json({
        requestedPeriod: query.period,
        effectivePeriod,
        year: targetYear,
        month: targetMonth,
        periodLabel,
        fallbackNotice,
        isEmpty: watches.length === 0 && visits.length === 0,
        profile: {
          username: profile?.username ?? "cinephile",
          displayName: profile?.displayName ?? "CineBridge Member",
          accentTheme: profile?.accentTheme ?? "amber",
          avatarAssetKey: profile?.avatarAssetKey ?? null,
        },
        slides: {
          volume: {
            totalWatched: watches.length,
            moviesCount,
            seriesCount,
            totalMinutes,
            totalHours,
            daysEquivalent,
            totalDiaryVisits: visits.length,
            averageRating,
            fiveStarCount,
          },
          taste: {
            topGenres,
            moodTitle,
            moodDescription,
            moodPalette,
          },
          collaborators: {
            topDirector,
            topActor,
          },
          theater: {
            favoriteFormat,
            formatBreakdown,
            topVenue: topVenueEntry
              ? { name: topVenueEntry[0], visitsCount: topVenueEntry[1] }
              : null,
            totalVisits: visits.length,
            mostMemorableVisit: visits[0]
              ? {
                  title: visits[0].title.canonicalTitle,
                  venue: visits[0].cinema?.name ?? visits[0].manualCinemaName ?? "Cinema",
                  format: FORMAT_LABELS[visits[0].format] ?? visits[0].format,
                  visitedAt: visits[0].visitedAt.toISOString(),
                }
              : null,
          },
          hiddenGem,
          persona: {
            archetype,
            archetypeTagline,
            signatureStat,
            topPosters,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
