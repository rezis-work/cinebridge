import type {
  ChallengeConfig,
  Collection,
  CollectionDetail,
  CollectionItem,
  CollectionItemTargetType,
  CollectionMember,
  CollectionMemberRole,
  CollectionMemberStatus,
  CollectionSortMode,
  CollectionType,
  EpisodeProgress,
  Rating,
  SeriesProgressSummary,
  SmartCollectionFilter,
  Visibility,
  WatchEntry,
  WatchHistoryStats,
  WatchStatus,
} from "@cinebridge/domain";

export interface UpsertWatchEntryData {
  userId: string;
  titleId: string;
  status: WatchStatus;
  isFavorite?: boolean;
  rewatchCount?: number;
  watchedAt?: Date | null;
  notes?: string | null;
}

export interface ListWatchHistoryParams {
  userId: string;
  status?: WatchStatus;
  favoriteOnly?: boolean;
  year?: number;
  cursor?: string;
  limit: number;
}

export interface PersonalLibraryRepository {
  upsertWatchEntry(input: UpsertWatchEntryData, now: Date): Promise<WatchEntry>;
  deleteWatchEntry(userId: string, titleId: string): Promise<boolean>;
  listWatchEntries(params: ListWatchHistoryParams): Promise<{
    items: WatchEntry[];
    nextCursor: string | null;
  }>;
  listAllWatchEntriesForUser(userId: string): Promise<WatchEntry[]>;
  upsertRating(userId: string, titleId: string, score: number, now: Date): Promise<Rating>;
  deleteRating(userId: string, titleId: string): Promise<boolean>;
  getRatingsMapForUser(userId: string, titleIds?: string[]): Promise<Map<string, number>>;
  checkInEpisode(
    userId: string,
    titleId: string,
    seasonId: string,
    episodeId: string,
    watchedAt: Date,
  ): Promise<EpisodeProgress>;
  uncheckEpisode(userId: string, episodeId: string): Promise<boolean>;
  getSeriesProgress(userId: string, titleId: string): Promise<SeriesProgressSummary | null>;
  getWatchHistoryStats(userId: string): Promise<WatchHistoryStats>;
  evaluateSmartFilter(ownerId: string, filter: SmartCollectionFilter): Promise<CollectionItem[]>;
}

export interface CreateCollectionData {
  ownerId: string;
  name: string;
  description: string | null;
  type: CollectionType;
  visibility: Visibility;
  coverAssetKey: string | null;
  theme: string | null;
  tags: string[];
  sortMode: CollectionSortMode;
  smartFilter: SmartCollectionFilter | null;
  challengeConfig: ChallengeConfig | null;
}

export interface UpdateCollectionData {
  name?: string;
  description?: string | null;
  visibility?: Visibility;
  coverAssetKey?: string | null;
  theme?: string | null;
  tags?: string[];
  sortMode?: CollectionSortMode;
  isPinned?: boolean;
  isArchived?: boolean;
  shareTokenHash?: string | null;
  smartFilter?: SmartCollectionFilter | null;
  challengeConfig?: ChallengeConfig | null;
}

export interface AddCollectionItemData {
  collectionId: string;
  targetType: CollectionItemTargetType;
  titleId: string | null;
  cinemaVisitId: string | null;
  note: string | null;
  addedByUserId: string;
}

export interface CollectionRepository {
  create(input: CreateCollectionData, now: Date): Promise<Collection>;
  findById(collectionId: string): Promise<Collection | null>;
  findByShareTokenHash(shareTokenHash: string): Promise<Collection | null>;
  getDetail(collectionId: string): Promise<CollectionDetail | null>;
  listForUser(params: {
    userId: string;
    type?: CollectionType;
    includeArchived?: boolean;
    limit: number;
  }): Promise<Array<Collection & { itemCount: number; previewPosters?: string[] }>>;
  listPublic(params: {
    q?: string;
    tag?: string;
    cursor?: string;
    limit: number;
  }): Promise<{
    items: Array<Collection & { itemCount: number; previewPosters?: string[] }>;
    nextCursor: string | null;
  }>;
  update(collectionId: string, input: UpdateCollectionData, now: Date): Promise<Collection>;
  delete(collectionId: string): Promise<void>;
  duplicate(sourceCollectionId: string, newOwnerId: string, now: Date): Promise<Collection>;
  addItem(input: AddCollectionItemData, now: Date): Promise<CollectionItem>;
  updateItemNote(
    collectionId: string,
    itemId: string,
    note: string | null,
  ): Promise<CollectionItem | null>;
  removeItem(collectionId: string, itemId: string): Promise<boolean>;
  reorderItems(collectionId: string, orderedItemIds: string[]): Promise<CollectionItem[]>;
  tombstoneVisitItems(cinemaVisitId: string): Promise<number>;
  findMember(collectionId: string, userId: string): Promise<CollectionMember | null>;
  upsertMember(input: {
    collectionId: string;
    userId: string;
    role: CollectionMemberRole;
    status: CollectionMemberStatus;
    invitedByUserId: string;
    now: Date;
  }): Promise<CollectionMember>;
  removeMember(collectionId: string, userId: string): Promise<boolean>;
}
