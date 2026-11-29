import { Router } from "express";
import { z } from "zod";
import type {
  AdminCatalogOpsUseCase,
  DiscoveryEnrichmentUseCase,
  GetSeriesSeasonsUseCase,
  GetTitleDetailUseCase,
  GetTrendingTitlesUseCase,
  GetUpcomingEpisodesUseCase,
  SearchCatalogUseCase,
} from "@cinebridge/application";
import {
  AdminResolveMergeReviewRequestSchema,
  AdminTriggerSyncRequestSchema,
  SearchCatalogQuerySchema,
  SearchPeopleQuerySchema,
  TitleAvailabilityQuerySchema,
  TitleTrailersQuerySchema,
  TrendingCatalogQuerySchema,
  UpcomingEpisodesQuerySchema,
} from "@cinebridge/contracts";
import type { ApiEnv } from "@cinebridge/config";
import { CatalogAutoSyncService, type PrismaClient } from "@cinebridge/db";
import { ForbiddenError, type TitleSummary } from "@cinebridge/domain";
import {
  CinemaNewsProvider,
  type CinemaNewsCategory,
  type TrendingActorBuzzItem,
  type UpcomingMovieRadarItem,
} from "@cinebridge/integrations";
import type { Logger as PinoLogger } from "pino";
import type {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
} from "../middleware/auth.js";

const UuidParamSchema = z.string().uuid();

function toIsoDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function mapSummaryDto(item: TitleSummary) {
  return {
    id: item.id,
    type: item.type,
    canonicalTitle: item.canonicalTitle,
    originalTitle: item.originalTitle,
    slug: item.slug,
    overview: item.overview,
    releaseYear: item.releaseYear,
    releaseDate: toIsoDate(item.releaseDate),
    runtimeMinutes: item.runtimeMinutes,
    status: item.status,
    originalLanguage: item.originalLanguage,
    originCountries: item.originCountries,
    popularityScore: item.popularityScore,
    seriesStatus: item.seriesStatus,
    networkName: item.networkName,
    genres: item.genres,
    posterUrl: item.posterUrl,
    backdropUrl: item.backdropUrl,
    attributions: item.attributions,
  };
}

export interface CatalogRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  searchCatalogUseCase: SearchCatalogUseCase;
  getTrendingTitlesUseCase: GetTrendingTitlesUseCase;
  getTitleDetailUseCase: GetTitleDetailUseCase;
  getSeriesSeasonsUseCase: GetSeriesSeasonsUseCase;
  getUpcomingEpisodesUseCase: GetUpcomingEpisodesUseCase;
  adminCatalogOpsUseCase: AdminCatalogOpsUseCase;
  discoveryEnrichmentUseCase: DiscoveryEnrichmentUseCase;
  prisma?: PrismaClient;
  env?: ApiEnv;
  logger?: PinoLogger;
}

export function createCatalogRouter(deps: CatalogRouterDeps): Router {
  const router = Router();
  const newsProvider = new CinemaNewsProvider({
    tmdbApiKey: deps.env?.TMDB_API_KEY,
    tmdbBaseUrl: deps.env?.TMDB_API_BASE_URL,
  });

  const NewsQuerySchema = z.object({
    category: z
      .enum(["ALL", "UPCOMING_MOVIES", "ACTORS_CASTING", "TRAILERS_FIRST_LOOK", "INDUSTRY_AWARDS"])
      .default("ALL"),
    q: z.string().trim().max(100).optional(),
    region: z.string().trim().length(2).default("US"),
    limit: z.coerce.number().int().min(1).max(60).default(30),
  });

  const NewsSearchQuerySchema = z.object({
    q: z.string().trim().min(2).max(100),
    kind: z.enum(["all", "actor", "movie"]).default("all"),
    limit: z.coerce.number().int().min(1).max(30).default(12),
  });

  const BatchAvailabilitySchema = z.object({
    titleIds: z.array(z.string().uuid()).min(1).max(48),
    country: z.string().trim().length(2).default("US"),
    services: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    enrichMissing: z.boolean().default(true),
  });

  const StreamableCatalogQuerySchema = z.object({
    country: z.string().trim().length(2).default("US"),
    services: z.string().trim().max(400).optional(),
    type: z.enum(["MOVIE", "SERIES"]).optional(),
    genres: z.string().trim().max(200).optional(),
    q: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).max(50).default(1),
    limit: z.coerce.number().int().min(1).max(48).default(24),
  });

  // In-memory 30m negative cache for titles with 0 TMDB offers in a region + country warmer guard
  const emptyAvailCache = new Map<string, number>();
  const countryWarmedAt = new Map<string, number>();

  async function enrichTitleAvailabilityBatch(
    titleIds: string[],
    countryCode: string,
    maxCount = 12,
  ): Promise<void> {
    const now = Date.now();
    const toFetch = titleIds
      .filter((tid) => {
        const key = `${countryCode}:${tid}`;
        const exp = emptyAvailCache.get(key);
        return !exp || now > exp;
      })
      .slice(0, maxCount);

    if (toFetch.length === 0) return;

    const concurrency = 6;
    for (let i = 0; i < toFetch.length; i += concurrency) {
      const slice = toFetch.slice(i, i + concurrency);
      await Promise.all(
        slice.map(async (tid) => {
          try {
            const res = await deps.discoveryEnrichmentUseCase.getAvailabilityForTitle({
              titleId: tid,
              countryCode,
              refresh: false,
              viewer: null,
            });
            if (res.offers.length === 0) {
              emptyAvailCache.set(`${countryCode}:${tid}`, Date.now() + 30 * 60_000);
            }
          } catch {
            // Non-blocking enrichment failure
          }
        }),
      );
    }
  }

  function groupOffersByTitle(
    offers: Array<{
      titleId: string;
      offerType: string;
      deepLinkUrl: string;
      service: { providerKey: string; name: string; logoUrl: string | null };
    }>,
    selectedSet: ReadonlySet<string>,
  ) {
    const byTitle: Record<
      string,
      {
        stream: Array<{
          serviceKey: string;
          serviceName: string;
          logoUrl: string | null;
          deepLinkUrl: string;
          offerType: string;
          matchesUserSubscription: boolean;
        }>;
        rent: Array<{
          serviceKey: string;
          serviceName: string;
          logoUrl: string | null;
          deepLinkUrl: string;
        }>;
        buy: Array<{
          serviceKey: string;
          serviceName: string;
          logoUrl: string | null;
          deepLinkUrl: string;
        }>;
        streamableOnMyApps: boolean;
        matchingServices: string[];
      }
    > = {};

    const seenPerTitle = new Map<string, Set<string>>();

    for (const o of offers) {
      let bucket = byTitle[o.titleId];
      if (!bucket) {
        bucket = {
          stream: [],
          rent: [],
          buy: [],
          streamableOnMyApps: false,
          matchingServices: [],
        };
        byTitle[o.titleId] = bucket;
      }

      let seen = seenPerTitle.get(o.titleId);
      if (!seen) {
        seen = new Set();
        seenPerTitle.set(o.titleId, seen);
      }

      const keyNorm = o.service.providerKey.toLowerCase();
      const nameNorm = o.service.name.toLowerCase();
      const matchesSub = selectedSet.has(keyNorm) || selectedSet.has(nameNorm);

      if (o.offerType === "SUBSCRIPTION" || o.offerType === "FREE") {
        const dedupeKey = `stream:${keyNorm}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        bucket.stream.push({
          serviceKey: keyNorm,
          serviceName: o.service.name,
          logoUrl: o.service.logoUrl,
          deepLinkUrl: o.deepLinkUrl,
          offerType: o.offerType,
          matchesUserSubscription: matchesSub,
        });
        if (matchesSub) {
          bucket.streamableOnMyApps = true;
          if (!bucket.matchingServices.includes(o.service.name)) {
            bucket.matchingServices.push(o.service.name);
          }
        }
      } else if (o.offerType === "RENT") {
        const dedupeKey = `rent:${keyNorm}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        bucket.rent.push({
          serviceKey: keyNorm,
          serviceName: o.service.name,
          logoUrl: o.service.logoUrl,
          deepLinkUrl: o.deepLinkUrl,
        });
      } else if (o.offerType === "BUY") {
        const dedupeKey = `buy:${keyNorm}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        bucket.buy.push({
          serviceKey: keyNorm,
          serviceName: o.service.name,
          logoUrl: o.service.logoUrl,
          deepLinkUrl: o.deepLinkUrl,
        });
      }
    }

    // Sort matching subscriptions first in each title's stream list
    for (const bucket of Object.values(byTitle)) {
      bucket.stream.sort((a, b) =>
        a.matchesUserSubscription === b.matchesUserSubscription
          ? 0
          : a.matchesUserSubscription
            ? -1
            : 1,
      );
    }

    return byTitle;
  }

  router.get("/v1/catalog/news", async (req, res, next) => {
    try {
      const query = NewsQuerySchema.parse(req.query);
      const [curatedArticles, rawUpcoming, rawActors] = await Promise.all([
        query.q
          ? newsProvider.searchEntityNews(query.q, "all", query.limit)
          : newsProvider.getCuratedCinemaNews(),
        newsProvider.getUpcomingMoviesRadar(query.region, 16),
        newsProvider.getTrendingActorsBuzz(14),
      ]);

      // Filter by category when requested
      const filteredArticles =
        query.category === "ALL" || query.q
          ? curatedArticles
          : curatedArticles.filter((a) => a.category === (query.category as CinemaNewsCategory));

      const articles = filteredArticles.slice(0, query.limit);

      // Enrich upcoming movies with localTitleId & trending actors with localPersonId using 2 lightweight queries
      let upcomingMovies: UpcomingMovieRadarItem[] = rawUpcoming;
      let trendingActors: TrendingActorBuzzItem[] = rawActors;

      if (deps.prisma && rawUpcoming.length > 0) {
        try {
          const tmdbIds = rawUpcoming.map((m) => String(m.tmdbId));
          const titlesLower = rawUpcoming.map((m) => m.title);
          const [extHits, titleHits] = await Promise.all([
            deps.prisma.externalIdentifier.findMany({
              where: {
                provider: "tmdb",
                entityType: "TITLE",
                externalId: { in: tmdbIds },
                titleId: { not: null },
              },
              select: { externalId: true, titleId: true },
            }),
            deps.prisma.title.findMany({
              where: { canonicalTitle: { in: titlesLower }, isTombstoned: false },
              select: { id: true, canonicalTitle: true },
            }),
          ]);
          const byTmdb = new Map<string, string>();
          for (const e of extHits) {
            if (e.titleId) byTmdb.set(e.externalId, e.titleId);
          }
          const byName = new Map(titleHits.map((t) => [t.canonicalTitle.toLowerCase(), t.id]));
          upcomingMovies = rawUpcoming.map((m) => ({
            ...m,
            localTitleId: byTmdb.get(String(m.tmdbId)) ?? byName.get(m.title.toLowerCase()) ?? null,
          }));
        } catch {
          // Non-fatal enrichment
        }
      }

      if (deps.prisma && rawActors.length > 0) {
        try {
          const names = rawActors.map((a) => a.name);
          const peopleHits = await deps.prisma.person.findMany({
            where: { canonicalName: { in: names } },
            select: { id: true, canonicalName: true },
          });
          const byPersonName = new Map(
            peopleHits.map((p) => [p.canonicalName.toLowerCase(), p.id]),
          );
          trendingActors = rawActors.map((a) => ({
            ...a,
            localPersonId: byPersonName.get(a.name.toLowerCase()) ?? null,
          }));
        } catch {
          // Non-fatal enrichment
        }
      }

      // Pick the best featured article (prefer one with a crisp cover image)
      const featured = articles.find((a) => Boolean(a.imageUrl)) ?? articles[0] ?? null;
      const remaining = featured ? articles.filter((a) => a.id !== featured.id) : articles;

      res.status(200).json({
        featured,
        articles: remaining,
        totalArticles: curatedArticles.length,
        upcomingMovies,
        trendingActors,
        sources: [...new Set(curatedArticles.map((a) => a.source))].slice(0, 10),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/catalog/news/search", async (req, res, next) => {
    try {
      const query = NewsSearchQuerySchema.parse(req.query);
      const items = await newsProvider.searchEntityNews(query.q, query.kind, query.limit);
      res.status(200).json({
        query: query.q,
        kind: query.kind,
        items,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/catalog/facets", async (_req, res, next) => {
    try {
      const facets = await deps.searchCatalogUseCase.getFacets();
      res.status(200).json(facets);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/catalog/titles", async (req, res, next) => {
    try {
      const query = SearchCatalogQuerySchema.parse(req.query);
      const parsedGenres = query.genres
        ? query.genres
            .split(",")
            .map((g) => g.trim())
            .filter(Boolean)
        : undefined;
      const result = await deps.searchCatalogUseCase.execute({
        ...query,
        genres: parsedGenres,
      });
      res.status(200).json({
        items: result.items.map(mapSummaryDto),
        totalCount: result.totalCount,
        page: result.page,
        pageSize: result.pageSize,
        totalPages: result.totalPages,
        hasPrevPage: result.hasPrevPage,
        hasNextPage: result.hasNextPage,
        nextCursor: result.nextCursor,
        sources: result.sources,
        attributions: result.attributions,
        degradedSources: result.degradedSources,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/catalog/titles/trending", async (req, res, next) => {
    try {
      const query = TrendingCatalogQuerySchema.parse(req.query);
      const result = await deps.getTrendingTitlesUseCase.execute(query);
      res.status(200).json({
        items: result.items.map(mapSummaryDto),
        attributions: result.attributions,
        stale: result.stale,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/catalog/people", async (req, res, next) => {
    try {
      const query = SearchPeopleQuerySchema.parse(req.query);
      const page = await deps.searchCatalogUseCase.searchPeople(query);
      res.status(200).json({
        items: page.items.map((p) => ({
          id: p.id,
          canonicalName: p.canonicalName,
          knownForDepartment: p.knownForDepartment,
          profileImageUrl: p.profileImageUrl,
          birthDate: toIsoDate(p.birthDate),
          creditsCount: p.creditsCount,
          knownForTitles: p.knownForTitles,
        })),
        totalCount: page.totalCount,
        page: page.page,
        pageSize: page.pageSize,
        totalPages: page.totalPages,
        hasPrevPage: page.hasPrevPage,
        hasNextPage: page.hasNextPage,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/catalog/people/:id", async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const person = await deps.searchCatalogUseCase.getPersonDetail(id);
      res.status(200).json({
        id: person.id,
        canonicalName: person.canonicalName,
        knownForDepartment: person.knownForDepartment,
        biography: person.biography,
        birthDate: toIsoDate(person.birthDate),
        deathDate: person.deathDate ?? null,
        placeOfBirth: person.placeOfBirth ?? null,
        profileImageUrl: person.profileImageUrl,
        aliases: person.aliases,
        imdbId: person.imdbId ?? null,
        homepage: person.homepage ?? null,
        filmography: person.filmography,
        externalCredits: person.externalCredits ?? [],
        attributions: person.attributions,
      });
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Filmography Completion Tracker & Bulk Add Unseen to Watchlist
  // ========================================================
  router.get(
    "/v1/catalog/people/:id/completion",
    deps.optionalAuth,
    async (req, res, next) => {
      try {
        const id = UuidParamSchema.parse(req.params.id);
        if (!deps.prisma) {
          res.status(200).json({
            signedIn: Boolean(req.principal),
            entriesByTitleId: {},
            allCredits: { total: 0, watched: 0, watchlisted: 0, unseen: 0, pct: 0 },
            directing: { total: 0, watched: 0, watchlisted: 0, unseen: 0, pct: 0, isComplete: false },
          });
          return;
        }

        const credits = await deps.prisma.credit.findMany({
          where: { personId: id, title: { isTombstoned: false } },
          select: { titleId: true, department: true, roleName: true },
        });

        const allTitleIds = [...new Set(credits.map((c) => c.titleId))];
        const directingTitleIds = [
          ...new Set(
            credits
              .filter(
                (c) =>
                  c.department.toLowerCase() === "directing" ||
                  c.roleName.toLowerCase() === "director",
              )
              .map((c) => c.titleId),
          ),
        ];

        const entriesByTitleId: Record<
          string,
          { status: string; isFavorite: boolean; rating: number | null }
        > = {};

        if (req.principal && allTitleIds.length > 0) {
          const [watchRows, ratingRows] = await Promise.all([
            deps.prisma.watchEntry.findMany({
              where: { userId: req.principal.userId, titleId: { in: allTitleIds } },
              select: { titleId: true, status: true, isFavorite: true },
            }),
            deps.prisma.rating.findMany({
              where: { userId: req.principal.userId, titleId: { in: allTitleIds } },
              select: { titleId: true, score: true },
            }),
          ]);

          const ratingByTitle = new Map(ratingRows.map((r) => [r.titleId, r.score]));
          for (const w of watchRows) {
            entriesByTitleId[w.titleId] = {
              status: w.status,
              isFavorite: w.isFavorite,
              rating: ratingByTitle.get(w.titleId) ?? null,
            };
          }
          for (const r of ratingRows) {
            if (!entriesByTitleId[r.titleId]) {
              entriesByTitleId[r.titleId] = {
                status: "WATCHED",
                isFavorite: false,
                rating: r.score,
              };
            }
          }
        }

        const summarize = (ids: string[]) => {
          let watched = 0;
          let watchlisted = 0;
          for (const tid of ids) {
            const st = entriesByTitleId[tid]?.status;
            if (st === "WATCHED" || st === "REWATCH") watched += 1;
            else if (st === "WATCH_LATER" || st === "WATCHING") watchlisted += 1;
          }
          const total = ids.length;
          const unseen = Math.max(0, total - watched);
          const pct = total > 0 ? Math.round((watched / total) * 100) : 0;
          return { total, watched, watchlisted, unseen, pct };
        };

        const allSummary = summarize(allTitleIds);
        const dirSummary = summarize(directingTitleIds);

        res.status(200).json({
          signedIn: Boolean(req.principal),
          entriesByTitleId,
          allCredits: allSummary,
          directing: {
            ...dirSummary,
            isComplete: dirSummary.total >= 2 && dirSummary.watched === dirSummary.total,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/v1/catalog/people/:id/watchlist-remaining",
    deps.requireAuth,
    async (req, res, next) => {
      try {
        const id = UuidParamSchema.parse(req.params.id);
        const body = z
          .object({
            scope: z.enum(["all", "directing"]).default("all"),
          })
          .parse(req.body ?? {});

        if (!deps.prisma) {
          res.status(200).json({ addedCount: 0, addedTitleIds: [] });
          return;
        }

        const credits = await deps.prisma.credit.findMany({
          where: {
            personId: id,
            title: { isTombstoned: false },
            ...(body.scope === "directing"
              ? {
                  OR: [
                    { department: { equals: "Directing", mode: "insensitive" } },
                    { roleName: { equals: "Director", mode: "insensitive" } },
                  ],
                }
              : {}),
          },
          select: { titleId: true },
        });

        const candidateTitleIds = [...new Set(credits.map((c) => c.titleId))];
        if (candidateTitleIds.length === 0) {
          res.status(200).json({ addedCount: 0, addedTitleIds: [] });
          return;
        }

        const existingEntries = await deps.prisma.watchEntry.findMany({
          where: { userId: req.principal!.userId, titleId: { in: candidateTitleIds } },
          select: { titleId: true },
        });
        const existingSet = new Set(existingEntries.map((e) => e.titleId));
        const toAdd = candidateTitleIds.filter((tid) => !existingSet.has(tid));

        if (toAdd.length > 0) {
          await deps.prisma.watchEntry.createMany({
            data: toAdd.map((titleId) => ({
              userId: req.principal!.userId,
              titleId,
              status: "WATCH_LATER",
            })),
            skipDuplicates: true,
          });
        }

        res.status(200).json({
          addedCount: toAdd.length,
          addedTitleIds: toAdd,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get("/v1/catalog/titles/:id", async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const rawDetail = await deps.getTitleDetailUseCase.execute(id);
      const detail = await deps.searchCatalogUseCase.enrichTitleIfSparse(rawDetail);
      res.status(200).json({
        ...mapSummaryDto(detail),
        credits: detail.credits.map((c) => ({
          id: c.id,
          department: c.department,
          roleName: c.roleName,
          characterName: c.characterName,
          billingOrder: c.billingOrder,
          person: {
            id: c.person.id,
            canonicalName: c.person.canonicalName,
            knownForDepartment: c.person.knownForDepartment,
            profileImageUrl: c.person.profileImageUrl,
          },
        })),
        releases: detail.releases.map((r) => ({
          countryCode: r.countryCode,
          releaseDate: r.releaseDate ? r.releaseDate.toISOString() : null,
          certification: r.certification,
          releaseType: r.releaseType,
          provider: r.provider,
        })),
        mediaAssets: detail.mediaAssets.map((m) => ({
          id: m.id,
          kind: m.kind,
          sourceUrl: m.sourceUrl,
          provider: m.provider,
          attributionText: m.attributionText,
        })),
        provenance: detail.provenance.map((p) => ({
          fieldName: p.fieldName,
          provider: p.provider,
          licensePolicy: p.licensePolicy,
          attributionText: p.attributionText,
          redistributable: p.redistributable,
          fetchedAt: p.fetchedAt.toISOString(),
        })),
        relatedTitles: detail.relatedTitles.map(mapSummaryDto),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/v1/catalog/availability/batch",
    deps.optionalAuth,
    async (req, res, next) => {
      try {
        const body = BatchAvailabilitySchema.parse(req.body ?? {});
        const countryCode = body.country.toUpperCase();
        if (!deps.prisma) {
          res.status(200).json({ countryCode, byTitleId: {} });
          return;
        }

        const uniqueIds = [...new Set(body.titleIds)];

        // Determine user's selected streaming services
        let selectedServices = (body.services ?? []).map((s) => s.toLowerCase());
        if (selectedServices.length === 0 && req.principal) {
          const pref = await deps.prisma.preference.findUnique({
            where: { userId: req.principal.userId },
            select: { selectedStreamingServices: true },
          });
          selectedServices = (pref?.selectedStreamingServices ?? []).map((s) => s.toLowerCase());
        }
        const selectedSet = new Set(selectedServices);

        let rows = await deps.prisma.availabilityOffer.findMany({
          where: {
            titleId: { in: uniqueIds },
            countryCode,
            isAvailable: true,
          },
          select: {
            titleId: true,
            offerType: true,
            deepLinkUrl: true,
            service: {
              select: { providerKey: true, name: true, logoUrl: true },
            },
          },
        });

        if (body.enrichMissing) {
          const cachedTitleIds = new Set(rows.map((r) => r.titleId));
          const missingIds = uniqueIds.filter((id) => !cachedTitleIds.has(id));
          if (missingIds.length > 0) {
            await enrichTitleAvailabilityBatch(missingIds, countryCode, 12);
            rows = await deps.prisma.availabilityOffer.findMany({
              where: {
                titleId: { in: uniqueIds },
                countryCode,
                isAvailable: true,
              },
              select: {
                titleId: true,
                offerType: true,
                deepLinkUrl: true,
                service: {
                  select: { providerKey: true, name: true, logoUrl: true },
                },
              },
            });
          }
        }

        const byTitleId = groupOffersByTitle(rows, selectedSet);
        res.status(200).json({
          countryCode,
          userSelectedServices: [...selectedSet],
          byTitleId,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get("/v1/catalog/streamable", deps.optionalAuth, async (req, res, next) => {
    try {
      const query = StreamableCatalogQuerySchema.parse(req.query);
      const countryCode = query.country.toUpperCase();
      if (!deps.prisma) {
        res.status(200).json({
          items: [],
          totalCount: 0,
          page: query.page,
          pageSize: query.limit,
          totalPages: 1,
          hasPrevPage: false,
          hasNextPage: false,
          availabilityByTitleId: {},
        });
        return;
      }

      let serviceKeys = (query.services ?? "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      if (serviceKeys.length === 0 && req.principal) {
        const pref = await deps.prisma.preference.findUnique({
          where: { userId: req.principal.userId },
          select: { selectedStreamingServices: true },
        });
        serviceKeys = (pref?.selectedStreamingServices ?? []).map((s) => s.toLowerCase());
      }

      if (serviceKeys.length === 0) {
        res.status(200).json({
          items: [],
          totalCount: 0,
          page: query.page,
          pageSize: query.limit,
          totalPages: 1,
          hasPrevPage: false,
          hasNextPage: false,
          availabilityByTitleId: {},
        });
        return;
      }

      const selectedSet = new Set(serviceKeys);
      const genreSlugs = (query.genres ?? "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const baseWhere = {
        isTombstoned: false,
        ...(query.type ? { type: query.type } : {}),
        ...(query.q
          ? { canonicalTitle: { contains: query.q, mode: "insensitive" as const } }
          : {}),
        ...(genreSlugs.length > 0
          ? { genres: { some: { genre: { slug: { in: genreSlugs } } } } }
          : {}),
        availabilityOffers: {
          some: {
            countryCode,
            isAvailable: true,
            offerType: { in: ["SUBSCRIPTION" as const, "FREE" as const] },
            service: { providerKey: { in: serviceKeys } },
          },
        },
      };

      // Smart cold-start warmer: if this region has < 8 cached streamable titles yet, warm top popular catalog titles once
      let totalCount = await deps.prisma.title.count({ where: baseWhere });
      const lastWarm = countryWarmedAt.get(countryCode) ?? 0;
      if (totalCount < 8 && Date.now() - lastWarm > 15 * 60_000) {
        countryWarmedAt.set(countryCode, Date.now());
        const popularToWarm = await deps.prisma.title.findMany({
          where: {
            isTombstoned: false,
            ...(query.type ? { type: query.type } : {}),
            availabilityOffers: { none: { countryCode } },
          },
          select: { id: true },
          orderBy: { popularityScore: "desc" },
          take: 18,
        });
        if (popularToWarm.length > 0) {
          await enrichTitleAvailabilityBatch(
            popularToWarm.map((t) => t.id),
            countryCode,
            18,
          );
          totalCount = await deps.prisma.title.count({ where: baseWhere });
        }
      }

      const skip = (query.page - 1) * query.limit;
      const titles = await deps.prisma.title.findMany({
        where: baseWhere,
        include: {
          genres: { include: { genre: true } },
          mediaAssets: { where: { kind: { in: ["POSTER", "BACKDROP"] } } },
          availabilityOffers: {
            where: { countryCode, isAvailable: true },
            include: { service: true },
          },
        },
        orderBy: { popularityScore: "desc" },
        skip,
        take: query.limit,
      });

      const allOfferRows = titles.flatMap((t) =>
        t.availabilityOffers.map((o) => ({
          titleId: t.id,
          offerType: o.offerType,
          deepLinkUrl: o.deepLinkUrl,
          service: {
            providerKey: o.service.providerKey,
            name: o.service.name,
            logoUrl: o.service.logoUrl,
          },
        })),
      );

      const availabilityByTitleId = groupOffersByTitle(allOfferRows, selectedSet);
      const totalPages = Math.max(1, Math.ceil(totalCount / query.limit));

      res.status(200).json({
        items: titles.map((t) => ({
          id: t.id,
          type: t.type,
          canonicalTitle: t.canonicalTitle,
          originalTitle: t.originalTitle,
          slug: t.slug,
          overview: t.overview,
          releaseYear: t.releaseYear,
          releaseDate: toIsoDate(t.releaseDate),
          runtimeMinutes: t.runtimeMinutes,
          status: t.status,
          originalLanguage: t.originalLanguage,
          originCountries: t.originCountries,
          popularityScore: t.popularityScore,
          seriesStatus: t.seriesStatus,
          networkName: t.networkName,
          genres: t.genres.map((g) => ({
            id: g.genre.id,
            slug: g.genre.slug,
            name: g.genre.name,
          })),
          posterUrl: t.mediaAssets.find((a) => a.kind === "POSTER")?.sourceUrl ?? null,
          backdropUrl: t.mediaAssets.find((a) => a.kind === "BACKDROP")?.sourceUrl ?? null,
          attributions: ["Streaming availability data provided by JustWatch via TMDB."],
        })),
        totalCount,
        page: query.page,
        pageSize: query.limit,
        totalPages,
        hasPrevPage: query.page > 1,
        hasNextPage: query.page < totalPages,
        nextCursor: null,
        sources: ["tmdb_watch_providers", "local_availability_cache"],
        attributions: ["Streaming availability data provided by JustWatch via TMDB."],
        degradedSources: [],
        availabilityByTitleId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    "/v1/catalog/titles/:id/availability",
    deps.optionalAuth,
    async (req, res, next) => {
      try {
        const id = UuidParamSchema.parse(req.params.id);
        const query = TitleAvailabilityQuerySchema.parse(req.query);
        const result = await deps.discoveryEnrichmentUseCase.getAvailabilityForTitle({
          titleId: id,
          countryCode: query.country,
          refresh: query.refresh,
          viewer: req.principal ?? null,
        });
        res.status(200).json({
          ...result,
          offers: result.offers.map((o) => ({
            id: o.id,
            countryCode: o.countryCode,
            offerType: o.offerType,
            priceMinor: o.priceMinor,
            currencyCode: o.currencyCode,
            quality: o.quality,
            deepLinkUrl: o.deepLinkUrl,
            provider: o.provider,
            attributionText: o.attributionText,
            lastCheckedAt: o.lastCheckedAt.toISOString(),
            leavingAt: o.leavingAt ? o.leavingAt.toISOString() : null,
            matchesUserSubscription: o.matchesUserSubscription,
            service: {
              id: o.service.id,
              providerKey: o.service.providerKey,
              name: o.service.name,
              logoUrl: o.service.logoUrl,
              homeUrl: o.service.homeUrl,
            },
          })),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get("/v1/catalog/titles/:id/trailers", async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const query = TitleTrailersQuerySchema.parse(req.query);
      const result = await deps.discoveryEnrichmentUseCase.getTrailersForTitle({
        titleId: id,
        refresh: query.refresh,
      });
      res.status(200).json({
        ...result,
        trailers: result.trailers.map((t) => ({
          id: t.id,
          provider: t.provider,
          externalVideoId: t.externalVideoId,
          title: t.title,
          embedUrl: t.embedUrl,
          channelName: t.channelName,
          language: t.language,
          captionsAvailable: t.captionsAvailable,
          isOfficial: t.isOfficial,
          attributionText: t.attributionText,
          fetchedAt: t.fetchedAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/series/upcoming-episodes", async (req, res, next) => {
    try {
      const query = UpcomingEpisodesQuerySchema.parse(req.query);
      const calendar = await deps.getUpcomingEpisodesUseCase.execute(query);
      res.status(200).json({
        from: calendar.from,
        to: calendar.to,
        items: calendar.items.map((entry) => ({
          seasonNumber: entry.seasonNumber,
          episode: {
            id: entry.episode.id,
            episodeNumber: entry.episode.episodeNumber,
            name: entry.episode.name,
            overview: entry.episode.overview,
            airDate: entry.episode.airDate ? entry.episode.airDate.toISOString() : null,
            runtimeMinutes: entry.episode.runtimeMinutes,
            isSpecial: entry.episode.isSpecial,
          },
          series: entry.series,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/calendar/feed", async (req, res, next) => {
    try {
      const now = new Date();
      const query = z
        .object({
          year: z.coerce.number().int().min(1990).max(2100).default(now.getUTCFullYear()),
          month: z.coerce.number().int().min(1).max(12).default(now.getUTCMonth() + 1),
        })
        .parse(req.query);

      const feed = await deps.getUpcomingEpisodesUseCase.getCalendarFeed(query);
      res.status(200).json({
        year: feed.year,
        month: feed.month,
        monthReleases: feed.monthReleases,
        upcomingReleases: feed.upcomingReleases,
        anniversaries: feed.anniversaries,
        episodes: feed.episodes.map((entry) => ({
          seasonNumber: entry.seasonNumber,
          episode: {
            id: entry.episode.id,
            episodeNumber: entry.episode.episodeNumber,
            name: entry.episode.name,
            overview: entry.episode.overview,
            airDate: entry.episode.airDate ? entry.episode.airDate.toISOString() : null,
            runtimeMinutes: entry.episode.runtimeMinutes,
            isSpecial: entry.episode.isSpecial,
          },
          series: entry.series,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/series/:id/seasons", async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const data = await deps.getSeriesSeasonsUseCase.execute(id);
      res.status(200).json({
        seriesId: data.seriesId,
        seasons: data.seasons.map((s) => ({
          id: s.id,
          seasonNumber: s.seasonNumber,
          name: s.name,
          overview: s.overview,
          airDate: s.airDate ? s.airDate.toISOString() : null,
          episodeCount: s.episodeCount,
          posterUrl: s.posterUrl,
          episodes: (s.episodes ?? []).map((ep) => ({
            id: ep.id,
            episodeNumber: ep.episodeNumber,
            name: ep.name,
            overview: ep.overview,
            airDate: ep.airDate ? ep.airDate.toISOString() : null,
            runtimeMinutes: ep.runtimeMinutes,
            isSpecial: ep.isSpecial,
            stillUrl: ep.stillUrl,
          })),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // Admin Provider Health, Sync & Merge Review endpoints
  router.get("/v1/admin/providers", deps.requireAuth, async (req, res, next) => {
    try {
      const overview = await deps.adminCatalogOpsUseCase.getProvidersOverview(req.principal!);
      res.status(200).json(overview);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/admin/sync", deps.requireAuth, async (req, res, next) => {
    try {
      const body = AdminTriggerSyncRequestSchema.parse(req.body);
      const job = await deps.adminCatalogOpsUseCase.triggerSync(
        req.principal!,
        body,
        req.requestId,
      );
      res.status(200).json(job);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/admin/catalog-stats", deps.requireAuth, async (req, res, next) => {
    try {
      if (req.principal?.role !== "ADMIN") {
        throw new ForbiddenError("Admin role required");
      }
      if (!deps.prisma) {
        res.status(200).json({
          totalTitles: 0,
          moviesCount: 0,
          seriesCount: 0,
          titlesWithCredits: 0,
          peopleCount: 0,
          vectorsIndexed: 0,
        });
        return;
      }
      const [totalTitles, moviesCount, seriesCount, titlesWithCredits, peopleCount, vectorsIndexed] =
        await Promise.all([
          deps.prisma.title.count({ where: { isTombstoned: false } }),
          deps.prisma.title.count({ where: { isTombstoned: false, type: "MOVIE" } }),
          deps.prisma.title.count({ where: { isTombstoned: false, type: "SERIES" } }),
          deps.prisma.title.count({
            where: { isTombstoned: false, credits: { some: {} } },
          }),
          deps.prisma.person.count(),
          deps.prisma.embeddingRecord.count({ where: { targetType: "TITLE" } }),
        ]);
      res.status(200).json({
        totalTitles,
        moviesCount,
        seriesCount,
        titlesWithCredits,
        peopleCount,
        vectorsIndexed,
      });
    } catch (err) {
      next(err);
    }
  });

  let manualAutoSyncRunning = false;

  router.post("/v1/admin/auto-sync", deps.requireAuth, async (req, res, next) => {
    try {
      if (req.principal?.role !== "ADMIN") {
        throw new ForbiddenError("Admin role required");
      }
      const body = z
        .object({
          mode: z.enum(["freshness", "deep"]).default("freshness"),
        })
        .parse(req.body ?? {});

      if (!deps.prisma || !deps.env) {
        res.status(400).json({ error: "Auto-sync requires database connection" });
        return;
      }
      if (manualAutoSyncRunning) {
        res.status(409).json({ error: "An auto-sync run is already in progress" });
        return;
      }

      const autoSync = new CatalogAutoSyncService(deps.prisma, {
        tmdbApiKey: deps.env.TMDB_API_KEY,
        tmdbBaseUrl: deps.env.TMDB_API_BASE_URL,
        tvmazeBaseUrl: deps.env.TVMAZE_API_BASE_URL,
        openaiApiKey: deps.env.OPENAI_API_KEY,
        openaiEmbeddingModel: deps.env.OPENAI_EMBEDDING_MODEL,
        upstashVectorUrl: deps.env.UPSTASH_VECTOR_REST_URL,
        upstashVectorToken: deps.env.UPSTASH_VECTOR_REST_TOKEN,
        upstashVectorNamespace: deps.env.UPSTASH_VECTOR_NAMESPACE,
        upstashVectorDimensions: deps.env.UPSTASH_VECTOR_DIMENSIONS,
        log: (msg, meta) => deps.logger?.info(meta ?? {}, `[AdminAutoSync] ${msg}`),
      });

      manualAutoSyncRunning = true;
      void (body.mode === "freshness"
        ? autoSync.runFreshnessSync("admin")
        : autoSync.runDeepExpansionSync(undefined, "admin")
      )
        .catch((err) => deps.logger?.error({ err, mode: body.mode }, "Admin auto-sync failed"))
        .finally(() => {
          manualAutoSyncRunning = false;
        });

      res.status(202).json({
        accepted: true,
        mode: body.mode,
        message: `Started ${body.mode} sync in background. Watch Sync Runs History for live status.`,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/admin/merge-reviews", deps.requireAuth, async (req, res, next) => {
    try {
      const reviews = await deps.adminCatalogOpsUseCase.listMergeReviews(req.principal!);
      res.status(200).json({ items: reviews });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/admin/merge-reviews/:id/resolve", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = AdminResolveMergeReviewRequestSchema.parse(req.body);
      const resolved = await deps.adminCatalogOpsUseCase.resolveMergeReview(
        req.principal!,
        id,
        body.decision,
        req.requestId,
      );
      res.status(200).json(resolved);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
