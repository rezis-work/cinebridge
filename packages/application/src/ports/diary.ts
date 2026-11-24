import type {
  Cinema,
  CinemaVisit,
  CinemaVisitDetail,
  DiaryStats,
  MalwareScanStatus,
  RedactionStatus,
  ScreeningFormat,
  Visibility,
  VisitInvite,
  VisitInviteStatus,
  VisitMedia,
  VisitMediaKind,
} from "@cinebridge/domain";

export interface StorageConfig {
  privateBucket: string;
  signedUrlTtlSeconds: number;
  maxUploadBytes: number;
}

export interface RedactionBox {
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
}

export interface ProcessedImageResult {
  sanitizedBuffer: Buffer;
  thumbnailBuffer: Buffer;
  detectedMimeType: "image/jpeg" | "image/png" | "image/webp";
  width: number;
  height: number;
  exifStripped: boolean;
  redactionStatus: RedactionStatus;
}

export interface MalwareScanner {
  scan(buffer: Buffer, mimeType: string): Promise<{ status: "CLEAN" | "QUARANTINED"; reason?: string }>;
}

export interface MediaProcessor {
  processVisitImage(params: {
    buffer: Buffer;
    declaredMimeType: string;
    kind: VisitMediaKind;
    redactTicket?: boolean;
    redactionBoxes?: RedactionBox[];
  }): Promise<ProcessedImageResult>;
}

export interface CreateCinemaData {
  name: string;
  city: string;
  countryCode: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  createdByUserId: string;
}

export interface CreateCinemaVisitData {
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
  companionNames: string[];
}

export interface UpdateCinemaVisitData {
  cinemaId?: string | null;
  manualCinemaName?: string | null;
  city?: string | null;
  countryCode?: string | null;
  visitedAt?: Date;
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
}

export interface ListCinemaVisitsParams {
  userId: string;
  titleId?: string;
  cinemaId?: string;
  format?: ScreeningFormat;
  year?: number;
  month?: number;
  cursor?: string;
  limit: number;
}

export interface CreateVisitMediaData {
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
}

export interface DiaryRepository {
  searchCinemas(params: {
    q?: string;
    city?: string;
    countryCode?: string;
    limit: number;
  }): Promise<Cinema[]>;
  findCinemaById(cinemaId: string): Promise<Cinema | null>;
  createCinema(input: CreateCinemaData, now: Date): Promise<Cinema>;

  createVisit(input: CreateCinemaVisitData, now: Date): Promise<CinemaVisitDetail>;
  getVisitDetail(visitId: string): Promise<CinemaVisitDetail | null>;
  listVisitsForUser(params: ListCinemaVisitsParams): Promise<{
    items: CinemaVisitDetail[];
    nextCursor: string | null;
  }>;
  listAllVisitsForUser(userId: string): Promise<CinemaVisitDetail[]>;
  updateVisit(
    visitId: string,
    input: UpdateCinemaVisitData,
    now: Date,
  ): Promise<CinemaVisitDetail>;
  deleteVisit(visitId: string): Promise<CinemaVisit | null>;
  getDiaryStats(userId: string): Promise<DiaryStats>;

  addVisitMedia(input: CreateVisitMediaData, now: Date): Promise<VisitMedia>;
  findVisitMediaById(visitId: string, mediaId: string): Promise<VisitMedia | null>;
  updateVisitMedia(
    visitId: string,
    mediaId: string,
    input: {
      caption?: string | null;
      isCover?: boolean;
      approvedForPublicCover?: boolean;
    },
  ): Promise<VisitMedia | null>;
  deleteVisitMedia(visitId: string, mediaId: string): Promise<VisitMedia | null>;

  upsertVisitInvite(input: {
    visitId: string;
    inviterUserId: string;
    inviteeUserId: string;
    inviteeDisplayName: string;
    status: VisitInviteStatus;
    linkedVisitId?: string | null;
    now: Date;
  }): Promise<VisitInvite>;
  findVisitInvite(visitId: string, inviteeUserId: string): Promise<VisitInvite | null>;
}
