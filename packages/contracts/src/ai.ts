import { z } from "zod";

export const AIIntentSchema = z.enum([
  "DISCOVERY",
  "IDENTIFY_MOVIE",
  "PERSONALIZED_RECOMMENDATION",
  "GROUP_RECOMMENDATION",
  "COLLECTION_ASSISTANT",
  "DIARY_OCR",
  "REVIEW_SUMMARY",
  "RECAP_QUIZ",
]);

export const UpdateAIConsentRequestSchema = z.object({
  aiEnabled: z.boolean().optional(),
  allowPrivateDiaryContext: z.boolean().optional(),
  spoilerSafeMode: z.boolean().optional(),
});

export const AIChatRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(2).max(2000),
  intentHint: AIIntentSchema.optional(),
  countryCode: z.string().trim().length(2).optional(),
  maxRuntimeMinutes: z.number().int().min(30).max(360).optional(),
  mood: z.string().trim().max(80).optional(),
  era: z.string().trim().max(40).optional(),
  includePrivateDiary: z.boolean().default(false),
  excludeWatched: z.boolean().default(true),
  groupPreferences: z.array(z.string().trim().min(1).max(160)).max(6).optional(),
  spoilerSafe: z.boolean().optional(),
});

export const AICollectionSuggestRequestSchema = z.object({
  themePrompt: z.string().trim().min(3).max(500),
  maxTitles: z.number().int().min(1).max(15).default(5),
});

export const AIOcrTicketRequestSchema = z.object({
  rawTicketText: z.string().trim().min(5).max(4000),
  visitedDateHint: z.string().trim().max(40).optional(),
});

export const AIReviewSummaryRequestSchema = z.object({
  titleId: z.string().uuid(),
  spoilerSafe: z.boolean().default(true),
});

export const RecommendationFeedbackSchema = z.enum([
  "NONE",
  "ACCEPTED",
  "LIKED",
  "DISMISSED",
  "ALREADY_SEEN",
]);

export const UpdateRecommendationFeedbackRequestSchema = z.object({
  feedback: RecommendationFeedbackSchema,
  reason: z.string().trim().max(120).optional(),
});

export const AIRecapQuerySchema = z.object({
  year: z.coerce.number().int().min(1990).max(2100).default(2026),
  includePrivateDiary: z
    .union([z.boolean(), z.string()])
    .transform((v) => (typeof v === "boolean" ? v : v === "true" || v === "1"))
    .default(false),
});
