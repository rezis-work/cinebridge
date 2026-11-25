export const OFFER_TYPES = ["SUBSCRIPTION", "RENT", "BUY", "FREE"] as const;
export type OfferType = (typeof OFFER_TYPES)[number];

export interface StreamingService {
  id: string;
  providerKey: string;
  name: string;
  logoUrl: string | null;
  homeUrl: string | null;
  supportedCountries: string[];
  updatedAt: Date;
}

export interface AvailabilityOffer {
  id: string;
  titleId: string;
  serviceId: string;
  service: StreamingService;
  countryCode: string;
  offerType: OfferType;
  priceMinor: number | null;
  currencyCode: string | null;
  quality: string | null;
  deepLinkUrl: string;
  provider: string;
  attributionText: string;
  lastCheckedAt: Date;
  leavingAt: Date | null;
  isAvailable: boolean;
}

export interface TitleTrailer {
  id: string;
  titleId: string;
  provider: string;
  externalVideoId: string;
  title: string;
  embedUrl: string;
  channelName: string | null;
  language: string | null;
  captionsAvailable: boolean;
  isOfficial: boolean;
  attributionText: string;
  fetchedAt: Date;
}
