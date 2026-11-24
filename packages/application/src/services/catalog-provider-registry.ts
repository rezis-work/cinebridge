import { inject, injectable, multiInject, optional } from "inversify";
import { ForbiddenError, NotFoundError, type TitleType } from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type { CatalogRuntimeConfig } from "../ports/catalog.js";
import type {
  MovieMetadataProvider,
  NormalizedTitleInput,
  ProviderDescriptor,
  ProviderHealthSnapshot,
  TVProvider,
} from "../ports/providers.js";
import type { Logger } from "../ports/services.js";

export interface DegradedSourceNotice {
  providerId: string;
  reason: string;
  staleFallbackUsed: boolean;
}

export interface ExternalSearchOutcome {
  records: NormalizedTitleInput[];
  sources: string[];
  degradedSources: DegradedSourceNotice[];
}

/**
 * Capability-aware Provider Registry using InversifyJS @multiInject (Specification Section 08).
 * Adding a new MovieMetadataProvider or TVProvider requires binding it in the composition root
 * without modifying any use case.
 */
@injectable()
export class CatalogProviderRegistry {
  private readonly movieProviders: MovieMetadataProvider[];
  private readonly tvProviders: TVProvider[];

  constructor(
    @multiInject(TYPES.MovieMetadataProvider)
    @optional()
    movieProviders: MovieMetadataProvider[] = [],
    @multiInject(TYPES.TVProvider)
    @optional()
    tvProviders: TVProvider[] = [],
    @inject(TYPES.CatalogRuntimeConfig)
    private readonly runtimeConfig: CatalogRuntimeConfig,
    @inject(TYPES.Logger)
    private readonly logger: Logger,
  ) {
    this.movieProviders = movieProviders;
    this.tvProviders = tvProviders;
  }

  private isPermitted(provider: ProviderDescriptor): { ok: boolean; reason?: string } {
    if (this.runtimeConfig.commercialMode && !provider.commercialAllowed) {
      return {
        ok: false,
        reason: `Provider '${provider.providerId}' is blocked by commercial rights gate`,
      };
    }
    const health = provider.getHealth();
    if (health.dailyRequests >= health.dailyQuotaLimit) {
      return {
        ok: false,
        reason: `Provider '${provider.providerId}' daily quota exhausted`,
      };
    }
    if (health.circuitState === "OPEN") {
      return {
        ok: false,
        reason: `Provider '${provider.providerId}' circuit breaker is OPEN`,
      };
    }
    return { ok: true };
  }

  getMovieProvider(providerId: string): MovieMetadataProvider {
    const provider = this.movieProviders.find((p) => p.providerId === providerId);
    if (!provider) {
      throw new NotFoundError("MovieMetadataProvider", providerId);
    }
    if (this.runtimeConfig.commercialMode && !provider.commercialAllowed) {
      throw new ForbiddenError(
        `Provider '${providerId}' is not cleared for commercial usage`,
        "PROVIDER_RIGHTS_BLOCKED",
      );
    }
    return provider;
  }

  getTVProvider(providerId: string): TVProvider {
    const provider = this.tvProviders.find((p) => p.providerId === providerId);
    if (!provider) {
      throw new NotFoundError("TVProvider", providerId);
    }
    if (this.runtimeConfig.commercialMode && !provider.commercialAllowed) {
      throw new ForbiddenError(
        `Provider '${providerId}' is not cleared for commercial usage`,
        "PROVIDER_RIGHTS_BLOCKED",
      );
    }
    return provider;
  }

  /**
   * Strict source-bound external ID lookup.
   * NEVER falls back to another provider with an incompatible provider ID.
   */
  async fetchTitleByProviderExternalId(
    providerId: string,
    externalId: string,
  ): Promise<NormalizedTitleInput | null> {
    const movieProvider = this.movieProviders.find((p) => p.providerId === providerId);
    if (movieProvider) {
      const check = this.isPermitted(movieProvider);
      if (!check.ok) {
        throw new ForbiddenError(check.reason ?? "Provider unavailable", "PROVIDER_UNAVAILABLE");
      }
      return movieProvider.getMovieByExternalId(externalId);
    }

    const tvProvider = this.tvProviders.find((p) => p.providerId === providerId);
    if (tvProvider) {
      const check = this.isPermitted(tvProvider);
      if (!check.ok) {
        throw new ForbiddenError(check.reason ?? "Provider unavailable", "PROVIDER_UNAVAILABLE");
      }
      return tvProvider.getSeriesByExternalId(externalId);
    }

    throw new NotFoundError("CatalogProvider", providerId);
  }

  async searchExternal(params: {
    query: string;
    type?: TitleType;
    limit?: number;
  }): Promise<ExternalSearchOutcome> {
    const records: NormalizedTitleInput[] = [];
    const sources: string[] = [];
    const degradedSources: DegradedSourceNotice[] = [];

    if (!params.type || params.type === "MOVIE") {
      for (const provider of this.movieProviders) {
        const perm = this.isPermitted(provider);
        if (!perm.ok) {
          degradedSources.push({
            providerId: provider.providerId,
            reason: perm.reason ?? "Unavailable",
            staleFallbackUsed: true,
          });
          continue;
        }
        try {
          const hits = await provider.searchMovies(params.query, { limit: params.limit });
          records.push(...hits);
          sources.push(provider.providerId);
        } catch (err) {
          const reason = err instanceof Error ? err.message : "Provider request failed";
          this.logger.warn("Movie provider search degraded", {
            providerId: provider.providerId,
            reason,
          });
          degradedSources.push({
            providerId: provider.providerId,
            reason,
            staleFallbackUsed: true,
          });
        }
      }
    }

    if (!params.type || params.type === "SERIES") {
      for (const provider of this.tvProviders) {
        const perm = this.isPermitted(provider);
        if (!perm.ok) {
          degradedSources.push({
            providerId: provider.providerId,
            reason: perm.reason ?? "Unavailable",
            staleFallbackUsed: true,
          });
          continue;
        }
        try {
          const hits = await provider.searchSeries(params.query, { limit: params.limit });
          records.push(...hits);
          sources.push(provider.providerId);
        } catch (err) {
          const reason = err instanceof Error ? err.message : "Provider request failed";
          this.logger.warn("TV provider search degraded", {
            providerId: provider.providerId,
            reason,
          });
          degradedSources.push({
            providerId: provider.providerId,
            reason,
            staleFallbackUsed: true,
          });
        }
      }
    }

    return { records, sources, degradedSources };
  }

  getAllHealthSnapshots(): ProviderHealthSnapshot[] {
    return [
      ...this.movieProviders.map((p) => p.getHealth()),
      ...this.tvProviders.map((p) => p.getHealth()),
    ];
  }
}
