import { z } from "zod";

export const TitleTypeSchema = z.enum(["MOVIE", "SERIES"]);

export const CatalogSortSchema = z.enum([
  "popularity",
  "newest",
  "oldest",
  "title_asc",
  "title_desc",
  "runtime_asc",
  "runtime_desc",
]);

export const SearchCatalogQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  type: TitleTypeSchema.optional(),
  genre: z.string().trim().max(64).optional(),
  genres: z.string().trim().max(300).optional(),
  yearFrom: z.coerce.number().int().min(1888).max(2100).optional(),
  yearTo: z.coerce.number().int().min(1888).max(2100).optional(),
  runtimeMin: z.coerce.number().int().min(1).max(2000).optional(),
  runtimeMax: z.coerce.number().int().min(1).max(2000).optional(),
  country: z.string().trim().length(2).optional(),
  language: z.string().trim().min(2).max(12).optional(),
  status: z.string().trim().max(40).optional(),
  sort: CatalogSortSchema.default("popularity"),
  includeExternal: z
    .union([z.boolean(), z.string()])
    .transform((v) => (typeof v === "boolean" ? v : v === "true" || v === "1"))
    .optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});

export const TrendingCatalogQuerySchema = z.object({
  type: TitleTypeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const SearchPeopleQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  department: z.string().trim().max(64).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});

export const UpcomingEpisodesQuerySchema = z.object({
  from: z.string().date().optional(),
  days: z.coerce.number().int().min(1).max(90).default(14),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const TitleAvailabilityQuerySchema = z.object({
  country: z.string().trim().length(2).default("US"),
  refresh: z
    .union([z.boolean(), z.string()])
    .transform((v) => (typeof v === "boolean" ? v : v === "true" || v === "1"))
    .optional(),
});

export const TitleTrailersQuerySchema = z.object({
  refresh: z
    .union([z.boolean(), z.string()])
    .transform((v) => (typeof v === "boolean" ? v : v === "true" || v === "1"))
    .optional(),
});

export const AdminTriggerSyncRequestSchema = z.object({
  providerId: z.enum(["tmdb", "tvmaze"]),
  mode: z.enum(["trending", "search", "schedule"]).default("trending"),
  query: z.string().trim().min(1).max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const AdminResolveMergeReviewRequestSchema = z.object({
  decision: z.enum(["MERGED", "KEPT_SEPARATE"]),
});

export const GenreDtoSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
});

export const TitleSummaryDtoSchema = z.object({
  id: z.string().uuid(),
  type: TitleTypeSchema,
  canonicalTitle: z.string(),
  originalTitle: z.string().nullable(),
  slug: z.string(),
  overview: z.string().nullable(),
  releaseYear: z.number().int().nullable(),
  releaseDate: z.string().nullable(),
  runtimeMinutes: z.number().int().nullable(),
  status: z.string().nullable(),
  originalLanguage: z.string().nullable(),
  originCountries: z.array(z.string()),
  popularityScore: z.number(),
  seriesStatus: z.string().nullable(),
  networkName: z.string().nullable(),
  genres: z.array(GenreDtoSchema),
  posterUrl: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  attributions: z.array(z.string()),
});

export const DegradedSourceDtoSchema = z.object({
  providerId: z.string(),
  reason: z.string(),
  staleFallbackUsed: z.boolean(),
});

export const CatalogSearchResponseSchema = z.object({
  items: z.array(TitleSummaryDtoSchema),
  totalCount: z.number().int().min(0),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  totalPages: z.number().int().min(1),
  hasPrevPage: z.boolean(),
  hasNextPage: z.boolean(),
  nextCursor: z.string().nullable(),
  sources: z.array(z.string()),
  attributions: z.array(z.string()),
  degradedSources: z.array(DegradedSourceDtoSchema),
});

export const CatalogFacetsResponseSchema = z.object({
  totalTitles: z.number().int().min(0),
  moviesCount: z.number().int().min(0),
  seriesCount: z.number().int().min(0),
  genres: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      count: z.number().int().min(0),
    }),
  ),
  languages: z.array(
    z.object({
      code: z.string(),
      count: z.number().int().min(0),
    }),
  ),
  yearRange: z.object({
    min: z.number().int().nullable(),
    max: z.number().int().nullable(),
  }),
});

export type CatalogSort = z.infer<typeof CatalogSortSchema>;
export type SearchCatalogQuery = z.infer<typeof SearchCatalogQuerySchema>;
export type TrendingCatalogQuery = z.infer<typeof TrendingCatalogQuerySchema>;
export type UpcomingEpisodesQuery = z.infer<typeof UpcomingEpisodesQuerySchema>;
export type AdminTriggerSyncRequest = z.infer<typeof AdminTriggerSyncRequestSchema>;
export type AdminResolveMergeReviewRequest = z.infer<typeof AdminResolveMergeReviewRequestSchema>;
export type TitleSummaryDto = z.infer<typeof TitleSummaryDtoSchema>;
export type CatalogSearchResponse = z.infer<typeof CatalogSearchResponseSchema>;
export type CatalogFacetsResponse = z.infer<typeof CatalogFacetsResponseSchema>;
