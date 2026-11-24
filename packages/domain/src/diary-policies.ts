import { ForbiddenError } from "./errors.js";
import type {
  CinemaVisitDetail,
  PrivateVisitProjection,
  PublicVisitCardProjection,
  VisitMedia,
} from "./diary.js";

export interface VisitAccessDecision {
  canViewPrivate: boolean;
  canViewPublicCard: boolean;
  canManage: boolean;
}

/**
 * Determines whether a media asset is safe to appear in a public/shared visit card.
 * Enforces Spec Page 05 & Page 12 privacy invariants:
 * - Must be CLEAN from malware scan
 * - Must have EXIF/GPS stripped
 * - Must have a sanitized derivative stored
 * - Must be explicitly approved by the owner for public cover display
 * - If TICKET, must be REDACTED (unredacted ticket originals are NEVER shareable!)
 */
export function isMediaSafeForPublicProjection(media: VisitMedia): boolean {
  if (media.malwareScanStatus !== "CLEAN") return false;
  if (!media.exifStripped) return false;
  if (!media.sanitizedStorageKey) return false;
  if (!media.approvedForPublicCover) return false;
  if (media.kind === "TICKET" && media.redactionStatus !== "REDACTED") return false;
  return true;
}

export function evaluateVisitAccess(params: {
  visit: Pick<CinemaVisitDetail, "userId" | "visibility">;
  viewerUserId: string | null;
  isAcceptedCompanion?: boolean;
}): VisitAccessDecision {
  const isOwner = params.viewerUserId !== null && params.viewerUserId === params.visit.userId;
  if (isOwner) {
    return { canViewPrivate: true, canViewPublicCard: true, canManage: true };
  }

  if (params.visit.visibility === "PRIVATE") {
    return { canViewPrivate: false, canViewPublicCard: false, canManage: false };
  }

  if (params.visit.visibility === "PUBLIC" || params.visit.visibility === "UNLISTED") {
    return { canViewPrivate: false, canViewPublicCard: true, canManage: false };
  }

  if (params.visit.visibility === "FRIENDS" && params.isAcceptedCompanion) {
    return { canViewPrivate: false, canViewPublicCard: true, canManage: false };
  }

  return { canViewPrivate: false, canViewPublicCard: false, canManage: false };
}

export function assertCanManageVisit(decision: VisitAccessDecision): void {
  if (!decision.canManage) {
    throw new ForbiddenError("Only the cinema visit owner can modify this entry");
  }
}

/**
 * Strict allowlist public visit card serializer (Spec Page 05 "Dune cinema memory").
 * NEVER leaks: ticketPriceMinor, currencyCode, seat, auditorium, privateNotes, privateTags,
 * unredacted ticket images, original storage keys, or unconsented companions.
 */
export function projectPublicVisitCard(
  visit: CinemaVisitDetail,
  signedSanitizedUrls: ReadonlyMap<string, string>,
): PublicVisitCardProjection {
  const safeMedia = visit.media.filter(isMediaSafeForPublicProjection);
  const chosenCover = safeMedia.find((m) => m.isCover) ?? safeMedia[0] ?? null;
  const approvedCoverUrl = chosenCover ? (signedSanitizedUrls.get(chosenCover.id) ?? null) : null;

  const cinemaName = visit.shareLocation
    ? (visit.cinema?.name ?? visit.manualCinemaName ?? null)
    : null;
  const city = visit.shareLocation ? (visit.cinema?.city ?? visit.city ?? null) : null;

  const consentedCompanions = visit.companions
    .filter((c) => c.userId !== null && c.consentStatus === "ACCEPTED")
    .map((c) => ({ userId: c.userId!, displayName: c.displayName }));

  return {
    id: visit.id,
    userId: visit.userId,
    titleId: visit.titleId,
    title: visit.title
      ? {
          id: visit.title.id,
          canonicalTitle: visit.title.canonicalTitle,
          releaseYear: visit.title.releaseYear,
          posterUrl: visit.title.posterUrl,
        }
      : null,
    visitedAt: visit.visitedAt.toISOString(),
    format: visit.format,
    occasion: visit.occasion,
    personalRating: visit.personalRating,
    story: visit.story,
    visibility: visit.visibility,
    cinemaName,
    city,
    approvedCoverMediaId: chosenCover?.id ?? null,
    approvedCoverUrl,
    consentedCompanions,
  };
}

export function projectPrivateVisit(
  visit: CinemaVisitDetail,
  urls: {
    originals: ReadonlyMap<string, string>;
    sanitized: ReadonlyMap<string, string>;
    thumbnails: ReadonlyMap<string, string>;
  },
): PrivateVisitProjection {
  return {
    id: visit.id,
    userId: visit.userId,
    titleId: visit.titleId,
    title: visit.title
      ? {
          id: visit.title.id,
          canonicalTitle: visit.title.canonicalTitle,
          releaseYear: visit.title.releaseYear,
          posterUrl: visit.title.posterUrl,
        }
      : null,
    cinemaId: visit.cinemaId,
    cinema: visit.cinema,
    manualCinemaName: visit.manualCinemaName,
    city: visit.city,
    countryCode: visit.countryCode,
    visitedAt: visit.visitedAt.toISOString(),
    timezone: visit.timezone,
    auditorium: visit.auditorium,
    seat: visit.seat,
    format: visit.format,
    ticketPriceMinor: visit.ticketPriceMinor,
    currencyCode: visit.currencyCode,
    occasion: visit.occasion,
    personalRating: visit.personalRating,
    story: visit.story,
    privateNotes: visit.privateNotes,
    privateTags: visit.privateTags,
    visibility: visit.visibility,
    shareSpending: visit.shareSpending,
    shareLocation: visit.shareLocation,
    media: visit.media.map((m) => ({
      id: m.id,
      kind: m.kind,
      mimeType: m.mimeType,
      sizeBytes: m.sizeBytes,
      exifStripped: m.exifStripped,
      malwareScanStatus: m.malwareScanStatus,
      redactionStatus: m.redactionStatus,
      approvedForPublicCover: m.approvedForPublicCover,
      isCover: m.isCover,
      caption: m.caption,
      originalUrl: urls.originals.get(m.id) ?? null,
      sanitizedUrl: urls.sanitized.get(m.id) ?? null,
      thumbnailUrl: urls.thumbnails.get(m.id) ?? null,
    })),
    companions: visit.companions,
    invites: visit.invites,
    createdAt: visit.createdAt.toISOString(),
    updatedAt: visit.updatedAt.toISOString(),
  };
}
