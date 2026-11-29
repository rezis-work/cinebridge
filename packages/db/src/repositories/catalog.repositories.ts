import { randomUUID } from "node:crypto";
import { inject, injectable } from "inversify";
import { Prisma, type PrismaClient } from "@prisma/client";
import type {
  CalendarFeedResult,
  CalendarReleaseItem,
  CatalogFacets,
  CatalogRepository,
  CatalogSearchPage,
  CatalogSearchParams,
  NormalizedTitleInput,
  PeopleSearchPage,
  PeopleSearchParams,
  ProviderOpsRepository,
  UpcomingEpisodeItem,
  UpdatePersonMetadataInput,
  UpsertCatalogTitleResult,
} from "@cinebridge/application";
import {
  normalizeCatalogTitle,
  slugifyCatalogTitle,
  type CatalogMergeReview,
  type ExistingTitleCandidate,
  type LicensePolicy,
  type MergeReviewStatus,
  type PersonDetail,
  type ProviderConfig,
  type ProviderUsage,
  type Season,
  type SyncJob,
  type SyncJobStatus,
  type TitleDetail,
  type TitleSummary,
  type TitleType,
} from "@cinebridge/domain";
import { DB_TYPES } from "../client.js";

function toGenreSlug(name: string): string {
  return normalizeCatalogTitle(name).replace(/\s+/g, "-") || "general";
}

function toUtcDateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

type TitleSummaryRow = Prisma.TitleGetPayload<{
  include: {
    genres: { include: { genre: true } };
    mediaAssets: true;
  };
}>;

function mapTitleSummary(row: TitleSummaryRow, attributions: string[]): TitleSummary {
  const poster = row.mediaAssets.find((m) => m.kind === "POSTER")?.sourceUrl ?? null;
  const backdrop = row.mediaAssets.find((m) => m.kind === "BACKDROP")?.sourceUrl ?? null;
  const mediaAttrs = row.mediaAssets.map((m) => m.attributionText);
  const uniqueAttrs = [...new Set([...attributions, ...mediaAttrs])];

  return {
    id: row.id,
    type: row.type,
    canonicalTitle: row.canonicalTitle,
    originalTitle: row.originalTitle,
    slug: row.slug,
    overview: row.overview,
    releaseYear: row.releaseYear,
    releaseDate: row.releaseDate,
    runtimeMinutes: row.runtimeMinutes,
    status: row.status,
    originalLanguage: row.originalLanguage,
    originCountries: row.originCountries,
    aliases: row.aliases,
    popularityScore: row.popularityScore,
    seriesStatus: row.seriesStatus,
    networkName: row.networkName,
    isTombstoned: row.isTombstoned,
    tombstonedAt: row.tombstonedAt,
    tombstoneReason: row.tombstoneReason,
    mergedIntoTitleId: row.mergedIntoTitleId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    genres: row.genres.map((tg) => ({
      id: tg.genre.id,
      slug: tg.genre.slug,
      name: tg.genre.name,
    })),
    posterUrl: poster,
    backdropUrl: backdrop,
    attributions: uniqueAttrs,
  };
}

@injectable()
export class PrismaCatalogRepository implements CatalogRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async findTitleIdByExternalId(provider: string, externalId: string): Promise<string | null> {
    const row = await this.prisma.externalIdentifier.findUnique({
      where: {
        provider_entityType_externalId: {
          provider,
          entityType: "TITLE",
          externalId,
        },
      },
      select: { titleId: true, canonicalEntityId: true },
    });
    return row?.titleId ?? row?.canonicalEntityId ?? null;
  }

  async findDeduplicationCandidates(input: {
    type: TitleType;
    canonicalTitle: string;
    crosswalkIds: Array<{ provider: string; externalId: string }>;
  }): Promise<ExistingTitleCandidate[]> {
    const candidateIds = new Set<string>();

    if (input.crosswalkIds.length > 0) {
      const matchedExt = await this.prisma.externalIdentifier.findMany({
        where: {
          entityType: "TITLE",
          OR: input.crosswalkIds.map((ref) => ({
            provider: ref.provider,
            externalId: ref.externalId,
          })),
        },
        select: { titleId: true },
      });
      for (const m of matchedExt) {
        if (m.titleId) candidateIds.add(m.titleId);
      }
    }

    const byName = await this.prisma.title.findMany({
      where: {
        type: input.type,
        isTombstoned: false,
        OR: [
          { canonicalTitle: { equals: input.canonicalTitle, mode: "insensitive" } },
          { originalTitle: { equals: input.canonicalTitle, mode: "insensitive" } },
        ],
      },
      select: { id: true },
      take: 20,
    });
    for (const row of byName) candidateIds.add(row.id);

    if (candidateIds.size === 0) return [];

    const rows = await this.prisma.title.findMany({
      where: { id: { in: [...candidateIds] }, isTombstoned: false },
      include: { externalIdentifiers: true },
    });

    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      canonicalTitle: row.canonicalTitle,
      originalTitle: row.originalTitle,
      aliases: row.aliases,
      releaseYear: row.releaseYear,
      runtimeMinutes: row.runtimeMinutes,
      externalIds: row.externalIdentifiers.map((ext) => ({
        provider: ext.provider,
        externalId: ext.externalId,
      })),
    }));
  }

  async upsertCanonicalTitle(
    input: NormalizedTitleInput,
    existingTitleId: string | null,
    now: Date,
  ): Promise<UpsertCatalogTitleResult> {
    return this.prisma.$transaction(async (tx) => {
      let titleId = existingTitleId;
      let action: "created" | "updated" = "updated";

      if (titleId) {
        const existing = await tx.title.findUnique({ where: { id: titleId } });
        if (!existing) {
          titleId = null;
        } else {
          const mergedAliases = [...new Set([...existing.aliases, ...input.aliases])];
          const mergedCountries = [
            ...new Set([...existing.originCountries, ...input.originCountries]),
          ];
          await tx.title.update({
            where: { id: titleId },
            data: {
              canonicalTitle: existing.canonicalTitle || input.canonicalTitle,
              originalTitle: existing.originalTitle ?? input.originalTitle ?? null,
              overview: input.overview ?? existing.overview,
              releaseYear: existing.releaseYear ?? input.releaseYear,
              releaseDate: existing.releaseDate ?? input.releaseDate,
              runtimeMinutes: input.runtimeMinutes ?? existing.runtimeMinutes,
              status: input.status ?? existing.status,
              originalLanguage: existing.originalLanguage ?? input.originalLanguage,
              originCountries: mergedCountries,
              aliases: mergedAliases,
              popularityScore: Math.max(existing.popularityScore, input.popularityScore),
              seriesStatus: input.seriesStatus ?? existing.seriesStatus,
              networkName: input.networkName ?? existing.networkName,
            },
          });
        }
      }

      if (!titleId) {
        action = "created";
        const baseSlug = slugifyCatalogTitle(input.canonicalTitle, input.releaseYear);
        const slugTaken = await tx.title.count({ where: { slug: baseSlug } });
        const slug =
          slugTaken > 0
            ? slugifyCatalogTitle(input.canonicalTitle, input.releaseYear, randomUUID().slice(0, 6))
            : baseSlug;

        const created = await tx.title.create({
          data: {
            type: input.type,
            canonicalTitle: input.canonicalTitle,
            originalTitle: input.originalTitle ?? null,
            slug,
            overview: input.overview,
            releaseYear: input.releaseYear,
            releaseDate: input.releaseDate,
            runtimeMinutes: input.runtimeMinutes,
            status: input.status,
            originalLanguage: input.originalLanguage,
            originCountries: input.originCountries,
            aliases: input.aliases,
            popularityScore: input.popularityScore,
            seriesStatus: input.seriesStatus ?? null,
            networkName: input.networkName ?? null,
          },
        });
        titleId = created.id;
      }

      // External identifiers (primary + crosswalks)
      const allRefs = [
        { provider: input.provider, externalId: input.externalId, rawUrl: input.rawUrl ?? null },
        ...input.crosswalkIds
          .filter((c) => !(c.provider === input.provider && c.externalId === input.externalId))
          .map((c) => ({ provider: c.provider, externalId: c.externalId, rawUrl: null })),
      ];

      for (const ref of allRefs) {
        await tx.externalIdentifier.upsert({
          where: {
            provider_entityType_externalId: {
              provider: ref.provider,
              entityType: "TITLE",
              externalId: ref.externalId,
            },
          },
          update: {
            canonicalEntityId: titleId,
            titleId,
            ...(ref.rawUrl ? { rawUrl: ref.rawUrl } : {}),
          },
          create: {
            provider: ref.provider,
            entityType: "TITLE",
            externalId: ref.externalId,
            canonicalEntityId: titleId,
            titleId,
            rawUrl: ref.rawUrl,
          },
        });
      }

      // Genres
      for (const genreName of input.genres) {
        const trimmed = genreName.trim();
        if (!trimmed) continue;
        const slug = toGenreSlug(trimmed);
        const genre = await tx.genre.upsert({
          where: { slug },
          update: { name: trimmed },
          create: { slug, name: trimmed },
        });
        await tx.titleGenre.upsert({
          where: { titleId_genreId: { titleId, genreId: genre.id } },
          update: {},
          create: { titleId, genreId: genre.id },
        });
      }

      // Field provenance (strictly tracks license policy & redistributable flag)
      const trackedFields = [
        "canonicalTitle",
        "overview",
        "releaseDate",
        "runtimeMinutes",
        "genres",
        "mediaAssets",
      ];
      const redistributableSet = new Set(input.redistributableFields);
      for (const fieldName of trackedFields) {
        await tx.fieldProvenance.upsert({
          where: {
            entityType_entityId_fieldName: {
              entityType: "TITLE",
              entityId: titleId,
              fieldName,
            },
          },
          update: {
            provider: input.provider,
            licensePolicy: input.licensePolicy,
            attributionText: input.attributionText,
            redistributable: redistributableSet.has(fieldName),
            sourceUpdatedAt: input.sourceUpdatedAt ?? null,
            fetchedAt: now,
          },
          create: {
            entityType: "TITLE",
            entityId: titleId,
            fieldName,
            provider: input.provider,
            licensePolicy: input.licensePolicy,
            attributionText: input.attributionText,
            redistributable: redistributableSet.has(fieldName),
            sourceUpdatedAt: input.sourceUpdatedAt ?? null,
            fetchedAt: now,
          },
        });
      }

      // Media assets
      for (const asset of input.mediaAssets) {
        await tx.mediaAsset.upsert({
          where: {
            provider_sourceUrl: {
              provider: input.provider,
              sourceUrl: asset.sourceUrl,
            },
          },
          update: {
            titleId,
            kind: asset.kind,
            licensePolicy: input.licensePolicy,
            attributionText: input.attributionText,
            redistributable: asset.redistributable ?? false,
          },
          create: {
            titleId,
            kind: asset.kind,
            provider: input.provider,
            sourceUrl: asset.sourceUrl,
            width: asset.width ?? null,
            height: asset.height ?? null,
            language: asset.language ?? null,
            licensePolicy: input.licensePolicy,
            attributionText: input.attributionText,
            redistributable: asset.redistributable ?? false,
          },
        });
      }

      // Regional releases
      for (const rel of input.releases) {
        await tx.release.upsert({
          where: {
            titleId_countryCode_releaseType_provider: {
              titleId,
              countryCode: rel.countryCode,
              releaseType: rel.releaseType,
              provider: input.provider,
            },
          },
          update: {
            releaseDate: rel.releaseDate,
            certification: rel.certification,
          },
          create: {
            titleId,
            countryCode: rel.countryCode,
            releaseDate: rel.releaseDate,
            certification: rel.certification,
            releaseType: rel.releaseType,
            provider: input.provider,
          },
        });
      }

      // Credits & People (idempotent by ExternalIdentifier)
      for (const credit of input.credits) {
        const existingPersonExt = await tx.externalIdentifier.findUnique({
          where: {
            provider_entityType_externalId: {
              provider: input.provider,
              entityType: "PERSON",
              externalId: credit.personExternalId,
            },
          },
          select: { personId: true },
        });

        let personId = existingPersonExt?.personId ?? null;
        if (!personId) {
          const person = await tx.person.create({
            data: {
              canonicalName: credit.canonicalName,
              knownForDepartment: credit.knownForDepartment ?? null,
              profileImageUrl: credit.profileImageUrl ?? null,
            },
          });
          personId = person.id;
          await tx.externalIdentifier.create({
            data: {
              provider: input.provider,
              entityType: "PERSON",
              externalId: credit.personExternalId,
              canonicalEntityId: personId,
              personId,
            },
          });
        }

        await tx.credit.upsert({
          where: {
            titleId_personId_department_roleName: {
              titleId,
              personId,
              department: credit.department,
              roleName: credit.roleName,
            },
          },
          update: {
            characterName: credit.characterName ?? null,
            billingOrder: credit.billingOrder ?? null,
          },
          create: {
            titleId,
            personId,
            department: credit.department,
            roleName: credit.roleName,
            characterName: credit.characterName ?? null,
            billingOrder: credit.billingOrder ?? null,
          },
        });
      }

      // Seasons & Episodes (for SERIES)
      for (const seasonInput of input.seasons ?? []) {
        const season = await tx.season.upsert({
          where: {
            titleId_seasonNumber: {
              titleId,
              seasonNumber: seasonInput.seasonNumber,
            },
          },
          update: {
            name: seasonInput.name,
            overview: seasonInput.overview,
            airDate: seasonInput.airDate,
            episodeCount: seasonInput.episodeCount,
            posterUrl: seasonInput.posterUrl,
          },
          create: {
            titleId,
            seasonNumber: seasonInput.seasonNumber,
            name: seasonInput.name,
            overview: seasonInput.overview,
            airDate: seasonInput.airDate,
            episodeCount: seasonInput.episodeCount,
            posterUrl: seasonInput.posterUrl,
          },
        });

        for (const ep of seasonInput.episodes) {
          await tx.episode.upsert({
            where: {
              seasonId_episodeNumber: {
                seasonId: season.id,
                episodeNumber: ep.episodeNumber,
              },
            },
            update: {
              name: ep.name,
              overview: ep.overview,
              airDate: ep.airDate,
              runtimeMinutes: ep.runtimeMinutes,
              isSpecial: ep.isSpecial,
              stillUrl: ep.stillUrl,
            },
            create: {
              seasonId: season.id,
              titleId,
              episodeNumber: ep.episodeNumber,
              name: ep.name,
              overview: ep.overview,
              airDate: ep.airDate,
              runtimeMinutes: ep.runtimeMinutes,
              isSpecial: ep.isSpecial,
              stillUrl: ep.stillUrl,
            },
          });
        }
      }

      return { titleId, action };
    });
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
    return this.prisma.catalogMergeReview.upsert({
      where: {
        provider_externalId_candidateTitleId: {
          provider: input.provider,
          externalId: input.externalId,
          candidateTitleId: input.candidateTitleId,
        },
      },
      update: {
        confidenceScore: input.confidenceScore,
        reason: input.reason,
      },
      create: {
        provider: input.provider,
        externalId: input.externalId,
        candidateTitleId: input.candidateTitleId,
        incomingTitle: input.incomingTitle,
        incomingYear: input.incomingYear,
        incomingRuntime: input.incomingRuntime,
        confidenceScore: input.confidenceScore,
        reason: input.reason,
      },
    });
  }

  async listPendingMergeReviews(limit: number): Promise<CatalogMergeReview[]> {
    return this.prisma.catalogMergeReview.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  async resolveMergeReview(input: {
    reviewId: string;
    decision: Exclude<MergeReviewStatus, "PENDING">;
    resolvedByUserId: string;
    resolvedAt: Date;
  }): Promise<CatalogMergeReview | null> {
    const existing = await this.prisma.catalogMergeReview.findUnique({
      where: { id: input.reviewId },
    });
    if (!existing) return null;

    return this.prisma.catalogMergeReview.update({
      where: { id: input.reviewId },
      data: {
        status: input.decision,
        resolvedByUserId: input.resolvedByUserId,
        resolvedAt: input.resolvedAt,
      },
    });
  }

  private async loadAttributionsMap(titleIds: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (titleIds.length === 0) return map;

    const rows = await this.prisma.fieldProvenance.findMany({
      where: { entityType: "TITLE", entityId: { in: titleIds } },
      select: { entityId: true, attributionText: true },
    });

    for (const r of rows) {
      const set = new Set(map.get(r.entityId) ?? []);
      set.add(r.attributionText);
      map.set(r.entityId, [...set]);
    }
    return map;
  }

  async searchTitles(params: CatalogSearchParams): Promise<CatalogSearchPage> {
    const query = params.q?.trim();
    let matchedIdsByRelevance: string[] | null = null;

    if (query && query.length > 0) {
      // Typo-tolerant pg_trgm + full-text + ILIKE search on titles & aliases
      const rawMatches = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id
        FROM titles
        WHERE is_tombstoned = false
          AND (
            canonical_title ILIKE ${`%${query}%`}
            OR original_title ILIKE ${`%${query}%`}
            OR similarity(canonical_title, ${query}) > 0.22
            OR to_tsvector('simple', coalesce(canonical_title, '') || ' ' || coalesce(overview, ''))
               @@ plainto_tsquery('simple', ${query})
            OR EXISTS (
              SELECT 1 FROM unnest(aliases) AS a WHERE a ILIKE ${`%${query}%`} OR similarity(a, ${query}) > 0.25
            )
          )
        ORDER BY
          GREATEST(
            similarity(canonical_title, ${query}),
            CASE WHEN canonical_title ILIKE ${`${query}%`} THEN 1.0 ELSE 0.0 END
          ) DESC,
          popularity_score DESC
        LIMIT 200
      `);
      matchedIdsByRelevance = rawMatches.map((r) => r.id);
      if (matchedIdsByRelevance.length === 0) {
        const pageNum = params.page ?? 1;
        return {
          items: [],
          totalCount: 0,
          page: pageNum,
          pageSize: params.limit,
          totalPages: 1,
          hasPrevPage: pageNum > 1,
          hasNextPage: false,
          nextCursor: null,
        };
      }
    }

    const genreFilters = [
      ...(params.genre ? [params.genre] : []),
      ...(params.genres ?? []),
    ]
      .map((g) => g.trim())
      .filter(Boolean);

    const andConditions: Prisma.TitleWhereInput[] = [];
    for (const genreName of genreFilters) {
      andConditions.push({
        genres: {
          some: {
            genre: {
              OR: [
                { slug: toGenreSlug(genreName) },
                { name: { equals: genreName, mode: "insensitive" } },
              ],
            },
          },
        },
      });
    }

    const where: Prisma.TitleWhereInput = {
      isTombstoned: false,
      ...(matchedIdsByRelevance ? { id: { in: matchedIdsByRelevance } } : {}),
      ...(params.type ? { type: params.type } : {}),
      ...(params.yearFrom !== undefined || params.yearTo !== undefined
        ? {
            releaseYear: {
              ...(params.yearFrom !== undefined ? { gte: params.yearFrom } : {}),
              ...(params.yearTo !== undefined ? { lte: params.yearTo } : {}),
            },
          }
        : {}),
      ...(params.runtimeMin !== undefined || params.runtimeMax !== undefined
        ? {
            runtimeMinutes: {
              ...(params.runtimeMin !== undefined ? { gte: params.runtimeMin } : {}),
              ...(params.runtimeMax !== undefined ? { lte: params.runtimeMax } : {}),
            },
          }
        : {}),
      ...(params.country ? { originCountries: { has: params.country.toUpperCase() } } : {}),
      ...(params.language ? { originalLanguage: params.language.toLowerCase() } : {}),
      ...(params.status
        ? {
            OR: [
              { status: { equals: params.status, mode: "insensitive" } },
              { seriesStatus: { equals: params.status, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(andConditions.length > 0 ? { AND: andConditions } : {}),
    };

    const offset =
      params.page !== undefined
        ? Math.max(0, (params.page - 1) * params.limit)
        : params.cursor
          ? Math.max(0, Number.parseInt(params.cursor, 10) || 0)
          : 0;
    const currentPage = params.page ?? Math.floor(offset / params.limit) + 1;

    const sort = params.sort ?? "popularity";
    let orderBy: Prisma.TitleOrderByWithRelationInput[];
    switch (sort) {
      case "newest":
        orderBy = [{ releaseYear: { sort: "desc", nulls: "last" } }, { popularityScore: "desc" }, { id: "asc" }];
        break;
      case "oldest":
        orderBy = [{ releaseYear: { sort: "asc", nulls: "last" } }, { popularityScore: "desc" }, { id: "asc" }];
        break;
      case "title_asc":
        orderBy = [{ canonicalTitle: "asc" }, { id: "asc" }];
        break;
      case "title_desc":
        orderBy = [{ canonicalTitle: "desc" }, { id: "asc" }];
        break;
      case "runtime_asc":
        orderBy = [{ runtimeMinutes: { sort: "asc", nulls: "last" } }, { popularityScore: "desc" }, { id: "asc" }];
        break;
      case "runtime_desc":
        orderBy = [{ runtimeMinutes: { sort: "desc", nulls: "last" } }, { popularityScore: "desc" }, { id: "asc" }];
        break;
      default:
        orderBy = [{ popularityScore: "desc" }, { id: "asc" }];
        break;
    }

    const [totalCount, rows] = await Promise.all([
      this.prisma.title.count({ where }),
      this.prisma.title.findMany({
        where,
        include: {
          genres: { include: { genre: true } },
          mediaAssets: true,
        },
        orderBy,
        skip: offset,
        take: params.limit + 1,
      }),
    ]);

    // Preserve trigram relevance order when text query is present and using default popularity sort
    let ordered = rows;
    if (matchedIdsByRelevance && offset === 0 && sort === "popularity") {
      const rank = new Map(matchedIdsByRelevance.map((id, idx) => [id, idx]));
      ordered = [...rows].sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
    }

    const hasMore = ordered.length > params.limit;
    const pageRows = ordered.slice(0, params.limit);
    const attrMap = await this.loadAttributionsMap(pageRows.map((r) => r.id));
    const totalPages = Math.max(1, Math.ceil(totalCount / params.limit));

    return {
      items: pageRows.map((row) => mapTitleSummary(row, attrMap.get(row.id) ?? [])),
      totalCount,
      page: currentPage,
      pageSize: params.limit,
      totalPages,
      hasPrevPage: currentPage > 1,
      hasNextPage: hasMore,
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async getCatalogFacets(): Promise<CatalogFacets> {
    const [totalTitles, moviesCount, seriesCount, genreRows, langRows, yearAgg] = await Promise.all([
      this.prisma.title.count({ where: { isTombstoned: false } }),
      this.prisma.title.count({ where: { isTombstoned: false, type: "MOVIE" } }),
      this.prisma.title.count({ where: { isTombstoned: false, type: "SERIES" } }),
      this.prisma.genre.findMany({
        select: {
          slug: true,
          name: true,
          _count: { select: { titles: true } },
        },
      }),
      this.prisma.title.groupBy({
        by: ["originalLanguage"],
        where: { isTombstoned: false, originalLanguage: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { originalLanguage: "desc" } },
        take: 16,
      }),
      this.prisma.title.aggregate({
        where: { isTombstoned: false, releaseYear: { not: null } },
        _min: { releaseYear: true },
        _max: { releaseYear: true },
      }),
    ]);

    const genres = genreRows
      .filter((g) => g._count.titles > 0)
      .map((g) => ({ slug: g.slug, name: g.name, count: g._count.titles }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const languages = langRows
      .filter((l): l is typeof l & { originalLanguage: string } => Boolean(l.originalLanguage))
      .map((l) => ({ code: l.originalLanguage, count: l._count._all }));

    return {
      totalTitles,
      moviesCount,
      seriesCount,
      genres,
      languages,
      yearRange: {
        min: yearAgg._min.releaseYear ?? null,
        max: yearAgg._max.releaseYear ?? null,
      },
    };
  }

  async searchPeople(params: PeopleSearchParams): Promise<PeopleSearchPage> {
    const query = params.q?.trim();
    let matchedIds: string[] | null = null;

    if (query && query.length > 0) {
      const rawMatches = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id
        FROM people
        WHERE canonical_name ILIKE ${`%${query}%`}
          OR similarity(canonical_name, ${query}) > 0.22
          OR EXISTS (
            SELECT 1 FROM unnest(aliases) AS a WHERE a ILIKE ${`%${query}%`}
          )
        ORDER BY
          GREATEST(
            similarity(canonical_name, ${query}),
            CASE WHEN canonical_name ILIKE ${`${query}%`} THEN 1.0 ELSE 0.0 END
          ) DESC
        LIMIT 200
      `);
      matchedIds = rawMatches.map((r) => r.id);
      if (matchedIds.length === 0) {
        const pageNum = params.page ?? 1;
        return {
          items: [],
          totalCount: 0,
          page: pageNum,
          pageSize: params.limit,
          totalPages: 1,
          hasPrevPage: pageNum > 1,
          hasNextPage: false,
        };
      }
    }

    const where: Prisma.PersonWhereInput = {
      ...(matchedIds ? { id: { in: matchedIds } } : {}),
      ...(params.department
        ? { knownForDepartment: { equals: params.department, mode: "insensitive" } }
        : {}),
    };

    const currentPage = Math.max(1, params.page ?? 1);
    const offset = (currentPage - 1) * params.limit;

    const [totalCount, rows] = await Promise.all([
      this.prisma.person.count({ where }),
      this.prisma.person.findMany({
        where,
        include: {
          _count: { select: { credits: true } },
          credits: {
            include: {
              title: {
                include: {
                  mediaAssets: { where: { kind: "POSTER" }, take: 1 },
                },
              },
            },
            orderBy: { title: { popularityScore: "desc" } },
            take: 4,
          },
        },
        orderBy: [{ credits: { _count: "desc" } }, { canonicalName: "asc" }],
        skip: offset,
        take: params.limit,
      }),
    ]);

    const items = rows.map((row) => {
      const seen = new Set<string>();
      const knownForTitles: Array<{
        id: string;
        canonicalTitle: string;
        releaseYear: number | null;
        posterUrl: string | null;
        type: TitleType;
      }> = [];
      for (const c of row.credits) {
        if (!c.title || c.title.isTombstoned || seen.has(c.title.id)) continue;
        seen.add(c.title.id);
        knownForTitles.push({
          id: c.title.id,
          canonicalTitle: c.title.canonicalTitle,
          releaseYear: c.title.releaseYear,
          posterUrl: c.title.mediaAssets[0]?.sourceUrl ?? null,
          type: c.title.type,
        });
      }
      return {
        id: row.id,
        canonicalName: row.canonicalName,
        knownForDepartment: row.knownForDepartment,
        profileImageUrl: row.profileImageUrl,
        birthDate: row.birthDate,
        creditsCount: row._count.credits,
        knownForTitles,
      };
    });

    const totalPages = Math.max(1, Math.ceil(totalCount / params.limit));
    return {
      items,
      totalCount,
      page: currentPage,
      pageSize: params.limit,
      totalPages,
      hasPrevPage: currentPage > 1,
      hasNextPage: currentPage < totalPages,
    };
  }

  async getPersonDetailById(personId: string): Promise<PersonDetail | null> {
    const row = await this.prisma.person.findUnique({
      where: { id: personId },
      include: {
        externalIdentifiers: true,
        credits: {
          include: {
            title: {
              include: {
                genres: { include: { genre: true } },
                mediaAssets: true,
              },
            },
          },
          orderBy: [{ title: { releaseYear: "desc" } }, { title: { popularityScore: "desc" } }],
        },
      },
    });
    if (!row) return null;

    const activeCredits = row.credits.filter((c) => c.title && !c.title.isTombstoned);
    const titleIds = [...new Set(activeCredits.map((c) => c.title.id))];
    const attrMap = await this.loadAttributionsMap(titleIds);
    const attributions = new Set<string>();
    for (const list of attrMap.values()) {
      for (const a of list) attributions.add(a);
    }

    return {
      id: row.id,
      canonicalName: row.canonicalName,
      knownForDepartment: row.knownForDepartment,
      biography: row.biography,
      birthDate: row.birthDate,
      profileImageUrl: row.profileImageUrl,
      aliases: row.aliases,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      externalIdentifiers: row.externalIdentifiers,
      filmography: activeCredits.map((c) => ({
        creditId: c.id,
        department: c.department,
        roleName: c.roleName,
        characterName: c.characterName,
        billingOrder: c.billingOrder,
        title: {
          id: c.title.id,
          type: c.title.type,
          canonicalTitle: c.title.canonicalTitle,
          slug: c.title.slug,
          releaseYear: c.title.releaseYear,
          posterUrl: c.title.mediaAssets.find((m) => m.kind === "POSTER")?.sourceUrl ?? null,
          backdropUrl: c.title.mediaAssets.find((m) => m.kind === "BACKDROP")?.sourceUrl ?? null,
          popularityScore: c.title.popularityScore,
          genres: c.title.genres.map((g) => ({
            id: g.genre.id,
            slug: g.genre.slug,
            name: g.genre.name,
          })),
        },
      })),
      attributions: [...attributions],
    };
  }

  async updatePersonMetadata(personId: string, input: UpdatePersonMetadataInput): Promise<void> {
    await this.prisma.person.update({
      where: { id: personId },
      data: {
        ...(input.knownForDepartment !== undefined
          ? { knownForDepartment: input.knownForDepartment }
          : {}),
        ...(input.biography !== undefined ? { biography: input.biography } : {}),
        ...(input.birthDate !== undefined ? { birthDate: input.birthDate } : {}),
        ...(input.profileImageUrl !== undefined ? { profileImageUrl: input.profileImageUrl } : {}),
        ...(input.aliases !== undefined ? { aliases: input.aliases } : {}),
      },
    });
  }

  async getTrendingTitles(params: { type?: TitleType; limit: number }): Promise<TitleSummary[]> {
    const rows = await this.prisma.title.findMany({
      where: {
        isTombstoned: false,
        ...(params.type ? { type: params.type } : {}),
      },
      include: {
        genres: { include: { genre: true } },
        mediaAssets: true,
      },
      orderBy: [{ popularityScore: "desc" }, { createdAt: "desc" }],
      take: params.limit,
    });
    const attrMap = await this.loadAttributionsMap(rows.map((r) => r.id));
    return rows.map((row) => mapTitleSummary(row, attrMap.get(row.id) ?? []));
  }

  async getTitleSummariesByIds(titleIds: string[]): Promise<TitleSummary[]> {
    const unique = [...new Set(titleIds)].filter(Boolean);
    if (unique.length === 0) return [];
    const rows = await this.prisma.title.findMany({
      where: { id: { in: unique }, isTombstoned: false },
      include: {
        genres: { include: { genre: true } },
        mediaAssets: true,
      },
    });
    return rows.map((row) => mapTitleSummary(row, []));
  }

  async findCompletedDirectorsByWatchedTitles(
    watchedTitleIds: string[],
  ): Promise<Array<{ personId: string; canonicalName: string; totalTitles: number }>> {
    const watchedSet = new Set(watchedTitleIds.filter(Boolean));
    if (watchedSet.size < 2) return [];

    // 1. Find distinct directors of the user's watched titles (1 lightweight query)
    const watchedCredits = await this.prisma.credit.findMany({
      where: {
        titleId: { in: [...watchedSet] },
        OR: [
          { department: { equals: "Directing", mode: "insensitive" } },
          { roleName: { equals: "Director", mode: "insensitive" } },
        ],
      },
      select: { personId: true },
      distinct: ["personId"],
      take: 150,
    });

    if (watchedCredits.length === 0) return [];
    const directorIds = watchedCredits.map((c) => c.personId);

    // 2. Fetch all catalog directing credits for those directors (1 lightweight query)
    const allDirectorCredits = await this.prisma.credit.findMany({
      where: {
        personId: { in: directorIds },
        OR: [
          { department: { equals: "Directing", mode: "insensitive" } },
          { roleName: { equals: "Director", mode: "insensitive" } },
        ],
        title: { isTombstoned: false },
      },
      select: {
        personId: true,
        titleId: true,
        person: { select: { canonicalName: true } },
      },
    });

    const titlesByDirector = new Map<string, { name: string; titleIds: Set<string> }>();
    for (const row of allDirectorCredits) {
      let bucket = titlesByDirector.get(row.personId);
      if (!bucket) {
        bucket = { name: row.person.canonicalName, titleIds: new Set() };
        titlesByDirector.set(row.personId, bucket);
      }
      bucket.titleIds.add(row.titleId);
    }

    const completed: Array<{ personId: string; canonicalName: string; totalTitles: number }> = [];
    for (const [personId, info] of titlesByDirector.entries()) {
      if (info.titleIds.size < 2) continue;
      let allWatched = true;
      for (const tid of info.titleIds) {
        if (!watchedSet.has(tid)) {
          allWatched = false;
          break;
        }
      }
      if (allWatched) {
        completed.push({
          personId,
          canonicalName: info.name,
          totalTitles: info.titleIds.size,
        });
      }
    }

    completed.sort((a, b) => b.totalTitles - a.totalTitles);
    return completed;
  }

  async getTitleDetailById(titleId: string): Promise<TitleDetail | null> {
    const row = await this.prisma.title.findUnique({
      where: { id: titleId },
      include: {
        genres: { include: { genre: true } },
        mediaAssets: true,
        releases: { orderBy: { countryCode: "asc" } },
        externalIdentifiers: true,
        credits: {
          include: { person: true },
          orderBy: [{ billingOrder: "asc" }, { department: "asc" }],
        },
      },
    });
    if (!row) return null;

    const provenance = await this.prisma.fieldProvenance.findMany({
      where: { entityType: "TITLE", entityId: titleId },
    });

    const genreIds = row.genres.map((g) => g.genreId);
    const relatedRows =
      genreIds.length > 0
        ? await this.prisma.title.findMany({
            where: {
              id: { not: titleId },
              isTombstoned: false,
              genres: { some: { genreId: { in: genreIds } } },
            },
            include: {
              genres: { include: { genre: true } },
              mediaAssets: true,
            },
            orderBy: { popularityScore: "desc" },
            take: 6,
          })
        : [];

    const relatedAttrMap = await this.loadAttributionsMap(relatedRows.map((r) => r.id));
    const summary = mapTitleSummary(
      row,
      provenance.map((p) => p.attributionText),
    );

    return {
      ...summary,
      credits: row.credits.map((c) => ({
        id: c.id,
        titleId: c.titleId,
        personId: c.personId,
        department: c.department,
        roleName: c.roleName,
        characterName: c.characterName,
        billingOrder: c.billingOrder,
        person: c.person,
      })),
      releases: row.releases,
      mediaAssets: row.mediaAssets,
      externalIdentifiers: row.externalIdentifiers,
      provenance,
      relatedTitles: relatedRows.map((r) => mapTitleSummary(r, relatedAttrMap.get(r.id) ?? [])),
    };
  }

  async getSeriesSeasons(titleId: string): Promise<{ seriesId: string; seasons: Season[] } | null> {
    const title = await this.prisma.title.findFirst({
      where: { id: titleId, type: "SERIES", isTombstoned: false },
      include: {
        seasons: {
          orderBy: { seasonNumber: "asc" },
          include: {
            episodes: { orderBy: { episodeNumber: "asc" } },
          },
        },
      },
    });
    if (!title) return null;
    return {
      seriesId: title.id,
      seasons: title.seasons,
    };
  }

  async getUpcomingEpisodes(params: {
    fromDate: Date;
    toDate: Date;
    limit: number;
  }): Promise<UpcomingEpisodeItem[]> {
    const rows = await this.prisma.episode.findMany({
      where: {
        airDate: { gte: params.fromDate, lte: params.toDate },
        title: { isTombstoned: false },
      },
      include: {
        season: { select: { seasonNumber: true } },
        title: {
          include: {
            mediaAssets: { where: { kind: "POSTER" }, take: 1 },
          },
        },
      },
      orderBy: [{ airDate: "asc" }, { episodeNumber: "asc" }],
      take: params.limit,
    });

    return rows.map((row) => ({
      episode: {
        id: row.id,
        seasonId: row.seasonId,
        titleId: row.titleId,
        episodeNumber: row.episodeNumber,
        name: row.name,
        overview: row.overview,
        airDate: row.airDate,
        runtimeMinutes: row.runtimeMinutes,
        isSpecial: row.isSpecial,
        stillUrl: row.stillUrl,
      },
      seasonNumber: row.season.seasonNumber,
      series: {
        id: row.title.id,
        canonicalTitle: row.title.canonicalTitle,
        slug: row.title.slug,
        posterUrl: row.title.mediaAssets[0]?.sourceUrl ?? null,
        networkName: row.title.networkName,
      },
    }));
  }

  async getCalendarFeed(params: {
    year: number;
    month: number;
    now: Date;
  }): Promise<CalendarFeedResult> {
    const { year, month, now } = params;
    const monthStart = new Date(Date.UTC(year, month - 1, 1));
    const monthEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const upcomingEnd = new Date(todayStart.getTime() + 180 * 86_400_000);
    const epFrom = monthStart < todayStart ? monthStart : todayStart;
    const epTo = monthEnd > upcomingEnd ? monthEnd : new Date(todayStart.getTime() + 60 * 86_400_000);

    const titleSelect = {
      id: true,
      canonicalTitle: true,
      type: true,
      releaseDate: true,
      releaseYear: true,
      runtimeMinutes: true,
      popularityScore: true,
      genres: { include: { genre: { select: { name: true } } } },
      mediaAssets: {
        where: { kind: "POSTER" as const },
        take: 1,
        select: { sourceUrl: true },
      },
    };

    const [monthRows, upcomingRows, episodes, anniversaryCandidates] = await Promise.all([
      this.prisma.title.findMany({
        where: {
          isTombstoned: false,
          releaseDate: { gte: monthStart, lte: monthEnd },
        },
        select: titleSelect,
        orderBy: [{ releaseDate: "asc" }, { popularityScore: "desc" }],
        take: 60,
      }),
      this.prisma.title.findMany({
        where: {
          isTombstoned: false,
          releaseDate: { gte: todayStart, lte: upcomingEnd },
        },
        select: titleSelect,
        orderBy: [{ releaseDate: "asc" }, { popularityScore: "desc" }],
        take: 24,
      }),
      this.getUpcomingEpisodes({ fromDate: epFrom, toDate: epTo, limit: 80 }),
      this.prisma.title.findMany({
        where: {
          isTombstoned: false,
          releaseDate: { not: null },
        },
        select: titleSelect,
        orderBy: { popularityScore: "desc" },
        take: 500,
      }),
    ]);

    const mapRelease = (
      row: (typeof monthRows)[number],
      yearsAgo?: number,
    ): CalendarReleaseItem => ({
      id: row.id,
      canonicalTitle: row.canonicalTitle,
      type: row.type,
      releaseDate: row.releaseDate!.toISOString(),
      releaseYear: row.releaseYear,
      runtimeMinutes: row.runtimeMinutes,
      posterUrl: row.mediaAssets[0]?.sourceUrl ?? null,
      genres: row.genres.map((g) => g.genre.name),
      popularityScore: row.popularityScore,
      dayOfMonth: row.releaseDate!.getUTCDate(),
      ...(yearsAgo !== undefined ? { yearsAgo } : {}),
    });

    const anniversaries = anniversaryCandidates
      .filter((row) => {
        if (!row.releaseDate) return false;
        const m = row.releaseDate.getUTCMonth() + 1;
        const y = row.releaseDate.getUTCFullYear();
        return m === month && y < year;
      })
      .slice(0, 36)
      .map((row) => mapRelease(row, year - row.releaseDate!.getUTCFullYear()));

    return {
      year,
      month,
      monthReleases: monthRows.map((r) => mapRelease(r)),
      upcomingReleases: upcomingRows.map((r) => mapRelease(r)),
      episodes,
      anniversaries,
    };
  }

  async tombstoneByProvider(provider: string, reason: string, now: Date): Promise<number> {
    const extRows = await this.prisma.externalIdentifier.findMany({
      where: { provider, entityType: "TITLE", titleId: { not: null } },
      select: { titleId: true },
    });
    const ids = [...new Set(extRows.map((r) => r.titleId).filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return 0;

    const res = await this.prisma.title.updateMany({
      where: { id: { in: ids } },
      data: {
        isTombstoned: true,
        tombstonedAt: now,
        tombstoneReason: reason,
      },
    });
    return res.count;
  }
}

@injectable()
export class PrismaProviderOpsRepository implements ProviderOpsRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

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
    return this.prisma.providerConfig.upsert({
      where: { providerId: input.providerId },
      update: {
        displayName: input.displayName,
        enabled: input.enabled,
        commercialAllowed: input.commercialAllowed,
        attributionText: input.attributionText,
        licensePolicy: input.licensePolicy,
        dailyQuotaLimit: input.dailyQuotaLimit,
        cacheTtlSeconds: input.cacheTtlSeconds,
      },
      create: input,
    });
  }

  async listProviderConfigs(): Promise<ProviderConfig[]> {
    return this.prisma.providerConfig.findMany({ orderBy: { providerId: "asc" } });
  }

  async createSyncJob(input: {
    providerId: string;
    jobType: string;
    checkpoint?: string | null;
    startedAt: Date;
  }): Promise<SyncJob> {
    return this.prisma.syncJob.create({
      data: {
        providerId: input.providerId,
        jobType: input.jobType,
        status: "RUNNING",
        checkpoint: input.checkpoint ?? null,
        startedAt: input.startedAt,
      },
    });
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
    return this.prisma.syncJob.update({
      where: { id: input.jobId },
      data: {
        status: input.status,
        checkpoint: input.checkpoint ?? null,
        itemsProcessed: input.itemsProcessed,
        itemsCreated: input.itemsCreated,
        itemsUpdated: input.itemsUpdated,
        duplicatesSkipped: input.duplicatesSkipped,
        reviewsQueued: input.reviewsQueued,
        finishedAt: input.finishedAt,
        errorMessage: input.errorMessage ?? null,
      },
    });
  }

  async listRecentSyncJobs(limit: number): Promise<SyncJob[]> {
    return this.prisma.syncJob.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  async incrementUsage(input: {
    providerId: string;
    usageDate: Date;
    requests?: number;
    errors?: number;
    cacheHits?: number;
  }): Promise<ProviderUsage> {
    const usageDate = toUtcDateOnly(input.usageDate);
    return this.prisma.providerUsage.upsert({
      where: {
        providerId_usageDate: {
          providerId: input.providerId,
          usageDate,
        },
      },
      update: {
        requestCount: { increment: input.requests ?? 0 },
        errorCount: { increment: input.errors ?? 0 },
        cacheHitCount: { increment: input.cacheHits ?? 0 },
      },
      create: {
        providerId: input.providerId,
        usageDate,
        requestCount: input.requests ?? 0,
        errorCount: input.errors ?? 0,
        cacheHitCount: input.cacheHits ?? 0,
      },
    });
  }

  async getTodayUsage(usageDate: Date): Promise<ProviderUsage[]> {
    return this.prisma.providerUsage.findMany({
      where: { usageDate: toUtcDateOnly(usageDate) },
    });
  }
}
