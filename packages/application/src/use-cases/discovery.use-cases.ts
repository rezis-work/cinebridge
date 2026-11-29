import { inject, injectable, multiInject, optional } from "inversify";
import {
  NotFoundError,
  type AuthenticatedPrincipal,
  type AvailabilityOffer,
  type TitleTrailer,
  type UserAccount,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type { CatalogRepository, CatalogRuntimeConfig } from "../ports/catalog.js";
import type { DiscoveryRepository } from "../ports/discovery.js";
import type { AvailabilityProvider, TrailerProvider } from "../ports/providers.js";
import type { UpdatePreferencesInput, UserRepository } from "../ports/repositories.js";
import type { Logger } from "../ports/services.js";
import type { DegradedSourceNotice } from "../services/catalog-provider-registry.js";

export interface TitleAvailabilityResult {
  titleId: string;
  countryCode: string;
  offers: Array<AvailabilityOffer & { matchesUserSubscription: boolean }>;
  userSelectedServices: string[];
  lastCheckedAt: string | null;
  sources: string[];
  attributions: string[];
  degradedSources: DegradedSourceNotice[];
}

export interface TitleTrailersResult {
  titleId: string;
  trailers: TitleTrailer[];
  attributions: string[];
  degradedSources: DegradedSourceNotice[];
}

@injectable()
export class DiscoveryEnrichmentUseCase {
  constructor(
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.DiscoveryRepository) private readonly discoveryRepo: DiscoveryRepository,
    @inject(TYPES.UserRepository) private readonly userRepo: UserRepository,
    @inject(TYPES.CatalogRuntimeConfig) private readonly runtimeConfig: CatalogRuntimeConfig,
    @inject(TYPES.Logger) private readonly logger: Logger,
    @multiInject(TYPES.AvailabilityProvider)
    @optional()
    private readonly availabilityProviders: AvailabilityProvider[] = [],
    @multiInject(TYPES.TrailerProvider)
    @optional()
    private readonly trailerProviders: TrailerProvider[] = [],
  ) {}

  async getAvailabilityForTitle(params: {
    titleId: string;
    countryCode: string;
    refresh?: boolean;
    viewer: AuthenticatedPrincipal | null;
  }): Promise<TitleAvailabilityResult> {
    const title = await this.catalogRepo.getTitleDetailById(params.titleId);
    if (!title || title.isTombstoned) {
      throw new NotFoundError("Title", params.titleId);
    }

    const countryCode = params.countryCode.toUpperCase();
    const degradedSources: DegradedSourceNotice[] = [];
    const sources = new Set<string>(["local_availability_cache"]);

    let offers = await this.discoveryRepo.listAvailabilityOffers(title.id, countryCode);

    if (params.refresh || offers.length === 0) {
      const imdbId =
        title.externalIdentifiers.find((e) => e.provider === "imdb")?.externalId ?? null;
      const tmdbId =
        title.externalIdentifiers.find((e) => e.provider === "tmdb")?.externalId ?? null;

      for (const provider of this.availabilityProviders) {
        if (this.runtimeConfig.commercialMode && !provider.commercialAllowed) {
          degradedSources.push({
            providerId: provider.providerId,
            reason: `Provider '${provider.providerId}' blocked by commercial rights gate`,
            staleFallbackUsed: offers.length > 0,
          });
          continue;
        }
        const health = provider.getHealth();
        if (health.circuitState === "OPEN") {
          degradedSources.push({
            providerId: provider.providerId,
            reason: `Provider '${provider.providerId}' circuit breaker is OPEN`,
            staleFallbackUsed: offers.length > 0,
          });
          continue;
        }
        try {
          const fresh = await provider.getOffersForTitle({
            imdbId,
            tmdbId,
            titleType: title.type,
            countryCode,
          });
          if (fresh.length > 0) {
            await this.discoveryRepo.upsertAvailabilityOffers(title.id, fresh);
            sources.add(provider.providerId);
          }
        } catch (err) {
          const reason = err instanceof Error ? err.message : "Availability provider unavailable";
          this.logger.warn("Availability provider degraded", {
            providerId: provider.providerId,
            titleId: title.id,
            countryCode,
            reason,
          });
          degradedSources.push({
            providerId: provider.providerId,
            reason,
            staleFallbackUsed: offers.length > 0,
          });
        }
      }

      offers = await this.discoveryRepo.listAvailabilityOffers(title.id, countryCode);
    }

    let userSelectedServices: string[] = [];
    if (params.viewer) {
      const account = await this.userRepo.findAccountById(params.viewer.userId);
      userSelectedServices = account?.preference.selectedStreamingServices ?? [];
    }
    const selectedSet = new Set(userSelectedServices.map((s) => s.toLowerCase()));

    const attributions = [...new Set(offers.map((o) => o.attributionText))];
    for (const o of offers) sources.add(o.provider);

    const lastCheckedAt =
      offers.length > 0
        ? new Date(
            Math.max(...offers.map((o) => o.lastCheckedAt.getTime())),
          ).toISOString()
        : null;

    return {
      titleId: title.id,
      countryCode,
      offers: offers.map((o) => ({
        ...o,
        matchesUserSubscription:
          o.offerType === "SUBSCRIPTION" &&
          (selectedSet.has(o.service.providerKey.toLowerCase()) ||
            selectedSet.has(o.service.name.toLowerCase())),
      })),
      userSelectedServices,
      lastCheckedAt,
      sources: [...sources],
      attributions,
      degradedSources,
    };
  }

  async getTrailersForTitle(params: {
    titleId: string;
    refresh?: boolean;
  }): Promise<TitleTrailersResult> {
    const title = await this.catalogRepo.getTitleDetailById(params.titleId);
    if (!title || title.isTombstoned) {
      throw new NotFoundError("Title", params.titleId);
    }

    const degradedSources: DegradedSourceNotice[] = [];
    let trailers = await this.discoveryRepo.listTitleTrailers(title.id);

    if (params.refresh || trailers.length === 0) {
      for (const provider of this.trailerProviders) {
        const health = provider.getHealth();
        if (health.circuitState === "OPEN") {
          degradedSources.push({
            providerId: provider.providerId,
            reason: `Provider '${provider.providerId}' circuit breaker is OPEN`,
            staleFallbackUsed: trailers.length > 0,
          });
          continue;
        }
        try {
          const fresh = await provider.getOfficialTrailers({
            title: title.canonicalTitle,
            releaseYear: title.releaseYear,
            limit: 3,
          });
          if (fresh.length > 0) {
            await this.discoveryRepo.upsertTitleTrailers(title.id, fresh);
          }
        } catch (err) {
          const reason = err instanceof Error ? err.message : "Trailer provider unavailable";
          this.logger.warn("Trailer provider degraded", {
            providerId: provider.providerId,
            titleId: title.id,
            reason,
          });
          degradedSources.push({
            providerId: provider.providerId,
            reason,
            staleFallbackUsed: trailers.length > 0,
          });
        }
      }
      trailers = await this.discoveryRepo.listTitleTrailers(title.id);
    }

    return {
      titleId: title.id,
      trailers,
      attributions: [...new Set(trailers.map((t) => t.attributionText))],
      degradedSources,
    };
  }

  async updatePreferences(
    principal: AuthenticatedPrincipal,
    input: UpdatePreferencesInput,
  ): Promise<UserAccount> {
    const updated = await this.userRepo.updatePreferences(principal.userId, {
      ...input,
      ...(input.countryCode ? { countryCode: input.countryCode.toUpperCase() } : {}),
      ...(input.currencyCode ? { currencyCode: input.currencyCode.toUpperCase() } : {}),
      ...(input.selectedStreamingServices
        ? {
            selectedStreamingServices: [
              ...new Set(input.selectedStreamingServices.map((s) => s.trim().toLowerCase()).filter(Boolean)),
            ],
          }
        : {}),
    });
    if (!updated) {
      throw new NotFoundError("User", principal.userId);
    }
    return updated;
  }

  async updateProfile(
    principal: AuthenticatedPrincipal,
    input: {
      displayName?: string;
      bio?: string | null;
      avatarAssetKey?: string | null;
      bannerAssetKey?: string | null;
      accentTheme?: "amber" | "rose" | "emerald" | "sky" | "violet";
      pinnedFavoriteTitleIds?: string[];
      showPassportPublicly?: boolean;
      isPrivate?: boolean;
    },
  ): Promise<UserAccount> {
    if (!this.userRepo.updateProfile) {
      throw new NotFoundError("User", principal.userId);
    }
    const updated = await this.userRepo.updateProfile(principal.userId, {
      ...(input.displayName !== undefined ? { displayName: input.displayName.trim() } : {}),
      ...(input.bio !== undefined ? { bio: input.bio ? input.bio.trim() : null } : {}),
      ...(input.avatarAssetKey !== undefined
        ? { avatarAssetKey: input.avatarAssetKey ? input.avatarAssetKey.trim() : null }
        : {}),
      ...(input.bannerAssetKey !== undefined
        ? { bannerAssetKey: input.bannerAssetKey ? input.bannerAssetKey.trim() : null }
        : {}),
      ...(input.accentTheme !== undefined ? { accentTheme: input.accentTheme } : {}),
      ...(input.pinnedFavoriteTitleIds !== undefined
        ? { pinnedFavoriteTitleIds: [...new Set(input.pinnedFavoriteTitleIds)].slice(0, 4) }
        : {}),
      ...(input.showPassportPublicly !== undefined
        ? { showPassportPublicly: input.showPassportPublicly }
        : {}),
      ...(input.isPrivate !== undefined ? { isPrivate: input.isPrivate } : {}),
    });
    if (!updated) {
      throw new NotFoundError("User", principal.userId);
    }
    return updated;
  }
}
