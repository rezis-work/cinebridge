import { z } from "zod";
import { VisibilitySchema } from "./auth.js";

export const WatchStatusSchema = z.enum([
  "WATCH_LATER",
  "WATCHING",
  "WATCHED",
  "DROPPED",
  "REWATCH",
]);

export const CollectionTypeSchema = z.enum([
  "MANUAL",
  "CINEMA_MEMORIES",
  "SHARED",
  "SMART",
  "CHALLENGE",
  "PRIVATE_ARCHIVE",
]);

export const CollectionSortModeSchema = z.enum([
  "MANUAL",
  "ADDED_AT_DESC",
  "RELEASE_YEAR_DESC",
  "RATING_DESC",
]);

export const CollectionItemTargetTypeSchema = z.enum(["TITLE", "CINEMA_VISIT"]);
export const CollectionMemberRoleSchema = z.enum(["EDITOR", "VIEWER"]);

export const UpsertWatchEntryRequestSchema = z.object({
  status: WatchStatusSchema,
  isFavorite: z.boolean().optional(),
  rewatchCount: z.number().int().min(0).max(500).optional(),
  watchedAt: z.string().datetime().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
});

export const ListWatchHistoryQuerySchema = z.object({
  status: WatchStatusSchema.optional(),
  favoriteOnly: z
    .union([z.boolean(), z.string()])
    .transform((v) => (typeof v === "boolean" ? v : v === "true" || v === "1"))
    .optional(),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const UpsertRatingRequestSchema = z.object({
  score: z
    .number()
    .min(0.5)
    .max(5.0)
    .refine((v) => Math.abs(v * 2 - Math.round(v * 2)) < 1e-9, {
      message: "Score must be in 0.5 increments",
    }),
});

export const ManualImportWatchHistoryRequestSchema = z.object({
  entries: z
    .array(
      z.object({
        titleId: z.string().uuid().optional(),
        title: z.string().min(1).max(300).optional(),
        releaseYear: z.number().int().min(1888).max(2100).optional(),
        status: WatchStatusSchema.default("WATCHED"),
        isFavorite: z.boolean().optional(),
        watchedAt: z.string().datetime().nullable().optional(),
        rating: z.number().min(0.5).max(5.0).optional(),
        notes: z.string().max(4000).nullable().optional(),
      }),
    )
    .min(1)
    .max(200),
});

export const SmartCollectionFilterSchema = z.object({
  status: WatchStatusSchema.optional(),
  minRating: z.number().min(0.5).max(5.0).optional(),
  watchedYear: z.number().int().min(1900).max(2100).optional(),
  genre: z.string().min(1).max(64).optional(),
  favoriteOnly: z.boolean().optional(),
  titleType: z.enum(["MOVIE", "SERIES"]).optional(),
});

export const ChallengeConfigSchema = z.object({
  targetCount: z.number().int().min(1).max(1000),
  metric: z.enum(["TOTAL_TITLES", "DISTINCT_COUNTRIES", "DISTINCT_GENRES"]),
  label: z.string().max(160).optional(),
});

export const CreateCollectionRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).nullable().optional(),
  type: CollectionTypeSchema.default("MANUAL"),
  visibility: VisibilitySchema.optional(),
  coverAssetKey: z.string().max(512).nullable().optional(),
  theme: z.string().max(64).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  sortMode: CollectionSortModeSchema.default("MANUAL"),
  smartFilter: SmartCollectionFilterSchema.nullable().optional(),
  challengeConfig: ChallengeConfigSchema.nullable().optional(),
});

export const UpdateCollectionRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).nullable().optional(),
  visibility: VisibilitySchema.optional(),
  coverAssetKey: z.string().max(512).nullable().optional(),
  theme: z.string().max(64).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  sortMode: CollectionSortModeSchema.optional(),
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  smartFilter: SmartCollectionFilterSchema.nullable().optional(),
  challengeConfig: ChallengeConfigSchema.nullable().optional(),
});

export const AddCollectionItemRequestSchema = z
  .object({
    targetType: CollectionItemTargetTypeSchema.default("TITLE"),
    titleId: z.string().uuid().optional(),
    cinemaVisitId: z.string().uuid().optional(),
    note: z.string().max(2000).nullable().optional(),
  })
  .refine(
    (data) =>
      (data.targetType === "TITLE" && Boolean(data.titleId) && !data.cinemaVisitId) ||
      (data.targetType === "CINEMA_VISIT" && Boolean(data.cinemaVisitId)),
    {
      message: "TITLE items require titleId; CINEMA_VISIT items require cinemaVisitId",
    },
  );

export const UpdateCollectionItemRequestSchema = z.object({
  note: z.string().max(2000).nullable(),
});

export const ReorderCollectionItemsRequestSchema = z.object({
  itemIds: z.array(z.string().uuid()).min(1).max(500),
});

export const InviteCollectionMemberRequestSchema = z
  .object({
    userId: z.string().uuid().optional(),
    username: z.string().trim().min(3).max(30).optional(),
    role: CollectionMemberRoleSchema.default("VIEWER"),
  })
  .refine((d) => Boolean(d.userId || d.username), {
    message: "Either userId or username must be provided",
  });

export const RespondCollectionInviteRequestSchema = z.object({
  accept: z.boolean(),
});

export const UpdateCollectionMemberRoleRequestSchema = z.object({
  role: CollectionMemberRoleSchema,
});

export const ListCollectionsQuerySchema = z.object({
  type: CollectionTypeSchema.optional(),
  includeArchived: z
    .union([z.boolean(), z.string()])
    .transform((v) => (typeof v === "boolean" ? v : v === "true" || v === "1"))
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const ListPublicCollectionsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  tag: z.string().trim().max(40).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
