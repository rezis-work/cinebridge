import { inject, injectable } from "inversify";
import type { Prisma, PrismaClient } from "@prisma/client";
import type {
  CreateCinemaData,
  CreateCinemaVisitData,
  CreateVisitMediaData,
  DiaryRepository,
  ListCinemaVisitsParams,
  UpdateCinemaVisitData,
} from "@cinebridge/application";
import type {
  Cinema,
  CinemaVisit,
  CinemaVisitDetail,
  DiaryStats,
  TitleSummary,
  VisitInvite,
  VisitInviteStatus,
  VisitMedia,
} from "@cinebridge/domain";
import { DB_TYPES } from "../client.js";

type VisitWithRelations = Prisma.CinemaVisitGetPayload<{
  include: {
    title: { include: { genres: { include: { genre: true } }; mediaAssets: true } };
    cinema: true;
    media: true;
    companions: true;
    invites: { include: { invitee: { include: { profile: true } } } };
  };
}>;

function mapTitle(
  row: VisitWithRelations["title"] | null,
): TitleSummary | null {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    canonicalTitle: row.canonicalTitle,
    originalTitle: row.originalTitle,
    slug: row.slug,
    overview: row.overview,
    releaseYear: row.releaseYear,
    releaseDate: row.releaseDate,
    runtimeMinutes: row.runtimeMinutes,
    status: row.status,
    originalLanguage: row.originalLanguage,
    originCountries: row.originCountries,
    aliases: row.aliases,
    popularityScore: row.popularityScore,
    seriesStatus: row.seriesStatus,
    networkName: row.networkName,
    isTombstoned: row.isTombstoned,
    tombstonedAt: row.tombstonedAt,
    tombstoneReason: row.tombstoneReason,
    mergedIntoTitleId: row.mergedIntoTitleId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    genres: row.genres.map((g) => ({
      id: g.genre.id,
      slug: g.genre.slug,
      name: g.genre.name,
    })),
    posterUrl: row.mediaAssets.find((m) => m.kind === "POSTER")?.sourceUrl ?? null,
    backdropUrl: row.mediaAssets.find((m) => m.kind === "BACKDROP")?.sourceUrl ?? null,
    attributions: [...new Set(row.mediaAssets.map((m) => m.attributionText))],
  };
}

function mapVisitDetail(row: VisitWithRelations): CinemaVisitDetail {
  return {
    id: row.id,
    userId: row.userId,
    titleId: row.titleId,
    cinemaId: row.cinemaId,
    screeningId: row.screeningId,
    manualCinemaName: row.manualCinemaName,
    city: row.city,
    countryCode: row.countryCode,
    visitedAt: row.visitedAt,
    timezone: row.timezone,
    auditorium: row.auditorium,
    seat: row.seat,
    format: row.format,
    ticketPriceMinor: row.ticketPriceMinor,
    currencyCode: row.currencyCode,
    occasion: row.occasion,
    personalRating: row.personalRating,
    story: row.story,
    privateNotes: row.privateNotes,
    privateTags: row.privateTags,
    visibility: row.visibility,
    shareSpending: row.shareSpending,
    shareLocation: row.shareLocation,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    title: mapTitle(row.title),
    cinema: row.cinema,
    media: row.media,
    companions: row.companions,
    invites: row.invites.map((inv) => ({
      id: inv.id,
      visitId: inv.visitId,
      inviterUserId: inv.inviterUserId,
      inviteeUserId: inv.inviteeUserId,
      status: inv.status,
      linkedVisitId: inv.linkedVisitId,
      createdAt: inv.createdAt,
      updatedAt: inv.updatedAt,
      inviteeUsername: inv.invitee.profile?.username,
      inviteeDisplayName: inv.invitee.profile?.displayName,
    })),
  };
}

const VISIT_INCLUDE = {
  title: { include: { genres: { include: { genre: true } }, mediaAssets: true } },
  cinema: true,
  media: { orderBy: { createdAt: "asc" as const } },
  companions: { orderBy: { createdAt: "asc" as const } },
  invites: {
    include: { invitee: { include: { profile: true } } },
    orderBy: { createdAt: "asc" as const },
  },
};

export function computeDiaryStats(visits: readonly CinemaVisitDetail[]): DiaryStats {
  const distinctFilms = new Set<string>();
  const venueCounts = new Map<string, { name: string; city: string | null; visits: number }>();
  const genreCounts = new Map<string, { slug: string; name: string; count: number }>();
  const spendingMap = new Map<string, { totalMinor: number; visitCount: number }>();
  const yearCounts = new Map<number, number>();
  const mapPoints = new Map<
    string,
    {
      cinemaId: string;
      name: string;
      city: string;
      countryCode: string;
      latitude: number;
      longitude: number;
      visits: number;
    }
  >();

  for (const v of visits) {
    distinctFilms.add(v.titleId);

    const venueName = v.cinema?.name ?? v.manualCinemaName;
    const venueCity = v.cinema?.city ?? v.city;
    if (venueName) {
      const vKey = `${venueName.toLowerCase()}::${(venueCity ?? "").toLowerCase()}`;
      const existing = venueCounts.get(vKey) ?? { name: venueName, city: venueCity, visits: 0 };
      existing.visits += 1;
      venueCounts.set(vKey, existing);
    }

    if (v.cinema && v.cinema.latitude !== null && v.cinema.longitude !== null) {
      const pt = mapPoints.get(v.cinema.id) ?? {
        cinemaId: v.cinema.id,
        name: v.cinema.name,
        city: v.cinema.city,
        countryCode: v.cinema.countryCode,
        latitude: v.cinema.latitude,
        longitude: v.cinema.longitude,
        visits: 0,
      };
      pt.visits += 1;
      mapPoints.set(v.cinema.id, pt);
    }

    for (const g of v.title?.genres ?? []) {
      const gc = genreCounts.get(g.slug) ?? { slug: g.slug, name: g.name, count: 0 };
      gc.count += 1;
      genreCounts.set(g.slug, gc);
    }

    if (v.ticketPriceMinor !== null && v.currencyCode) {
      const curr = v.currencyCode.toUpperCase();
      const s = spendingMap.get(curr) ?? { totalMinor: 0, visitCount: 0 };
      s.totalMinor += v.ticketPriceMinor;
      s.visitCount += 1;
      spendingMap.set(curr, s);
    }

    const year = v.visitedAt.getUTCFullYear();
    yearCounts.set(year, (yearCounts.get(year) ?? 0) + 1);
  }

  const sortedVenues = [...venueCounts.values()].sort((a, b) => b.visits - a.visits);

  return {
    totalVisits: visits.length,
    distinctFilms: distinctFilms.size,
    distinctCinemas: venueCounts.size,
    mostVisitedVenue: sortedVenues[0] ?? null,
    favoriteGenres: [...genreCounts.values()].sort((a, b) => b.count - a.count).slice(0, 10),
    spendingByCurrency: [...spendingMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currencyCode, data]) => ({ currencyCode, ...data })),
    visitsByYear: [...yearCounts.entries()]
      .sort(([a], [b]) => b - a)
      .map(([year, count]) => ({ year, count })),
    visitedVenuesMap: [...mapPoints.values()],
  };
}

@injectable()
export class PrismaDiaryRepository implements DiaryRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async searchCinemas(params: {
    q?: string;
    city?: string;
    countryCode?: string;
    limit: number;
  }): Promise<Cinema[]> {
    return this.prisma.cinema.findMany({
      where: {
        ...(params.q ? { name: { contains: params.q, mode: "insensitive" } } : {}),
        ...(params.city ? { city: { contains: params.city, mode: "insensitive" } } : {}),
        ...(params.countryCode ? { countryCode: params.countryCode.toUpperCase() } : {}),
      },
      orderBy: [{ isVerified: "desc" }, { name: "asc" }],
      take: params.limit,
    });
  }

  async findCinemaById(cinemaId: string): Promise<Cinema | null> {
    return this.prisma.cinema.findUnique({ where: { id: cinemaId } });
  }

  async createCinema(input: CreateCinemaData, _now: Date): Promise<Cinema> {
    return this.prisma.cinema.create({
      data: {
        name: input.name,
        city: input.city,
        countryCode: input.countryCode,
        address: input.address,
        latitude: input.latitude,
        longitude: input.longitude,
        createdByUserId: input.createdByUserId,
      },
    });
  }

  async createVisit(input: CreateCinemaVisitData, _now: Date): Promise<CinemaVisitDetail> {
    const row = await this.prisma.cinemaVisit.create({
      data: {
        userId: input.userId,
        titleId: input.titleId,
        cinemaId: input.cinemaId,
        screeningId: input.screeningId,
        manualCinemaName: input.manualCinemaName,
        city: input.city,
        countryCode: input.countryCode,
        visitedAt: input.visitedAt,
        timezone: input.timezone,
        auditorium: input.auditorium,
        seat: input.seat,
        format: input.format,
        ticketPriceMinor: input.ticketPriceMinor,
        currencyCode: input.currencyCode,
        occasion: input.occasion,
        personalRating: input.personalRating,
        story: input.story,
        privateNotes: input.privateNotes,
        privateTags: input.privateTags,
        visibility: input.visibility,
        shareSpending: input.shareSpending,
        shareLocation: input.shareLocation,
        ...(input.companionNames.length > 0
          ? {
              companions: {
                create: input.companionNames.map((displayName) => ({
                  displayName,
                  consentStatus: "NOT_APPLICABLE",
                })),
              },
            }
          : {}),
      },
      include: VISIT_INCLUDE,
    });

    return mapVisitDetail(row);
  }

  async getVisitDetail(visitId: string): Promise<CinemaVisitDetail | null> {
    const row = await this.prisma.cinemaVisit.findUnique({
      where: { id: visitId },
      include: VISIT_INCLUDE,
    });
    return row ? mapVisitDetail(row) : null;
  }

  async listVisitsForUser(params: ListCinemaVisitsParams): Promise<{
    items: CinemaVisitDetail[];
    nextCursor: string | null;
  }> {
    let visitedAtFilter: Prisma.DateTimeFilter | undefined;
    if (params.year !== undefined) {
      const startMonth = params.month !== undefined ? params.month - 1 : 0;
      const endYear = params.month !== undefined && params.month === 12 ? params.year + 1 : params.year;
      const endMonth = params.month !== undefined ? params.month % 12 : 0;
      visitedAtFilter = {
        gte: new Date(Date.UTC(params.year, startMonth, 1)),
        lt:
          params.month !== undefined
            ? new Date(Date.UTC(endYear, endMonth, 1))
            : new Date(Date.UTC(params.year + 1, 0, 1)),
      };
    }

    const offset = params.cursor ? Math.max(0, Number.parseInt(params.cursor, 10) || 0) : 0;
    const rows = await this.prisma.cinemaVisit.findMany({
      where: {
        userId: params.userId,
        ...(params.titleId ? { titleId: params.titleId } : {}),
        ...(params.cinemaId ? { cinemaId: params.cinemaId } : {}),
        ...(params.format ? { format: params.format } : {}),
        ...(visitedAtFilter ? { visitedAt: visitedAtFilter } : {}),
      },
      include: VISIT_INCLUDE,
      orderBy: [{ visitedAt: "desc" }, { createdAt: "desc" }],
      skip: offset,
      take: params.limit + 1,
    });

    const hasMore = rows.length > params.limit;
    return {
      items: rows.slice(0, params.limit).map(mapVisitDetail),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async listAllVisitsForUser(userId: string): Promise<CinemaVisitDetail[]> {
    const rows = await this.prisma.cinemaVisit.findMany({
      where: { userId },
      include: VISIT_INCLUDE,
      orderBy: [{ visitedAt: "desc" }],
    });
    return rows.map(mapVisitDetail);
  }

  async updateVisit(
    visitId: string,
    input: UpdateCinemaVisitData,
    _now: Date,
  ): Promise<CinemaVisitDetail> {
    const row = await this.prisma.cinemaVisit.update({
      where: { id: visitId },
      data: input,
      include: VISIT_INCLUDE,
    });
    return mapVisitDetail(row);
  }

  async deleteVisit(visitId: string): Promise<CinemaVisit | null> {
    const existing = await this.prisma.cinemaVisit.findUnique({ where: { id: visitId } });
    if (!existing) return null;
    await this.prisma.cinemaVisit.delete({ where: { id: visitId } });
    return existing;
  }

  async getDiaryStats(userId: string): Promise<DiaryStats> {
    const visits = await this.listAllVisitsForUser(userId);
    return computeDiaryStats(visits);
  }

  async addVisitMedia(input: CreateVisitMediaData, _now: Date): Promise<VisitMedia> {
    return this.prisma.$transaction(async (tx) => {
      if (input.isCover) {
        await tx.visitMedia.updateMany({
          where: { visitId: input.visitId, isCover: true },
          data: { isCover: false },
        });
      }
      return tx.visitMedia.create({ data: input });
    });
  }

  async findVisitMediaById(visitId: string, mediaId: string): Promise<VisitMedia | null> {
    return this.prisma.visitMedia.findFirst({ where: { id: mediaId, visitId } });
  }

  async updateVisitMedia(
    visitId: string,
    mediaId: string,
    input: { caption?: string | null; isCover?: boolean; approvedForPublicCover?: boolean },
  ): Promise<VisitMedia | null> {
    const existing = await this.prisma.visitMedia.findFirst({ where: { id: mediaId, visitId } });
    if (!existing) return null;

    return this.prisma.$transaction(async (tx) => {
      if (input.isCover) {
        await tx.visitMedia.updateMany({
          where: { visitId, isCover: true, id: { not: mediaId } },
          data: { isCover: false },
        });
      }
      return tx.visitMedia.update({
        where: { id: mediaId },
        data: {
          ...(input.caption !== undefined ? { caption: input.caption } : {}),
          ...(input.isCover !== undefined ? { isCover: input.isCover } : {}),
          ...(input.approvedForPublicCover !== undefined
            ? { approvedForPublicCover: input.approvedForPublicCover }
            : {}),
        },
      });
    });
  }

  async deleteVisitMedia(visitId: string, mediaId: string): Promise<VisitMedia | null> {
    const existing = await this.prisma.visitMedia.findFirst({ where: { id: mediaId, visitId } });
    if (!existing) return null;
    await this.prisma.visitMedia.delete({ where: { id: mediaId } });
    return existing;
  }

  async upsertVisitInvite(input: {
    visitId: string;
    inviterUserId: string;
    inviteeUserId: string;
    inviteeDisplayName: string;
    status: VisitInviteStatus;
    linkedVisitId?: string | null;
    now: Date;
  }): Promise<VisitInvite> {
    return this.prisma.$transaction(async (tx) => {
      const invite = await tx.visitInvite.upsert({
        where: {
          visitId_inviteeUserId: {
            visitId: input.visitId,
            inviteeUserId: input.inviteeUserId,
          },
        },
        update: {
          status: input.status,
          ...(input.linkedVisitId !== undefined ? { linkedVisitId: input.linkedVisitId } : {}),
        },
        create: {
          visitId: input.visitId,
          inviterUserId: input.inviterUserId,
          inviteeUserId: input.inviteeUserId,
          status: input.status,
          linkedVisitId: input.linkedVisitId ?? null,
        },
        include: { invitee: { include: { profile: true } } },
      });

      const consentStatus =
        input.status === "ACCEPTED"
          ? "ACCEPTED"
          : input.status === "DECLINED" || input.status === "REVOKED"
            ? "DECLINED"
            : "PENDING";

      const existingComp = await tx.visitCompanion.findFirst({
        where: { visitId: input.visitId, userId: input.inviteeUserId },
      });
      if (existingComp) {
        await tx.visitCompanion.update({
          where: { id: existingComp.id },
          data: {
            consentStatus,
            displayName: input.inviteeDisplayName,
            ...(input.linkedVisitId !== undefined ? { linkedVisitId: input.linkedVisitId } : {}),
          },
        });
      } else {
        await tx.visitCompanion.create({
          data: {
            visitId: input.visitId,
            userId: input.inviteeUserId,
            displayName: input.inviteeDisplayName,
            consentStatus,
            linkedVisitId: input.linkedVisitId ?? null,
          },
        });
      }

      return {
        id: invite.id,
        visitId: invite.visitId,
        inviterUserId: invite.inviterUserId,
        inviteeUserId: invite.inviteeUserId,
        status: invite.status,
        linkedVisitId: invite.linkedVisitId,
        createdAt: invite.createdAt,
        updatedAt: invite.updatedAt,
        inviteeUsername: invite.invitee.profile?.username,
        inviteeDisplayName: invite.invitee.profile?.displayName,
      };
    });
  }

  async findVisitInvite(visitId: string, inviteeUserId: string): Promise<VisitInvite | null> {
    const row = await this.prisma.visitInvite.findUnique({
      where: { visitId_inviteeUserId: { visitId, inviteeUserId } },
      include: { invitee: { include: { profile: true } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      visitId: row.visitId,
      inviterUserId: row.inviterUserId,
      inviteeUserId: row.inviteeUserId,
      status: row.status,
      linkedVisitId: row.linkedVisitId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      inviteeUsername: row.invitee.profile?.username,
      inviteeDisplayName: row.invitee.profile?.displayName,
    };
  }
}
