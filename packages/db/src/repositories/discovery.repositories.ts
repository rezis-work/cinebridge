import { inject, injectable } from "inversify";
import type { PrismaClient } from "@prisma/client";
import type {
  DiscoveryRepository,
  NormalizedOfferInput,
  NormalizedTrailerInput,
} from "@cinebridge/application";
import type { AvailabilityOffer, TitleTrailer } from "@cinebridge/domain";
import { DB_TYPES } from "../client.js";

@injectable()
export class PrismaDiscoveryRepository implements DiscoveryRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async listAvailabilityOffers(
    titleId: string,
    countryCode: string,
  ): Promise<AvailabilityOffer[]> {
    const rows = await this.prisma.availabilityOffer.findMany({
      where: {
        titleId,
        countryCode: countryCode.toUpperCase(),
        isAvailable: true,
      },
      include: { service: true },
      orderBy: [{ offerType: "asc" }, { service: { name: "asc" } }],
    });
    return rows;
  }

  async upsertAvailabilityOffers(
    titleId: string,
    offers: NormalizedOfferInput[],
  ): Promise<AvailabilityOffer[]> {
    const results: AvailabilityOffer[] = [];
    for (const offer of offers) {
      const country = offer.countryCode.toUpperCase();
      const service = await this.prisma.streamingService.upsert({
        where: { providerKey: offer.serviceKey },
        update: {
          name: offer.serviceName,
          ...(offer.serviceLogoUrl ? { logoUrl: offer.serviceLogoUrl } : {}),
          ...(offer.serviceHomeUrl ? { homeUrl: offer.serviceHomeUrl } : {}),
        },
        create: {
          providerKey: offer.serviceKey,
          name: offer.serviceName,
          logoUrl: offer.serviceLogoUrl ?? null,
          homeUrl: offer.serviceHomeUrl ?? null,
          supportedCountries: [country],
        },
      });

      const saved = await this.prisma.availabilityOffer.upsert({
        where: {
          titleId_serviceId_countryCode_offerType_provider: {
            titleId,
            serviceId: service.id,
            countryCode: country,
            offerType: offer.offerType,
            provider: offer.provider,
          },
        },
        update: {
          priceMinor: offer.priceMinor,
          currencyCode: offer.currencyCode,
          quality: offer.quality,
          deepLinkUrl: offer.deepLinkUrl,
          attributionText: offer.attributionText,
          lastCheckedAt: offer.lastCheckedAt,
          leavingAt: offer.leavingAt ?? null,
          isAvailable: true,
        },
        create: {
          titleId,
          serviceId: service.id,
          countryCode: country,
          offerType: offer.offerType,
          priceMinor: offer.priceMinor,
          currencyCode: offer.currencyCode,
          quality: offer.quality,
          deepLinkUrl: offer.deepLinkUrl,
          provider: offer.provider,
          attributionText: offer.attributionText,
          lastCheckedAt: offer.lastCheckedAt,
          leavingAt: offer.leavingAt ?? null,
          isAvailable: true,
        },
        include: { service: true },
      });
      results.push(saved);
    }
    return results;
  }

  async listTitleTrailers(titleId: string): Promise<TitleTrailer[]> {
    return this.prisma.titleTrailer.findMany({
      where: { titleId },
      orderBy: [{ isOfficial: "desc" }, { fetchedAt: "desc" }],
    });
  }

  async upsertTitleTrailers(
    titleId: string,
    trailers: NormalizedTrailerInput[],
  ): Promise<TitleTrailer[]> {
    const out: TitleTrailer[] = [];
    for (const t of trailers) {
      const saved = await this.prisma.titleTrailer.upsert({
        where: {
          provider_externalVideoId: {
            provider: t.provider,
            externalVideoId: t.externalVideoId,
          },
        },
        update: {
          titleId,
          title: t.title,
          embedUrl: t.embedUrl,
          channelName: t.channelName,
          language: t.language,
          captionsAvailable: t.captionsAvailable,
          isOfficial: t.isOfficial,
          attributionText: t.attributionText,
          fetchedAt: t.fetchedAt,
        },
        create: {
          titleId,
          provider: t.provider,
          externalVideoId: t.externalVideoId,
          title: t.title,
          embedUrl: t.embedUrl,
          channelName: t.channelName,
          language: t.language,
          captionsAvailable: t.captionsAvailable,
          isOfficial: t.isOfficial,
          attributionText: t.attributionText,
          fetchedAt: t.fetchedAt,
        },
      });
      out.push(saved);
    }
    return out;
  }
}
