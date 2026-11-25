import { injectable } from "inversify";
import type {
  NormalizedCreditInput,
  NormalizedEpisodeInput,
  NormalizedMediaInput,
  NormalizedPersonDetail,
  NormalizedSeasonInput,
  NormalizedTitleInput,
  ProviderHealthSnapshot,
  TVProvider,
} from "@cinebridge/application";
import type { LicensePolicy } from "@cinebridge/domain";
import { ProviderHttpError, ResilientProviderExecutor, type ResilienceOptions } from "./resilience.js";
import type { FetchLike } from "./tmdb.provider.js";

const TVMAZE_ATTRIBUTION = "TV metadata provided by TVmaze (CC BY-SA 4.0).";

export interface TvMazeProviderConfig {
  apiKey?: string;
  baseUrl?: string;
  commercialAllowed?: boolean;
  fetchFn?: FetchLike;
  resilience?: Partial<Omit<ResilienceOptions, "providerId">>;
}

interface TvMazeEpisodePayload {
  id: number;
  season: number;
  number: number | null;
  type?: string;
  name: string;
  airdate?: string | null;
  runtime?: number | null;
  summary?: string | null;
  image?: { medium?: string; original?: string } | null;
}

interface TvMazeCastPayload {
  person: {
    id: number;
    name: string;
    image?: { medium?: string; original?: string } | null;
  };
  character?: {
    name?: string;
  };
}

interface TvMazeShowPayload {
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
  externals?: {
    imdb?: string | null;
    thetvdb?: number | null;
  };
  _embedded?: {
    episodes?: TvMazeEpisodePayload[];
    cast?: TvMazeCastPayload[];
  };
}

function stripHtml(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : null;
}

@injectable()
export class TvMazeProvider implements TVProvider {
  public readonly providerId = "tvmaze";
  public readonly displayName = "TVmaze";
  public readonly attributionRequired = true;
  public readonly attributionText = TVMAZE_ATTRIBUTION;
  public readonly licensePolicy: LicensePolicy;
  public readonly commercialAllowed: boolean;
  public readonly redistributableFields: readonly string[] = [];
  public readonly cacheTtlSeconds = 3600;

  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike;
  private readonly executor: ResilientProviderExecutor;

  constructor(config: TvMazeProviderConfig = {}) {
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl ?? "https://api.tvmaze.com").replace(/\/$/, "");
    this.commercialAllowed = config.commercialAllowed ?? false;
    this.licensePolicy = this.commercialAllowed ? "COMMERCIAL_LICENSED" : "CC_BY_SA_ATTRIBUTION";
    this.fetchFn = config.fetchFn ?? fetch;
    this.executor = new ResilientProviderExecutor({
      providerId: this.providerId,
      timeoutMs: 5000,
      maxRetries: 2,
      failureThreshold: 3,
      resetTimeoutMs: 30_000,
      maxConcurrent: 4,
      dailyQuotaLimit: 20_000,
      ...config.resilience,
    });
  }

  private async requestJson<T>(path: string): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    return this.executor.execute(async (signal) => {
      const response = await this.fetchFn(url, {
        headers: { Accept: "application/json" },
        signal,
      });

      if (!response.ok) {
        throw new ProviderHttpError(
          this.providerId,
          response.status,
          `TVmaze API returned HTTP ${response.status} for ${path}`,
        );
      }

      return (await response.json()) as T;
    });
  }

  private normalizeShow(raw: TvMazeShowPayload): NormalizedTitleInput {
    const releaseDate = raw.premiered ? new Date(`${raw.premiered}T00:00:00.000Z`) : null;
    const validReleaseDate =
      releaseDate && !Number.isNaN(releaseDate.getTime()) ? releaseDate : null;
    const releaseYear = validReleaseDate ? validReleaseDate.getUTCFullYear() : null;

    const mediaAssets: NormalizedMediaInput[] = [];
    const posterUrl = raw.image?.original ?? raw.image?.medium ?? null;
    if (posterUrl) {
      mediaAssets.push({
        kind: "POSTER",
        sourceUrl: posterUrl,
        redistributable: false,
      });
    }

    const crosswalkIds: Array<{ provider: string; externalId: string }> = [
      { provider: this.providerId, externalId: String(raw.id) },
    ];
    if (raw.externals?.imdb) {
      crosswalkIds.push({ provider: "imdb", externalId: raw.externals.imdb });
    }
    if (raw.externals?.thetvdb) {
      crosswalkIds.push({ provider: "tvdb", externalId: String(raw.externals.thetvdb) });
    }

    const credits: NormalizedCreditInput[] = (raw._embedded?.cast ?? [])
      .slice(0, 20)
      .map((entry, idx) => ({
        personExternalId: String(entry.person.id),
        canonicalName: entry.person.name,
        knownForDepartment: "Acting",
        profileImageUrl: entry.person.image?.original ?? entry.person.image?.medium ?? null,
        department: "Acting",
        roleName: "Actor",
        characterName: entry.character?.name ?? null,
        billingOrder: idx,
      }));

    // Group embedded episodes into seasons
    const seasonMap = new Map<number, NormalizedEpisodeInput[]>();
    for (const ep of raw._embedded?.episodes ?? []) {
      const seasonNum = ep.season ?? 1;
      const list = seasonMap.get(seasonNum) ?? [];
      const airDate = ep.airdate ? new Date(`${ep.airdate}T00:00:00.000Z`) : null;
      list.push({
        externalId: String(ep.id),
        episodeNumber: ep.number ?? list.length + 1,
        name: ep.name,
        overview: stripHtml(ep.summary),
        airDate: airDate && !Number.isNaN(airDate.getTime()) ? airDate : null,
        runtimeMinutes: ep.runtime ?? null,
        isSpecial: ep.type === "significant_special" || ep.number === null,
        stillUrl: ep.image?.original ?? ep.image?.medium ?? null,
      });
      seasonMap.set(seasonNum, list);
    }

    const seasons: NormalizedSeasonInput[] = [...seasonMap.entries()]
      .sort(([a], [b]) => a - b)
      .map(([seasonNumber, episodes]) => {
        const sortedEps = episodes.sort((a, b) => a.episodeNumber - b.episodeNumber);
        return {
          seasonNumber,
          name: `Season ${seasonNumber}`,
          overview: null,
          airDate: sortedEps[0]?.airDate ?? null,
          episodeCount: sortedEps.length,
          posterUrl: null,
          episodes: sortedEps,
        };
      });

    const countryCode = raw.network?.country?.code ?? raw.webChannel?.country?.code ?? null;
    const networkName = raw.network?.name ?? raw.webChannel?.name ?? null;

    return {
      provider: this.providerId,
      externalId: String(raw.id),
      rawUrl: raw.url ?? `https://www.tvmaze.com/shows/${raw.id}`,
      type: "SERIES",
      canonicalTitle: raw.name.trim(),
      originalTitle: raw.name.trim(),
      overview: stripHtml(raw.summary),
      releaseYear,
      releaseDate: validReleaseDate,
      runtimeMinutes: raw.averageRuntime ?? raw.runtime ?? null,
      status: raw.status ?? null,
      originalLanguage: raw.language ? raw.language.slice(0, 2).toLowerCase() : null,
      originCountries: countryCode ? [countryCode.toUpperCase()] : [],
      aliases: [],
      popularityScore: raw.weight ?? 0,
      seriesStatus: raw.status ?? null,
      networkName,
      genres: raw.genres ?? [],
      crosswalkIds,
      mediaAssets,
      credits,
      releases: [],
      seasons,
      licensePolicy: this.licensePolicy,
      attributionText: this.attributionText,
      redistributableFields: this.redistributableFields,
    };
  }

  async searchSeries(query: string, opts: { limit?: number } = {}): Promise<NormalizedTitleInput[]> {
    const data = await this.requestJson<Array<{ show: TvMazeShowPayload }>>(
      `/search/shows?q=${encodeURIComponent(query)}`,
    );
    const limit = opts.limit ?? 10;
    return (data ?? []).slice(0, limit).map((item) => this.normalizeShow(item.show));
  }

  async getSeriesByExternalId(externalId: string): Promise<NormalizedTitleInput | null> {
    try {
      const data = await this.requestJson<TvMazeShowPayload>(
        `/shows/${encodeURIComponent(externalId)}?embed[]=episodes&embed[]=cast`,
      );
      return this.normalizeShow(data);
    } catch (err) {
      if (err instanceof ProviderHttpError && err.statusCode === 404) {
        return null;
      }
      throw err;
    }
  }

  async getScheduledSeries(
    opts: { dateIso?: string; limit?: number } = {},
  ): Promise<NormalizedTitleInput[]> {
    const query = opts.dateIso ? `?date=${encodeURIComponent(opts.dateIso)}` : "";
    const data = await this.requestJson<Array<{ show: TvMazeShowPayload }>>(`/schedule${query}`);
    const limit = opts.limit ?? 10;
    const uniqueById = new Map<number, TvMazeShowPayload>();
    for (const item of data ?? []) {
      if (item.show && !uniqueById.has(item.show.id)) {
        uniqueById.set(item.show.id, item.show);
      }
      if (uniqueById.size >= limit) break;
    }
    return [...uniqueById.values()].map((show) => this.normalizeShow(show));
  }

  async getPersonByExternalId(externalId: string): Promise<NormalizedPersonDetail | null> {
    try {
      const data = await this.requestJson<{
        id: number;
        name: string;
        birthday?: string | null;
        deathday?: string | null;
        country?: { name?: string | null } | null;
        image?: { medium?: string; original?: string } | null;
        _embedded?: {
          castcredits?: Array<{
            _embedded?: {
              show?: {
                id: number;
                name: string;
                premiered?: string | null;
                weight?: number;
                image?: { medium?: string; original?: string } | null;
              };
              character?: { name?: string | null };
            };
          }>;
        };
      }>(`/people/${encodeURIComponent(externalId)}?embed=castcredits`);

      const parsedBirth = data.birthday ? new Date(`${data.birthday}T00:00:00.000Z`) : null;
      const validBirth = parsedBirth && !Number.isNaN(parsedBirth.getTime()) ? parsedBirth : null;

      return {
        provider: this.providerId,
        externalId: String(data.id),
        canonicalName: data.name.trim(),
        knownForDepartment: "Acting",
        biography: null,
        birthDate: validBirth,
        deathDate: data.deathday ?? null,
        placeOfBirth: data.country?.name ?? null,
        profileImageUrl: data.image?.original ?? data.image?.medium ?? null,
        aliases: [],
        imdbId: null,
        homepage: null,
        credits: [],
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
      capability: "tv",
      ...telemetry,
      commercialAllowed: this.commercialAllowed,
      licensePolicy: this.licensePolicy,
      attributionText: this.attributionText,
    };
  }
}
