import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type {
  NormalizedCreditInput,
  NormalizedMediaInput,
  NormalizedReleaseInput,
  NormalizedSeasonInput,
  NormalizedTitleInput,
} from "@cinebridge/application";
import {
  PrismaCatalogRepository,
  PrismaProviderOpsRepository,
} from "./repositories/catalog.repositories.js";

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w780";
const TMDB_ATTRIBUTION =
  "This product uses the TMDB API but is not endorsed or certified by TMDB.";
const TVMAZE_ATTRIBUTION = "TV metadata provided by TVmaze (CC BY-SA 4.0).";

const TMDB_GENRE_MAP: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Science Fiction",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10762: "Kids",
  10763: "News",
  10764: "Reality",
  10765: "Sci-Fi & Fantasy",
  10766: "Soap",
  10767: "Talk",
  10768: "War & Politics",
};

interface TmdbCreditCast {
  id: number;
  name: string;
  known_for_department?: string;
  profile_path?: string | null;
  character?: string;
  order?: number;
}

interface TmdbCreditCrew {
  id: number;
  name: string;
  known_for_department?: string;
  profile_path?: string | null;
  department?: string;
  job?: string;
}

interface TmdbMoviePayload {
  id: number;
  title?: string;
  original_title?: string;
  overview?: string | null;
  release_date?: string | null;
  runtime?: number | null;
  status?: string | null;
  original_language?: string | null;
  origin_country?: string[];
  production_countries?: Array<{ iso_3166_1: string }>;
  popularity?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genre_ids?: number[];
  genres?: Array<{ id: number; name: string }>;
  imdb_id?: string | null;
  external_ids?: { imdb_id?: string | null };
  credits?: { cast?: TmdbCreditCast[]; crew?: TmdbCreditCrew[] };
  release_dates?: {
    results?: Array<{
      iso_3166_1: string;
      release_dates: Array<{
        certification?: string;
        release_date?: string;
        type?: number;
      }>;
    }>;
  };
}

interface TmdbTvPayload {
  id: number;
  name?: string;
  original_name?: string;
  overview?: string | null;
  first_air_date?: string | null;
  episode_run_time?: number[];
  status?: string | null;
  original_language?: string | null;
  origin_country?: string[];
  popularity?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genre_ids?: number[];
  genres?: Array<{ id: number; name: string }>;
  networks?: Array<{ name: string }>;
  created_by?: Array<{ id: number; name: string; profile_path?: string | null }>;
  external_ids?: { imdb_id?: string | null };
  credits?: { cast?: TmdbCreditCast[]; crew?: TmdbCreditCrew[] };
  next_episode_to_air?: {
    season_number: number;
    episode_number: number;
    name: string;
    overview?: string | null;
    air_date?: string | null;
    runtime?: number | null;
    still_path?: string | null;
  } | null;
}

interface TvMazeScheduleEntry {
  id: number;
  season: number;
  number: number | null;
  name: string;
  airdate?: string | null;
  runtime?: number | null;
  summary?: string | null;
  image?: { medium?: string; original?: string } | null;
  show?: {
    id: number;
    url?: string;
    name: string;
    language?: string | null;
    genres?: string[];
    status?: string | null;
    averageRuntime?: number | null;
    runtime?: number | null;
    premiered?: string | null;
    weight?: number;
    summary?: string | null;
    image?: { medium?: string; original?: string } | null;
    network?: { name?: string; country?: { code?: string } } | null;
    webChannel?: { name?: string; country?: { code?: string } | null } | null;
    externals?: { imdb?: string | null; thetvdb?: number | null };
  };
}

export interface CatalogAutoSyncConfig {
  tmdbApiKey?: string;
  tmdbBaseUrl?: string;
  tvmazeBaseUrl?: string;
  openaiApiKey?: string;
  openaiEmbeddingModel?: string;
  upstashVectorUrl?: string;
  upstashVectorToken?: string;
  upstashVectorNamespace?: string;
  upstashVectorDimensions?: number;
  maxVectorCapacity?: number;
  log?: (msg: string, meta?: Record<string, unknown>) => void;
}

export interface CatalogSyncRunSummary {
  mode: "freshness" | "deep";
  moviesCreated: number;
  moviesUpdated: number;
  seriesCreated: number;
  seriesUpdated: number;
  creditsBackfilled: number;
  scheduleEpisodesSynced: number;
  vectorsIndexed: number;
  totalCatalogTitles: number;
  durationMs: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripHtml(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : null;
}

async function fetchJsonWithRetry<T>(url: string, attempts = 3): Promise<T | null> {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.status === 429) {
        await sleep(1200 * (i + 1));
        continue;
      }
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      if (i === attempts - 1) return null;
      await sleep(500 * (i + 1));
    }
  }
  return null;
}

function mapCredits(
  cast: TmdbCreditCast[] = [],
  crew: TmdbCreditCrew[] = [],
  creators: Array<{ id: number; name: string; profile_path?: string | null }> = [],
): NormalizedCreditInput[] {
  const credits: NormalizedCreditInput[] = [];
  for (const member of cast.slice(0, 15)) {
    credits.push({
      personExternalId: String(member.id),
      canonicalName: member.name,
      knownForDepartment: member.known_for_department ?? "Acting",
      profileImageUrl: member.profile_path ? `${TMDB_IMAGE_BASE}${member.profile_path}` : null,
      department: "Acting",
      roleName: "Actor",
      characterName: member.character ?? null,
      billingOrder: member.order ?? credits.length,
    });
  }
  for (const creator of creators.slice(0, 4)) {
    credits.push({
      personExternalId: String(creator.id),
      canonicalName: creator.name,
      knownForDepartment: "Directing",
      profileImageUrl: creator.profile_path ? `${TMDB_IMAGE_BASE}${creator.profile_path}` : null,
      department: "Directing",
      roleName: "Creator",
      characterName: null,
      billingOrder: 90 + credits.length,
    });
  }
  const keyJobs = new Set(["Director", "Writer", "Screenplay", "Creator"]);
  for (const member of crew.filter((c) => c.job && keyJobs.has(c.job)).slice(0, 6)) {
    credits.push({
      personExternalId: String(member.id),
      canonicalName: member.name,
      knownForDepartment: member.known_for_department ?? member.department ?? "Directing",
      profileImageUrl: member.profile_path ? `${TMDB_IMAGE_BASE}${member.profile_path}` : null,
      department: member.department ?? "Directing",
      roleName: member.job ?? "Crew",
      characterName: null,
      billingOrder: 100 + credits.length,
    });
  }
  return credits;
}

function normalizeTmdbMovie(raw: TmdbMoviePayload): NormalizedTitleInput {
  const releaseDate = raw.release_date ? new Date(`${raw.release_date}T00:00:00.000Z`) : null;
  const validReleaseDate =
    releaseDate && !Number.isNaN(releaseDate.getTime()) ? releaseDate : null;
  const releaseYear = validReleaseDate ? validReleaseDate.getUTCFullYear() : null;

  const genres = raw.genres
    ? raw.genres.map((g) => g.name)
    : (raw.genre_ids ?? []).map((id) => TMDB_GENRE_MAP[id]).filter((g): g is string => Boolean(g));

  const mediaAssets: NormalizedMediaInput[] = [];
  if (raw.poster_path) {
    mediaAssets.push({
      kind: "POSTER",
      sourceUrl: `${TMDB_IMAGE_BASE}${raw.poster_path}`,
      redistributable: false,
    });
  }
  if (raw.backdrop_path) {
    mediaAssets.push({
      kind: "BACKDROP",
      sourceUrl: `${TMDB_IMAGE_BASE}${raw.backdrop_path}`,
      redistributable: false,
    });
  }

  const crosswalkIds: Array<{ provider: string; externalId: string }> = [
    { provider: "tmdb", externalId: String(raw.id) },
  ];
  const imdbId = raw.imdb_id ?? raw.external_ids?.imdb_id;
  if (imdbId) crosswalkIds.push({ provider: "imdb", externalId: imdbId });

  const releases: NormalizedReleaseInput[] = [];
  for (const country of (raw.release_dates?.results ?? []).slice(0, 6)) {
    for (const rel of country.release_dates.slice(0, 1)) {
      const dt = rel.release_date ? new Date(rel.release_date) : null;
      releases.push({
        countryCode: country.iso_3166_1.toUpperCase(),
        releaseDate: dt && !Number.isNaN(dt.getTime()) ? dt : null,
        certification: rel.certification?.trim() || null,
        releaseType: rel.type === 3 ? "THEATRICAL" : rel.type === 4 ? "DIGITAL" : "GENERAL",
      });
    }
  }

  const originCountries =
    raw.origin_country && raw.origin_country.length > 0
      ? raw.origin_country
      : (raw.production_countries ?? []).map((c) => c.iso_3166_1);

  const canonicalTitle = (raw.title ?? raw.original_title ?? `TMDB Movie ${raw.id}`).trim();
  const originalTitle = raw.original_title?.trim() ?? null;
  const aliases =
    originalTitle && originalTitle.toLowerCase() !== canonicalTitle.toLowerCase()
      ? [originalTitle]
      : [];

  return {
    provider: "tmdb",
    externalId: String(raw.id),
    rawUrl: `https://www.themoviedb.org/movie/${raw.id}`,
    type: "MOVIE",
    canonicalTitle,
    originalTitle,
    overview: raw.overview?.trim() || null,
    releaseYear,
    releaseDate: validReleaseDate,
    runtimeMinutes: raw.runtime && raw.runtime > 0 ? raw.runtime : null,
    status: raw.status ?? "Released",
    originalLanguage: raw.original_language ?? null,
    originCountries,
    aliases,
    popularityScore: raw.popularity ?? 0,
    genres,
    crosswalkIds,
    mediaAssets,
    credits: mapCredits(raw.credits?.cast, raw.credits?.crew),
    releases,
    licensePolicy: "NON_COMMERCIAL_ATTRIBUTION",
    attributionText: TMDB_ATTRIBUTION,
    redistributableFields: [],
  };
}

function normalizeTmdbSeries(raw: TmdbTvPayload): NormalizedTitleInput {
  const releaseDate = raw.first_air_date ? new Date(`${raw.first_air_date}T00:00:00.000Z`) : null;
  const validReleaseDate =
    releaseDate && !Number.isNaN(releaseDate.getTime()) ? releaseDate : null;
  const releaseYear = validReleaseDate ? validReleaseDate.getUTCFullYear() : null;

  const genres = raw.genres
    ? raw.genres.map((g) => g.name)
    : (raw.genre_ids ?? []).map((id) => TMDB_GENRE_MAP[id]).filter((g): g is string => Boolean(g));

  const mediaAssets: NormalizedMediaInput[] = [];
  if (raw.poster_path) {
    mediaAssets.push({
      kind: "POSTER",
      sourceUrl: `${TMDB_IMAGE_BASE}${raw.poster_path}`,
      redistributable: false,
    });
  }
  if (raw.backdrop_path) {
    mediaAssets.push({
      kind: "BACKDROP",
      sourceUrl: `${TMDB_IMAGE_BASE}${raw.backdrop_path}`,
      redistributable: false,
    });
  }

  const crosswalkIds: Array<{ provider: string; externalId: string }> = [
    { provider: "tmdb", externalId: `tv:${raw.id}` },
  ];
  const imdbId = raw.external_ids?.imdb_id;
  if (imdbId) crosswalkIds.push({ provider: "imdb", externalId: imdbId });

  const seasons: NormalizedSeasonInput[] = [];
  if (raw.next_episode_to_air && raw.next_episode_to_air.season_number >= 0) {
    const ep = raw.next_episode_to_air;
    const airDate = ep.air_date ? new Date(`${ep.air_date}T00:00:00.000Z`) : null;
    seasons.push({
      seasonNumber: ep.season_number,
      name: `Season ${ep.season_number}`,
      overview: null,
      airDate: airDate && !Number.isNaN(airDate.getTime()) ? airDate : null,
      episodeCount: 1,
      posterUrl: raw.poster_path ? `${TMDB_IMAGE_BASE}${raw.poster_path}` : null,
      episodes: [
        {
          externalId: `tmdb-tv-${raw.id}-s${ep.season_number}e${ep.episode_number}`,
          episodeNumber: ep.episode_number,
          name: ep.name || `Episode ${ep.episode_number}`,
          overview: ep.overview?.trim() || null,
          airDate: airDate && !Number.isNaN(airDate.getTime()) ? airDate : null,
          runtimeMinutes: ep.runtime && ep.runtime > 0 ? ep.runtime : null,
          isSpecial: ep.season_number === 0,
          stillUrl: ep.still_path ? `${TMDB_IMAGE_BASE}${ep.still_path}` : null,
        },
      ],
    });
  }

  const canonicalTitle = (raw.name ?? raw.original_name ?? `TMDB Series ${raw.id}`).trim();
  const originalTitle = raw.original_name?.trim() ?? null;
  const aliases =
    originalTitle && originalTitle.toLowerCase() !== canonicalTitle.toLowerCase()
      ? [originalTitle]
      : [];

  return {
    provider: "tmdb",
    externalId: `tv:${raw.id}`,
    rawUrl: `https://www.themoviedb.org/tv/${raw.id}`,
    type: "SERIES",
    canonicalTitle,
    originalTitle,
    overview: raw.overview?.trim() || null,
    releaseYear,
    releaseDate: validReleaseDate,
    runtimeMinutes: raw.episode_run_time?.[0] ?? null,
    status: raw.status ?? null,
    seriesStatus: raw.status ?? null,
    networkName: raw.networks?.[0]?.name ?? null,
    originalLanguage: raw.original_language ?? null,
    originCountries: raw.origin_country ?? [],
    aliases,
    popularityScore: raw.popularity ?? 0,
    genres,
    crosswalkIds,
    mediaAssets,
    credits: mapCredits(raw.credits?.cast, raw.credits?.crew, raw.created_by),
    releases: [],
    seasons,
    licensePolicy: "NON_COMMERCIAL_ATTRIBUTION",
    attributionText: TMDB_ATTRIBUTION,
    redistributableFields: [],
  };
}

/**
 * Automated Catalog Expansion, Missing-Credits Backfill & Incremental Vector Indexing Engine.
 * Designed to run safely inside the 24/7 Fly.io worker with polite rate limits and SHA-256 vector deduplication.
 */
export class CatalogAutoSyncService {
  private readonly catalogRepo: PrismaCatalogRepository;
  private readonly providerOpsRepo: PrismaProviderOpsRepository;
  private readonly tmdbBaseUrl: string;
  private readonly tvmazeBaseUrl: string;
  private readonly log: (msg: string, meta?: Record<string, unknown>) => void;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: CatalogAutoSyncConfig,
  ) {
    this.catalogRepo = new PrismaCatalogRepository(prisma);
    this.providerOpsRepo = new PrismaProviderOpsRepository(prisma);
    this.tmdbBaseUrl = (config.tmdbBaseUrl ?? "https://api.themoviedb.org/3").replace(/\/$/, "");
    this.tvmazeBaseUrl = (config.tvmazeBaseUrl ?? "https://api.tvmaze.com").replace(/\/$/, "");
    this.log = config.log ?? ((msg, meta) => console.log(`[CatalogAutoSync] ${msg}`, meta ?? ""));
  }

  private async upsertTmdbMovieIds(
    ids: number[],
    maxDetailCalls: number,
  ): Promise<{ created: number; updated: number }> {
    const apiKey = this.config.tmdbApiKey?.trim();
    if (!apiKey) return { created: 0, updated: 0 };

    let created = 0;
    let updated = 0;
    let detailCalls = 0;
    const now = new Date();

    for (const id of ids) {
      if (detailCalls >= maxDetailCalls) break;
      const existingId = await this.catalogRepo.findTitleIdByExternalId("tmdb", String(id));
      const detail = await fetchJsonWithRetry<TmdbMoviePayload>(
        `${this.tmdbBaseUrl}/movie/${id}?api_key=${encodeURIComponent(apiKey)}&language=en-US&append_to_response=credits,release_dates,external_ids`,
      );
      detailCalls += 1;
      if (!detail || !detail.poster_path) {
        await sleep(90);
        continue;
      }

      const normalized = normalizeTmdbMovie(detail);
      const res = await this.catalogRepo.upsertCanonicalTitle(normalized, existingId, now);
      if (res.action === "created") created += 1;
      else updated += 1;
      await sleep(110);
    }

    return { created, updated };
  }

  private async upsertTmdbSeriesIds(
    ids: number[],
    maxDetailCalls: number,
  ): Promise<{ created: number; updated: number }> {
    const apiKey = this.config.tmdbApiKey?.trim();
    if (!apiKey) return { created: 0, updated: 0 };

    let created = 0;
    let updated = 0;
    let detailCalls = 0;
    const now = new Date();

    for (const id of ids) {
      if (detailCalls >= maxDetailCalls) break;
      const extId = `tv:${id}`;
      const existingId = await this.catalogRepo.findTitleIdByExternalId("tmdb", extId);
      const detail = await fetchJsonWithRetry<TmdbTvPayload>(
        `${this.tmdbBaseUrl}/tv/${id}?api_key=${encodeURIComponent(apiKey)}&language=en-US&append_to_response=credits,external_ids`,
      );
      detailCalls += 1;
      if (!detail || !detail.poster_path) {
        await sleep(90);
        continue;
      }

      const normalized = normalizeTmdbSeries(detail);
      const res = await this.catalogRepo.upsertCanonicalTitle(normalized, existingId, now);
      if (res.action === "created") created += 1;
      else updated += 1;
      await sleep(110);
    }

    return { created, updated };
  }

  /**
   * Syncs upcoming TV episodes from TVmaze across the next 7 days so /calendar stays packed.
   */
  private async syncTvMazeUpcomingSchedule(days = 7): Promise<number> {
    const groupedShows = new Map<
      number,
      { show: NonNullable<TvMazeScheduleEntry["show"]>; episodes: TvMazeScheduleEntry[] }
    >();

    for (let offset = 0; offset < days; offset += 1) {
      const target = new Date(Date.now() + offset * 86_400_000);
      const isoDay = target.toISOString().slice(0, 10);
      const entries = await fetchJsonWithRetry<TvMazeScheduleEntry[]>(
        `${this.tvmazeBaseUrl}/schedule?country=US&date=${isoDay}`,
      );
      for (const entry of entries ?? []) {
        if (!entry.show || !entry.show.id || !entry.show.image || entry.number === null) continue;
        const existing = groupedShows.get(entry.show.id) ?? { show: entry.show, episodes: [] };
        existing.episodes.push(entry);
        groupedShows.set(entry.show.id, existing);
      }
      await sleep(140);
    }

    let episodesSynced = 0;
    const now = new Date();
    const topShows = [...groupedShows.values()]
      .sort((a, b) => (b.show.weight ?? 0) - (a.show.weight ?? 0))
      .slice(0, 25);

    for (const { show, episodes } of topShows) {
      const bySeason = new Map<number, NormalizedSeasonInput>();
      for (const ep of episodes) {
        if (ep.number === null) continue;
        const airDate = ep.airdate ? new Date(`${ep.airdate}T00:00:00.000Z`) : null;
        const validAir = airDate && !Number.isNaN(airDate.getTime()) ? airDate : null;
        const season: NormalizedSeasonInput = bySeason.get(ep.season) ?? {
          seasonNumber: ep.season,
          name: `Season ${ep.season}`,
          overview: null,
          airDate: validAir,
          episodeCount: 0,
          posterUrl: show.image?.original ?? show.image?.medium ?? null,
          episodes: [],
        };
        season.episodes.push({
          externalId: `tvmaze-ep-${ep.id}`,
          episodeNumber: ep.number,
          name: ep.name,
          overview: stripHtml(ep.summary),
          airDate: validAir,
          runtimeMinutes: ep.runtime ?? show.averageRuntime ?? null,
          isSpecial: false,
          stillUrl: ep.image?.original ?? ep.image?.medium ?? null,
        });
        season.episodeCount = season.episodes.length;
        bySeason.set(ep.season, season);
        episodesSynced += 1;
      }

      const premiered = show.premiered ? new Date(`${show.premiered}T00:00:00.000Z`) : null;
      const validPrem = premiered && !Number.isNaN(premiered.getTime()) ? premiered : null;
      const mediaAssets: NormalizedMediaInput[] = [];
      const imgUrl = show.image?.original ?? show.image?.medium;
      if (imgUrl) {
        mediaAssets.push({ kind: "POSTER", sourceUrl: imgUrl, redistributable: false });
      }
      const crosswalkIds = [{ provider: "tvmaze", externalId: String(show.id) }];
      if (show.externals?.imdb) {
        crosswalkIds.push({ provider: "imdb", externalId: show.externals.imdb });
      }

      const normalized: NormalizedTitleInput = {
        provider: "tvmaze",
        externalId: String(show.id),
        rawUrl: show.url ?? `https://www.tvmaze.com/shows/${show.id}`,
        type: "SERIES",
        canonicalTitle: show.name.trim(),
        originalTitle: show.name.trim(),
        overview: stripHtml(show.summary),
        releaseYear: validPrem ? validPrem.getUTCFullYear() : null,
        releaseDate: validPrem,
        runtimeMinutes: show.averageRuntime ?? show.runtime ?? null,
        status: show.status ?? null,
        seriesStatus: show.status ?? null,
        networkName: show.network?.name ?? show.webChannel?.name ?? null,
        originalLanguage: show.language ? show.language.slice(0, 2).toLowerCase() : "en",
        originCountries: show.network?.country?.code ? [show.network.country.code] : [],
        aliases: [],
        popularityScore: show.weight ?? 50,
        genres: show.genres ?? [],
        crosswalkIds,
        mediaAssets,
        credits: [],
        releases: [],
        seasons: [...bySeason.values()],
        licensePolicy: "CC_BY_SA_ATTRIBUTION",
        attributionText: TVMAZE_ATTRIBUTION,
        redistributableFields: [],
      };

      const existingId = await this.catalogRepo.findTitleIdByExternalId("tvmaze", String(show.id));
      await this.catalogRepo.upsertCanonicalTitle(normalized, existingId, now);
    }

    return episodesSynced;
  }

  /**
   * Backfills full actors, directors & runtime for existing catalog titles missing credits.
   */
  async backfillMissingCredits(limit = 35): Promise<number> {
    const apiKey = this.config.tmdbApiKey?.trim();
    if (!apiKey) return 0;

    const sparseTitles = await this.prisma.title.findMany({
      where: {
        isTombstoned: false,
        type: "MOVIE",
        credits: { none: {} },
        externalIdentifiers: { some: { provider: "tmdb" } },
      },
      include: {
        externalIdentifiers: { where: { provider: "tmdb" }, take: 1 },
      },
      orderBy: { popularityScore: "desc" },
      take: limit,
    });

    let enriched = 0;
    const now = new Date();
    for (const t of sparseTitles) {
      const extId = t.externalIdentifiers[0]?.externalId;
      if (!extId || !/^\d+$/.test(extId)) continue;
      const detail = await fetchJsonWithRetry<TmdbMoviePayload>(
        `${this.tmdbBaseUrl}/movie/${extId}?api_key=${encodeURIComponent(apiKey)}&language=en-US&append_to_response=credits,release_dates,external_ids`,
      );
      if (detail) {
        const normalized = normalizeTmdbMovie(detail);
        await this.catalogRepo.upsertCanonicalTitle(normalized, t.id, now);
        enriched += 1;
      }
      await sleep(110);
    }

    return enriched;
  }

  /**
   * Incrementally embeds ONLY new/changed titles into Upstash Vector (SHA-256 hash dedup).
   */
  async indexNewVectorsIncremental(maxBatchTitles = 160): Promise<number> {
    const openaiKey = this.config.openaiApiKey?.trim();
    const upstashUrl = this.config.upstashVectorUrl?.replace(/\/$/, "").trim();
    const upstashToken = this.config.upstashVectorToken?.trim();
    if (!openaiKey || !upstashUrl || !upstashToken) return 0;

    const namespace = this.config.upstashVectorNamespace?.trim() || "catalog-titles";
    const dimensions = this.config.upstashVectorDimensions ?? 1536;
    const model = this.config.openaiEmbeddingModel?.trim() || "text-embedding-3-small";
    const maxCap = this.config.maxVectorCapacity ?? 9500;

    const existingRecords = await this.prisma.embeddingRecord.findMany({
      where: { targetType: "TITLE", namespace },
      select: { targetId: true, contentHash: true },
    });
    if (existingRecords.length >= maxCap) return 0;

    const hashByTitleId = new Map(existingRecords.map((r) => [r.targetId, r.contentHash]));
    const remainingBudget = Math.min(maxBatchTitles, maxCap - existingRecords.length);

    const titles = await this.prisma.title.findMany({
      where: { isTombstoned: false },
      include: {
        genres: { include: { genre: true } },
        credits: { include: { person: true }, take: 8, orderBy: { billingOrder: "asc" } },
      },
      orderBy: [{ createdAt: "desc" }, { popularityScore: "desc" }],
      take: 1500,
    });

    const pending: Array<{
      id: string;
      doc: string;
      contentHash: string;
      metadata: Record<string, unknown>;
    }> = [];

    for (const t of titles) {
      if (pending.length >= remainingBudget) break;
      const genres = t.genres.map((g) => g.genre.name);
      const cast = t.credits
        .map((c) => `${c.person.canonicalName} (${c.roleName})`)
        .slice(0, 6)
        .join(", ");
      const doc = [
        `${t.canonicalTitle}${t.releaseYear ? ` (${t.releaseYear})` : ""} [${t.type}]`,
        genres.length > 0 ? `Genres: ${genres.join(", ")}` : "",
        t.originCountries.length > 0 ? `Countries: ${t.originCountries.join(", ")}` : "",
        t.runtimeMinutes ? `Runtime: ${t.runtimeMinutes}m` : "",
        cast ? `Cast & Crew: ${cast}` : "",
        t.overview ? `Overview: ${t.overview.slice(0, 600)}` : "",
      ]
        .filter(Boolean)
        .join(" | ");

      const contentHash = createHash("sha256").update(`${model}:${dimensions}:${doc}`).digest("hex");
      if (hashByTitleId.get(t.id) === contentHash) continue;

      pending.push({
        id: t.id,
        doc,
        contentHash,
        metadata: {
          targetType: "TITLE",
          titleId: t.id,
          type: t.type,
          releaseYear: t.releaseYear,
          genres,
        },
      });
    }

    if (pending.length === 0) return 0;

    const BATCH_SIZE = 40;
    let indexed = 0;

    for (let i = 0; i < pending.length; i += BATCH_SIZE) {
      const batch = pending.slice(i, i + BATCH_SIZE);
      const embRes = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          input: batch.map((b) => b.doc.slice(0, 4000)),
          dimensions,
        }),
      });
      if (!embRes.ok) {
        this.log("OpenAI incremental embedding failed", { status: embRes.status });
        break;
      }
      const embJson = (await embRes.json()) as {
        data: Array<{ index: number; embedding: number[] }>;
      };

      const upsertPayload = batch.map((item, idx) => ({
        id: item.id,
        vector: embJson.data.find((d) => d.index === idx)!.embedding,
        metadata: item.metadata,
      }));

      const upstashRes = await fetch(`${upstashUrl}/upsert/${encodeURIComponent(namespace)}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${upstashToken}`,
        },
        body: JSON.stringify(upsertPayload),
      });
      if (!upstashRes.ok) {
        this.log("Upstash Vector incremental upsert failed", { status: upstashRes.status });
        break;
      }

      await Promise.all(
        batch.map((item) =>
          this.prisma.embeddingRecord.upsert({
            where: {
              targetType_targetId_namespace: {
                targetType: "TITLE",
                targetId: item.id,
                namespace,
              },
            },
            create: {
              targetType: "TITLE",
              targetId: item.id,
              provider: "upstash-vector",
              namespace,
              modelName: model,
              dimensions,
              contentHash: item.contentHash,
            },
            update: {
              provider: "upstash-vector",
              modelName: model,
              dimensions,
              contentHash: item.contentHash,
            },
          }),
        ),
      );

      indexed += batch.length;
    }

    return indexed;
  }

  /**
   * Daily Freshness Sync: now_playing, upcoming, trending movies + TV on_the_air + TVmaze schedule + credits backfill + vector embed.
   */
  async runFreshnessSync(trigger: "worker" | "admin" = "worker"): Promise<CatalogSyncRunSummary> {
    const startedAt = new Date();
    const t0 = Date.now();
    const job = await this.providerOpsRepo.createSyncJob({
      providerId: "auto-sync",
      jobType: `${trigger}:freshness`,
      checkpoint: "Starting freshness sync (TMDB + TVmaze + Credits + Vector)...",
      startedAt,
    });

    try {
      const apiKey = this.config.tmdbApiKey?.trim();
      const movieIds = new Set<number>();
      const seriesIds = new Set<number>();

      if (apiKey) {
        const movieFeeds = [
          "/movie/now_playing?page=1",
          "/movie/now_playing?page=2",
          "/movie/upcoming?page=1",
          "/movie/upcoming?page=2",
          "/trending/movie/week?page=1",
        ];
        for (const path of movieFeeds) {
          const data = await fetchJsonWithRetry<{
            results?: Array<{ id: number; poster_path?: string | null }>;
          }>(`${this.tmdbBaseUrl}${path}&api_key=${encodeURIComponent(apiKey)}&language=en-US`);
          for (const r of data?.results ?? []) {
            if (r.id && r.poster_path) movieIds.add(r.id);
          }
          await sleep(100);
        }

        const tvFeeds = ["/tv/on_the_air?page=1", "/trending/tv/week?page=1"];
        for (const path of tvFeeds) {
          const data = await fetchJsonWithRetry<{
            results?: Array<{ id: number; poster_path?: string | null }>;
          }>(`${this.tmdbBaseUrl}${path}&api_key=${encodeURIComponent(apiKey)}&language=en-US`);
          for (const r of data?.results ?? []) {
            if (r.id && r.poster_path) seriesIds.add(r.id);
          }
          await sleep(100);
        }
      }

      const movies = await this.upsertTmdbMovieIds([...movieIds], 45);
      const series = await this.upsertTmdbSeriesIds([...seriesIds], 20);
      const scheduleEpisodesSynced = await this.syncTvMazeUpcomingSchedule(7);
      const creditsBackfilled = await this.backfillMissingCredits(35);
      const vectorsIndexed = await this.indexNewVectorsIncremental(160);
      const totalCatalogTitles = await this.prisma.title.count({ where: { isTombstoned: false } });
      const durationMs = Date.now() - t0;

      const itemsCreated = movies.created + series.created;
      const itemsUpdated = movies.updated + series.updated + creditsBackfilled;
      const itemsProcessed = itemsCreated + itemsUpdated + scheduleEpisodesSynced;
      const checkpoint = `movies:+${movies.created}/${movies.updated}u · series:+${series.created}/${series.updated}u · credits:${creditsBackfilled} · episodes:${scheduleEpisodesSynced} · vectors:${vectorsIndexed} · catalog:${totalCatalogTitles} · ${(durationMs / 1000).toFixed(1)}s`;

      await this.providerOpsRepo.finishSyncJob({
        jobId: job.id,
        status: "COMPLETED",
        checkpoint: checkpoint.slice(0, 250),
        itemsProcessed,
        itemsCreated,
        itemsUpdated,
        duplicatesSkipped: 0,
        reviewsQueued: 0,
        finishedAt: new Date(),
        errorMessage: null,
      });

      const summary: CatalogSyncRunSummary = {
        mode: "freshness",
        moviesCreated: movies.created,
        moviesUpdated: movies.updated,
        seriesCreated: series.created,
        seriesUpdated: series.updated,
        creditsBackfilled,
        scheduleEpisodesSynced,
        vectorsIndexed,
        totalCatalogTitles,
        durationMs,
      };
      this.log("Freshness sync complete", summary as unknown as Record<string, unknown>);
      return summary;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      await this.providerOpsRepo.finishSyncJob({
        jobId: job.id,
        status: "FAILED",
        checkpoint: `Failed after ${((Date.now() - t0) / 1000).toFixed(1)}s`,
        itemsProcessed: 0,
        itemsCreated: 0,
        itemsUpdated: 0,
        duplicatesSkipped: 0,
        reviewsQueued: 0,
        finishedAt: new Date(),
        errorMessage,
      });
      throw err;
    }
  }

  /**
   * Weekly Deep Catalog Expansion: rotates across decades, Georgian & world cinema, documentaries, animation.
   */
  async runDeepExpansionSync(
    sliceOverride?: number,
    trigger: "worker" | "admin" = "worker",
  ): Promise<CatalogSyncRunSummary> {
    const startedAt = new Date();
    const t0 = Date.now();
    const weekNumber = Math.floor(Date.now() / (7 * 86_400_000));
    const slices = [
      "sort_by=vote_average.desc&vote_count.gte=500&primary_release_date.gte=2020-01-01",
      "sort_by=vote_average.desc&vote_count.gte=800&primary_release_date.gte=2010-01-01&primary_release_date.lte=2019-12-31",
      "sort_by=vote_average.desc&vote_count.gte=800&primary_release_date.gte=2000-01-01&primary_release_date.lte=2009-12-31",
      "sort_by=vote_average.desc&vote_count.gte=500&primary_release_date.gte=1990-01-01&primary_release_date.lte=1999-12-31",
      "sort_by=vote_average.desc&vote_count.gte=300&primary_release_date.gte=1970-01-01&primary_release_date.lte=1989-12-31",
      "sort_by=popularity.desc&with_original_language=ka",
      "sort_by=vote_average.desc&vote_count.gte=300&with_original_language=fr|it|de|es|ja|ko",
      "sort_by=vote_average.desc&vote_count.gte=250&with_genres=99|16",
    ];
    const sliceIdx = (sliceOverride ?? weekNumber) % slices.length;
    const filter = slices[sliceIdx]!;

    const job = await this.providerOpsRepo.createSyncJob({
      providerId: "auto-sync",
      jobType: `${trigger}:deep:slice-${sliceIdx}`,
      checkpoint: `Starting deep catalog expansion slice #${sliceIdx}...`,
      startedAt,
    });

    try {
      const apiKey = this.config.tmdbApiKey?.trim();
      const movieIds = new Set<number>();
      const seriesIds = new Set<number>();

      if (apiKey) {
        for (const page of [1, 2, 3]) {
          const data = await fetchJsonWithRetry<{
            results?: Array<{ id: number; poster_path?: string | null }>;
          }>(
            `${this.tmdbBaseUrl}/discover/movie?${filter}&page=${page}&api_key=${encodeURIComponent(apiKey)}&language=en-US&include_adult=false`,
          );
          for (const r of data?.results ?? []) {
            if (r.id && r.poster_path) movieIds.add(r.id);
          }
          await sleep(110);
        }

        const tvData = await fetchJsonWithRetry<{
          results?: Array<{ id: number; poster_path?: string | null }>;
        }>(
          `${this.tmdbBaseUrl}/discover/tv?sort_by=vote_average.desc&vote_count.gte=300&page=${(sliceIdx % 5) + 1}&api_key=${encodeURIComponent(apiKey)}&language=en-US`,
        );
        for (const r of tvData?.results ?? []) {
          if (r.id && r.poster_path) seriesIds.add(r.id);
        }
      }

      const movies = await this.upsertTmdbMovieIds([...movieIds], 60);
      const series = await this.upsertTmdbSeriesIds([...seriesIds], 20);
      const creditsBackfilled = await this.backfillMissingCredits(50);
      const vectorsIndexed = await this.indexNewVectorsIncremental(200);
      const totalCatalogTitles = await this.prisma.title.count({ where: { isTombstoned: false } });
      const durationMs = Date.now() - t0;

      const itemsCreated = movies.created + series.created;
      const itemsUpdated = movies.updated + series.updated + creditsBackfilled;
      const itemsProcessed = itemsCreated + itemsUpdated;
      const checkpoint = `slice#${sliceIdx} · movies:+${movies.created}/${movies.updated}u · series:+${series.created}/${series.updated}u · credits:${creditsBackfilled} · vectors:${vectorsIndexed} · catalog:${totalCatalogTitles} · ${(durationMs / 1000).toFixed(1)}s`;

      await this.providerOpsRepo.finishSyncJob({
        jobId: job.id,
        status: "COMPLETED",
        checkpoint: checkpoint.slice(0, 250),
        itemsProcessed,
        itemsCreated,
        itemsUpdated,
        duplicatesSkipped: 0,
        reviewsQueued: 0,
        finishedAt: new Date(),
        errorMessage: null,
      });

      const summary: CatalogSyncRunSummary = {
        mode: "deep",
        moviesCreated: movies.created,
        moviesUpdated: movies.updated,
        seriesCreated: series.created,
        seriesUpdated: series.updated,
        creditsBackfilled,
        scheduleEpisodesSynced: 0,
        vectorsIndexed,
        totalCatalogTitles,
        durationMs,
      };
      this.log("Deep expansion sync complete", { sliceIdx, ...summary });
      return summary;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      await this.providerOpsRepo.finishSyncJob({
        jobId: job.id,
        status: "FAILED",
        checkpoint: `Slice #${sliceIdx} failed after ${((Date.now() - t0) / 1000).toFixed(1)}s`,
        itemsProcessed: 0,
        itemsCreated: 0,
        itemsUpdated: 0,
        duplicatesSkipped: 0,
        reviewsQueued: 0,
        finishedAt: new Date(),
        errorMessage,
      });
      throw err;
    }
  }
}
