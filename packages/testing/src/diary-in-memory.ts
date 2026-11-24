import { randomUUID } from "node:crypto";
import { injectable } from "inversify";
import type {
  Clock,
  CreateCinemaData,
  CreateCinemaVisitData,
  CreateVisitMediaData,
  DiaryRepository,
  ListCinemaVisitsParams,
  StorageProvider,
  UpdateCinemaVisitData,
} from "@cinebridge/application";
import type {
  Cinema,
  CinemaVisit,
  CinemaVisitDetail,
  DiaryStats,
  VisitCompanion,
  VisitInvite,
  VisitInviteStatus,
  VisitMedia,
} from "@cinebridge/domain";
import type { InMemoryCatalogRepository } from "./catalog-in-memory.js";
import type { InMemoryUserRepository } from "./in-memory.js";

@injectable()
export class InMemoryStorageProvider implements StorageProvider {
  public readonly providerId = "in-memory-storage";
  public readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  public readonly signedTokens = new Map<string, { bucket: string; key: string; expiresAtMs: number }>();

  constructor(private readonly clock: Clock) {}

  private objectKey(bucket: string, key: string): string {
    return `${bucket}::${key}`;
  }

  async putObject(params: {
    bucket: string;
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<void> {
    this.objects.set(this.objectKey(params.bucket, params.key), {
      body: Buffer.from(params.body),
      contentType: params.contentType,
    });
  }

  async getObject(bucket: string, key: string): Promise<Buffer | null> {
    return this.objects.get(this.objectKey(bucket, key))?.body ?? null;
  }

  async createSignedUploadUrl(params: {
    bucket: string;
    key: string;
    contentType: string;
    maxBytes: number;
    expiresInSeconds: number;
  }): Promise<string> {
    const token = randomUUID();
    this.signedTokens.set(token, {
      bucket: params.bucket,
      key: params.key,
      expiresAtMs: this.clock.now().getTime() + params.expiresInSeconds * 1000,
    });
    return `https://private-storage.test/upload/${params.bucket}/${encodeURIComponent(params.key)}?token=${token}`;
  }

  async createSignedReadUrl(params: {
    bucket: string;
    key: string;
    expiresInSeconds: number;
  }): Promise<string> {
    const token = randomUUID();
    this.signedTokens.set(token, {
      bucket: params.bucket,
      key: params.key,
      expiresAtMs: this.clock.now().getTime() + params.expiresInSeconds * 1000,
    });
    return `https://private-storage.test/read/${params.bucket}/${encodeURIComponent(params.key)}?token=${token}`;
  }

  async deleteObject(bucket: string, key: string): Promise<void> {
    this.objects.delete(this.objectKey(bucket, key));
  }

  /** Test helper to verify signed URL validity & expiry against FakeClock */
  verifySignedUrl(url: string): { valid: boolean; reason?: string } {
    const parsed = new URL(url);
    const token = parsed.searchParams.get("token");
    if (!token) return { valid: false, reason: "missing_token" };
    const record = this.signedTokens.get(token);
    if (!record) return { valid: false, reason: "unknown_token" };
    if (this.clock.now().getTime() > record.expiresAtMs) {
      return { valid: false, reason: "expired" };
    }
    if (!this.objects.has(this.objectKey(record.bucket, record.key))) {
      return { valid: false, reason: "object_deleted" };
    }
    return { valid: true };
  }
}

@injectable()
export class InMemoryDiaryRepository implements DiaryRepository {
  public readonly cinemas = new Map<string, Cinema>();
  public readonly visits = new Map<string, CinemaVisit>();
  public readonly media = new Map<string, VisitMedia[]>();
  public readonly companions = new Map<string, VisitCompanion[]>();
  public readonly invites = new Map<string, VisitInvite[]>();

  constructor(
    private readonly catalogRepo: InMemoryCatalogRepository,
    private readonly userRepo: InMemoryUserRepository,
  ) {}

  private async hydrate(visit: CinemaVisit): Promise<CinemaVisitDetail> {
    const title = await this.catalogRepo.getTitleDetailById(visit.titleId);
    const cinema = visit.cinemaId ? (this.cinemas.get(visit.cinemaId) ?? null) : null;
    const rawInvites = this.invites.get(visit.id) ?? [];
    const hydratedInvites = await Promise.all(
      rawInvites.map(async (inv) => {
        const acc = await this.userRepo.findAccountById(inv.inviteeUserId);
        return {
          ...inv,
          inviteeUsername: acc?.profile.username,
          inviteeDisplayName: acc?.profile.displayName,
        };
      }),
    );

    return {
      ...visit,
      title,
      cinema,
      media: [...(this.media.get(visit.id) ?? [])],
      companions: [...(this.companions.get(visit.id) ?? [])],
      invites: hydratedInvites,
    };
  }

  async searchCinemas(params: {
    q?: string;
    city?: string;
    countryCode?: string;
    limit: number;
  }): Promise<Cinema[]> {
    return [...this.cinemas.values()]
      .filter((c) => {
        if (params.q && !c.name.toLowerCase().includes(params.q.toLowerCase())) return false;
        if (params.city && !c.city.toLowerCase().includes(params.city.toLowerCase())) return false;
        if (params.countryCode && c.countryCode !== params.countryCode.toUpperCase()) return false;
        return true;
      })
      .slice(0, params.limit);
  }

  async findCinemaById(cinemaId: string): Promise<Cinema | null> {
    return this.cinemas.get(cinemaId) ?? null;
  }

  async createCinema(input: CreateCinemaData, now: Date): Promise<Cinema> {
    const cinema: Cinema = {
      id: randomUUID(),
      ...input,
      isPartner: false,
      isVerified: false,
      createdAt: now,
      updatedAt: now,
    };
    this.cinemas.set(cinema.id, cinema);
    return cinema;
  }

  async createVisit(input: CreateCinemaVisitData, now: Date): Promise<CinemaVisitDetail> {
    const visit: CinemaVisit = {
      id: randomUUID(),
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
      createdAt: now,
      updatedAt: now,
    };

    this.visits.set(visit.id, visit);
    this.media.set(visit.id, []);
    this.invites.set(visit.id, []);
    this.companions.set(
      visit.id,
      input.companionNames.map((displayName) => ({
        id: randomUUID(),
        visitId: visit.id,
        userId: null,
        displayName,
        consentStatus: "NOT_APPLICABLE",
        linkedVisitId: null,
        createdAt: now,
        updatedAt: now,
      })),
    );
    return this.hydrate(visit);
  }

  async getVisitDetail(visitId: string): Promise<CinemaVisitDetail | null> {
    const v = this.visits.get(visitId);
    return v ? this.hydrate(v) : null;
  }

  async listVisitsForUser(params: ListCinemaVisitsParams): Promise<{
    items: CinemaVisitDetail[];
    nextCursor: string | null;
  }> {
    const all = (await this.listAllVisitsForUser(params.userId)).filter((v) => {
      if (params.titleId && v.titleId !== params.titleId) return false;
      if (params.cinemaId && v.cinemaId !== params.cinemaId) return false;
      if (params.format && v.format !== params.format) return false;
      if (params.year !== undefined && v.visitedAt.getUTCFullYear() !== params.year) return false;
      if (params.month !== undefined && v.visitedAt.getUTCMonth() + 1 !== params.month) return false;
      return true;
    });

    const offset = params.cursor ? Number.parseInt(params.cursor, 10) || 0 : 0;
    const sliced = all.slice(offset, offset + params.limit + 1);
    const hasMore = sliced.length > params.limit;
    return {
      items: sliced.slice(0, params.limit),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async listAllVisitsForUser(userId: string): Promise<CinemaVisitDetail[]> {
    const raw = [...this.visits.values()]
      .filter((v) => v.userId === userId)
      .sort((a, b) => b.visitedAt.getTime() - a.visitedAt.getTime());
    return Promise.all(raw.map((v) => this.hydrate(v)));
  }

  async updateVisit(
    visitId: string,
    input: UpdateCinemaVisitData,
    now: Date,
  ): Promise<CinemaVisitDetail> {
    const existing = this.visits.get(visitId);
    if (!existing) throw new Error("Visit not found");
    const updated: CinemaVisit = { ...existing, ...input, updatedAt: now };
    this.visits.set(visitId, updated);
    return this.hydrate(updated);
  }

  async deleteVisit(visitId: string): Promise<CinemaVisit | null> {
    const existing = this.visits.get(visitId);
    if (!existing) return null;
    this.visits.delete(visitId);
    this.media.delete(visitId);
    this.companions.delete(visitId);
    this.invites.delete(visitId);
    return existing;
  }

  async getDiaryStats(userId: string): Promise<DiaryStats> {
    const visits = await this.listAllVisitsForUser(userId);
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
        const key = `${venueName.toLowerCase()}::${(venueCity ?? "").toLowerCase()}`;
        const cur = venueCounts.get(key) ?? { name: venueName, city: venueCity, visits: 0 };
        cur.visits += 1;
        venueCounts.set(key, cur);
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
        const cur = genreCounts.get(g.slug) ?? { slug: g.slug, name: g.name, count: 0 };
        cur.count += 1;
        genreCounts.set(g.slug, cur);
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

  async addVisitMedia(input: CreateVisitMediaData, now: Date): Promise<VisitMedia> {
    const list = this.media.get(input.visitId) ?? [];
    if (input.isCover) {
      for (const m of list) m.isCover = false;
    }
    const created: VisitMedia = { id: randomUUID(), ...input, createdAt: now };
    list.push(created);
    this.media.set(input.visitId, list);
    return created;
  }

  async findVisitMediaById(visitId: string, mediaId: string): Promise<VisitMedia | null> {
    return (this.media.get(visitId) ?? []).find((m) => m.id === mediaId) ?? null;
  }

  async updateVisitMedia(
    visitId: string,
    mediaId: string,
    input: { caption?: string | null; isCover?: boolean; approvedForPublicCover?: boolean },
  ): Promise<VisitMedia | null> {
    const list = this.media.get(visitId) ?? [];
    const target = list.find((m) => m.id === mediaId);
    if (!target) return null;
    if (input.isCover) {
      for (const m of list) m.isCover = false;
    }
    if (input.caption !== undefined) target.caption = input.caption;
    if (input.isCover !== undefined) target.isCover = input.isCover;
    if (input.approvedForPublicCover !== undefined) {
      target.approvedForPublicCover = input.approvedForPublicCover;
    }
    return target;
  }

  async deleteVisitMedia(visitId: string, mediaId: string): Promise<VisitMedia | null> {
    const list = this.media.get(visitId) ?? [];
    const idx = list.findIndex((m) => m.id === mediaId);
    if (idx < 0) return null;
    const [removed] = list.splice(idx, 1);
    return removed ?? null;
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
    const invList = this.invites.get(input.visitId) ?? [];
    let inv = invList.find((i) => i.inviteeUserId === input.inviteeUserId);
    if (inv) {
      inv.status = input.status;
      if (input.linkedVisitId !== undefined) inv.linkedVisitId = input.linkedVisitId;
      inv.updatedAt = input.now;
    } else {
      inv = {
        id: randomUUID(),
        visitId: input.visitId,
        inviterUserId: input.inviterUserId,
        inviteeUserId: input.inviteeUserId,
        status: input.status,
        linkedVisitId: input.linkedVisitId ?? null,
        createdAt: input.now,
        updatedAt: input.now,
      };
      invList.push(inv);
      this.invites.set(input.visitId, invList);
    }

    const consentStatus =
      input.status === "ACCEPTED"
        ? "ACCEPTED"
        : input.status === "DECLINED" || input.status === "REVOKED"
          ? "DECLINED"
          : "PENDING";

    const compList = this.companions.get(input.visitId) ?? [];
    const comp = compList.find((c) => c.userId === input.inviteeUserId);
    if (comp) {
      comp.consentStatus = consentStatus;
      comp.displayName = input.inviteeDisplayName;
      if (input.linkedVisitId !== undefined) comp.linkedVisitId = input.linkedVisitId;
      comp.updatedAt = input.now;
    } else {
      compList.push({
        id: randomUUID(),
        visitId: input.visitId,
        userId: input.inviteeUserId,
        displayName: input.inviteeDisplayName,
        consentStatus,
        linkedVisitId: input.linkedVisitId ?? null,
        createdAt: input.now,
        updatedAt: input.now,
      });
      this.companions.set(input.visitId, compList);
    }

    return inv;
  }

  async findVisitInvite(visitId: string, inviteeUserId: string): Promise<VisitInvite | null> {
    return (this.invites.get(visitId) ?? []).find((i) => i.inviteeUserId === inviteeUserId) ?? null;
  }
}
