import type { AvailabilityOffer, TitleTrailer } from "@cinebridge/domain";
import type { NormalizedOfferInput, NormalizedTrailerInput } from "./providers.js";

export interface DiscoveryRepository {
  listAvailabilityOffers(titleId: string, countryCode: string): Promise<AvailabilityOffer[]>;
  upsertAvailabilityOffers(
    titleId: string,
    offers: NormalizedOfferInput[],
  ): Promise<AvailabilityOffer[]>;
  listTitleTrailers(titleId: string): Promise<TitleTrailer[]>;
  upsertTitleTrailers(
    titleId: string,
    trailers: NormalizedTrailerInput[],
  ): Promise<TitleTrailer[]>;
}
