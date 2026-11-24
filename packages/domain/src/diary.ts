import type { TitleSummary } from "./catalog.js";
import type { Visibility } from "./identity.js";

export const SCREENING_FORMATS = [
  "TWO_D",
  "THREE_D",
  "IMAX",
  "DOLBY",
  "FOUR_DX",
  "OTHER",
] as const;
export type ScreeningFormat = (typeof SCREENING_FORMATS)[number];

export const VISIT_MEDIA_KINDS = ["PHOTO", "TICKET", "SNACK", "SELFIE"] as const;
export type VisitMediaKind = (typeof VISIT_MEDIA_KINDS)[number];

export const MALWARE_SCAN_STATUSES = ["PENDING", "CLEAN", "QUARANTINED"] as const;
export type MalwareScanStatus = (typeof MALWARE_SCAN_STATUSES)[number];

export const REDACTION_STATUSES = ["NOT_REQUIRED", "PENDING", "REDACTED"] as const;
export type RedactionStatus = (typeof REDACTION_STATUSES)[number];

export const COMPANION_CONSENT_STATUSES = [
  "NOT_APPLICABLE",
  "PENDING",
  "ACCEPTED",
  "DECLINED",
] as const;
export type CompanionConsentStatus = (typeof COMPANION_CONSENT_STATUSES)[number];

export const VISIT_INVITE_STATUSES = ["PENDING", "ACCEPTED", "DECLINED", "REVOKED"] as const;
export type VisitInviteStatus = (typeof VISIT_INVITE_STATUSES)[number];

export interface Cinema {
  id: string;
  name: string;
  city: string;
  countryCode: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  isPartner: boolean;
  isVerified: boolean;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface VisitMedia {
  id: string;
  visitId: string;
  userId: string;
  kind: VisitMediaKind;
  originalStorageKey: string;
  sanitizedStorageKey: string | null;
  thumbnailStorageKey: string | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  exifStripped: boolean;
  malwareScanStatus: MalwareScanStatus;
  redactionStatus: RedactionStatus;
  approvedForPublicCover: boolean;
  isCover: boolean;
  caption: string | null;
  createdAt: Date;
}

export interface VisitCompanion {
  id: string;
  visitId: string;
  userId: string | null;
  displayName: string;
  consentStatus: CompanionConsentStatus;
  linkedVisitId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface VisitInvite {
  id: string;
  visitId: string;
  inviterUserId: string;
  inviteeUserId: string;
  status: VisitInviteStatus;
  linkedVisitId: string | null;
  createdAt: Date;
  updatedAt: Date;
  inviteeUsername?: string;
  inviteeDisplayName?: string;
}

export interface CinemaVisit {
  id: string;
  userId: string;
  titleId: string;
  cinemaId: string | null;
  screeningId: string | null;
  manualCinemaName: string | null;
  city: string | null;
  countryCode: string | null;
  visitedAt: Date;
  timezone: string;
  auditorium: string | null;
  seat: string | null;
  format: ScreeningFormat;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  occasion: string | null;
  personalRating: number | null;
  story: string | null;
  privateNotes: string | null;
  privateTags: string[];
  visibility: Visibility;
  shareSpending: boolean;
  shareLocation: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CinemaVisitDetail extends CinemaVisit {
  title: TitleSummary | null;
  cinema: Cinema | null;
  media: VisitMedia[];
  companions: VisitCompanion[];
  invites: VisitInvite[];
}

export interface DiaryStats {
  totalVisits: number;
  distinctFilms: number;
  distinctCinemas: number;
  mostVisitedVenue: { name: string; city: string | null; visits: number } | null;
  favoriteGenres: Array<{ slug: string; name: string; count: number }>;
  spendingByCurrency: Array<{ currencyCode: string; totalMinor: number; visitCount: number }>;
  visitsByYear: Array<{ year: number; count: number }>;
  visitedVenuesMap: Array<{
    cinemaId: string;
    name: string;
    city: string;
    countryCode: string;
    latitude: number;
    longitude: number;
    visits: number;
  }>;
}

export interface PublicVisitCardProjection {
  id: string;
  userId: string;
  titleId: string;
  title: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  } | null;
  visitedAt: string;
  format: ScreeningFormat;
  occasion: string | null;
  personalRating: number | null;
  story: string | null;
  visibility: Visibility;
  cinemaName: string | null;
  city: string | null;
  approvedCoverMediaId: string | null;
  approvedCoverUrl: string | null;
  consentedCompanions: Array<{ userId: string; displayName: string }>;
}

export interface PrivateVisitProjection {
  id: string;
  userId: string;
  titleId: string;
  title: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  } | null;
  cinemaId: string | null;
  cinema: Cinema | null;
  manualCinemaName: string | null;
  city: string | null;
  countryCode: string | null;
  visitedAt: string;
  timezone: string;
  auditorium: string | null;
  seat: string | null;
  format: ScreeningFormat;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  occasion: string | null;
  personalRating: number | null;
  story: string | null;
  privateNotes: string | null;
  privateTags: string[];
  visibility: Visibility;
  shareSpending: boolean;
  shareLocation: boolean;
  media: Array<{
    id: string;
    kind: VisitMediaKind;
    mimeType: string;
    sizeBytes: number;
    exifStripped: boolean;
    malwareScanStatus: MalwareScanStatus;
    redactionStatus: RedactionStatus;
    approvedForPublicCover: boolean;
    isCover: boolean;
    caption: string | null;
    originalUrl: string | null;
    sanitizedUrl: string | null;
    thumbnailUrl: string | null;
  }>;
  companions: VisitCompanion[];
  invites: VisitInvite[];
  createdAt: string;
  updatedAt: string;
}
