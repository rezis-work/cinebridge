import { randomUUID } from "node:crypto";
import { inject, injectable } from "inversify";
import {
  assertCanEditCollectionItems,
  assertCanManageVisit,
  assertValidRatingScore,
  ConflictError,
  evaluateCollectionAccess,
  evaluateVisitAccess,
  ForbiddenError,
  isMediaSafeForPublicProjection,
  NotFoundError,
  projectPrivateVisit,
  projectPublicVisitCard,
  ValidationError,
  type AuthenticatedPrincipal,
  type Cinema,
  type CinemaVisitDetail,
  type DiaryStats,
  type PrivateVisitProjection,
  type PublicVisitCardProjection,
  type ScreeningFormat,
  type Visibility,
  type VisitInvite,
  type VisitMedia,
  type VisitMediaKind,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type { CatalogRepository } from "../ports/catalog.js";
import type {
  DiaryRepository,
  ListCinemaVisitsParams,
  MalwareScanner,
  MediaProcessor,
  RedactionBox,
  StorageConfig,
} from "../ports/diary.js";
import type { CollectionRepository } from "../ports/library.js";
import type { StorageProvider } from "../ports/providers.js";
import type { AuditEventRepository, UserRepository } from "../ports/repositories.js";
import type { Clock } from "../ports/services.js";

function mimeToExt(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

@injectable()
export class CinemaDiaryUseCase {
  constructor(
    @inject(TYPES.DiaryRepository) private readonly diaryRepo: DiaryRepository,
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.CollectionRepository) private readonly collectionRepo: CollectionRepository,
    @inject(TYPES.UserRepository) private readonly userRepo: UserRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.StorageProvider) private readonly storage: StorageProvider,
    @inject(TYPES.MediaProcessor) private readonly mediaProcessor: MediaProcessor,
    @inject(TYPES.MalwareScanner) private readonly malwareScanner: MalwareScanner,
    @inject(TYPES.StorageConfig) private readonly storageConfig: StorageConfig,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  private async signPrivateVisit(visit: CinemaVisitDetail): Promise<PrivateVisitProjection> {
    const ttl = this.storageConfig.signedUrlTtlSeconds;
    const bucket = this.storageConfig.privateBucket;
    const originals = new Map<string, string>();
    const sanitized = new Map<string, string>();
    const thumbnails = new Map<string, string>();

    for (const m of visit.media) {
      if (m.malwareScanStatus === "QUARANTINED") continue;
      originals.set(
        m.id,
        await this.storage.createSignedReadUrl({
          bucket,
          key: m.originalStorageKey,
          expiresInSeconds: ttl,
        }),
      );
      if (m.sanitizedStorageKey) {
        sanitized.set(
          m.id,
          await this.storage.createSignedReadUrl({
            bucket,
            key: m.sanitizedStorageKey,
            expiresInSeconds: ttl,
          }),
        );
      }
      if (m.thumbnailStorageKey) {
        thumbnails.set(
          m.id,
          await this.storage.createSignedReadUrl({
            bucket,
            key: m.thumbnailStorageKey,
            expiresInSeconds: ttl,
          }),
        );
      }
    }

    return projectPrivateVisit(visit, { originals, sanitized, thumbnails });
  }

  private async signPublicVisitCard(visit: CinemaVisitDetail): Promise<PublicVisitCardProjection> {
    const ttl = this.storageConfig.signedUrlTtlSeconds;
    const bucket = this.storageConfig.privateBucket;
    const safeUrls = new Map<string, string>();

    for (const m of visit.media) {
      if (!isMediaSafeForPublicProjection(m) || !m.sanitizedStorageKey) continue;
      safeUrls.set(
        m.id,
        await this.storage.createSignedReadUrl({
          bucket,
          key: m.sanitizedStorageKey,
          expiresInSeconds: ttl,
        }),
      );
    }

    return projectPublicVisitCard(visit, safeUrls);
  }

  // ========================================================
  // Cinema Venues
  // ========================================================

  async searchCinemas(params: {
    q?: string;
    city?: string;
    countryCode?: string;
    limit: number;
  }): Promise<Cinema[]> {
    return this.diaryRepo.searchCinemas(params);
  }

  async createCinema(
    principal: AuthenticatedPrincipal,
    input: {
      name: string;
      city: string;
      countryCode: string;
      address?: string | null;
      latitude?: number | null;
      longitude?: number | null;
    },
  ): Promise<Cinema> {
    return this.diaryRepo.createCinema(
      {
        name: input.name.trim(),
        city: input.city.trim(),
        countryCode: input.countryCode.toUpperCase(),
        address: input.address ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        createdByUserId: principal.userId,
      },
      this.clock.now(),
    );
  }

  // ========================================================
  // Cinema Visits CRUD & Collection Linking
  // ========================================================

  async createVisit(
    principal: AuthenticatedPrincipal,
    input: {
      titleId: string;
      cinemaId?: string | null;
      screeningId?: string | null;
      manualCinemaName?: string | null;
      city?: string | null;
      countryCode?: string | null;
      visitedAt: string;
      timezone: string;
      auditorium?: string | null;
      seat?: string | null;
      format: ScreeningFormat;
      ticketPriceMinor?: number | null;
      currencyCode?: string | null;
      occasion?: string | null;
      personalRating?: number | null;
      story?: string | null;
      privateNotes?: string | null;
      privateTags?: string[];
      visibility: Visibility;
      shareSpending: boolean;
      shareLocation: boolean;
      companionNames?: string[];
      collectionIds?: string[];
    },
  ): Promise<PrivateVisitProjection> {
    const title = await this.catalogRepo.getTitleDetailById(input.titleId);
    if (!title || title.isTombstoned) {
      throw new NotFoundError("Title", input.titleId);
    }

    if (input.personalRating !== undefined && input.personalRating !== null) {
      assertValidRatingScore(input.personalRating);
    }

    let resolvedCinema: Cinema | null = null;
    if (input.cinemaId) {
      resolvedCinema = await this.diaryRepo.findCinemaById(input.cinemaId);
      if (!resolvedCinema) {
        throw new NotFoundError("Cinema", input.cinemaId);
      }
    }

    // Validate edit access to all target collections before creating the visit
    const uniqueCollectionIds = [...new Set(input.collectionIds ?? [])];
    for (const colId of uniqueCollectionIds) {
      const col = await this.collectionRepo.findById(colId);
      if (!col) throw new NotFoundError("Collection", colId);
      if (col.type === "SMART") {
        throw new ValidationError(`Cannot attach visits directly to SMART collection ${colId}`);
      }
      const membership = await this.collectionRepo.findMember(colId, principal.userId);
      const access = evaluateCollectionAccess({
        collection: col,
        viewerUserId: principal.userId,
        membership,
      });
      assertCanEditCollectionItems(access);
    }

    const now = this.clock.now();
    const visit = await this.diaryRepo.createVisit(
      {
        userId: principal.userId,
        titleId: input.titleId,
        cinemaId: input.cinemaId ?? null,
        screeningId: input.screeningId ?? null,
        manualCinemaName: input.manualCinemaName ?? resolvedCinema?.name ?? null,
        city: input.city ?? resolvedCinema?.city ?? null,
        countryCode: (input.countryCode ?? resolvedCinema?.countryCode)?.toUpperCase() ?? null,
        visitedAt: new Date(input.visitedAt),
        timezone: input.timezone,
        auditorium: input.auditorium ?? null,
        seat: input.seat ?? null,
        format: input.format,
        ticketPriceMinor: input.ticketPriceMinor ?? null,
        currencyCode: input.currencyCode ? input.currencyCode.toUpperCase() : null,
        occasion: input.occasion ?? null,
        personalRating: input.personalRating ?? null,
        story: input.story ?? null,
        privateNotes: input.privateNotes ?? null,
        privateTags: [
          ...new Set((input.privateTags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)),
        ],
        visibility: input.visibility,
        shareSpending: input.shareSpending,
        shareLocation: input.shareLocation,
        companionNames: (input.companionNames ?? []).map((n) => n.trim()).filter(Boolean),
      },
      now,
    );

    for (const colId of uniqueCollectionIds) {
      await this.collectionRepo.addItem(
        {
          collectionId: colId,
          targetType: "CINEMA_VISIT",
          titleId: visit.titleId,
          cinemaVisitId: visit.id,
          note: visit.story ?? null,
          addedByUserId: principal.userId,
        },
        now,
      );
    }

    return this.signPrivateVisit(visit);
  }

  async listMyVisits(
    principal: AuthenticatedPrincipal,
    params: Omit<ListCinemaVisitsParams, "userId">,
  ): Promise<{ items: PrivateVisitProjection[]; nextCursor: string | null }> {
    const page = await this.diaryRepo.listVisitsForUser({
      ...params,
      userId: principal.userId,
    });
    const items = await Promise.all(page.items.map((v) => this.signPrivateVisit(v)));
    return { items, nextCursor: page.nextCursor };
  }

  async getVisit(
    viewer: AuthenticatedPrincipal | null,
    visitId: string,
  ): Promise<
    | { projection: "private"; visit: PrivateVisitProjection }
    | { projection: "public"; visit: PublicVisitCardProjection }
  > {
    const detail = await this.diaryRepo.getVisitDetail(visitId);
    if (!detail) {
      throw new NotFoundError("CinemaVisit", visitId);
    }

    const isAcceptedCompanion =
      viewer !== null &&
      detail.companions.some(
        (c) => c.userId === viewer.userId && c.consentStatus === "ACCEPTED",
      );

    const access = evaluateVisitAccess({
      visit: detail,
      viewerUserId: viewer?.userId ?? null,
      isAcceptedCompanion,
    });

    if (access.canViewPrivate) {
      return { projection: "private", visit: await this.signPrivateVisit(detail) };
    }
    if (access.canViewPublicCard) {
      return { projection: "public", visit: await this.signPublicVisitCard(detail) };
    }

    throw new NotFoundError("CinemaVisit", visitId);
  }

  async updateVisit(
    principal: AuthenticatedPrincipal,
    visitId: string,
    input: {
      cinemaId?: string | null;
      manualCinemaName?: string | null;
      city?: string | null;
      countryCode?: string | null;
      visitedAt?: string;
      timezone?: string;
      auditorium?: string | null;
      seat?: string | null;
      format?: ScreeningFormat;
      ticketPriceMinor?: number | null;
      currencyCode?: string | null;
      occasion?: string | null;
      personalRating?: number | null;
      story?: string | null;
      privateNotes?: string | null;
      privateTags?: string[];
      visibility?: Visibility;
      shareSpending?: boolean;
      shareLocation?: boolean;
    },
  ): Promise<PrivateVisitProjection> {
    const existing = await this.diaryRepo.getVisitDetail(visitId);
    if (!existing) throw new NotFoundError("CinemaVisit", visitId);

    const access = evaluateVisitAccess({ visit: existing, viewerUserId: principal.userId });
    assertCanManageVisit(access);

    if (input.personalRating !== undefined && input.personalRating !== null) {
      assertValidRatingScore(input.personalRating);
    }

    const { visitedAt, ...rest } = input;
    const updated = await this.diaryRepo.updateVisit(
      visitId,
      {
        ...rest,
        ...(visitedAt ? { visitedAt: new Date(visitedAt) } : {}),
        ...(input.countryCode !== undefined
          ? { countryCode: input.countryCode ? input.countryCode.toUpperCase() : null }
          : {}),
        ...(input.currencyCode !== undefined
          ? { currencyCode: input.currencyCode ? input.currencyCode.toUpperCase() : null }
          : {}),
        ...(input.privateTags
          ? {
              privateTags: [
                ...new Set(input.privateTags.map((t) => t.trim().toLowerCase()).filter(Boolean)),
              ],
            }
          : {}),
      },
      this.clock.now(),
    );

    return this.signPrivateVisit(updated);
  }

  async deleteVisit(
    principal: AuthenticatedPrincipal,
    visitId: string,
    requestId: string | null,
  ): Promise<void> {
    const existing = await this.diaryRepo.getVisitDetail(visitId);
    if (!existing) throw new NotFoundError("CinemaVisit", visitId);

    const access = evaluateVisitAccess({ visit: existing, viewerUserId: principal.userId });
    assertCanManageVisit(access);

    // 1. Delete private originals and derivatives from object storage
    const bucket = this.storageConfig.privateBucket;
    for (const m of existing.media) {
      await this.storage.deleteObject(bucket, m.originalStorageKey);
      if (m.sanitizedStorageKey) await this.storage.deleteObject(bucket, m.sanitizedStorageKey);
      if (m.thumbnailStorageKey) await this.storage.deleteObject(bucket, m.thumbnailStorageKey);
    }

    // 2. Safely tombstone linked CollectionItem rows (Spec Page 10 Diary Integrity)
    const tombstonedItems = await this.collectionRepo.tombstoneVisitItems(visitId);

    // 3. Delete the visit record
    await this.diaryRepo.deleteVisit(visitId);

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "diary.visit_deleted",
      targetType: "CinemaVisit",
      targetId: visitId,
      requestId,
      metadata: { tombstonedCollectionItems: tombstonedItems, mediaRemoved: existing.media.length },
    });
  }

  // ========================================================
  // Secure Media Pipeline (EXIF Stripping, Malware Scan, Ticket Redaction)
  // ========================================================

  async uploadVisitMedia(
    principal: AuthenticatedPrincipal,
    visitId: string,
    input: {
      kind: VisitMediaKind;
      mimeType: string;
      dataBase64: string;
      caption?: string | null;
      isCover?: boolean;
      approvedForPublicCover?: boolean;
      redactTicket?: boolean;
      redactionBoxes?: RedactionBox[];
    },
    requestId: string | null,
  ): Promise<VisitMedia & { originalUrl: string | null; sanitizedUrl: string | null; thumbnailUrl: string | null }> {
    const visit = await this.diaryRepo.getVisitDetail(visitId);
    if (!visit) throw new NotFoundError("CinemaVisit", visitId);

    const access = evaluateVisitAccess({ visit, viewerUserId: principal.userId });
    assertCanManageVisit(access);

    const rawBuffer = Buffer.from(input.dataBase64, "base64");
    if (rawBuffer.length === 0) {
      throw new ValidationError("Uploaded file payload is empty");
    }
    if (rawBuffer.length > this.storageConfig.maxUploadBytes) {
      throw new ValidationError(
        `Upload exceeds maximum allowed size of ${this.storageConfig.maxUploadBytes} bytes`,
        { field: "dataBase64", maxBytes: this.storageConfig.maxUploadBytes },
      );
    }

    // 1. Malware scan BEFORE processing or storing
    const scanResult = await this.malwareScanner.scan(rawBuffer, input.mimeType);
    if (scanResult.status === "QUARANTINED") {
      await this.auditEvents.record({
        actorUserId: principal.userId,
        action: "security.media_quarantined",
        targetType: "CinemaVisit",
        targetId: visitId,
        requestId,
        metadata: { reason: scanResult.reason ?? "malware_detected", sizeBytes: rawBuffer.length },
      });
      throw new ValidationError("Uploaded file failed security malware scan and was rejected", {
        code: "MALWARE_DETECTED",
      });
    }

    // 2. Magic-byte validation + EXIF/GPS stripping + thumbnail + optional ticket redaction
    const processed = await this.mediaProcessor.processVisitImage({
      buffer: rawBuffer,
      declaredMimeType: input.mimeType,
      kind: input.kind,
      redactTicket: input.redactTicket,
      redactionBoxes: input.redactionBoxes,
    });

    // Strict ticket privacy rule: cannot mark an unredacted ticket as approvedForPublicCover
    const canApprovePublic =
      input.approvedForPublicCover === true &&
      (input.kind !== "TICKET" || processed.redactionStatus === "REDACTED");

    if (input.approvedForPublicCover === true && input.kind === "TICKET" && processed.redactionStatus !== "REDACTED") {
      throw new ValidationError(
        "Ticket images must be redacted before being approved for public sharing",
        { field: "approvedForPublicCover" },
      );
    }

    const mediaId = randomUUID();
    const ext = mimeToExt(processed.detectedMimeType);
    const bucket = this.storageConfig.privateBucket;
    const prefix = `visits/${principal.userId}/${visitId}/${mediaId}`;
    const originalStorageKey = `${prefix}/original.${ext}`;
    const sanitizedStorageKey = `${prefix}/sanitized.${ext}`;
    const thumbnailStorageKey = `${prefix}/thumb.webp`;

    if (this.storage.ensureBucket) {
      await this.storage.ensureBucket(bucket);
    }

    await Promise.all([
      this.storage.putObject({
        bucket,
        key: originalStorageKey,
        body: rawBuffer,
        contentType: processed.detectedMimeType,
      }),
      this.storage.putObject({
        bucket,
        key: sanitizedStorageKey,
        body: processed.sanitizedBuffer,
        contentType: processed.detectedMimeType,
      }),
      this.storage.putObject({
        bucket,
        key: thumbnailStorageKey,
        body: processed.thumbnailBuffer,
        contentType: "image/webp",
      }),
    ]);

    const saved = await this.diaryRepo.addVisitMedia(
      {
        visitId,
        userId: principal.userId,
        kind: input.kind,
        originalStorageKey,
        sanitizedStorageKey,
        thumbnailStorageKey,
        mimeType: processed.detectedMimeType,
        sizeBytes: rawBuffer.length,
        width: processed.width,
        height: processed.height,
        exifStripped: processed.exifStripped,
        malwareScanStatus: "CLEAN",
        redactionStatus: processed.redactionStatus,
        approvedForPublicCover: canApprovePublic,
        isCover: input.isCover ?? false,
        caption: input.caption ?? null,
      },
      this.clock.now(),
    );

    const ttl = this.storageConfig.signedUrlTtlSeconds;
    const [originalUrl, sanitizedUrl, thumbnailUrl] = await Promise.all([
      this.storage.createSignedReadUrl({ bucket, key: originalStorageKey, expiresInSeconds: ttl }),
      this.storage.createSignedReadUrl({ bucket, key: sanitizedStorageKey, expiresInSeconds: ttl }),
      this.storage.createSignedReadUrl({ bucket, key: thumbnailStorageKey, expiresInSeconds: ttl }),
    ]);

    return { ...saved, originalUrl, sanitizedUrl, thumbnailUrl };
  }

  async updateVisitMedia(
    principal: AuthenticatedPrincipal,
    visitId: string,
    mediaId: string,
    input: { caption?: string | null; isCover?: boolean; approvedForPublicCover?: boolean },
  ): Promise<VisitMedia> {
    const visit = await this.diaryRepo.getVisitDetail(visitId);
    if (!visit) throw new NotFoundError("CinemaVisit", visitId);

    const access = evaluateVisitAccess({ visit, viewerUserId: principal.userId });
    assertCanManageVisit(access);

    const existing = await this.diaryRepo.findVisitMediaById(visitId, mediaId);
    if (!existing) throw new NotFoundError("VisitMedia", mediaId);

    if (
      input.approvedForPublicCover === true &&
      existing.kind === "TICKET" &&
      existing.redactionStatus !== "REDACTED"
    ) {
      throw new ValidationError(
        "Unredacted ticket images cannot be approved for public cover display",
      );
    }

    const updated = await this.diaryRepo.updateVisitMedia(visitId, mediaId, input);
    if (!updated) throw new NotFoundError("VisitMedia", mediaId);
    return updated;
  }

  async deleteVisitMedia(
    principal: AuthenticatedPrincipal,
    visitId: string,
    mediaId: string,
  ): Promise<void> {
    const visit = await this.diaryRepo.getVisitDetail(visitId);
    if (!visit) throw new NotFoundError("CinemaVisit", visitId);

    const access = evaluateVisitAccess({ visit, viewerUserId: principal.userId });
    assertCanManageVisit(access);

    const deleted = await this.diaryRepo.deleteVisitMedia(visitId, mediaId);
    if (!deleted) throw new NotFoundError("VisitMedia", mediaId);

    const bucket = this.storageConfig.privateBucket;
    await this.storage.deleteObject(bucket, deleted.originalStorageKey);
    if (deleted.sanitizedStorageKey) {
      await this.storage.deleteObject(bucket, deleted.sanitizedStorageKey);
    }
    if (deleted.thumbnailStorageKey) {
      await this.storage.deleteObject(bucket, deleted.thumbnailStorageKey);
    }
  }

  async getSignedMediaUrl(
    viewer: AuthenticatedPrincipal | null,
    visitId: string,
    mediaId: string,
    variant: "original" | "sanitized" | "thumbnail",
  ): Promise<{ url: string; expiresInSeconds: number }> {
    const visit = await this.diaryRepo.getVisitDetail(visitId);
    if (!visit) throw new NotFoundError("CinemaVisit", visitId);

    const media = visit.media.find((m) => m.id === mediaId);
    if (!media) throw new NotFoundError("VisitMedia", mediaId);

    const isAcceptedCompanion =
      viewer !== null &&
      visit.companions.some((c) => c.userId === viewer.userId && c.consentStatus === "ACCEPTED");

    const access = evaluateVisitAccess({
      visit,
      viewerUserId: viewer?.userId ?? null,
      isAcceptedCompanion,
    });

    if (variant === "original") {
      // Original files (especially tickets & raw photos) are STRICTLY owner-only!
      if (!access.canViewPrivate) {
        throw new ForbiddenError("Original visit media is private to the owner");
      }
      const url = await this.storage.createSignedReadUrl({
        bucket: this.storageConfig.privateBucket,
        key: media.originalStorageKey,
        expiresInSeconds: this.storageConfig.signedUrlTtlSeconds,
      });
      return { url, expiresInSeconds: this.storageConfig.signedUrlTtlSeconds };
    }

    if (!access.canViewPrivate && (!access.canViewPublicCard || !isMediaSafeForPublicProjection(media))) {
      throw new ForbiddenError("This media asset is not approved for shared access");
    }

    const key =
      variant === "thumbnail" ? media.thumbnailStorageKey : media.sanitizedStorageKey;
    if (!key) {
      throw new NotFoundError("VisitMediaVariant", variant);
    }

    const url = await this.storage.createSignedReadUrl({
      bucket: this.storageConfig.privateBucket,
      key,
      expiresInSeconds: this.storageConfig.signedUrlTtlSeconds,
    });
    return { url, expiresInSeconds: this.storageConfig.signedUrlTtlSeconds };
  }

  // ========================================================
  // Companion Consent & Linked Outings
  // ========================================================

  async inviteCompanion(
    principal: AuthenticatedPrincipal,
    visitId: string,
    input: { userId?: string; username?: string },
  ): Promise<VisitInvite> {
    const visit = await this.diaryRepo.getVisitDetail(visitId);
    if (!visit) throw new NotFoundError("CinemaVisit", visitId);

    const access = evaluateVisitAccess({ visit, viewerUserId: principal.userId });
    assertCanManageVisit(access);

    const target = input.userId
      ? await this.userRepo.findAccountById(input.userId)
      : input.username
        ? await this.userRepo.findAccountByUsername(input.username.trim().toLowerCase())
        : null;

    if (!target || target.user.deletedAt) {
      throw new NotFoundError("User", input.userId ?? input.username);
    }
    if (target.user.id === principal.userId) {
      throw new ConflictError("You cannot invite yourself as a companion");
    }

    return this.diaryRepo.upsertVisitInvite({
      visitId,
      inviterUserId: principal.userId,
      inviteeUserId: target.user.id,
      inviteeDisplayName: target.profile.displayName,
      status: "PENDING",
      now: this.clock.now(),
    });
  }

  async respondToVisitInvite(
    principal: AuthenticatedPrincipal,
    visitId: string,
    input: { accept: boolean; linkedVisitId?: string | null },
  ): Promise<VisitInvite> {
    const existing = await this.diaryRepo.findVisitInvite(visitId, principal.userId);
    if (!existing || existing.status !== "PENDING") {
      throw new NotFoundError("VisitInvite", visitId);
    }

    if (input.linkedVisitId) {
      const linked = await this.diaryRepo.getVisitDetail(input.linkedVisitId);
      if (!linked || linked.userId !== principal.userId) {
        throw new ForbiddenError("You can only link your own cinema visit record");
      }
    }

    const account = await this.userRepo.findAccountById(principal.userId);
    return this.diaryRepo.upsertVisitInvite({
      visitId,
      inviterUserId: existing.inviterUserId,
      inviteeUserId: principal.userId,
      inviteeDisplayName: account?.profile.displayName ?? "Friend",
      status: input.accept ? "ACCEPTED" : "DECLINED",
      linkedVisitId: input.accept ? (input.linkedVisitId ?? null) : null,
      now: this.clock.now(),
    });
  }

  // ========================================================
  // Private Diary Statistics & Export
  // ========================================================

  async getDiaryStats(principal: AuthenticatedPrincipal): Promise<DiaryStats> {
    return this.diaryRepo.getDiaryStats(principal.userId);
  }

  async exportDiary(principal: AuthenticatedPrincipal) {
    const visits = await this.diaryRepo.listAllVisitsForUser(principal.userId);
    return {
      exportedAt: this.clock.now().toISOString(),
      schemaVersion: "1.0",
      firstPartyOnly: true,
      visits: visits.map((v) => ({
        id: v.id,
        titleId: v.titleId,
        canonicalTitle: v.title?.canonicalTitle ?? null,
        releaseYear: v.title?.releaseYear ?? null,
        cinemaName: v.cinema?.name ?? v.manualCinemaName,
        city: v.cinema?.city ?? v.city,
        countryCode: v.cinema?.countryCode ?? v.countryCode,
        visitedAt: v.visitedAt.toISOString(),
        timezone: v.timezone,
        auditorium: v.auditorium,
        seat: v.seat,
        format: v.format,
        ticketPriceMinor: v.ticketPriceMinor,
        currencyCode: v.currencyCode,
        occasion: v.occasion,
        personalRating: v.personalRating,
        story: v.story,
        privateNotes: v.privateNotes,
        privateTags: v.privateTags,
        visibility: v.visibility,
      })),
    };
  }
}
