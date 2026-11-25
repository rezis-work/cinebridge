export type ScreeningFormat = "TWO_D" | "THREE_D" | "IMAX" | "DOLBY" | "FOUR_DX" | "OTHER";
export type VisitMediaKind = "PHOTO" | "TICKET" | "SNACK" | "SELFIE";

export interface VisitMediaDto {
  id: string;
  kind: VisitMediaKind;
  mimeType?: string;
  sizeBytes?: number;
  exifStripped: boolean;
  malwareScanStatus?: string;
  redactionStatus: string;
  approvedForPublicCover: boolean;
  isCover?: boolean;
  caption?: string | null;
  originalUrl?: string | null;
  sanitizedUrl: string | null;
  thumbnailUrl: string | null;
}

export interface VisitCompanionDto {
  id: string;
  userId: string | null;
  displayName: string;
  consentStatus: string;
}

export interface VisitInviteDto {
  id: string;
  inviteeUserId: string;
  status: string;
  inviteeUsername?: string;
  inviteeDisplayName?: string;
}

export interface PrivateVisitDto {
  id: string;
  userId?: string;
  titleId: string;
  title: {
    id?: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  } | null;
  cinemaId: string | null;
  cinema: { id: string; name: string; city: string; countryCode?: string } | null;
  manualCinemaName: string | null;
  city: string | null;
  countryCode: string | null;
  visitedAt: string;
  timezone?: string;
  auditorium: string | null;
  seat: string | null;
  format: ScreeningFormat;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  occasion: string | null;
  personalRating: number | null;
  story: string | null;
  privateNotes: string | null;
  privateTags?: string[];
  visibility: string;
  shareSpending?: boolean;
  shareLocation?: boolean;
  media: VisitMediaDto[];
  companions?: VisitCompanionDto[];
  invites?: VisitInviteDto[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PublicVisitDto {
  id: string;
  userId: string;
  titleId: string;
  title: {
    id?: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  } | null;
  visitedAt: string;
  format: ScreeningFormat;
  occasion: string | null;
  personalRating: number | null;
  story: string | null;
  visibility: string;
  cinemaName: string | null;
  city: string | null;
  approvedCoverMediaId?: string | null;
  approvedCoverUrl: string | null;
  consentedCompanions?: Array<{ userId: string; displayName: string }>;
}

export type VisitEnvelopeDto =
  | { projection: "private"; visit: PrivateVisitDto }
  | { projection: "public"; visit: PublicVisitDto };

export interface DiaryStatsDto {
  totalVisits: number;
  distinctFilms: number;
  distinctCinemas: number;
  mostVisitedVenue: { name: string; city: string | null; visits: number } | null;
  favoriteGenres?: Array<{ slug: string; name: string; count: number }>;
  spendingByCurrency: Array<{ currencyCode: string; totalMinor: number; visitCount: number }>;
  visitsByYear?: Array<{ year: number; count: number }>;
}

export interface CinemaDto {
  id: string;
  name: string;
  city: string;
  countryCode: string;
}

export interface CollectionOptionDto {
  id: string;
  name: string;
  type: string;
}

export const SCREENING_FORMAT_ORDER: ScreeningFormat[] = [
  "IMAX",
  "DOLBY",
  "FOUR_DX",
  "THREE_D",
  "TWO_D",
  "OTHER",
];

export const FORMAT_META: Record<
  ScreeningFormat,
  {
    label: string;
    shortLabel: string;
    tagline: string;
    pillClass: string;
    borderAccent: string;
    accentHex: string;
    glowBg: string;
  }
> = {
  IMAX: {
    label: "IMAX",
    shortLabel: "IMAX",
    tagline: "Giant screen",
    pillClass: "border-amber-400/50 bg-amber-500/20 text-amber-200",
    borderAccent: "border-amber-400/35",
    accentHex: "#f5b841",
    glowBg: "bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(245,184,65,0.18),transparent_62%)]",
  },
  DOLBY: {
    label: "Dolby Cinema",
    shortLabel: "DOLBY",
    tagline: "Atmos + Vision",
    pillClass: "border-violet-400/50 bg-violet-500/20 text-violet-200",
    borderAccent: "border-violet-400/35",
    accentHex: "#a78bfa",
    glowBg: "bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(167,139,250,0.18),transparent_62%)]",
  },
  FOUR_DX: {
    label: "4DX",
    shortLabel: "4DX",
    tagline: "Motion & FX",
    pillClass: "border-teal-400/50 bg-teal-500/20 text-teal-200",
    borderAccent: "border-teal-400/35",
    accentHex: "#2dd4bf",
    glowBg: "bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(45,212,191,0.18),transparent_62%)]",
  },
  THREE_D: {
    label: "3D",
    shortLabel: "3D",
    tagline: "Stereoscopic",
    pillClass: "border-sky-400/50 bg-sky-500/20 text-sky-200",
    borderAccent: "border-sky-400/35",
    accentHex: "#38bdf8",
    glowBg: "bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(56,189,248,0.16),transparent_62%)]",
  },
  TWO_D: {
    label: "Standard 2D",
    shortLabel: "2D",
    tagline: "Classic screen",
    pillClass: "border-white/25 bg-white/10 text-slate-200",
    borderAccent: "border-white/15",
    accentHex: "#cbd5e1",
    glowBg: "bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(203,213,225,0.1),transparent_62%)]",
  },
  OTHER: {
    label: "Special / 35mm",
    shortLabel: "SPECIAL",
    tagline: "Festival / Film",
    pillClass: "border-rose-400/45 bg-rose-500/15 text-rose-200",
    borderAccent: "border-rose-400/35",
    accentHex: "#fb7185",
    glowBg: "bg-[radial-gradient(ellipse_75%_90%_at_95%_0%,rgba(251,113,133,0.16),transparent_62%)]",
  },
};

export const OCCASION_PRESETS = [
  "Opening Night",
  "Date Night",
  "With Friends",
  "Solo Screening",
  "Late Night",
  "IMAX Event",
  "Rewatch",
  "Film Festival",
] as const;

export function getVenueLabel(visit: {
  cinema?: { name: string } | null;
  manualCinemaName?: string | null;
  cinemaName?: string | null;
}): string {
  return visit.cinema?.name || visit.manualCinemaName || visit.cinemaName || "Cinema Screening";
}

export function getCityLabel(visit: {
  cinema?: { city: string } | null;
  city?: string | null;
}): string | null {
  return visit.cinema?.city || visit.city || null;
}

export function formatTicketDateParts(iso: string): {
  monthDay: string;
  year: string;
  time: string;
  weekday: string;
  monthYear: string;
} {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { monthDay: "—", year: "", time: "—", weekday: "", monthYear: "Undated" };
  }
  return {
    monthDay: new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit" })
      .format(d)
      .toUpperCase(),
    year: String(d.getFullYear()),
    time: new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: false }).format(
      d,
    ),
    weekday: new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(d).toUpperCase(),
    monthYear: new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(d),
  };
}

export function generateTicketSerial(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
  return `CB-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

export function generateBarcodePattern(seed: string, count = 26): number[] {
  let hash = 1337;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    bars.push((hash % 3) + 1);
  }
  return bars;
}
