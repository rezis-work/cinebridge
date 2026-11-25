export type WatchStatus = "WATCH_LATER" | "WATCHING" | "WATCHED" | "DROPPED" | "REWATCH";

export interface WatchEntryDto {
  id: string;
  titleId: string;
  status: WatchStatus;
  isFavorite: boolean;
  rewatchCount: number;
  watchedAt: string | null;
  notes: string | null;
  rating: number | null;
  updatedAt: string;
  title: {
    id: string;
    type: "MOVIE" | "SERIES" | string;
    canonicalTitle: string;
    releaseYear: number | null;
    runtimeMinutes: number | null;
    originalLanguage: string | null;
    posterUrl: string | null;
    genres: Array<{ slug: string; name: string }>;
  } | null;
}

export interface WatchStatsDto {
  totalEntries: number;
  byStatus: Record<WatchStatus, number>;
  favoritesCount: number;
  totalRewatches: number;
  ratedCount: number;
  averageRating: number | null;
  distinctCountries: string[];
  completedSeriesCount: number;
  watchedByYear: Array<{ year: number; count: number }>;
  totalWatchedMinutes: number;
  watchlistMinutes: number;
  moviesCount: number;
  seriesCount: number;
  ratingDistribution: Array<{ score: number; count: number }>;
  topGenres: Array<{ slug: string; name: string; count: number }>;
}

export interface CollectionSummaryDto {
  id: string;
  name: string;
  type: string;
  itemCount?: number;
}

export const WATCH_STATUS_ORDER: WatchStatus[] = [
  "WATCH_LATER",
  "WATCHING",
  "WATCHED",
  "REWATCH",
  "DROPPED",
];

export const STATUS_META: Record<
  WatchStatus,
  { label: string; shortLabel: string; badgeClass: string; dotClass: string }
> = {
  WATCH_LATER: {
    label: "Watchlist",
    shortLabel: "Watchlist",
    badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-200",
    dotClass: "bg-sky-400",
  },
  WATCHING: {
    label: "Watching",
    shortLabel: "Watching",
    badgeClass: "border-amber-400/35 bg-amber-500/15 text-amber-200",
    dotClass: "bg-amber-400",
  },
  WATCHED: {
    label: "Watched",
    shortLabel: "Watched",
    badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-200",
    dotClass: "bg-emerald-400",
  },
  REWATCH: {
    label: "Rewatching",
    shortLabel: "Rewatch",
    badgeClass: "border-violet-400/35 bg-violet-500/15 text-violet-200",
    dotClass: "bg-violet-400",
  },
  DROPPED: {
    label: "Dropped",
    shortLabel: "Dropped",
    badgeClass: "border-slate-500/30 bg-slate-500/15 text-slate-300",
    dotClass: "bg-slate-400",
  },
};

export const HALF_STAR_SCORES = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5] as const;

export function getEntryRuntime(entry: WatchEntryDto): { minutes: number; isEstimated: boolean } {
  const actual = entry.title?.runtimeMinutes;
  if (typeof actual === "number" && actual > 0) {
    return { minutes: actual, isEstimated: false };
  }
  const fallback = entry.title?.type === "SERIES" ? 50 : 110;
  return { minutes: fallback, isEstimated: true };
}

export function formatDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins === 0) return "0m";
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours === 0) return `${rem}m`;
  if (rem === 0) return `${hours}h`;
  return `${hours}h ${rem}m`;
}

export function formatDurationCompact(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins === 0) return "0m";
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const rem = mins % 60;
  if (days >= 2) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  const totalHours = Math.floor(mins / 60);
  if (totalHours === 0) return `${rem}m`;
  return rem > 0 ? `${totalHours}h ${rem}m` : `${totalHours}h`;
}

export function formatDaysEquivalent(totalMinutes: number): string {
  if (totalMinutes <= 0) return "Start logging to track time";
  const days = totalMinutes / 1440;
  if (days >= 1) {
    return `${days.toFixed(1)} full days of screen time`;
  }
  const hours = totalMinutes / 60;
  if (hours >= 1) {
    return `${hours.toFixed(1)} hours total`;
  }
  return `${Math.round(totalMinutes)} minutes total`;
}
