import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type { createOptionalAuthMiddleware } from "../middleware/auth.js";

export type ContinentKey =
  | "EUROPE"
  | "ASIA"
  | "NORTH_AMERICA"
  | "SOUTH_AMERICA"
  | "AFRICA"
  | "OCEANIA";

const CONTINENT_META: Array<{ key: ContinentKey; label: string }> = [
  { key: "EUROPE", label: "Europe" },
  { key: "ASIA", label: "Asia" },
  { key: "NORTH_AMERICA", label: "North America" },
  { key: "SOUTH_AMERICA", label: "South America" },
  { key: "AFRICA", label: "Africa" },
  { key: "OCEANIA", label: "Oceania" },
];

const COUNTRY_TO_CONTINENT: Record<string, ContinentKey> = {
  // Europe
  AL: "EUROPE", AD: "EUROPE", AT: "EUROPE", BY: "EUROPE", BE: "EUROPE", BA: "EUROPE",
  BG: "EUROPE", HR: "EUROPE", CY: "EUROPE", CZ: "EUROPE", DK: "EUROPE", EE: "EUROPE",
  FI: "EUROPE", FR: "EUROPE", DE: "EUROPE", GR: "EUROPE", HU: "EUROPE", IS: "EUROPE",
  IE: "EUROPE", IT: "EUROPE", XK: "EUROPE", LV: "EUROPE", LI: "EUROPE", LT: "EUROPE",
  LU: "EUROPE", MT: "EUROPE", MD: "EUROPE", MC: "EUROPE", ME: "EUROPE", NL: "EUROPE",
  MK: "EUROPE", NO: "EUROPE", PL: "EUROPE", PT: "EUROPE", RO: "EUROPE", RU: "EUROPE",
  SM: "EUROPE", RS: "EUROPE", SK: "EUROPE", SI: "EUROPE", ES: "EUROPE", SE: "EUROPE",
  CH: "EUROPE", UA: "EUROPE", GB: "EUROPE", GE: "EUROPE", AM: "EUROPE", AZ: "EUROPE",
  // Asia
  AF: "ASIA", BH: "ASIA", BD: "ASIA", BT: "ASIA", BN: "ASIA", KH: "ASIA",
  CN: "ASIA", HK: "ASIA", IN: "ASIA", ID: "ASIA", IR: "ASIA", IQ: "ASIA",
  IL: "ASIA", JP: "ASIA", JO: "ASIA", KZ: "ASIA", KW: "ASIA", KG: "ASIA",
  LA: "ASIA", LB: "ASIA", MY: "ASIA", MV: "ASIA", MN: "ASIA", MM: "ASIA",
  NP: "ASIA", KP: "ASIA", OM: "ASIA", PK: "ASIA", PS: "ASIA", PH: "ASIA",
  QA: "ASIA", SA: "ASIA", SG: "ASIA", KR: "ASIA", LK: "ASIA", SY: "ASIA",
  TW: "ASIA", TJ: "ASIA", TH: "ASIA", TL: "ASIA", TR: "ASIA", TM: "ASIA",
  AE: "ASIA", UZ: "ASIA", VN: "ASIA", YE: "ASIA",
  // North America
  AG: "NORTH_AMERICA", BS: "NORTH_AMERICA", BB: "NORTH_AMERICA", BZ: "NORTH_AMERICA",
  CA: "NORTH_AMERICA", CR: "NORTH_AMERICA", CU: "NORTH_AMERICA", DM: "NORTH_AMERICA",
  DO: "NORTH_AMERICA", SV: "NORTH_AMERICA", GD: "NORTH_AMERICA", GT: "NORTH_AMERICA",
  HT: "NORTH_AMERICA", HN: "NORTH_AMERICA", JM: "NORTH_AMERICA", MX: "NORTH_AMERICA",
  NI: "NORTH_AMERICA", PA: "NORTH_AMERICA", KN: "NORTH_AMERICA", LC: "NORTH_AMERICA",
  VC: "NORTH_AMERICA", TT: "NORTH_AMERICA", US: "NORTH_AMERICA", PR: "NORTH_AMERICA",
  GL: "NORTH_AMERICA",
  // South America
  AR: "SOUTH_AMERICA", BO: "SOUTH_AMERICA", BR: "SOUTH_AMERICA", CL: "SOUTH_AMERICA",
  CO: "SOUTH_AMERICA", EC: "SOUTH_AMERICA", GY: "SOUTH_AMERICA", PY: "SOUTH_AMERICA",
  PE: "SOUTH_AMERICA", SR: "SOUTH_AMERICA", UY: "SOUTH_AMERICA", VE: "SOUTH_AMERICA",
  // Africa
  DZ: "AFRICA", AO: "AFRICA", BJ: "AFRICA", BW: "AFRICA", BF: "AFRICA", BI: "AFRICA",
  CV: "AFRICA", CM: "AFRICA", CF: "AFRICA", TD: "AFRICA", KM: "AFRICA", CG: "AFRICA",
  CD: "AFRICA", CI: "AFRICA", DJ: "AFRICA", EG: "AFRICA", GQ: "AFRICA", ER: "AFRICA",
  SZ: "AFRICA", ET: "AFRICA", GA: "AFRICA", GM: "AFRICA", GH: "AFRICA", GN: "AFRICA",
  GW: "AFRICA", KE: "AFRICA", LS: "AFRICA", LR: "AFRICA", LY: "AFRICA", MG: "AFRICA",
  MW: "AFRICA", ML: "AFRICA", MR: "AFRICA", MU: "AFRICA", MA: "AFRICA", MZ: "AFRICA",
  NA: "AFRICA", NE: "AFRICA", NG: "AFRICA", RW: "AFRICA", ST: "AFRICA", SN: "AFRICA",
  SC: "AFRICA", SL: "AFRICA", SO: "AFRICA", ZA: "AFRICA", SS: "AFRICA", SD: "AFRICA",
  TZ: "AFRICA", TG: "AFRICA", TN: "AFRICA", UG: "AFRICA", ZM: "AFRICA", ZW: "AFRICA",
  // Oceania
  AU: "OCEANIA", FJ: "OCEANIA", KI: "OCEANIA", MH: "OCEANIA", FM: "OCEANIA",
  NR: "OCEANIA", NZ: "OCEANIA", PW: "OCEANIA", PG: "OCEANIA", WS: "OCEANIA",
  SB: "OCEANIA", TO: "OCEANIA", TV: "OCEANIA", VU: "OCEANIA",
};

const LANG_TO_FALLBACK_COUNTRY: Record<string, string> = {
  ja: "JP",
  ko: "KR",
  fr: "FR",
  ka: "GE",
  it: "IT",
  de: "DE",
  es: "ES",
  hi: "IN",
  ta: "IN",
  te: "IN",
  ml: "IN",
  fa: "IR",
  pt: "BR",
  sv: "SE",
  da: "DK",
  no: "NO",
  fi: "FI",
  pl: "PL",
  cs: "CZ",
  ru: "RU",
  uk: "UA",
  tr: "TR",
  zh: "CN",
  cn: "HK",
  th: "TH",
  id: "ID",
  vi: "VN",
  ar: "EG",
  he: "IL",
  el: "GR",
  nl: "NL",
  hu: "HU",
  ro: "RO",
  en: "US",
};

function resolveTitleCountries(originCountries: string[], originalLanguage: string | null): string[] {
  const cleaned = originCountries
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{2}$/.test(c));
  if (cleaned.length > 0) return Array.from(new Set(cleaned));
  if (originalLanguage) {
    const langKey = originalLanguage.trim().toLowerCase().slice(0, 2);
    const fallback = LANG_TO_FALLBACK_COUNTRY[langKey];
    if (fallback) return [fallback];
  }
  return [];
}

function getExplorerTier(countriesCount: number): { label: string; nextGoal: number | null } {
  if (countriesCount >= 25) return { label: "Cinema Cartographer", nextGoal: null };
  if (countriesCount >= 12) return { label: "Global Cinephile", nextGoal: 25 };
  if (countriesCount >= 5) return { label: "World Explorer", nextGoal: 12 };
  if (countriesCount >= 1) return { label: "Passport Holder", nextGoal: 5 };
  return { label: "First Stamp Awaits", nextGoal: 1 };
}

const OverviewQuerySchema = z.object({
  username: z.string().trim().min(1).max(40).optional(),
});

const CountryParamSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/);

const StampNextQuerySchema = z.object({
  continent: z
    .enum(["ALL", "EUROPE", "ASIA", "NORTH_AMERICA", "SOUTH_AMERICA", "AFRICA", "OCEANIA"])
    .default("ALL"),
  exclude: z.string().optional(),
});

const LeaderboardQuerySchema = z.object({
  scope: z.enum(["global", "friends"]).default("global"),
  limit: z.coerce.number().int().min(5).max(40).default(15),
});

export interface AtlasRouterDeps {
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  prisma?: PrismaClient;
}

export function createAtlasRouter(deps: AtlasRouterDeps): Router {
  const router = Router();

  router.get("/v1/atlas/overview", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ATLAS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const query = OverviewQuerySchema.parse(req.query);
      let targetUserId: string | null = req.principal?.userId ?? null;
      let subject: { username: string; displayName: string } | null = null;
      let mode: "personal" | "user" | "catalog" = targetUserId ? "personal" : "catalog";

      if (query.username) {
        const prof = await deps.prisma.profile.findUnique({
          where: { username: query.username.toLowerCase() },
          select: { userId: true, username: true, displayName: true, isPrivate: true },
        });
        if (!prof || (prof.isPrivate && prof.userId !== targetUserId)) {
          res.status(404).json({ code: "PROFILE_NOT_FOUND", message: "Public atlas not found." });
          return;
        }
        targetUserId = prof.userId;
        subject = { username: prof.username, displayName: prof.displayName };
        mode = req.principal?.userId === prof.userId ? "personal" : "user";
      } else if (targetUserId) {
        const prof = await deps.prisma.profile.findUnique({
          where: { userId: targetUserId },
          select: { username: true, displayName: true },
        });
        if (prof) subject = prof;
      }

      // 1. Catalog country coverage (fast single query over non-tombstoned titles)
      const allCatalogTitles = await deps.prisma.title.findMany({
        where: { isTombstoned: false },
        select: { originCountries: true, originalLanguage: true },
      });

      const catalogCounts: Record<string, number> = {};
      const availableContinents = new Map<ContinentKey, Set<string>>();
      for (const c of CONTINENT_META) availableContinents.set(c.key, new Set());

      for (const t of allCatalogTitles) {
        const codes = resolveTitleCountries(t.originCountries, t.originalLanguage);
        for (const code of codes) {
          catalogCounts[code] = (catalogCounts[code] ?? 0) + 1;
          const cont = COUNTRY_TO_CONTINENT[code];
          if (cont) availableContinents.get(cont)?.add(code);
        }
      }

      // 2. Watched countries for target user (or global catalog showcase if guest)
      const countryStats = new Map<
        string,
        {
          code: string;
          watchedCount: number;
          scores: number[];
          sampleTitles: Array<{
            id: string;
            canonicalTitle: string;
            releaseYear: number | null;
            posterUrl: string | null;
            userRating: number | null;
          }>;
        }
      >();

      let totalWatchedFilms = 0;

      if (targetUserId) {
        const [watches, ratings] = await Promise.all([
          deps.prisma.watchEntry.findMany({
            where: {
              userId: targetUserId,
              status: { in: ["WATCHED", "REWATCH", "WATCHING"] },
            },
            include: {
              title: {
                select: {
                  id: true,
                  canonicalTitle: true,
                  releaseYear: true,
                  originCountries: true,
                  originalLanguage: true,
                  mediaAssets: {
                    where: { kind: "POSTER" },
                    select: { sourceUrl: true },
                    take: 1,
                  },
                },
              },
            },
            orderBy: { updatedAt: "desc" },
          }),
          deps.prisma.rating.findMany({
            where: { userId: targetUserId },
            select: { titleId: true, score: true },
          }),
        ]);

        const ratingByTitle = new Map(ratings.map((r) => [r.titleId, r.score]));
        totalWatchedFilms = watches.length;

        for (const w of watches) {
          const codes = resolveTitleCountries(w.title.originCountries, w.title.originalLanguage);
          const score = ratingByTitle.get(w.titleId) ?? null;
          for (const code of codes) {
            const bucket = countryStats.get(code) ?? {
              code,
              watchedCount: 0,
              scores: [],
              sampleTitles: [],
            };
            bucket.watchedCount += 1;
            if (score !== null) bucket.scores.push(score);
            if (bucket.sampleTitles.length < 4) {
              bucket.sampleTitles.push({
                id: w.title.id,
                canonicalTitle: w.title.canonicalTitle,
                releaseYear: w.title.releaseYear,
                posterUrl: w.title.mediaAssets[0]?.sourceUrl ?? null,
                userRating: score,
              });
            }
            countryStats.set(code, bucket);
          }
        }
      }

      const exploredContinents = new Map<ContinentKey, Set<string>>();
      const continentFilmHits = new Map<ContinentKey, number>();
      for (const c of CONTINENT_META) {
        exploredContinents.set(c.key, new Set());
        continentFilmHits.set(c.key, 0);
      }

      const countries = Array.from(countryStats.values())
        .map((st) => {
          const cont = COUNTRY_TO_CONTINENT[st.code] ?? null;
          if (cont) {
            exploredContinents.get(cont)?.add(st.code);
            continentFilmHits.set(cont, (continentFilmHits.get(cont) ?? 0) + st.watchedCount);
          }
          const avgRating =
            st.scores.length > 0
              ? Math.round((st.scores.reduce((a, b) => a + b, 0) / st.scores.length) * 100) / 100
              : null;
          return {
            code: st.code,
            continent: cont,
            watchedCount: st.watchedCount,
            catalogCount: catalogCounts[st.code] ?? st.watchedCount,
            avgRating,
            sampleTitles: st.sampleTitles,
          };
        })
        .sort((a, b) => b.watchedCount - a.watchedCount);

      const continents = CONTINENT_META.map((c) => ({
        key: c.key,
        label: c.label,
        exploredCount: exploredContinents.get(c.key)?.size ?? 0,
        availableCount: availableContinents.get(c.key)?.size ?? 0,
        watchedFilms: continentFilmHits.get(c.key) ?? 0,
      }));

      const continentsUnlocked = continents.filter((c) => c.exploredCount > 0).length;
      const tier = getExplorerTier(countries.length);

      res.status(200).json({
        mode,
        subject,
        summary: {
          countriesExplored: countries.length,
          totalCatalogCountries: Object.keys(catalogCounts).length,
          continentsUnlocked,
          totalContinents: 6,
          totalWatchedFilms,
          topCountry: countries[0]
            ? { code: countries[0].code, watchedCount: countries[0].watchedCount }
            : null,
          tierLabel: tier.label,
          nextTierGoal: tier.nextGoal,
        },
        continents,
        countries,
        catalogCounts,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/atlas/country/:code", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ATLAS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const code = CountryParamSchema.parse(req.params.code);
      const userId = req.principal?.userId ?? null;

      // Find matching language fallbacks for this country code
      const fallbackLangs = Object.entries(LANG_TO_FALLBACK_COUNTRY)
        .filter(([, c]) => c === code)
        .map(([lang]) => lang);

      const countryTitles = await deps.prisma.title.findMany({
        where: {
          isTombstoned: false,
          OR: [
            { originCountries: { has: code } },
            ...(fallbackLangs.length > 0
              ? [
                  {
                    originCountries: { isEmpty: true },
                    originalLanguage: { in: fallbackLangs },
                  },
                ]
              : []),
          ],
        },
        include: {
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
            take: 1,
          },
        },
        orderBy: { popularityScore: "desc" },
        take: 40,
      });

      const titleIds = countryTitles.map((t) => t.id);
      const [userEntries, userRatings] =
        userId && titleIds.length > 0
          ? await Promise.all([
              deps.prisma.watchEntry.findMany({
                where: { userId, titleId: { in: titleIds } },
                select: { titleId: true, status: true, watchedAt: true },
              }),
              deps.prisma.rating.findMany({
                where: { userId, titleId: { in: titleIds } },
                select: { titleId: true, score: true },
              }),
            ])
          : [[], []];

      const entryByTitle = new Map(userEntries.map((e) => [e.titleId, e]));
      const ratingByTitle = new Map(userRatings.map((r) => [r.titleId, r.score]));

      const watchedFilms: Array<{
        id: string;
        canonicalTitle: string;
        releaseYear: number | null;
        runtimeMinutes: number | null;
        posterUrl: string | null;
        genres: string[];
        director: string | null;
        userRating: number | null;
      }> = [];

      const unseenGems: Array<{
        id: string;
        canonicalTitle: string;
        releaseYear: number | null;
        runtimeMinutes: number | null;
        posterUrl: string | null;
        genres: string[];
        director: string | null;
        inWatchlist: boolean;
      }> = [];

      const ratedScores: number[] = [];

      for (const t of countryTitles) {
        const entry = entryByTitle.get(t.id);
        const rating = ratingByTitle.get(t.id) ?? null;
        const base = {
          id: t.id,
          canonicalTitle: t.canonicalTitle,
          releaseYear: t.releaseYear,
          runtimeMinutes: t.runtimeMinutes,
          posterUrl: t.mediaAssets[0]?.sourceUrl ?? null,
          genres: t.genres.map((g) => g.genre.name).slice(0, 3),
          director: t.credits[0]?.person.canonicalName ?? null,
        };

        if (entry && ["WATCHED", "REWATCH", "WATCHING"].includes(entry.status)) {
          if (rating !== null) ratedScores.push(rating);
          watchedFilms.push({ ...base, userRating: rating });
        } else {
          unseenGems.push({ ...base, inWatchlist: entry?.status === "WATCH_LATER" });
        }
      }

      const avgRating =
        ratedScores.length > 0
          ? Math.round((ratedScores.reduce((a, b) => a + b, 0) / ratedScores.length) * 100) / 100
          : null;

      res.status(200).json({
        code,
        continent: COUNTRY_TO_CONTINENT[code] ?? null,
        totalCatalogFilms: countryTitles.length,
        watchedCount: watchedFilms.length,
        avgRating,
        watchedFilms: watchedFilms.slice(0, 20),
        unseenGems: unseenGems.slice(0, 12),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/atlas/stamp-next", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ATLAS_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      const query = StampNextQuerySchema.parse(req.query);
      const userId = req.principal?.userId ?? null;
      const excludeCodes = new Set(
        (query.exclude ?? "")
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^[A-Z]{2}$/.test(s)),
      );

      // Determine already-explored countries for this user
      const exploredCodes = new Set<string>(excludeCodes);
      if (userId) {
        const watches = await deps.prisma.watchEntry.findMany({
          where: { userId, status: { in: ["WATCHED", "REWATCH", "WATCHING"] } },
          select: { title: { select: { originCountries: true, originalLanguage: true } } },
        });
        for (const w of watches) {
          for (const c of resolveTitleCountries(w.title.originCountries, w.title.originalLanguage)) {
            exploredCodes.add(c);
          }
        }
      }

      const candidates = await deps.prisma.title.findMany({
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
          credits: {
            where: {
              OR: [
                { department: { equals: "Directing", mode: "insensitive" } },
                { roleName: { equals: "Director", mode: "insensitive" } },
              ],
            },
            select: { person: { select: { canonicalName: true } } },
            take: 1,
          },
        },
        orderBy: { popularityScore: "desc" },
        take: 350,
      });

      const byUnexploredCountry = new Map<string, (typeof candidates)[number][]>();

      for (const t of candidates) {
        const codes = resolveTitleCountries(t.originCountries, t.originalLanguage);
        for (const code of codes) {
          if (exploredCodes.has(code)) continue;
          if (query.continent !== "ALL" && COUNTRY_TO_CONTINENT[code] !== query.continent) {
            continue;
          }
          const list = byUnexploredCountry.get(code) ?? [];
          list.push(t);
          byUnexploredCountry.set(code, list);
        }
      }

      const countryPool = Array.from(byUnexploredCountry.keys());
      if (countryPool.length === 0) {
        res.status(200).json({ recommendation: null });
        return;
      }

      const chosenCode = countryPool[Math.floor(Math.random() * countryPool.length)]!;
      const countryFilms = byUnexploredCountry.get(chosenCode)!;
      const topPick = countryFilms[Math.floor(Math.random() * Math.min(3, countryFilms.length))]!;

      res.status(200).json({
        recommendation: {
          countryCode: chosenCode,
          continent: COUNTRY_TO_CONTINENT[chosenCode] ?? null,
          catalogCountInCountry: countryFilms.length,
          title: {
            id: topPick.id,
            canonicalTitle: topPick.canonicalTitle,
            releaseYear: topPick.releaseYear,
            runtimeMinutes: topPick.runtimeMinutes,
            overview: topPick.overview,
            posterUrl: topPick.mediaAssets[0]?.sourceUrl ?? null,
            genres: topPick.genres.map((g) => g.genre.name).slice(0, 3),
            director: topPick.credits[0]?.person.canonicalName ?? null,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/atlas/leaderboard", deps.optionalAuth, async (req, res, next) => {
    try {
      if (!deps.prisma) {
        res.status(503).json({ code: "ATLAS_UNAVAILABLE", message: "Database unavailable" });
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

      const watches = await deps.prisma.watchEntry.findMany({
        where: {
          status: { in: ["WATCHED", "REWATCH", "WATCHING"] },
          ...(allowedUserIds ? { userId: { in: allowedUserIds } } : {}),
        },
        select: {
          userId: true,
          title: { select: { originCountries: true, originalLanguage: true } },
        },
      });

      const agg = new Map<
        string,
        { countries: Set<string>; continents: Set<ContinentKey>; totalFilms: number }
      >();

      for (const w of watches) {
        const cur = agg.get(w.userId) ?? {
          countries: new Set<string>(),
          continents: new Set<ContinentKey>(),
          totalFilms: 0,
        };
        cur.totalFilms += 1;
        for (const code of resolveTitleCountries(w.title.originCountries, w.title.originalLanguage)) {
          cur.countries.add(code);
          const cont = COUNTRY_TO_CONTINENT[code];
          if (cont) cur.continents.add(cont);
        }
        agg.set(w.userId, cur);
      }

      const ranked = Array.from(agg.entries())
        .map(([userId, data]) => ({
          userId,
          countriesCount: data.countries.size,
          continentsCount: data.continents.size,
          totalFilms: data.totalFilms,
          topCodes: Array.from(data.countries).slice(0, 6),
        }))
        .filter((r) => r.countriesCount > 0)
        .sort(
          (a, b) =>
            b.countriesCount - a.countriesCount ||
            b.continentsCount - a.continentsCount ||
            b.totalFilms - a.totalFilms,
        )
        .slice(0, query.limit);

      const profiles =
        ranked.length > 0
          ? await deps.prisma.profile.findMany({
              where: { userId: { in: ranked.map((r) => r.userId) } },
              select: { userId: true, username: true, displayName: true, isPrivate: true },
            })
          : [];
      const profById = new Map(profiles.map((p) => [p.userId, p]));

      const entries = ranked
        .filter((r) => {
          const p = profById.get(r.userId);
          return p && (!p.isPrivate || r.userId === viewerId);
        })
        .map((r, idx) => {
          const p = profById.get(r.userId)!;
          return {
            rank: idx + 1,
            userId: r.userId,
            username: p.username,
            displayName: p.displayName,
            countriesCount: r.countriesCount,
            continentsCount: r.continentsCount,
            totalFilms: r.totalFilms,
            tierLabel: getExplorerTier(r.countriesCount).label,
            sampleCodes: r.topCodes,
            isViewer: viewerId === r.userId,
          };
        });

      res.status(200).json({ scope: query.scope, entries });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
