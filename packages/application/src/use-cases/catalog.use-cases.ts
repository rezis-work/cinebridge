import { inject, injectable } from "inversify";
import {
  assertAdminMfaPolicy,
  assertHasRole,
  evaluateTitleDeduplication,
  NotFoundError,
  ValidationError,
  type AuthenticatedPrincipal,
  type CatalogMergeReview,
  type MergeReviewStatus,
  type SyncJob,
  type TitleDetail,
  type TitleSummary,
  type TitleType,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type {
  CacheService,
  CatalogFacets,
  CatalogRepository,
  CatalogSearchParams,
  ProviderOpsRepository,
  UpcomingEpisodeItem,
} from "../ports/catalog.js";
import type { AuditEventRepository } from "../ports/repositories.js";
import type { NormalizedTitleInput } from "../ports/providers.js";
import type { AuthConfig, Clock, Logger } from "../ports/services.js";
import type {
  CatalogProviderRegistry,
  DegradedSourceNotice,
} from "../services/catalog-provider-registry.js";

export interface SyncSingleTitleResult {
  action: "created" | "updated" | "review_queued";
  titleId: string | null;
  reviewId?: string;
}

@injectable()
export class SyncCatalogItemUseCase {
  constructor(
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async execute(input: NormalizedTitleInput): Promise<SyncSingleTitleResult> {
    const now = this.clock.now();

    // 1. Fast path: exact (provider, externalId) already exists -> idempotent update
    const directTitleId = await this.catalogRepo.findTitleIdByExternalId(
      input.provider,
      input.externalId,
    );
    if (directTitleId) {
      const updated = await this.catalogRepo.upsertCanonicalTitle(input, directTitleId, now);
      return { action: updated.action, titleId: updated.titleId };
    }

    // 2. Conservative deduplication across crosswalk IDs and title/year/runtime
    const candidates = await this.catalogRepo.findDeduplicationCandidates({
      type: input.type,
      canonicalTitle: input.canonicalTitle,
      crosswalkIds: input.crosswalkIds,
    });

    const decision = evaluateTitleDeduplication(
      {
        type: input.type,
        canonicalTitle: input.canonicalTitle,
        originalTitle: input.originalTitle,
        releaseYear: input.releaseYear,
        runtimeMinutes: input.runtimeMinutes,
        crosswalkIds: input.crosswalkIds,
      },
      candidates,
    );

    if (decision.kind === "MATCH") {
      const merged = await this.catalogRepo.upsertCanonicalTitle(input, decision.titleId, now);
      return { action: merged.action, titleId: merged.titleId };
    }

    if (decision.kind === "REVIEW_REQUIRED") {
      const review = await this.catalogRepo.createMergeReview({
        provider: input.provider,
        externalId: input.externalId,
        candidateTitleId: decision.candidateTitleId,
        incomingTitle: input.canonicalTitle,
        incomingYear: input.releaseYear,
        incomingRuntime: input.runtimeMinutes,
        confidenceScore: decision.confidence,
        reason: decision.reason,
      });
      return { action: "review_queued", titleId: null, reviewId: review.id };
    }

    const created = await this.catalogRepo.upsertCanonicalTitle(input, null, now);
    return { action: created.action, titleId: created.titleId };
  }
}

export interface RunProviderSyncInput {
  providerId: "tmdb" | "tvmaze";
  mode: "trending" | "search" | "schedule";
  query?: string;
  limit: number;
}

@injectable()
export class RunProviderSyncUseCase {
  constructor(
    @inject(TYPES.CatalogProviderRegistry) private readonly registry: CatalogProviderRegistry,
    @inject(TYPES.SyncCatalogItemUseCase) private readonly syncItem: SyncCatalogItemUseCase,
    @inject(TYPES.ProviderOpsRepository) private readonly providerOps: ProviderOpsRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
    @inject(TYPES.Logger) private readonly logger: Logger,
  ) {}

  async execute(input: RunProviderSyncInput): Promise<SyncJob> {
    const startedAt = this.clock.now();
    const job = await this.providerOps.createSyncJob({
      providerId: input.providerId,
      jobType: `${input.providerId}:${input.mode}`,
      checkpoint: input.query ?? null,
      startedAt,
    });

    let itemsProcessed = 0;
    let itemsCreated = 0;
    let itemsUpdated = 0;
    let reviewsQueued = 0;

    try {
      let records: NormalizedTitleInput[] = [];

      if (input.providerId === "tmdb") {
        const provider = this.registry.getMovieProvider("tmdb");
        if (input.mode === "search") {
          if (!input.query) {
            throw new ValidationError("Query is required for search sync mode", { field: "query" });
          }
          records = await provider.searchMovies(input.query, { limit: input.limit });
        } else {
          records = await provider.getTrendingMovies({ limit: input.limit });
        }
      } else {
        const provider = this.registry.getTVProvider("tvmaze");
        if (input.mode === "search") {
          if (!input.query) {
            throw new ValidationError("Query is required for search sync mode", { field: "query" });
          }
          records = await provider.searchSeries(input.query, { limit: input.limit });
        } else {
          records = await provider.getScheduledSeries({ limit: input.limit });
        }
      }

      await this.providerOps.incrementUsage({
        providerId: input.providerId,
        usageDate: startedAt,
        requests: 1,
      });

      for (const record of records) {
        itemsProcessed += 1;
        const outcome = await this.syncItem.execute(record);
        if (outcome.action === "created") itemsCreated += 1;
        else if (outcome.action === "updated") itemsUpdated += 1;
        else if (outcome.action === "review_queued") reviewsQueued += 1;
      }

      return this.providerOps.finishSyncJob({
        jobId: job.id,
        status: "COMPLETED",
        checkpoint: `${input.mode}:${itemsProcessed}:${this.clock.now().toISOString()}`,
        itemsProcessed,
        itemsCreated,
        itemsUpdated,
        duplicatesSkipped: itemsUpdated,
        reviewsQueued,
        finishedAt: this.clock.now(),
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      await this.providerOps.incrementUsage({
        providerId: input.providerId,
        usageDate: startedAt,
        errors: 1,
      });
      this.logger.error("Catalog provider sync job failed", {
        jobId: job.id,
        providerId: input.providerId,
        errorMessage,
      });
      await this.providerOps.finishSyncJob({
        jobId: job.id,
        status: "FAILED",
        itemsProcessed,
        itemsCreated,
        itemsUpdated,
        duplicatesSkipped: itemsUpdated,
        reviewsQueued,
        finishedAt: this.clock.now(),
        errorMessage,
      });
      throw err;
    }
  }
}

export interface SearchCatalogResult {
  items: TitleSummary[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
  nextCursor: string | null;
  sources: string[];
  attributions: string[];
  degradedSources: DegradedSourceNotice[];
}

@injectable()
export class SearchCatalogUseCase {
  constructor(
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.CatalogProviderRegistry) private readonly registry: CatalogProviderRegistry,
    @inject(TYPES.SyncCatalogItemUseCase) private readonly syncItem: SyncCatalogItemUseCase,
  ) {}

  async getFacets(): Promise<CatalogFacets> {
    if (this.catalogRepo.getCatalogFacets) {
      return this.catalogRepo.getCatalogFacets();
    }
    return {
      totalTitles: 0,
      moviesCount: 0,
      seriesCount: 0,
      genres: [],
      languages: [],
      yearRange: { min: null, max: null },
    };
  }

  async execute(
    params: CatalogSearchParams & { includeExternal?: boolean },
  ): Promise<SearchCatalogResult> {
    const sources = new Set<string>(["local_catalog"]);
    const degradedSources: DegradedSourceNotice[] = [];

    // Optionally enrich from external providers when explicitly requested or local cache is sparse
    if (params.includeExternal && params.q && params.q.trim().length >= 2) {
      const external = await this.registry.searchExternal({
        query: params.q.trim(),
        type: params.type,
        limit: Math.min(params.limit, 10),
      });
      for (const s of external.sources) sources.add(s);
      degradedSources.push(...external.degradedSources);

      for (const record of external.records) {
        await this.syncItem.execute(record);
      }
    }

    const page = await this.catalogRepo.searchTitles(params);
    const attributions = new Set<string>();
    for (const item of page.items) {
      for (const attr of item.attributions) attributions.add(attr);
    }

    return {
      items: page.items,
      totalCount: page.totalCount,
      page: page.page,
      pageSize: page.pageSize,
      totalPages: page.totalPages,
      hasPrevPage: page.hasPrevPage,
      hasNextPage: page.hasNextPage,
      nextCursor: page.nextCursor,
      sources: [...sources],
      attributions: [...attributions],
      degradedSources,
    };
  }
}

@injectable()
export class GetTitleDetailUseCase {
  constructor(@inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository) {}

  async execute(titleId: string): Promise<TitleDetail> {
    const detail = await this.catalogRepo.getTitleDetailById(titleId);
    if (!detail || detail.isTombstoned) {
      throw new NotFoundError("Title", titleId);
    }
    return detail;
  }
}

@injectable()
export class GetTrendingTitlesUseCase {
  constructor(
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.CacheService) private readonly cache: CacheService,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async execute(params: { type?: TitleType; limit: number }): Promise<{
    items: TitleSummary[];
    attributions: string[];
    stale: boolean;
  }> {
    const cacheKey = `catalog:trending:${params.type ?? "ALL"}:${params.limit}`;
    const cached = await this.cache.get<TitleSummary[]>(cacheKey);
    const nowMs = this.clock.now().getTime();

    const hydrateCachedTitles = (items: TitleSummary[]): TitleSummary[] =>
      items.map((item) => ({
        ...item,
        releaseDate:
          item.releaseDate && !(item.releaseDate instanceof Date)
            ? new Date(item.releaseDate as unknown as string)
            : item.releaseDate,
      }));

    if (cached && cached.expiresAt > nowMs) {
      const hydrated = hydrateCachedTitles(cached.value);
      return {
        items: hydrated,
        attributions: collectAttributions(hydrated),
        stale: false,
      };
    }

    try {
      const items = await this.catalogRepo.getTrendingTitles(params);
      await this.cache.set(cacheKey, items, 300);
      return {
        items,
        attributions: collectAttributions(items),
        stale: false,
      };
    } catch (err) {
      if (cached) {
        const hydrated = hydrateCachedTitles(cached.value);
        return {
          items: hydrated,
          attributions: collectAttributions(hydrated),
          stale: true,
        };
      }
      throw err;
    }
  }
}

@injectable()
export class GetSeriesSeasonsUseCase {
  constructor(@inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository) {}

  async execute(titleId: string) {
    const result = await this.catalogRepo.getSeriesSeasons(titleId);
    if (!result) {
      throw new NotFoundError("Series", titleId);
    }
    return result;
  }
}

@injectable()
export class GetUpcomingEpisodesUseCase {
  constructor(
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async execute(params: { from?: string; days: number; limit: number }): Promise<{
    from: string;
    to: string;
    items: UpcomingEpisodeItem[];
  }> {
    const fromDate = params.from ? new Date(`${params.from}T00:00:00.000Z`) : this.clock.now();
    const toDate = new Date(fromDate.getTime() + params.days * 86_400_000);
    const items = await this.catalogRepo.getUpcomingEpisodes({
      fromDate,
      toDate,
      limit: params.limit,
    });
    return {
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      items,
    };
  }
}

@injectable()
export class AdminCatalogOpsUseCase {
  constructor(
    @inject(TYPES.CatalogProviderRegistry) private readonly registry: CatalogProviderRegistry,
    @inject(TYPES.ProviderOpsRepository) private readonly providerOps: ProviderOpsRepository,
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.RunProviderSyncUseCase) private readonly runSync: RunProviderSyncUseCase,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.AuthConfig) private readonly authConfig: AuthConfig,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  private assertAdmin(principal: AuthenticatedPrincipal) {
    assertHasRole(principal, ["ADMIN"]);
    assertAdminMfaPolicy(principal, this.authConfig.requireAdminMfa);
  }

  async getProvidersOverview(principal: AuthenticatedPrincipal) {
    this.assertAdmin(principal);
    const now = this.clock.now();
    const [configs, recentJobs, todayUsage] = await Promise.all([
      this.providerOps.listProviderConfigs(),
      this.providerOps.listRecentSyncJobs(10),
      this.providerOps.getTodayUsage(now),
    ]);
    return {
      health: this.registry.getAllHealthSnapshots(),
      configs,
      todayUsage,
      recentJobs,
    };
  }

  async triggerSync(
    principal: AuthenticatedPrincipal,
    input: RunProviderSyncInput,
    requestId: string | null,
  ): Promise<SyncJob> {
    this.assertAdmin(principal);
    const job = await this.runSync.execute(input);
    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "admin.catalog_sync",
      targetType: "SyncJob",
      targetId: job.id,
      requestId,
      metadata: {
        providerId: input.providerId,
        mode: input.mode,
        itemsProcessed: job.itemsProcessed,
        itemsCreated: job.itemsCreated,
        itemsUpdated: job.itemsUpdated,
      },
    });
    return job;
  }

  async listMergeReviews(
    principal: AuthenticatedPrincipal,
    limit = 50,
  ): Promise<CatalogMergeReview[]> {
    this.assertAdmin(principal);
    return this.catalogRepo.listPendingMergeReviews(limit);
  }

  async resolveMergeReview(
    principal: AuthenticatedPrincipal,
    reviewId: string,
    decision: Exclude<MergeReviewStatus, "PENDING">,
    requestId: string | null,
  ): Promise<CatalogMergeReview> {
    this.assertAdmin(principal);
    const resolved = await this.catalogRepo.resolveMergeReview({
      reviewId,
      decision,
      resolvedByUserId: principal.userId,
      resolvedAt: this.clock.now(),
    });
    if (!resolved) {
      throw new NotFoundError("CatalogMergeReview", reviewId);
    }
    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "admin.merge_review_resolved",
      targetType: "CatalogMergeReview",
      targetId: reviewId,
      requestId,
      metadata: { decision },
    });
    return resolved;
  }
}

function collectAttributions(items: readonly TitleSummary[]): string[] {
  const set = new Set<string>();
  for (const item of items) {
    for (const attr of item.attributions) set.add(attr);
  }
  return [...set];
}
