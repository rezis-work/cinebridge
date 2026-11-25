import { injectable } from "inversify";
import type {
  NormalizedTrailerInput,
  ProviderHealthSnapshot,
  TrailerProvider,
} from "@cinebridge/application";
import type { LicensePolicy } from "@cinebridge/domain";
import { ProviderHttpError, ResilientProviderExecutor, type ResilienceOptions } from "./resilience.js";
import type { FetchLike } from "./tmdb.provider.js";

const YOUTUBE_ATTRIBUTION = "Official trailers embedded via YouTube Player API.";

export interface YouTubeTrailerProviderConfig {
  apiKey?: string;
  baseUrl?: string;
  fetchFn?: FetchLike;
  resilience?: Partial<Omit<ResilienceOptions, "providerId">>;
}

interface YouTubeSearchResponse {
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      channelTitle?: string;
      publishedAt?: string;
    };
  }>;
}

/**
 * Policy-compliant YouTube official trailer embed adapter (Spec Page 08).
 * Strictly emits privacy-enhanced embed URLs (`youtube-nocookie.com/embed/{id}`) —
 * NEVER downloads or rehosts video streams.
 */
@injectable()
export class YouTubeTrailerProvider implements TrailerProvider {
  public readonly providerId = "youtube";
  public readonly displayName = "YouTube Trailers";
  public readonly attributionRequired = true;
  public readonly attributionText = YOUTUBE_ATTRIBUTION;
  public readonly licensePolicy: LicensePolicy = "COMMERCIAL_LICENSED";
  public readonly commercialAllowed = true;
  public readonly redistributableFields: readonly string[] = [];
  public readonly cacheTtlSeconds = 86_400;

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike;
  private readonly executor: ResilientProviderExecutor;

  constructor(config: YouTubeTrailerProviderConfig = {}) {
    this.apiKey = config.apiKey ?? "";
    this.baseUrl = (config.baseUrl ?? "https://www.googleapis.com/youtube/v3").replace(/\/$/, "");
    this.fetchFn = config.fetchFn ?? fetch;
    this.executor = new ResilientProviderExecutor({
      providerId: this.providerId,
      timeoutMs: 5000,
      maxRetries: 1,
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
      maxConcurrent: 3,
      dailyQuotaLimit: 5_000,
      ...config.resilience,
    });
  }

  async getOfficialTrailers(params: {
    title: string;
    releaseYear?: number | null;
    language?: string;
    limit?: number;
  }): Promise<NormalizedTrailerInput[]> {
    if (!this.apiKey) {
      throw new ProviderHttpError(this.providerId, 401, "YOUTUBE_API_KEY is not configured");
    }

    const q = `${params.title}${params.releaseYear ? ` ${params.releaseYear}` : ""} official trailer`;
    const url = new URL(`${this.baseUrl}/search`);
    url.searchParams.set("part", "snippet");
    url.searchParams.set("type", "video");
    url.searchParams.set("videoEmbeddable", "true");
    url.searchParams.set("maxResults", String(params.limit ?? 3));
    url.searchParams.set("q", q);
    url.searchParams.set("key", this.apiKey);

    const data = await this.executor.execute(async (signal) => {
      const res = await this.fetchFn(url.toString(), {
        headers: { Accept: "application/json" },
        signal,
      });
      if (!res.ok) {
        throw new ProviderHttpError(
          this.providerId,
          res.status,
          `YouTube API returned HTTP ${res.status}`,
        );
      }
      return (await res.json()) as YouTubeSearchResponse;
    });

    const now = new Date();
    const out: NormalizedTrailerInput[] = [];
    for (const item of data.items ?? []) {
      const videoId = item.id?.videoId;
      if (!videoId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) continue;
      out.push({
        provider: this.providerId,
        externalVideoId: videoId,
        title: item.snippet?.title?.trim() || `${params.title} Official Trailer`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&cc_load_policy=1`,
        channelName: item.snippet?.channelTitle ?? null,
        language: params.language ?? "en",
        captionsAvailable: true,
        isOfficial: true,
        attributionText: this.attributionText,
        fetchedAt: now,
      });
    }
    return out;
  }

  getHealth(): ProviderHealthSnapshot {
    const telemetry = this.executor.getTelemetry();
    return {
      providerId: this.providerId,
      displayName: this.displayName,
      capability: "trailer",
      ...telemetry,
      commercialAllowed: this.commercialAllowed,
      licensePolicy: this.licensePolicy,
      attributionText: this.attributionText,
    };
  }
}
