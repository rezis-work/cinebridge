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
