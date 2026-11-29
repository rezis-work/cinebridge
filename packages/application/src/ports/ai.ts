import type {
  AIConsentSettings,
  AIConversation,
  AIIntent,
  AIMessage,
  AIMessageRole,
  EmbeddingRecord,
  RecommendationFeedback,
  ScreeningFormat,
  StoredRecommendationRecord,
} from "@cinebridge/domain";

export interface AIConfig {
  dailyRequestLimit: number;
  dailyTokenLimit: number;
  vectorNamespace: string;
}

export interface VectorUpsertItem {
  id: string;
  vector: number[];
  metadata: {
    targetType: "TITLE";
    titleId: string;
    type: "MOVIE" | "SERIES";
    releaseYear: number | null;
    genres: string[];
  };
}

export interface VectorQueryResult {
  id: string;
  score: number;
  metadata?: Record<string, unknown>;
}

/**
 * Serverless Vector Store abstraction (powered by Upstash Vector in production,
 * with local in-memory fallback in offline dev/tests).
 */
export interface VectorStoreProvider {
  readonly providerId: string;
  upsert(items: VectorUpsertItem[], namespace?: string): Promise<void>;
  query(params: {
    vector: number[];
    topK: number;
    filter?: string;
    namespace?: string;
  }): Promise<VectorQueryResult[]>;
  /** Fetch stored raw vectors by ID (used for Taste-Vector Rocchio blending). */
  fetchVectors?(ids: string[], namespace?: string): Promise<Map<string, number[]>>;
  delete(ids: string[], namespace?: string): Promise<void>;
}

export interface AICompanionRankingInput {
  intent: AIIntent;
  sanitizedUserPrompt: string;
  mood?: string | null;
  era?: string | null;
  groupPreferences?: string[];
  spoilerSafe: boolean;
  userTasteSummary: string;
  privateDiarySummary: string | null;
  lovedTitles?: string[];
  dislikedTitles?: string[];
  topGenres?: string[];
  avoidGenres?: string[];
  aiPicksUserLoved?: string[];
  aiPicksUserDisliked?: string[];
  dismissedTitles?: string[];
  groupBlendSummary?: string | null;
  creditGraphContext?: string | null;
  watchlistOnly?: boolean;
  watchedCount?: number;
  excludeWatched?: boolean;
  conversationHistory?: Array<{ role: "USER" | "ASSISTANT"; content: string }>;
  candidates: Array<{
    titleId: string;
    canonicalTitle: string;
    releaseYear: number | null;
    type: "MOVIE" | "SERIES";
    genres: string[];
    directors?: string[];
    topCast?: string[];
    synopsis: string | null;
    matchesUserSubscription: boolean;
    vectorScore: number;
  }>;
}

export interface AICompanionRankingOutput {
  assistantMessage: string;
  uncertaintyLevel: "LOW" | "MEDIUM" | "HIGH";
  clarifyingQuestions: string[];
  rankedCandidates: Array<{
    titleId: string;
    score: number;
    explanation: string;
    tradeoffs: string | null;
  }>;
  pipelineTrace?: string[];
  promptTokens: number;
  completionTokens: number;
  estimatedCostMicros: number;
}

export interface AIProvider {
  readonly providerId: string;
  readonly modelName: string;

  generateEmbedding(text: string): Promise<{
    vector: number[];
    tokensUsed: number;
    modelName: string;
  }>;

  rankAndExplain(input: AICompanionRankingInput): Promise<AICompanionRankingOutput>;

  summarizeReviews(input: {
    canonicalTitle: string;
    spoilerSafe: boolean;
    sanitizedReviewExcerpts: string[];
  }): Promise<{
    summary: string;
    consensusThemes: string[];
    caveats: string[];
    promptTokens: number;
    completionTokens: number;
    estimatedCostMicros: number;
  }>;

  parseRedactedTicketText(input: {
    redactedText: string;
    visitedDateHint?: string | null;
  }): Promise<{
    titleGuess: string | null;
    cinemaName: string | null;
    auditorium: string | null;
    seat: string | null;
    format: ScreeningFormat;
    visitedAt: string | null;
    ticketPriceMinor: number | null;
    currencyCode: string | null;
    confidence: number;
    promptTokens: number;
    completionTokens: number;
    estimatedCostMicros: number;
  }>;

  parseTicketImage?(input: {
    imageDataUrl: string;
    visitedDateHint?: string | null;
  }): Promise<{
    titleGuess: string | null;
    cinemaName: string | null;
    auditorium: string | null;
    seat: string | null;
    format: ScreeningFormat;
    visitedAt: string | null;
    ticketPriceMinor: number | null;
    currencyCode: string | null;
    confidence: number;
    extractedSummary?: string | null;
    promptTokens: number;
    completionTokens: number;
    estimatedCostMicros: number;
  }>;
}

export interface AIRepository {
  getConsent(userId: string): Promise<AIConsentSettings>;
  updateConsent(
    userId: string,
    patch: Partial<AIConsentSettings>,
    now: Date,
  ): Promise<AIConsentSettings>;

  getDailyUsage(
    userId: string,
    dateKey: string,
  ): Promise<{ requestsUsed: number; tokensUsed: number; costMicros: number }>;
  incrementDailyUsage(
    userId: string,
    dateKey: string,
    delta: { requests: number; tokens: number; costMicros: number },
    now: Date,
  ): Promise<void>;

  createConversation(
    input: { userId: string; title: string; intent: AIIntent },
    now: Date,
  ): Promise<AIConversation>;
  findConversationById(conversationId: string, userId: string): Promise<AIConversation | null>;
  listConversations(userId: string, limit: number): Promise<AIConversation[]>;
  appendMessages(
    conversationId: string,
    messages: Array<{ role: AIMessageRole; content: string; citedTitleIds: string[] }>,
    usageDelta: { tokens: number; costMicros: number },
    now: Date,
  ): Promise<AIMessage[]>;
  deleteConversation(conversationId: string, userId: string): Promise<boolean>;
  deleteAllUserAIData(userId: string): Promise<{ conversationsDeleted: number; recommendationsDeleted: number }>;

  saveRecommendations(
    records: Array<{
      userId: string;
      conversationId: string | null;
      titleId: string;
      score: number;
      explanation: string;
      tradeoffs: string | null;
    }>,
    now: Date,
  ): Promise<Array<{ id: string; titleId: string; createdAt: Date }>>;

  listUserRecommendations?(
    userId: string,
    limit: number,
  ): Promise<StoredRecommendationRecord[]>;

  updateRecommendationFeedback?(input: {
    recommendationId: string;
    userId: string;
    feedback: RecommendationFeedback;
    reason?: string | null;
    now: Date;
  }): Promise<StoredRecommendationRecord | null>;

  findEmbeddingRecord(
    targetType: "TITLE" | "REVIEW",
    targetId: string,
    namespace: string,
  ): Promise<EmbeddingRecord | null>;
  upsertEmbeddingRecord(
    input: {
      targetType: "TITLE" | "REVIEW";
      targetId: string;
      provider: string;
      namespace: string;
      modelName: string;
      dimensions: number;
      contentHash: string;
    },
    now: Date,
  ): Promise<EmbeddingRecord>;
}
