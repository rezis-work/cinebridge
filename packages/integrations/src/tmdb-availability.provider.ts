import { injectable } from "inversify";
import type {
  AvailabilityProvider,
  NormalizedOfferInput,
  ProviderHealthSnapshot,
} from "@cinebridge/application";
import type { LicensePolicy } from "@cinebridge/domain";
import { ProviderHttpError, ResilientProviderExecutor, type ResilienceOptions } from "./resilience.js";
import type { FetchLike } from "./tmdb.provider.js";

const TMDB_WATCH_ATTRIBUTION =
  "Streaming availability data provided by JustWatch via TMDB.";

export interface TmdbAvailabilityProviderConfig {
  apiKey?: string;
  baseUrl?: string;
  commercialAllowed?: boolean;
  fetchFn?: FetchLike;
  resilience?: Partial<Omit<ResilienceOptions, "providerId">>;
}

interface TmdbWatchProviderEntry {
  provider_id: number;
  provider_name: string;
  logo_path?: string | null;
  display_priority?: number;
}

interface TmdbWatchRegionBucket {
  link?: string;
  flatrate?: TmdbWatchProviderEntry[];
  free?: TmdbWatchProviderEntry[];
  ads?: TmdbWatchProviderEntry[];
  rent?: TmdbWatchProviderEntry[];
  buy?: TmdbWatchProviderEntry[];
}

interface TmdbWatchProvidersResponse {
  id?: number;
  results?: Record<string, TmdbWatchRegionBucket>;
}

/**
 * Normalizes TMDB/JustWatch provider names into clean canonical subscription keys
 * so "Netflix Standard with Ads", "HBO Max", "Amazon Prime Video", etc. match user subscriptions reliably.
 */
export function canonicalizeStreamingService(rawName: string): {
  serviceKey: string;
  serviceName: string;
} {
  const lower = rawName.toLowerCase().trim();
  if (lower.includes("netflix")) return { serviceKey: "netflix", serviceName: "Netflix" };
  if (lower === "max" || lower.startsWith("max ") || lower.includes("hbo max")) {
    return { serviceKey: "max", serviceName: "Max" };
  }
  if (lower.includes("disney")) return { serviceKey: "disney_plus", serviceName: "Disney+" };
  if (lower.includes("apple tv")) return { serviceKey: "apple_tv_plus", serviceName: "Apple TV+" };
  if (lower.includes("prime video") || lower === "amazon video" || lower.includes("amazon prime")) {
    return { serviceKey: "prime_video", serviceName: "Prime Video" };
  }
  if (lower.includes("hulu")) return { serviceKey: "hulu", serviceName: "Hulu" };
  if (lower.includes("paramount")) return { serviceKey: "paramount_plus", serviceName: "Paramount+" };
  if (lower.includes("peacock")) return { serviceKey: "peacock", serviceName: "Peacock" };
  if (lower.includes("mubi")) return { serviceKey: "mubi", serviceName: "MUBI" };
  if (lower.includes("crunchyroll")) return { serviceKey: "crunchyroll", serviceName: "Crunchyroll" };
  if (lower.includes("skyshowtime")) return { serviceKey: "skyshowtime", serviceName: "SkyShowtime" };
  if (lower.includes("youtube")) return { serviceKey: "youtube", serviceName: "YouTube" };
  if (lower.includes("google play")) return { serviceKey: "google_play", serviceName: "Google Play" };

  const fallbackKey = lower.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "streaming";
  return { serviceKey: fallbackKey, serviceName: rawName.trim() };
}

function parseTmdbId(
  rawTmdbId: string,
  hintType?: "MOVIE" | "SERIES",
): { mediaSegment: "movie" | "tv"; numericId: string } | null {
  const trimmed = rawTmdbId.trim();
  if (!trimmed) return null;

  const prefixed = /^(movie|tv):(\d+)$/i.exec(trimmed);
  if (prefixed) {
    return {
      mediaSegment: prefixed[1]!.toLowerCase() === "tv" ? "tv" : "movie",
      numericId: prefixed[2]!,
    };
  }

  if (/^\d+$/.test(trimmed)) {
    return {
      mediaSegment: hintType === "SERIES" ? "tv" : "movie",
      numericId: trimmed,
    };
  }

  return null;
}

@injectable()
export class TmdbWatchProvidersAvailabilityProvider implements AvailabilityProvider {
  public readonly providerId = "tmdb_watch_providers";
  public readonly displayName = "TMDB Watch Providers (JustWatch)";
  public readonly attributionRequired = true;
  public readonly attributionText = TMDB_WATCH_ATTRIBUTION;
  public readonly licensePolicy: LicensePolicy;
  public readonly commercialAllowed: boolean;
  public readonly redistributableFields: readonly string[] = [];
  public readonly cacheTtlSeconds = 21_600;

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike;
  private readonly executor: ResilientProviderExecutor;

  constructor(config: TmdbAvailabilityProviderConfig = {}) {
    this.apiKey = config.apiKey ?? "";
    this.baseUrl = (config.baseUrl ?? "https://api.themoviedb.org/3").replace(/\/$/, "");
    this.commercialAllowed = config.commercialAllowed ?? true;
    this.licensePolicy = this.commercialAllowed
      ? "COMMERCIAL_LICENSED"
      : "NON_COMMERCIAL_ATTRIBUTION";
    this.fetchFn = config.fetchFn ?? fetch;
    this.executor = new ResilientProviderExecutor({
      providerId: this.providerId,
      timeoutMs: 4500,
      maxRetries: 1,
      failureThreshold: 5,
      resetTimeoutMs: 45_000,
      maxConcurrent: 6,
      dailyQuotaLimit: 10_000,
      ...config.resilience,
    });
  }

  public getHealth(): ProviderHealthSnapshot {
    const telemetry = this.executor.getTelemetry();
    return {
      providerId: this.providerId,
      displayName: this.displayName,
      capability: "availability",
      ...telemetry,
      commercialAllowed: this.commercialAllowed,
      licensePolicy: this.licensePolicy,
      attributionText: this.attributionText,
    };
  }

  public async getOffersForTitle(params: {
    imdbId?: string | null;
    tmdbId?: string | null;
    titleType?: "MOVIE" | "SERIES";
    countryCode: string;
  }): Promise<NormalizedOfferInput[]> {
    if (!this.apiKey || !params.tmdbId) return [];

    const parsed = parseTmdbId(params.tmdbId, params.titleType);
    if (!parsed) return [];

    const countryCode = params.countryCode.toUpperCase();
    const url = `${this.baseUrl}/${parsed.mediaSegment}/${parsed.numericId}/watch/providers?api_key=${encodeURIComponent(this.apiKey)}`;

    const payload = await this.executor.execute(async (signal) => {
      const response = await this.fetchFn(url, { signal });
      if (response.status === 404) {
        return { results: {} } as TmdbWatchProvidersResponse;
      }
      if (!response.ok) {
        throw new ProviderHttpError(
          this.providerId,
          response.status,
          `TMDB watch/providers HTTP ${response.status}`,
        );
      }
      return (await response.json()) as TmdbWatchProvidersResponse;
    });

    const bucket = payload.results?.[countryCode];
    if (!bucket) return [];

    const deepLink =
      bucket.link ??
      `https://www.themoviedb.org/${parsed.mediaSegment}/${parsed.numericId}/watch?locale=${countryCode}`;
    const now = new Date();
    const offers: NormalizedOfferInput[] = [];
    const seenKeys = new Set<string>();

    const pushBucket = (
      entries: TmdbWatchProviderEntry[] | undefined,
      offerType: "SUBSCRIPTION" | "FREE" | "RENT" | "BUY",
    ) => {
      if (!entries) return;
      for (const item of entries) {
        if (!item?.provider_name) continue;
        const { serviceKey, serviceName } = canonicalizeStreamingService(item.provider_name);
        const dedupeKey = `${serviceKey}:${offerType}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);

        offers.push({
          serviceKey,
          serviceName,
          serviceLogoUrl: item.logo_path
            ? `https://image.tmdb.org/t/p/w92${item.logo_path}`
            : null,
          serviceHomeUrl: deepLink,
          countryCode,
          offerType,
          priceMinor: null,
          currencyCode: null,
          quality: offerType === "SUBSCRIPTION" || offerType === "FREE" ? "HD" : "HD / 4K",
          deepLinkUrl: deepLink,
          provider: this.providerId,
          attributionText: this.attributionText,
          lastCheckedAt: now,
          leavingAt: null,
        });
      }
    };

    pushBucket(bucket.flatrate, "SUBSCRIPTION");
    pushBucket(bucket.free, "FREE");
    pushBucket(bucket.ads, "FREE");
    pushBucket(bucket.rent, "RENT");
    pushBucket(bucket.buy, "BUY");

    return offers;
  }
}
