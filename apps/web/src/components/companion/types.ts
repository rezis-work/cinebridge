export interface ConsentDto {
  aiEnabled: boolean;
  allowPrivateDiaryContext: boolean;
  spoilerSafeMode: boolean;
}

export interface QuotaDto {
  dailyRequestsUsed: number;
  dailyRequestLimit: number;
  remainingRequests: number;
}

export type RecommendationFeedback =
  | "NONE"
  | "ACCEPTED"
  | "LIKED"
  | "DISMISSED"
  | "ALREADY_SEEN";

export interface RecommendationOutcomeStatsDto {
  totalRecommended: number;
  acceptedCount: number;
  likedCount: number;
  dismissedCount: number;
  watchedFromAiCount: number;
  lovedFromAiCount: number;
  dislikedFromAiCount: number;
  hitRatePct: number | null;
  tasteVectorActive: boolean;
}

export interface TasteDnaDto {
  watchedCount: number;
  watchlistCount: number;
  favoritesCount: number;
  averageRating: number | null;
  topGenres: Array<{ slug: string; name: string; count: number }>;
  avoidGenres?: Array<{ slug: string; name: string; count: number }>;
  lovedAnchors: Array<{
    id: string;
    title: string;
    year: number | null;
    rating: number | null;
    posterUrl: string | null;
  }>;
  dislikedTitles: string[];
  recommendationStats?: RecommendationOutcomeStatsDto;
  vectorProvider: string;
  aiProvider: string;
  aiModel: string;
}

export interface GroundedRecDto {
  id: string;
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  type: string;
  posterUrl?: string | null;
  runtimeMinutes?: number | null;
  genres?: string[];
  score: number;
  explanation: string;
  tradeoffs: string | null;
  feedback?: RecommendationFeedback;
  feedbackReason?: string | null;
  matchesUserSubscription: boolean;
}

export interface ChatReplyDto {
  conversationId: string;
  intent: string;
  assistantMessage: string;
  uncertaintyLevel: "LOW" | "MEDIUM" | "HIGH";
  clarifyingQuestions: string[];
  recommendations: GroundedRecDto[];
  usedPrivateDiaryContext: boolean;
  spoilerSafeApplied: boolean;
  excludeWatchedApplied?: boolean;
  pipelineTrace?: string[];
  providerId: string;
  modelName: string;
}

export interface ChatTurn {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  intent?: string;
  uncertaintyLevel?: "LOW" | "MEDIUM" | "HIGH";
  clarifyingQuestions?: string[];
  recommendations?: GroundedRecDto[];
  pipelineTrace?: string[];
  providerId?: string;
  modelName?: string;
  excludeWatchedApplied?: boolean;
  usedPrivateDiaryContext?: boolean;
  createdAt: string;
}

export interface ConversationSummaryDto {
  id: string;
  title: string;
  intent: string;
  updatedAt: string;
  messages?: Array<{
    id: string;
    role: "USER" | "ASSISTANT";
    content: string;
    createdAt: string;
  }>;
}

export interface OcrDraftDto {
  extractedTitleGuess: string | null;
  matchedCanonicalTitleId: string | null;
  matchedCanonicalTitle: string | null;
  cinemaName: string | null;
  auditorium: string | null;
  seat: string | null;
  format: string;
  visitedAt: string | null;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  redactedFields: string[];
  sanitizedTextPreview: string;
  confidence: number;
  requiresUserConfirmation: true;
}

export interface CollectionSuggestDto {
  suggestedName: string;
  suggestedDescription: string;
  tags: string[];
  titles: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl?: string | null;
    reason: string;
  }>;
  requiresUserConfirmation: true;
}

export interface RecapDto {
  year: number;
  verifiedWatchedCount: number;
  verifiedCinemaVisitsCount: number | null;
  usedPrivateDiaryContext: boolean;
  topGenres: string[];
  headline: string;
  highlights: string[];
  quiz: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    groundedTitleId: string;
  }>;
}
