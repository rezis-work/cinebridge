import type { TitleSummary } from "./catalog.js";
import type { Visibility } from "./identity.js";

export const WATCH_STATUSES = [
  "WATCH_LATER",
  "WATCHING",
  "WATCHED",
  "DROPPED",
  "REWATCH",
] as const;
export type WatchStatus = (typeof WATCH_STATUSES)[number];

export const COLLECTION_TYPES = [
  "MANUAL",
  "CINEMA_MEMORIES",
  "SHARED",
  "SMART",
  "CHALLENGE",
  "PRIVATE_ARCHIVE",
] as const;
export type CollectionType = (typeof COLLECTION_TYPES)[number];

export const COLLECTION_SORT_MODES = [
  "MANUAL",
  "ADDED_AT_DESC",
  "RELEASE_YEAR_DESC",
  "RATING_DESC",
] as const;
export type CollectionSortMode = (typeof COLLECTION_SORT_MODES)[number];

export const COLLECTION_ITEM_TARGET_TYPES = ["TITLE", "CINEMA_VISIT"] as const;
export type CollectionItemTargetType = (typeof COLLECTION_ITEM_TARGET_TYPES)[number];

export const COLLECTION_MEMBER_ROLES = ["EDITOR", "VIEWER"] as const;
export type CollectionMemberRole = (typeof COLLECTION_MEMBER_ROLES)[number];

export const COLLECTION_MEMBER_STATUSES = ["PENDING", "ACCEPTED", "REVOKED"] as const;
export type CollectionMemberStatus = (typeof COLLECTION_MEMBER_STATUSES)[number];

export interface WatchEntry {
  id: string;
  userId: string;
  titleId: string;
  status: WatchStatus;
  isFavorite: boolean;
  rewatchCount: number;
  watchedAt: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  title?: TitleSummary;
  rating?: number | null;
}

export interface EpisodeProgress {
  id: string;
  userId: string;
  titleId: string;
  seasonId: string;
  episodeId: string;
  watchedAt: Date;
  createdAt: Date;
}

export interface SeriesProgressSummary {
  seriesId: string;
  watchedEpisodes: number;
  totalEpisodes: number;
  percentComplete: number;
  completed: boolean;
  watchedEpisodeIds: string[];
  nextEpisodeId: string | null;
}

export interface Rating {
  id: string;
  userId: string;
  titleId: string;
  score: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface WatchHistoryStats {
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

export interface SmartCollectionFilter {
  status?: WatchStatus;
  minRating?: number;
  watchedYear?: number;
  genre?: string;
  favoriteOnly?: boolean;
  titleType?: "MOVIE" | "SERIES";
}

export type ChallengeMetric = "TOTAL_TITLES" | "DISTINCT_COUNTRIES" | "DISTINCT_GENRES";

export interface ChallengeConfig {
  targetCount: number;
  metric: ChallengeMetric;
  label?: string;
}

export interface ChallengeProgress {
  targetCount: number;
  currentCount: number;
  percentComplete: number;
  completed: boolean;
  metric: ChallengeMetric;
  matchedValues: string[];
}

export interface Collection {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  type: CollectionType;
  visibility: Visibility;
  coverAssetKey: string | null;
  theme: string | null;
  tags: string[];
  sortMode: CollectionSortMode;
  isPinned: boolean;
  isArchived: boolean;
  shareTokenHash: string | null;
  smartFilter: SmartCollectionFilter | null;
  challengeConfig: ChallengeConfig | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CollectionItem {
  id: string;
  collectionId: string;
  targetType: CollectionItemTargetType;
  titleId: string | null;
  cinemaVisitId: string | null;
  position: number;
  note: string | null;
  addedByUserId: string;
  addedAt: Date;
  isTombstoned: boolean;
  title?: TitleSummary | null;
  ownerRating?: number | null;
}

export interface CollectionMember {
  id: string;
  collectionId: string;
  userId: string;
  role: CollectionMemberRole;
  status: CollectionMemberStatus;
  invitedByUserId: string;
  createdAt: Date;
  updatedAt: Date;
  username?: string;
  displayName?: string;
}

export interface CollectionDetail extends Collection {
  items: CollectionItem[];
  members: CollectionMember[];
  itemCount: number;
  challengeProgress: ChallengeProgress | null;
}
