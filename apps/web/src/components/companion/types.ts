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

export interface GroupMemberMatchDto {
  userId: string;
  username: string;
  displayName: string;
  matchPct: number;
}

export interface BlendMemberSummaryDto {
  userId: string;
  username: string;
  displayName: string;
  topGenres: string[];
}

export interface BlendCandidatesDto {
  friends: Array<{
    userId: string;
    username: string;
    displayName: string;
  }>;
  clubs: Array<{
    id: string;
    name: string;
    memberCount: number;
    focusGenres: string[];
  }>;
}

export interface StreamProgressStep {
  step: string;
  label: string;
  detail?: string;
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
  groupCompatibility?: GroupMemberMatchDto[];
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
  watchlistOnlyApplied?: boolean;
  blendedMembers?: BlendMemberSummaryDto[];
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
  watchlistOnlyApplied?: boolean;
  blendedMembers?: BlendMemberSummaryDto[];
  usedPrivateDiaryContext?: boolean;
  createdAt: string;
}

export interface MovieAlchemyResultDto {
  formulaLabel: string;
  includeTitles: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  }>;
  subtractTitles: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  }>;
  subtractVibe: string | null;
  assistantMessage: string;
  recommendations: GroundedRecDto[];
  pipelineTrace: string[];
}

export interface WeeklyDropItemDto {
  titleId: string;
  canonicalTitle: string;
  type: "MOVIE" | "SERIES";
  releaseDate: string | null;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  genres: string[];
  matchPct: number;
  badge: "NEW_RELEASE" | "UPCOMING_DROP" | "EPISODE_DROP";
  episodeLabel?: string | null;
  whyForYou: string;
}

export interface WeeklyPersonalDropsDto {
  generatedAt: string;
  tasteVectorUsed: boolean;
  topGenresUsed: string[];
  items: WeeklyDropItemDto[];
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
