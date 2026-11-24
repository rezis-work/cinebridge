import { Router } from "express";
import { z } from "zod";
import type {
  AdminCatalogOpsUseCase,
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
  TrendingCatalogQuerySchema,
  UpcomingEpisodesQuerySchema,
} from "@cinebridge/contracts";
import type { TitleSummary } from "@cinebridge/domain";
import type { createRequireAuthMiddleware } from "../middleware/auth.js";

const UuidParamSchema = z.string().uuid();

function mapSummaryDto(item: TitleSummary) {
  return {
    id: item.id,
    type: item.type,
    canonicalTitle: item.canonicalTitle,
    originalTitle: item.originalTitle,
    slug: item.slug,
    overview: item.overview,
    releaseYear: item.releaseYear,
    releaseDate: item.releaseDate ? item.releaseDate.toISOString() : null,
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
  searchCatalogUseCase: SearchCatalogUseCase;
  getTrendingTitlesUseCase: GetTrendingTitlesUseCase;
  getTitleDetailUseCase: GetTitleDetailUseCase;
  getSeriesSeasonsUseCase: GetSeriesSeasonsUseCase;
  getUpcomingEpisodesUseCase: GetUpcomingEpisodesUseCase;
  adminCatalogOpsUseCase: AdminCatalogOpsUseCase;
}

export function createCatalogRouter(deps: CatalogRouterDeps): Router {
  const router = Router();

  router.get("/v1/catalog/titles", async (req, res, next) => {
    try {
      const query = SearchCatalogQuerySchema.parse(req.query);
      const result = await deps.searchCatalogUseCase.execute(query);
      res.status(200).json({
        items: result.items.map(mapSummaryDto),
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

  router.get("/v1/catalog/titles/:id", async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const detail = await deps.getTitleDetailUseCase.execute(id);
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
