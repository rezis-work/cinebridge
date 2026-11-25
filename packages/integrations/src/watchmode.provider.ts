import { injectable } from "inversify";
import type {
  AvailabilityProvider,
  NormalizedOfferInput,
  ProviderHealthSnapshot,
} from "@cinebridge/application";
import type { LicensePolicy } from "@cinebridge/domain";
import { ProviderHttpError, ResilientProviderExecutor, type ResilienceOptions } from "./resilience.js";
import type { FetchLike } from "./tmdb.provider.js";

const WATCHMODE_ATTRIBUTION = "Streaming availability data provided by Watchmode.";

export interface WatchmodeProviderConfig {
  apiKey?: string;
  baseUrl?: string;
  commercialAllowed?: boolean;
  fetchFn?: FetchLike;
  resilience?: Partial<Omit<ResilienceOptions, "providerId">>;
}

interface WatchmodeSourceItem {
  source_id?: number;
  name: string;
  type: "sub" | "rent" | "buy" | "free" | string;
  region?: string;
  web_url?: string;
  format?: string | null;
  price?: number | null;
}

function mapOfferType(raw: string): "SUBSCRIPTION" | "RENT" | "BUY" | "FREE" {
  const lower = raw.toLowerCase();
  if (lower === "sub" || lower === "subscription") return "SUBSCRIPTION";
  if (lower === "rent") return "RENT";
  if (lower === "buy" || lower === "purchase") return "BUY";
  return "FREE";
}

function toServiceKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

@injectable()
export class WatchmodeAvailabilityProvider implements AvailabilityProvider {
  public readonly providerId = "watchmode";
  public readonly displayName = "Watchmode";
  public readonly attributionRequired = true;
  public readonly attributionText = WATCHMODE_ATTRIBUTION;
  public readonly licensePolicy: LicensePolicy;
  public readonly commercialAllowed: boolean;
  public readonly redistributableFields: readonly string[] = [];
  public readonly cacheTtlSeconds = 21_600;

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike;
  private readonly executor: ResilientProviderExecutor;

  constructor(config: WatchmodeProviderConfig = {}) {
    this.apiKey = config.apiKey ?? "";
    this.baseUrl = (config.baseUrl ?? "https://api.watchmode.com/v1").replace(/\/$/, "");
    this.commercialAllowed = config.commercialAllowed ?? false;
    this.licensePolicy = this.commercialAllowed
      ? "COMMERCIAL_LICENSED"
      : "NON_COMMERCIAL_ATTRIBUTION";
    this.fetchFn = config.fetchFn ?? fetch;
    this.executor = new ResilientProviderExecutor({
      providerId: this.providerId,
      timeoutMs: 5000,
      maxRetries: 1,
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
      maxConcurrent: 3,
      dailyQuotaLimit: 1_000,
      ...config.resilience,
    });
  }

  async getOffersForTitle(params: {
    imdbId?: string | null;
    tmdbId?: string | null;
    countryCode: string;
  }): Promise<NormalizedOfferInput[]> {
    if (!this.apiKey) {
      throw new ProviderHttpError(this.providerId, 401, "WATCHMODE_API_KEY is not configured");
    }

    const searchValue = params.imdbId ?? (params.tmdbId ? `movie-${params.tmdbId}` : null);
    if (!searchValue) return [];

    const region = params.countryCode.toUpperCase();
    const url = new URL(`${this.baseUrl}/title/${encodeURIComponent(searchValue)}/sources/`);
    url.searchParams.set("apiKey", this.apiKey);
    url.searchParams.set("regions", region);

    const sources = await this.executor.execute(async (signal) => {
      const res = await this.fetchFn(url.toString(), {
        headers: { Accept: "application/json" },
        signal,
      });
      if (res.status === 404) return [] as WatchmodeSourceItem[];
      if (!res.ok) {
        throw new ProviderHttpError(
          this.providerId,
          res.status,
          `Watchmode API returned HTTP ${res.status}`,
        );
      }
      return (await res.json()) as WatchmodeSourceItem[];
    });

    const now = new Date();
    const currencyCode = region === "GE" ? "GEL" : region === "GB" ? "GBP" : "USD";
    return (sources ?? [])
      .filter((s) => Boolean(s.web_url))
      .map((s) => ({
        serviceKey: toServiceKey(s.name),
        serviceName: s.name,
        countryCode: (s.region ?? region).toUpperCase(),
        offerType: mapOfferType(s.type),
        priceMinor: typeof s.price === "number" ? Math.round(s.price * 100) : null,
        currencyCode: typeof s.price === "number" ? currencyCode : null,
        quality: s.format ?? null,
        deepLinkUrl: s.web_url!,
        provider: this.providerId,
        attributionText: this.attributionText,
        lastCheckedAt: now,
      }));
  }

  getHealth(): ProviderHealthSnapshot {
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
}
