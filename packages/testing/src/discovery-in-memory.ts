import { randomUUID } from "node:crypto";
import { injectable } from "inversify";
import type {
  DiscoveryRepository,
  NormalizedOfferInput,
  NormalizedTrailerInput,
} from "@cinebridge/application";
import type { AvailabilityOffer, StreamingService, TitleTrailer } from "@cinebridge/domain";

@injectable()
export class InMemoryDiscoveryRepository implements DiscoveryRepository {
  public readonly services = new Map<string, StreamingService>();
  public readonly offers = new Map<string, AvailabilityOffer[]>();
  public readonly trailers = new Map<string, TitleTrailer[]>();

  async listAvailabilityOffers(
    titleId: string,
    countryCode: string,
  ): Promise<AvailabilityOffer[]> {
    const cc = countryCode.toUpperCase();
    return (this.offers.get(titleId) ?? []).filter(
      (o) => o.countryCode === cc && o.isAvailable,
    );
  }

  async upsertAvailabilityOffers(
    titleId: string,
    inputs: NormalizedOfferInput[],
  ): Promise<AvailabilityOffer[]> {
    const list = this.offers.get(titleId) ?? [];
    for (const input of inputs) {
      const cc = input.countryCode.toUpperCase();
      let service = this.services.get(input.serviceKey);
      if (!service) {
        service = {
          id: randomUUID(),
          providerKey: input.serviceKey,
          name: input.serviceName,
          logoUrl: input.serviceLogoUrl ?? null,
          homeUrl: input.serviceHomeUrl ?? null,
          supportedCountries: [cc],
          updatedAt: input.lastCheckedAt,
        };
        this.services.set(input.serviceKey, service);
      }

      const idx = list.findIndex(
        (o) =>
          o.serviceId === service!.id &&
          o.countryCode === cc &&
          o.offerType === input.offerType &&
          o.provider === input.provider,
      );
      const record: AvailabilityOffer = {
        id: idx >= 0 ? list[idx]!.id : randomUUID(),
        titleId,
        serviceId: service.id,
        service,
        countryCode: cc,
        offerType: input.offerType,
        priceMinor: input.priceMinor,
        currencyCode: input.currencyCode,
        quality: input.quality,
        deepLinkUrl: input.deepLinkUrl,
        provider: input.provider,
        attributionText: input.attributionText,
        lastCheckedAt: input.lastCheckedAt,
        leavingAt: input.leavingAt ?? null,
        isAvailable: true,
      };
      if (idx >= 0) list[idx] = record;
      else list.push(record);
    }
    this.offers.set(titleId, list);
    return list;
  }

  async listTitleTrailers(titleId: string): Promise<TitleTrailer[]> {
    return [...(this.trailers.get(titleId) ?? [])];
  }

  async upsertTitleTrailers(
    titleId: string,
    inputs: NormalizedTrailerInput[],
  ): Promise<TitleTrailer[]> {
    const list = this.trailers.get(titleId) ?? [];
    for (const input of inputs) {
      const idx = list.findIndex(
        (t) => t.provider === input.provider && t.externalVideoId === input.externalVideoId,
      );
      const record: TitleTrailer = {
        id: idx >= 0 ? list[idx]!.id : randomUUID(),
        titleId,
        ...input,
      };
      if (idx >= 0) list[idx] = record;
      else list.push(record);
    }
    this.trailers.set(titleId, list);
    return list;
  }
}
