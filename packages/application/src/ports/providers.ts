/**
 * Capability provider interfaces mandated by the CineBridge specification (Section 08).
 * Implementations live in `packages/integrations` and are multi-injected into capability
 * registries inside the API and Worker composition roots.
 */

export interface ProviderDescriptor {
  readonly providerId: string;
  readonly displayName: string;
  readonly attributionRequired: boolean;
  readonly commercialAllowed: boolean;
  readonly redistributableFields: readonly string[];
}

export interface MovieMetadataProvider extends ProviderDescriptor {
  searchMovies(query: string, locale?: string): Promise<unknown[]>;
  getMovieByExternalId(externalId: string, locale?: string): Promise<unknown | null>;
}

export interface TVProvider extends ProviderDescriptor {
  searchSeries(query: string, locale?: string): Promise<unknown[]>;
  getSeriesByExternalId(externalId: string): Promise<unknown | null>;
}

export interface AvailabilityProvider extends ProviderDescriptor {
  getOffersForTitle(externalId: string, countryCode: string): Promise<unknown[]>;
}

export interface TrailerProvider extends ProviderDescriptor {
  getOfficialTrailers(titleQuery: string): Promise<unknown[]>;
}

export interface CinemaProvider extends ProviderDescriptor {
  getShowtimes(cinemaExternalId: string, dateIso: string): Promise<unknown[]>;
}

export interface AIProvider extends ProviderDescriptor {
  generateStructured<T>(prompt: string, schemaName: string): Promise<T>;
}

export interface StorageProvider {
  readonly providerId: string;
  createSignedUploadUrl(params: {
    bucket: string;
    key: string;
    contentType: string;
    maxBytes: number;
    expiresInSeconds: number;
  }): Promise<string>;
  createSignedReadUrl(params: {
    bucket: string;
    key: string;
    expiresInSeconds: number;
  }): Promise<string>;
  deleteObject(bucket: string, key: string): Promise<void>;
}

export interface PaymentProvider extends ProviderDescriptor {
  createCheckoutSession(params: { userId: string; planCode: string }): Promise<{ url: string }>;
}

export interface NotificationProvider extends ProviderDescriptor {
  send(params: { recipientUserId: string; channel: "email" | "push" | "in_app"; subject: string; body: string }): Promise<void>;
}
