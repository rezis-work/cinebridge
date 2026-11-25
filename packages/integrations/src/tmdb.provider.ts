import { injectable } from "inversify";
import type {
  MovieMetadataProvider,
  NormalizedCreditInput,
  NormalizedMediaInput,
  NormalizedPersonDetail,
  NormalizedPersonExternalCredit,
  NormalizedReleaseInput,
  NormalizedTitleInput,
  ProviderHealthSnapshot,
} from "@cinebridge/application";
import type { LicensePolicy } from "@cinebridge/domain";
import { ProviderHttpError, ResilientProviderExecutor, type ResilienceOptions } from "./resilience.js";

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w780";
const TMDB_ATTRIBUTION =
  "This product uses the TMDB API but is not endorsed or certified by TMDB.";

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
};

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface TmdbProviderConfig {
  apiKey?: string;
  baseUrl?: string;
  commercialAllowed?: boolean;
  fetchFn?: FetchLike;
  resilience?: Partial<Omit<ResilienceOptions, "providerId">>;
}

interface TmdbMovieSummaryPayload {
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
  credits?: {
    cast?: Array<{
      id: number;
      name: string;
      known_for_department?: string;
      profile_path?: string | null;
      character?: string;
      order?: number;
    }>;
    crew?: Array<{
      id: number;
      name: string;
      known_for_department?: string;
      profile_path?: string | null;
      department?: string;
      job?: string;
    }>;
  };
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

@injectable()
export class TmdbMovieMetadataProvider implements MovieMetadataProvider {
  public readonly providerId = "tmdb";
  public readonly displayName = "TMDB";
  public readonly attributionRequired = true;
  public readonly attributionText = TMDB_ATTRIBUTION;
  public readonly licensePolicy: LicensePolicy;
  public readonly commercialAllowed: boolean;
  public readonly redistributableFields: readonly string[] = [];
  public readonly cacheTtlSeconds = 3600;

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike;
  private readonly executor: ResilientProviderExecutor;

  constructor(config: TmdbProviderConfig = {}) {
    this.apiKey = config.apiKey ?? "";
    this.baseUrl = (config.baseUrl ?? "https://api.themoviedb.org/3").replace(/\/$/, "");
    this.commercialAllowed = config.commercialAllowed ?? false;
    this.licensePolicy = this.commercialAllowed
      ? "COMMERCIAL_LICENSED"
      : "NON_COMMERCIAL_ATTRIBUTION";
    this.fetchFn = config.fetchFn ?? fetch;
    this.executor = new ResilientProviderExecutor({
      providerId: this.providerId,
      timeoutMs: 5000,
      maxRetries: 2,
      failureThreshold: 3,
      resetTimeoutMs: 30_000,
      maxConcurrent: 4,
      dailyQuotaLimit: 50_000,
      ...config.resilience,
    });
  }

  private async requestJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    if (!this.apiKey) {
      throw new ProviderHttpError(this.providerId, 401, "TMDB_API_KEY is not configured");
    }

    const url = new URL(`${this.baseUrl}${path}`);
    url.searchParams.set("api_key", this.apiKey);
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }

    return this.executor.execute(async (signal) => {
      const response = await this.fetchFn(url.toString(), {
        headers: { Accept: "application/json" },
        signal,
      });

      if (!response.ok) {
        throw new ProviderHttpError(
          this.providerId,
          response.status,
          `TMDB API returned HTTP ${response.status} for ${path}`,
        );
      }

      return (await response.json()) as T;
    });
  }

  private normalizeMovie(raw: TmdbMovieSummaryPayload): NormalizedTitleInput {
    const releaseDate = raw.release_date ? new Date(`${raw.release_date}T00:00:00.000Z`) : null;
    const validReleaseDate =
      releaseDate && !Number.isNaN(releaseDate.getTime()) ? releaseDate : null;
    const releaseYear = validReleaseDate ? validReleaseDate.getUTCFullYear() : null;

    const genres: string[] = raw.genres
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

    const credits: NormalizedCreditInput[] = [];
    if (raw.credits?.cast) {
      for (const member of raw.credits.cast.slice(0, 20)) {
        credits.push({
          personExternalId: String(member.id),
          canonicalName: member.name,
          knownForDepartment: member.known_for_department ?? "Acting",
          profileImageUrl: member.profile_path ? `${TMDB_IMAGE_BASE}${member.profile_path}` : null,
          department: "Acting",
          roleName: "Actor",
          characterName: member.character ?? null,
          billingOrder: member.order ?? null,
        });
      }
    }
    if (raw.credits?.crew) {
      const keyJobs = new Set(["Director", "Screenplay", "Writer", "Producer"]);
      for (const member of raw.credits.crew) {
        if (!member.job || !keyJobs.has(member.job)) continue;
        credits.push({
          personExternalId: String(member.id),
          canonicalName: member.name,
          knownForDepartment: member.known_for_department ?? member.department ?? "Crew",
          profileImageUrl: member.profile_path ? `${TMDB_IMAGE_BASE}${member.profile_path}` : null,
          department: member.department ?? "Directing",
          roleName: member.job,
          characterName: null,
          billingOrder: null,
        });
      }
    }

    const releases: NormalizedReleaseInput[] = [];
    if (raw.release_dates?.results) {
      for (const countryEntry of raw.release_dates.results) {
        const first = countryEntry.release_dates[0];
        if (!first) continue;
        const parsedDate = first.release_date ? new Date(first.release_date) : null;
        releases.push({
          countryCode: countryEntry.iso_3166_1.toUpperCase(),
          releaseDate: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null,
          certification: first.certification?.trim() || null,
          releaseType: mapTmdbReleaseType(first.type),
        });
      }
    }

    const crosswalkIds: Array<{ provider: string; externalId: string }> = [
      { provider: this.providerId, externalId: String(raw.id) },
    ];
    const imdbId = raw.external_ids?.imdb_id ?? raw.imdb_id;
    if (imdbId) {
      crosswalkIds.push({ provider: "imdb", externalId: imdbId });
    }

    const originCountries =
      raw.origin_country && raw.origin_country.length > 0
        ? raw.origin_country
        : (raw.production_countries ?? []).map((c) => c.iso_3166_1);

    const canonicalTitle = (raw.title ?? raw.original_title ?? "Untitled").trim();
    const originalTitle = raw.original_title?.trim() ?? null;
    const aliases =
      originalTitle && originalTitle.toLowerCase() !== canonicalTitle.toLowerCase()
        ? [originalTitle]
        : [];

    return {
      provider: this.providerId,
      externalId: String(raw.id),
      rawUrl: `https://www.themoviedb.org/movie/${raw.id}`,
      type: "MOVIE",
      canonicalTitle,
      originalTitle,
      overview: raw.overview?.trim() || null,
      releaseYear,
      releaseDate: validReleaseDate,
      runtimeMinutes: raw.runtime && raw.runtime > 0 ? raw.runtime : null,
      status: raw.status ?? null,
      originalLanguage: raw.original_language ?? null,
      originCountries,
      aliases,
      popularityScore: raw.popularity ?? 0,
      genres,
      crosswalkIds,
      mediaAssets,
      credits,
      releases,
      licensePolicy: this.licensePolicy,
      attributionText: this.attributionText,
      redistributableFields: this.redistributableFields,
    };
  }

  async searchMovies(
    query: string,
    opts: { locale?: string; limit?: number } = {},
  ): Promise<NormalizedTitleInput[]> {
    const data = await this.requestJson<{ results: TmdbMovieSummaryPayload[] }>("/search/movie", {
      query,
      language: opts.locale ?? "en-US",
      include_adult: "false",
    });
    const limit = opts.limit ?? 10;
    return (data.results ?? []).slice(0, limit).map((item) => this.normalizeMovie(item));
  }

  async getTrendingMovies(
    opts: { locale?: string; limit?: number } = {},
  ): Promise<NormalizedTitleInput[]> {
    const data = await this.requestJson<{ results: TmdbMovieSummaryPayload[] }>(
      "/trending/movie/week",
      {
        language: opts.locale ?? "en-US",
      },
    );
    const limit = opts.limit ?? 10;
    return (data.results ?? []).slice(0, limit).map((item) => this.normalizeMovie(item));
  }

  async getMovieByExternalId(
    externalId: string,
    locale = "en-US",
  ): Promise<NormalizedTitleInput | null> {
    try {
      const data = await this.requestJson<TmdbMovieSummaryPayload>(
        `/movie/${encodeURIComponent(externalId)}`,
        {
          language: locale,
          append_to_response: "credits,release_dates,external_ids",
        },
      );
      return this.normalizeMovie(data);
    } catch (err) {
      if (err instanceof ProviderHttpError && err.statusCode === 404) {
        return null;
      }
      throw err;
    }
  }

  async getPersonByExternalId(externalId: string): Promise<NormalizedPersonDetail | null> {
    try {
      const data = await this.requestJson<{
        id: number;
        name: string;
        known_for_department?: string | null;
        biography?: string | null;
        birthday?: string | null;
        deathday?: string | null;
        place_of_birth?: string | null;
        profile_path?: string | null;
        also_known_as?: string[];
        imdb_id?: string | null;
        homepage?: string | null;
        external_ids?: { imdb_id?: string | null };
        combined_credits?: {
          cast?: Array<{
            id: number;
            media_type?: "movie" | "tv" | string;
            title?: string;
            name?: string;
            release_date?: string | null;
            first_air_date?: string | null;
            character?: string | null;
            poster_path?: string | null;
            popularity?: number;
          }>;
          crew?: Array<{
            id: number;
            media_type?: "movie" | "tv" | string;
            title?: string;
            name?: string;
            release_date?: string | null;
            first_air_date?: string | null;
            job?: string | null;
            department?: string | null;
            poster_path?: string | null;
            popularity?: number;
          }>;
        };
      }>(`/person/${encodeURIComponent(externalId)}`, {
        language: "en-US",
        append_to_response: "combined_credits,external_ids",
      });

      const parsedBirth = data.birthday ? new Date(`${data.birthday}T00:00:00.000Z`) : null;
      const validBirth = parsedBirth && !Number.isNaN(parsedBirth.getTime()) ? parsedBirth : null;

      const dedupedCredits = new Map<string, NormalizedPersonExternalCredit>();
      for (const c of data.combined_credits?.cast ?? []) {
        if (!c.id || (c.media_type !== "movie" && c.media_type !== "tv")) continue;
        const title = (c.title ?? c.name ?? "").trim();
        if (!title) continue;
        const rawDate = c.release_date ?? c.first_air_date ?? "";
        const yr = rawDate ? Number.parseInt(rawDate.slice(0, 4), 10) : NaN;
        const key = `${c.media_type}:${c.id}:Acting`;
        if (!dedupedCredits.has(key)) {
          dedupedCredits.set(key, {
            provider: this.providerId,
            externalId: String(c.id),
            mediaType: c.media_type === "tv" ? "SERIES" : "MOVIE",
            title,
            releaseYear: Number.isFinite(yr) ? yr : null,
            characterName: c.character?.trim() || null,
            roleName: "Actor",
            department: "Acting",
            posterUrl: c.poster_path ? `${TMDB_IMAGE_BASE}${c.poster_path}` : null,
            popularityScore: c.popularity ?? 0,
          });
        }
      }
      for (const c of data.combined_credits?.crew ?? []) {
        if (!c.id || (c.media_type !== "movie" && c.media_type !== "tv")) continue;
        const title = (c.title ?? c.name ?? "").trim();
        if (!title) continue;
        const job = c.job?.trim() || "Crew";
        const dept = c.department?.trim() || "Production";
        const rawDate = c.release_date ?? c.first_air_date ?? "";
        const yr = rawDate ? Number.parseInt(rawDate.slice(0, 4), 10) : NaN;
        const key = `${c.media_type}:${c.id}:${job}`;
        if (!dedupedCredits.has(key)) {
          dedupedCredits.set(key, {
            provider: this.providerId,
            externalId: String(c.id),
            mediaType: c.media_type === "tv" ? "SERIES" : "MOVIE",
            title,
            releaseYear: Number.isFinite(yr) ? yr : null,
            characterName: null,
            roleName: job,
            department: dept,
            posterUrl: c.poster_path ? `${TMDB_IMAGE_BASE}${c.poster_path}` : null,
            popularityScore: c.popularity ?? 0,
          });
        }
      }

      const sortedCredits = [...dedupedCredits.values()]
        .sort((a, b) => b.popularityScore - a.popularityScore)
        .slice(0, 40);

      return {
        provider: this.providerId,
        externalId: String(data.id),
        canonicalName: data.name.trim(),
        knownForDepartment: data.known_for_department ?? null,
        biography: data.biography?.trim() || null,
        birthDate: validBirth,
        deathDate: data.deathday ?? null,
        placeOfBirth: data.place_of_birth ?? null,
        profileImageUrl: data.profile_path ? `${TMDB_IMAGE_BASE}${data.profile_path}` : null,
        aliases: (data.also_known_as ?? []).map((a) => a.trim()).filter(Boolean).slice(0, 12),
        imdbId: data.imdb_id ?? data.external_ids?.imdb_id ?? null,
        homepage: data.homepage ?? null,
        credits: sortedCredits,
        attributionText: this.attributionText,
      };
    } catch (err) {
      if (err instanceof ProviderHttpError && err.statusCode === 404) {
        return null;
      }
      throw err;
    }
  }

  getHealth(): ProviderHealthSnapshot {
    const telemetry = this.executor.getTelemetry();
    return {
      providerId: this.providerId,
      displayName: this.displayName,
      capability: "movie",
      ...telemetry,
      commercialAllowed: this.commercialAllowed,
      licensePolicy: this.licensePolicy,
      attributionText: this.attributionText,
    };
  }
}

function mapTmdbReleaseType(type?: number): string {
  switch (type) {
    case 1:
      return "PREMIERE";
    case 2:
      return "THEATRICAL_LIMITED";
    case 3:
      return "THEATRICAL";
    case 4:
      return "DIGITAL";
    case 5:
      return "PHYSICAL";
    case 6:
      return "TV";
    default:
      return "THEATRICAL";
  }
}
