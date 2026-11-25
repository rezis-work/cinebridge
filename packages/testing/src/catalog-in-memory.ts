import { randomUUID } from "node:crypto";
import { injectable } from "inversify";
import type {
  CacheEntry,
  CacheService,
  CatalogRepository,
  CatalogSearchPage,
  CatalogSearchParams,
  NormalizedTitleInput,
  ProviderOpsRepository,
  UpcomingEpisodeItem,
  UpsertCatalogTitleResult,
} from "@cinebridge/application";
import {
  normalizeCatalogTitle,
  slugifyCatalogTitle,
  type CatalogMergeReview,
  type Credit,
  type ExistingTitleCandidate,
  type ExternalIdentifier,
  type FieldProvenance,
  type Genre,
  type LicensePolicy,
  type MediaAsset,
  type MergeReviewStatus,
  type Person,
  type ProviderConfig,
  type ProviderUsage,
  type Release,
  type Season,
  type SyncJob,
  type SyncJobStatus,
  type Title,
  type TitleDetail,
  type TitleSummary,
  type TitleType,
} from "@cinebridge/domain";

@injectable()
export class InMemoryCacheService implements CacheService {
  private readonly store = new Map<string, CacheEntry<unknown>>();

  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    return (this.store.get(key) as CacheEntry<T> | undefined) ?? null;
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const now = Date.now();
    this.store.set(key, {
      value,
      storedAt: now,
      expiresAt: now + ttlSeconds * 1000,
    });
  }
}

interface StoredTitleRecord {
  title: Title;
  genres: Genre[];
  externalIds: ExternalIdentifier[];
  provenance: FieldProvenance[];
  mediaAssets: MediaAsset[];
  releases: Release[];
  credits: Array<Credit & { person: Person }>;
  seasons: Season[];
}

@injectable()
export class InMemoryCatalogRepository implements CatalogRepository {
  public readonly titles = new Map<string, StoredTitleRecord>();
  public readonly mergeReviews = new Map<string, CatalogMergeReview>();
  private readonly genresBySlug = new Map<string, Genre>();
  private readonly peopleByExtKey = new Map<string, Person>();

  private getOrCreateGenre(name: string): Genre {
    const slug = normalizeCatalogTitle(name).replace(/\s+/g, "-") || "general";
    const existing = this.genresBySlug.get(slug);
    if (existing) return existing;
    const genre: Genre = { id: randomUUID(), slug, name };
    this.genresBySlug.set(slug, genre);
    return genre;
  }

  private toSummary(rec: StoredTitleRecord): TitleSummary {
    const poster = rec.mediaAssets.find((m) => m.kind === "POSTER")?.sourceUrl ?? null;
    const backdrop = rec.mediaAssets.find((m) => m.kind === "BACKDROP")?.sourceUrl ?? null;
    const attrs = new Set<string>([
      ...rec.provenance.map((p) => p.attributionText),
      ...rec.mediaAssets.map((m) => m.attributionText),
    ]);
    return {
      ...rec.title,
      genres: rec.genres,
      posterUrl: poster,
      backdropUrl: backdrop,
      attributions: [...attrs],
    };
  }

  async findTitleIdByExternalId(provider: string, externalId: string): Promise<string | null> {
    for (const rec of this.titles.values()) {
      if (
        rec.externalIds.some(
          (e) => e.provider === provider && e.entityType === "TITLE" && e.externalId === externalId,
        )
      ) {
        return rec.title.id;
      }
    }
    return null;
  }

  async findDeduplicationCandidates(input: {
    type: TitleType;
    canonicalTitle: string;
    crosswalkIds: Array<{ provider: string; externalId: string }>;
  }): Promise<ExistingTitleCandidate[]> {
    const normalized = normalizeCatalogTitle(input.canonicalTitle);
    const results: ExistingTitleCandidate[] = [];

    for (const rec of this.titles.values()) {
      if (rec.title.isTombstoned) continue;
      const crosswalkHit = input.crosswalkIds.some((ref) =>
        rec.externalIds.some(
          (ext) => ext.provider === ref.provider && ext.externalId === ref.externalId,
        ),
      );
      const nameHit =
        rec.title.type === input.type &&
        (normalizeCatalogTitle(rec.title.canonicalTitle) === normalized ||
          (rec.title.originalTitle &&
            normalizeCatalogTitle(rec.title.originalTitle) === normalized));

      if (crosswalkHit || nameHit) {
        results.push({
          id: rec.title.id,
          type: rec.title.type,
          canonicalTitle: rec.title.canonicalTitle,
          originalTitle: rec.title.originalTitle,
          aliases: rec.title.aliases,
          releaseYear: rec.title.releaseYear,
          runtimeMinutes: rec.title.runtimeMinutes,
          externalIds: rec.externalIds.map((e) => ({
            provider: e.provider,
            externalId: e.externalId,
          })),
        });
      }
    }
    return results;
  }

  async upsertCanonicalTitle(
    input: NormalizedTitleInput,
    existingTitleId: string | null,
    now: Date,
  ): Promise<UpsertCatalogTitleResult> {
    const existing = existingTitleId ? this.titles.get(existingTitleId) : undefined;
    const action: "created" | "updated" = existing ? "updated" : "created";
    const titleId = existing ? existing.title.id : randomUUID();

    const rec: StoredTitleRecord = existing ?? {
      title: {
        id: titleId,
        type: input.type,
        canonicalTitle: input.canonicalTitle,
        originalTitle: input.originalTitle ?? null,
        slug: slugifyCatalogTitle(input.canonicalTitle, input.releaseYear, randomUUID().slice(0, 4)),
        overview: input.overview,
        releaseYear: input.releaseYear,
        releaseDate: input.releaseDate,
        runtimeMinutes: input.runtimeMinutes,
        status: input.status,
        originalLanguage: input.originalLanguage,
        originCountries: [...input.originCountries],
        aliases: [...input.aliases],
        popularityScore: input.popularityScore,
        seriesStatus: input.seriesStatus ?? null,
        networkName: input.networkName ?? null,
        isTombstoned: false,
        tombstonedAt: null,
        tombstoneReason: null,
        mergedIntoTitleId: null,
        createdAt: now,
        updatedAt: now,
      },
      genres: [],
      externalIds: [],
      provenance: [],
      mediaAssets: [],
      releases: [],
      credits: [],
      seasons: [],
    };

    if (existing) {
      rec.title.overview = input.overview ?? rec.title.overview;
      rec.title.runtimeMinutes = input.runtimeMinutes ?? rec.title.runtimeMinutes;
      rec.title.popularityScore = Math.max(rec.title.popularityScore, input.popularityScore);
      rec.title.updatedAt = now;
    }

    // External IDs
    const refs = [
      { provider: input.provider, externalId: input.externalId, rawUrl: input.rawUrl ?? null },
      ...input.crosswalkIds.map((c) => ({ ...c, rawUrl: null })),
    ];
    for (const ref of refs) {
      if (
        !rec.externalIds.some(
          (e) => e.provider === ref.provider && e.externalId === ref.externalId,
        )
      ) {
        rec.externalIds.push({
          id: randomUUID(),
          provider: ref.provider,
          entityType: "TITLE",
          externalId: ref.externalId,
          canonicalEntityId: titleId,
          titleId,
          personId: null,
          rawUrl: ref.rawUrl,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    // Genres
    for (const gName of input.genres) {
      const genre = this.getOrCreateGenre(gName);
      if (!rec.genres.some((g) => g.id === genre.id)) {
        rec.genres.push(genre);
      }
    }

    // Provenance
    const redistributableSet = new Set(input.redistributableFields);
    for (const fieldName of ["canonicalTitle", "overview", "releaseDate", "runtimeMinutes", "genres"]) {
      const idx = rec.provenance.findIndex((p) => p.fieldName === fieldName);
      const entry: FieldProvenance = {
        id: idx >= 0 ? rec.provenance[idx]!.id : randomUUID(),
        entityType: "TITLE",
        entityId: titleId,
        fieldName,
        provider: input.provider,
        licensePolicy: input.licensePolicy,
        attributionText: input.attributionText,
        redistributable: redistributableSet.has(fieldName),
        sourceUpdatedAt: input.sourceUpdatedAt ?? null,
        fetchedAt: now,
      };
      if (idx >= 0) rec.provenance[idx] = entry;
      else rec.provenance.push(entry);
    }

    // Media assets
    for (const asset of input.mediaAssets) {
      if (!rec.mediaAssets.some((m) => m.provider === input.provider && m.sourceUrl === asset.sourceUrl)) {
        rec.mediaAssets.push({
          id: randomUUID(),
          titleId,
          personId: null,
          kind: asset.kind,
          provider: input.provider,
          sourceUrl: asset.sourceUrl,
          width: asset.width ?? null,
          height: asset.height ?? null,
          language: asset.language ?? null,
          licensePolicy: input.licensePolicy,
          attributionText: input.attributionText,
          redistributable: asset.redistributable ?? false,
        });
      }
    }

    // Releases
    for (const rel of input.releases) {
      if (
        !rec.releases.some(
          (r) =>
            r.countryCode === rel.countryCode &&
            r.releaseType === rel.releaseType &&
            r.provider === input.provider,
        )
      ) {
        rec.releases.push({
          id: randomUUID(),
          titleId,
          countryCode: rel.countryCode,
          releaseDate: rel.releaseDate,
          certification: rel.certification,
          releaseType: rel.releaseType,
          provider: input.provider,
        });
      }
    }

    // Credits
    for (const cr of input.credits) {
      const pKey = `${input.provider}:${cr.personExternalId}`;
      let person = this.peopleByExtKey.get(pKey);
      if (!person) {
        person = {
          id: randomUUID(),
          canonicalName: cr.canonicalName,
          knownForDepartment: cr.knownForDepartment ?? null,
          biography: null,
          birthDate: null,
          profileImageUrl: cr.profileImageUrl ?? null,
          aliases: [],
          createdAt: now,
          updatedAt: now,
        };
        this.peopleByExtKey.set(pKey, person);
      }
      if (
        !rec.credits.some(
          (c) =>
            c.personId === person!.id &&
            c.department === cr.department &&
            c.roleName === cr.roleName,
        )
      ) {
        rec.credits.push({
          id: randomUUID(),
          titleId,
          personId: person.id,
          department: cr.department,
          roleName: cr.roleName,
          characterName: cr.characterName ?? null,
          billingOrder: cr.billingOrder ?? null,
          person,
        });
      }
    }

    // Seasons & episodes
    for (const sInput of input.seasons ?? []) {
      let season = rec.seasons.find((s) => s.seasonNumber === sInput.seasonNumber);
      if (!season) {
        season = {
          id: randomUUID(),
          titleId,
          seasonNumber: sInput.seasonNumber,
          name: sInput.name,
          overview: sInput.overview,
          airDate: sInput.airDate,
          episodeCount: sInput.episodeCount,
          posterUrl: sInput.posterUrl,
          episodes: [],
        };
        rec.seasons.push(season);
      }
      season.episodes = season.episodes ?? [];
      for (const ep of sInput.episodes) {
        if (!season.episodes.some((e) => e.episodeNumber === ep.episodeNumber)) {
          season.episodes.push({
            id: randomUUID(),
            seasonId: season.id,
            titleId,
            episodeNumber: ep.episodeNumber,
            name: ep.name,
            overview: ep.overview,
            airDate: ep.airDate,
            runtimeMinutes: ep.runtimeMinutes,
            isSpecial: ep.isSpecial,
            stillUrl: ep.stillUrl,
          });
        }
      }
    }

    this.titles.set(titleId, rec);
    return { titleId, action };
  }

  async createMergeReview(input: {
    provider: string;
    externalId: string;
    candidateTitleId: string;
    incomingTitle: string;
    incomingYear: number | null;
    incomingRuntime: number | null;
    confidenceScore: number;
    reason: string;
  }): Promise<CatalogMergeReview> {
    const existing = [...this.mergeReviews.values()].find(
      (r) =>
        r.provider === input.provider &&
        r.externalId === input.externalId &&
        r.candidateTitleId === input.candidateTitleId,
    );
    if (existing) return existing;
    const review: CatalogMergeReview = {
      id: randomUUID(),
      ...input,
      status: "PENDING",
      resolvedByUserId: null,
      resolvedAt: null,
      createdAt: new Date(),
    };
    this.mergeReviews.set(review.id, review);
    return review;
  }

  async listPendingMergeReviews(limit: number): Promise<CatalogMergeReview[]> {
    return [...this.mergeReviews.values()]
      .filter((r) => r.status === "PENDING")
      .slice(0, limit);
  }

  async resolveMergeReview(input: {
    reviewId: string;
    decision: Exclude<MergeReviewStatus, "PENDING">;
    resolvedByUserId: string;
    resolvedAt: Date;
  }): Promise<CatalogMergeReview | null> {
    const rec = this.mergeReviews.get(input.reviewId);
    if (!rec) return null;
    rec.status = input.decision;
    rec.resolvedByUserId = input.resolvedByUserId;
    rec.resolvedAt = input.resolvedAt;
    return rec;
  }

  async searchTitles(params: CatalogSearchParams): Promise<CatalogSearchPage> {
    const q = params.q?.trim().toLowerCase();
    let list = [...this.titles.values()].filter((r) => !r.title.isTombstoned);

    if (q) {
      list = list.filter(
        (r) =>
          r.title.canonicalTitle.toLowerCase().includes(q) ||
          (r.title.overview ?? "").toLowerCase().includes(q) ||
          r.title.aliases.some((a) => a.toLowerCase().includes(q)),
      );
    }
    if (params.type) list = list.filter((r) => r.title.type === params.type);
    if (params.yearFrom !== undefined) {
      list = list.filter((r) => (r.title.releaseYear ?? 0) >= params.yearFrom!);
    }
    if (params.yearTo !== undefined) {
      list = list.filter((r) => (r.title.releaseYear ?? 9999) <= params.yearTo!);
    }
    if (params.runtimeMin !== undefined) {
      list = list.filter((r) => (r.title.runtimeMinutes ?? 0) >= params.runtimeMin!);
    }
    if (params.runtimeMax !== undefined) {
      list = list.filter((r) => (r.title.runtimeMinutes ?? 9999) <= params.runtimeMax!);
    }
    if (params.country) {
      const cc = params.country.toUpperCase();
      list = list.filter((r) => r.title.originCountries.includes(cc));
    }
    if (params.language) {
      const lang = params.language.toLowerCase();
      list = list.filter((r) => r.title.originalLanguage?.toLowerCase() === lang);
    }
    if (params.status) {
      const st = params.status.toLowerCase();
      list = list.filter(
        (r) =>
          r.title.status?.toLowerCase() === st || r.title.seriesStatus?.toLowerCase() === st,
      );
    }
    const genreFilters = [
      ...(params.genre ? [params.genre] : []),
      ...(params.genres ?? []),
    ]
      .map((g) => normalizeCatalogTitle(g).replace(/\s+/g, "-"))
      .filter(Boolean);
    for (const gSlug of genreFilters) {
      list = list.filter((r) => r.genres.some((g) => g.slug === gSlug));
    }

    const sort = params.sort ?? "popularity";
    list.sort((a, b) => {
      switch (sort) {
        case "newest":
          return (b.title.releaseYear ?? -1) - (a.title.releaseYear ?? -1);
        case "oldest":
          return (a.title.releaseYear ?? 9999) - (b.title.releaseYear ?? 9999);
        case "title_asc":
          return a.title.canonicalTitle.localeCompare(b.title.canonicalTitle);
        case "title_desc":
          return b.title.canonicalTitle.localeCompare(a.title.canonicalTitle);
        case "runtime_asc":
          return (a.title.runtimeMinutes ?? 9999) - (b.title.runtimeMinutes ?? 9999);
        case "runtime_desc":
          return (b.title.runtimeMinutes ?? -1) - (a.title.runtimeMinutes ?? -1);
        default:
          return b.title.popularityScore - a.title.popularityScore;
      }
    });

    const totalCount = list.length;
    const offset =
      params.page !== undefined
        ? Math.max(0, (params.page - 1) * params.limit)
        : params.cursor
          ? Number.parseInt(params.cursor, 10) || 0
          : 0;
    const currentPage = params.page ?? Math.floor(offset / params.limit) + 1;
    const sliced = list.slice(offset, offset + params.limit + 1);
    const hasMore = sliced.length > params.limit;
    const totalPages = Math.max(1, Math.ceil(totalCount / params.limit));

    return {
      items: sliced.slice(0, params.limit).map((r) => this.toSummary(r)),
      totalCount,
      page: currentPage,
      pageSize: params.limit,
      totalPages,
      hasPrevPage: currentPage > 1,
      hasNextPage: hasMore,
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async getCatalogFacets() {
    const active = [...this.titles.values()].filter((r) => !r.title.isTombstoned);
    const genreCounts = new Map<string, { slug: string; name: string; count: number }>();
    const langCounts = new Map<string, number>();
    let minYear: number | null = null;
    let maxYear: number | null = null;

    for (const r of active) {
      for (const g of r.genres) {
        const prev = genreCounts.get(g.slug);
        genreCounts.set(g.slug, { slug: g.slug, name: g.name, count: (prev?.count ?? 0) + 1 });
      }
      if (r.title.originalLanguage) {
        const code = r.title.originalLanguage.toLowerCase();
        langCounts.set(code, (langCounts.get(code) ?? 0) + 1);
      }
      if (r.title.releaseYear !== null) {
        minYear = minYear === null ? r.title.releaseYear : Math.min(minYear, r.title.releaseYear);
        maxYear = maxYear === null ? r.title.releaseYear : Math.max(maxYear, r.title.releaseYear);
      }
    }

    return {
      totalTitles: active.length,
      moviesCount: active.filter((r) => r.title.type === "MOVIE").length,
      seriesCount: active.filter((r) => r.title.type === "SERIES").length,
      genres: [...genreCounts.values()].sort((a, b) => b.count - a.count),
      languages: [...langCounts.entries()]
        .map(([code, count]) => ({ code, count }))
        .sort((a, b) => b.count - a.count),
      yearRange: { min: minYear, max: maxYear },
    };
  }

  async getTrendingTitles(params: { type?: TitleType; limit: number }): Promise<TitleSummary[]> {
    return (await this.searchTitles({ type: params.type, limit: params.limit })).items;
  }

  async getTitleDetailById(titleId: string): Promise<TitleDetail | null> {
    const rec = this.titles.get(titleId);
    if (!rec) return null;
    const summary = this.toSummary(rec);
    return {
      ...summary,
      credits: rec.credits,
      releases: rec.releases,
      mediaAssets: rec.mediaAssets,
      externalIdentifiers: rec.externalIds,
      provenance: rec.provenance,
      relatedTitles: [],
    };
  }

  async getSeriesSeasons(titleId: string): Promise<{ seriesId: string; seasons: Season[] } | null> {
    const rec = this.titles.get(titleId);
    if (!rec || rec.title.type !== "SERIES" || rec.title.isTombstoned) return null;
    return { seriesId: rec.title.id, seasons: rec.seasons };
  }

  async getUpcomingEpisodes(params: {
    fromDate: Date;
    toDate: Date;
    limit: number;
  }): Promise<UpcomingEpisodeItem[]> {
    const items: UpcomingEpisodeItem[] = [];
    for (const rec of this.titles.values()) {
      if (rec.title.isTombstoned) continue;
      const poster = rec.mediaAssets.find((m) => m.kind === "POSTER")?.sourceUrl ?? null;
      for (const s of rec.seasons) {
        for (const ep of s.episodes ?? []) {
          if (ep.airDate && ep.airDate >= params.fromDate && ep.airDate <= params.toDate) {
            items.push({
              episode: ep,
              seasonNumber: s.seasonNumber,
              series: {
                id: rec.title.id,
                canonicalTitle: rec.title.canonicalTitle,
                slug: rec.title.slug,
                posterUrl: poster,
                networkName: rec.title.networkName,
              },
            });
          }
        }
      }
    }
    items.sort(
      (a, b) => (a.episode.airDate?.getTime() ?? 0) - (b.episode.airDate?.getTime() ?? 0),
    );
    return items.slice(0, params.limit);
  }

  async tombstoneByProvider(provider: string, reason: string, now: Date): Promise<number> {
    let count = 0;
    for (const rec of this.titles.values()) {
      if (rec.externalIds.some((e) => e.provider === provider)) {
        rec.title.isTombstoned = true;
        rec.title.tombstonedAt = now;
        rec.title.tombstoneReason = reason;
        count += 1;
      }
    }
    return count;
  }
}

@injectable()
export class InMemoryProviderOpsRepository implements ProviderOpsRepository {
  public readonly configs = new Map<string, ProviderConfig>();
  public readonly jobs = new Map<string, SyncJob>();
  public readonly usage = new Map<string, ProviderUsage>();

  async upsertProviderConfig(input: {
    providerId: string;
    displayName: string;
    enabled: boolean;
    commercialAllowed: boolean;
    attributionText: string;
    licensePolicy: LicensePolicy;
    dailyQuotaLimit: number;
    cacheTtlSeconds: number;
  }): Promise<ProviderConfig> {
    const existing = this.configs.get(input.providerId);
    const config: ProviderConfig = {
      id: existing?.id ?? randomUUID(),
      ...input,
      updatedAt: new Date(),
    };
    this.configs.set(input.providerId, config);
    return config;
  }

  async listProviderConfigs(): Promise<ProviderConfig[]> {
    return [...this.configs.values()];
  }

  async createSyncJob(input: {
    providerId: string;
    jobType: string;
    checkpoint?: string | null;
    startedAt: Date;
  }): Promise<SyncJob> {
    const job: SyncJob = {
      id: randomUUID(),
      providerId: input.providerId,
      jobType: input.jobType,
      status: "RUNNING",
      checkpoint: input.checkpoint ?? null,
      itemsProcessed: 0,
      itemsCreated: 0,
      itemsUpdated: 0,
      duplicatesSkipped: 0,
      reviewsQueued: 0,
      startedAt: input.startedAt,
      finishedAt: null,
      errorMessage: null,
      createdAt: input.startedAt,
    };
    this.jobs.set(job.id, job);
    return job;
  }

  async finishSyncJob(input: {
    jobId: string;
    status: Extract<SyncJobStatus, "COMPLETED" | "FAILED">;
    checkpoint?: string | null;
    itemsProcessed: number;
    itemsCreated: number;
    itemsUpdated: number;
    duplicatesSkipped: number;
    reviewsQueued: number;
    finishedAt: Date;
    errorMessage?: string | null;
  }): Promise<SyncJob> {
    const job = this.jobs.get(input.jobId);
    if (!job) throw new Error(`SyncJob ${input.jobId} not found`);
    job.status = input.status;
    job.checkpoint = input.checkpoint ?? job.checkpoint;
    job.itemsProcessed = input.itemsProcessed;
    job.itemsCreated = input.itemsCreated;
    job.itemsUpdated = input.itemsUpdated;
    job.duplicatesSkipped = input.duplicatesSkipped;
    job.reviewsQueued = input.reviewsQueued;
    job.finishedAt = input.finishedAt;
    job.errorMessage = input.errorMessage ?? null;
    return job;
  }

  async listRecentSyncJobs(limit: number): Promise<SyncJob[]> {
    return [...this.jobs.values()]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  async incrementUsage(input: {
    providerId: string;
    usageDate: Date;
    requests?: number;
    errors?: number;
    cacheHits?: number;
  }): Promise<ProviderUsage> {
    const dayKey = input.usageDate.toISOString().slice(0, 10);
    const key = `${input.providerId}:${dayKey}`;
    const existing = this.usage.get(key) ?? {
      id: randomUUID(),
      providerId: input.providerId,
      usageDate: new Date(`${dayKey}T00:00:00.000Z`),
      requestCount: 0,
      errorCount: 0,
      cacheHitCount: 0,
    };
    existing.requestCount += input.requests ?? 0;
    existing.errorCount += input.errors ?? 0;
    existing.cacheHitCount += input.cacheHits ?? 0;
    this.usage.set(key, existing);
    return existing;
  }

  async getTodayUsage(usageDate: Date): Promise<ProviderUsage[]> {
    const dayKey = usageDate.toISOString().slice(0, 10);
    return [...this.usage.values()].filter((u) => u.usageDate.toISOString().slice(0, 10) === dayKey);
  }
}
