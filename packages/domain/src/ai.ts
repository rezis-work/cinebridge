import type { ScreeningFormat } from "./diary.js";

export type AIIntent =
  | "DISCOVERY"
  | "IDENTIFY_MOVIE"
  | "PERSONALIZED_RECOMMENDATION"
  | "GROUP_RECOMMENDATION"
  | "COLLECTION_ASSISTANT"
  | "DIARY_OCR"
  | "REVIEW_SUMMARY"
  | "RECAP_QUIZ";

export type AIMessageRole = "USER" | "ASSISTANT";

export type RecommendationFeedback =
  | "NONE"
  | "ACCEPTED"
  | "LIKED"
  | "DISMISSED"
  | "ALREADY_SEEN";

export interface StoredRecommendationRecord {
  id: string;
  userId: string;
  conversationId: string | null;
  titleId: string;
  score: number;
  explanation: string;
  tradeoffs: string | null;
  feedback: RecommendationFeedback;
  feedbackReason: string | null;
  feedbackAt: Date | null;
  createdAt: Date;
}

export interface RecommendationOutcomeStats {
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

export interface AIConsentSettings {
  aiEnabled: boolean;
  allowPrivateDiaryContext: boolean;
  spoilerSafeMode: boolean;
}

export interface AIQuotaStatus {
  dateKey: string;
  dailyRequestsUsed: number;
  dailyRequestLimit: number;
  dailyTokensUsed: number;
  dailyTokenLimit: number;
  remainingRequests: number;
}

export interface AIMessage {
  id: string;
  conversationId: string;
  role: AIMessageRole;
  content: string;
  citedTitleIds: string[];
  createdAt: Date;
}

export interface AIConversation {
  id: string;
  userId: string;
  title: string;
  intent: AIIntent;
  totalTokensUsed: number;
  estimatedCostMicros: number;
  createdAt: Date;
  updatedAt: Date;
  messages: AIMessage[];
}

export interface GroundedRecommendation {
  id: string;
  userId: string;
  conversationId: string | null;
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  type: "MOVIE" | "SERIES";
  posterUrl: string | null;
  runtimeMinutes?: number | null;
  genres?: string[];
  score: number;
  explanation: string;
  tradeoffs: string | null;
  feedback?: RecommendationFeedback;
  feedbackReason?: string | null;
  matchesUserSubscription: boolean;
  isGrounded: true;
  createdAt: Date;
}

export interface UserTasteDna {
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
  recommendationStats?: RecommendationOutcomeStats;
  vectorProvider: string;
  aiProvider: string;
  aiModel: string;
}

export interface EmbeddingRecord {
  id: string;
  targetType: "TITLE" | "REVIEW";
  targetId: string;
  provider: string;
  namespace: string;
  modelName: string;
  dimensions: number;
  contentHash: string;
  updatedAt: Date;
}

export interface AIChatResponse {
  conversationId: string;
  intent: AIIntent;
  assistantMessage: string;
  uncertaintyLevel: "LOW" | "MEDIUM" | "HIGH";
  clarifyingQuestions: string[];
  recommendations: GroundedRecommendation[];
  usedPrivateDiaryContext: boolean;
  spoilerSafeApplied: boolean;
  excludeWatchedApplied?: boolean;
  pipelineTrace?: string[];
  providerId: string;
  modelName: string;
  tokensUsed: number;
  estimatedCostMicros: number;
}

export interface AICollectionSuggestion {
  suggestedName: string;
  suggestedDescription: string;
  suggestedTheme: string;
  tags: string[];
  recommendedTitleIds: string[];
  titles: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl?: string | null;
    reason: string;
  }>;
  requiresUserConfirmation: true;
}

export interface AITicketOcrSuggestion {
  extractedTitleGuess: string | null;
  matchedCanonicalTitleId: string | null;
  matchedCanonicalTitle: string | null;
  cinemaName: string | null;
  auditorium: string | null;
  seat: string | null;
  format: ScreeningFormat;
  visitedAt: string | null;
  ticketPriceMinor: number | null;
  currencyCode: string | null;
  redactedFields: string[];
  sanitizedTextPreview: string;
  confidence: number;
  requiresUserConfirmation: true;
}

export interface AIReviewSummary {
  titleId: string;
  label: string;
  spoilerSafe: boolean;
  reviewsAnalyzed: number;
  excludedSpoilerReviews: number;
  summary: string;
  consensusThemes: string[];
  caveats: string[];
}

export interface AIRecapQuiz {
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
