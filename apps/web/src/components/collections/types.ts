export type CollectionType =
  | "MANUAL"
  | "CINEMA_MEMORIES"
  | "SHARED"
  | "SMART"
  | "CHALLENGE"
  | "PRIVATE_ARCHIVE";

export type CollectionVisibility = "PRIVATE" | "FRIENDS" | "UNLISTED" | "PUBLIC";

export type CollectionSortMode =
  | "MANUAL"
  | "ADDED_AT_DESC"
  | "RELEASE_YEAR_DESC"
  | "RATING_DESC";

export interface SmartCollectionFilter {
  status?: "WATCH_LATER" | "WATCHING" | "WATCHED" | "DROPPED" | "REWATCH";
  minRating?: number;
  watchedYear?: number;
  genre?: string;
  favoriteOnly?: boolean;
  titleType?: "MOVIE" | "SERIES";
}

export interface ChallengeConfig {
  targetCount: number;
  metric: "TOTAL_TITLES" | "DISTINCT_COUNTRIES" | "DISTINCT_GENRES";
  label?: string;
}

export interface ChallengeProgress {
  targetCount: number;
  currentCount: number;
  percentComplete: number;
  completed: boolean;
  metric: string;
  matchedValues: string[];
}

export interface CollectionSummaryDto {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  type: CollectionType;
  visibility: CollectionVisibility;
  coverAssetKey: string | null;
  theme: string | null;
  tags: string[];
  sortMode: CollectionSortMode;
  isPinned: boolean;
  isArchived: boolean;
  hasShareLink: boolean;
  smartFilter: SmartCollectionFilter | null;
  challengeConfig: ChallengeConfig | null;
  itemCount?: number;
  previewPosters?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CollectionItemDto {
  id: string;
  collectionId: string;
  targetType: "TITLE" | "CINEMA_VISIT";
  titleId: string | null;
  cinemaVisitId: string | null;
  position: number;
  note: string | null;
  addedByUserId: string;
  addedAt: string;
  ownerRating: number | null;
  title: {
    id: string;
    type: string;
    canonicalTitle: string;
    slug: string;
    releaseYear: number | null;
    runtimeMinutes?: number | null;
    posterUrl: string | null;
    originCountries: string[];
    genres: Array<{ slug: string; name: string }>;
  } | null;
}

export interface CollectionMemberDto {
  userId: string;
  username: string | null;
  displayName: string | null;
  role: "EDITOR" | "VIEWER";
  status: string;
  createdAt?: string;
}

export interface CollectionDetailDto extends CollectionSummaryDto {
  itemCount: number;
  items: CollectionItemDto[];
  members: CollectionMemberDto[];
  challengeProgress: ChallengeProgress | null;
}

export interface CollectionThemeMeta {
  id: string;
  label: string;
  accentHex: string;
  borderClass: string;
  glowBg: string;
  badgeClass: string;
  swatchClass: string;
}

export const COLLECTION_THEMES: CollectionThemeMeta[] = [
  {
    id: "cinema-gold",
    label: "Cinema Gold",
    accentHex: "#f5b841",
    borderClass: "border-amber-400/30",
    glowBg:
      "bg-[radial-gradient(ellipse_75%_90%_at_90%_0%,rgba(245,184,65,0.16),transparent_62%)]",
    badgeClass: "border-amber-400/35 bg-amber-500/15 text-amber-200",
    swatchClass: "bg-amber-400",
  },
  {
    id: "midnight-noir",
    label: "Midnight Noir",
    accentHex: "#94a3b8",
    borderClass: "border-slate-400/25",
    glowBg:
      "bg-[radial-gradient(ellipse_75%_90%_at_90%_0%,rgba(148,163,184,0.14),transparent_62%)]",
    badgeClass: "border-slate-400/35 bg-slate-500/20 text-slate-200",
    swatchClass: "bg-slate-400",
  },
  {
    id: "neon-scifi",
    label: "Neon Sci-Fi",
    accentHex: "#2dd4bf",
    borderClass: "border-teal-400/30",
    glowBg:
      "bg-[radial-gradient(ellipse_75%_90%_at_90%_0%,rgba(45,212,191,0.16),transparent_62%)]",
    badgeClass: "border-teal-400/35 bg-teal-500/15 text-teal-200",
    swatchClass: "bg-teal-400",
  },
  {
    id: "festival-rose",
    label: "Festival Rose",
    accentHex: "#fb7185",
    borderClass: "border-rose-400/30",
    glowBg:
      "bg-[radial-gradient(ellipse_75%_90%_at_90%_0%,rgba(251,113,133,0.16),transparent_62%)]",
    badgeClass: "border-rose-400/35 bg-rose-500/15 text-rose-200",
    swatchClass: "bg-rose-400",
  },
  {
    id: "emerald-classics",
    label: "Emerald Classics",
    accentHex: "#34d399",
    borderClass: "border-emerald-400/30",
    glowBg:
      "bg-[radial-gradient(ellipse_75%_90%_at_90%_0%,rgba(52,211,153,0.16),transparent_62%)]",
    badgeClass: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
    swatchClass: "bg-emerald-400",
  },
];

export function getThemeMeta(theme?: string | null): CollectionThemeMeta {
  return COLLECTION_THEMES.find((t) => t.id === theme) ?? COLLECTION_THEMES[0]!;
}

export const COLLECTION_TYPE_META: Record<
  CollectionType,
  { label: string; shortLabel: string; description: string }
> = {
  MANUAL: {
    label: "Manual List",
    shortLabel: "Curated",
    description: "Hand-picked films & series in your custom order",
  },
  CINEMA_MEMORIES: {
    label: "Cinema Memories",
    shortLabel: "Memories",
    description: "Pair movies with your theatrical diary visits",
  },
  SHARED: {
    label: "Shared List",
    shortLabel: "Shared",
    description: "Co-curate with friends & film club collaborators",
  },
  SMART: {
    label: "Smart Collection",
    shortLabel: "Smart",
    description: "Auto-updates dynamically from your Library rules",
  },
  CHALLENGE: {
    label: "Challenge",
    shortLabel: "Challenge",
    description: "Track a film, country, or genre watching goal",
  },
  PRIVATE_ARCHIVE: {
    label: "Private Archive",
    shortLabel: "Archive",
    description: "Personal vault kept strictly private",
  },
};

export function formatMinutesReadable(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins === 0) return "0m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function describeSmartFilter(filter: SmartCollectionFilter | null): string {
  if (!filter) return "Auto-updated from your library";
  const parts: string[] = [];
  if (filter.favoriteOnly) parts.push("Favorites");
  if (filter.status) parts.push(filter.status.replace("_", " "));
  if (filter.minRating) parts.push(`${filter.minRating}★+`);
  if (filter.titleType) parts.push(filter.titleType === "SERIES" ? "Series" : "Movies");
  if (filter.genre) parts.push(filter.genre);
  if (filter.watchedYear) parts.push(`${filter.watchedYear}`);
  return parts.length > 0 ? parts.join(" · ") : "All library entries";
}
